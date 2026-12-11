import { type Page, type Locator } from '@playwright/test';
import { type Bundle } from '../bundle';
import { EditorListMarkupPage } from './EditorListMarkupPage';
import { type UiHostWindow } from './UiHostPage';

/**
 * What the open list shows of its scroll and of its current option, read in one evaluation so the
 * numbers describe one draw of the list.
 */
export interface ListScrollState {
  /**
   * The list's own `scrollTop`.
   */
  scrollTop: number;
  /**
   * The text of the current option, `null` when no option is current.
   */
  activeLabel: string | null;
  /**
   * Whether the current option lies whole inside the list's visible box, `null` when no option is
   * current.
   */
  activeInView: boolean | null;
}

/**
 * Where the field's references point, resolved in the document in one evaluation.
 */
export interface FieldReferences {
  /**
   * Whether `aria-activedescendant` names an element at all.
   */
  named: boolean;
  /**
   * Whether the element it names is the current option of the OPEN list.
   */
  namesOpenActiveOption: boolean;
  /**
   * Whether `aria-controls` names the list of the OPEN popup.
   */
  controlsOpenList: boolean;
}

interface ExtendableEditorWindow extends UiHostWindow {
  Handsontable: {
    editors: { AutocompleteEditor: new (...args: unknown[]) => object };
  };
}

interface HandMadeEditorWindow {
  Handsontable: {
    editors: { AutocompleteEditor: new (hot: unknown) => object };
  };
  hot: {
    runHooks(name: string): void;
    addHook(name: string, callback: () => void): void;
    useTheme(name: string): void;
    destroy(): void;
  };
}

/**
 * What the grid's hooks did to a hand-made editor that was never prepared.
 */
export interface HandMadeEditorRun {
  /**
   * The editor was built, so the run exercised something.
   */
  built: boolean;
  /**
   * The grid hooks that ran, in order, counted by a listener added after the editor's own.
   */
  hooksRan: string[];
  /**
   * The messages of the errors the hooks raised, each led by the step that raised it.
   */
  errors: string[];
}

/**
 * Page object for the behavior of the `autocomplete` and `dropdown` editors' list that the markup spec
 * does not pin: how the list scrolls to its current option, what a wheel over it does to the page, which
 * element a click resolves to, and how two editor classes share a document. It extends
 * `EditorListMarkupPage`, so the list is read through the same locators, in the plain host.
 */
export class EditorListBehaviorPage extends EditorListMarkupPage {
  /**
   * Builds the page object for one theme and bundle.
   *
   * @param {Page} page The Playwright page.
   * @param {string} theme The active theme.
   * @param {Bundle} bundle The active bundle.
   */
  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    super(page, theme, bundle);
  }

  /**
   * The open list's scroll position and its current option, read in one evaluation.
   *
   * @returns {Promise<ListScrollState>} The state.
   */
  async listScrollState(): Promise<ListScrollState> {
    return this.listbox.evaluate((list) => {
      const active = list.querySelector('[data-ht-active]');
      const box = list.getBoundingClientRect();
      const top = box.top + list.clientTop;
      const bottom = top + list.clientHeight;
      const rect = active?.getBoundingClientRect();

      return {
        scrollTop: list.scrollTop,
        activeLabel: active === null ? null : (active.textContent ?? '').trim(),
        activeInView: rect === undefined ? null : rect.top >= top - 1 && rect.bottom <= bottom + 1,
      };
    });
  }

  /**
   * Whether the open list is scrolled to its end.
   *
   * @returns {Promise<boolean>} `true` when nothing is left to scroll to below.
   */
  async isListScrolledToEnd(): Promise<boolean> {
    return this.listbox.evaluate(list => list.scrollTop + list.clientHeight >= list.scrollHeight - 1);
  }

  /**
   * Makes the page taller than the viewport, so the window can scroll.
   *
   * @param {number} height The body's minimum height in CSS pixels.
   */
  async makePageTall(height: number): Promise<void> {
    await this.page.evaluate((px) => {
      document.body.style.minHeight = `${px}px`;
    }, height);
  }

  /**
   * The window's vertical scroll offset.
   *
   * @returns {Promise<number>} The offset in CSS pixels.
   */
  async pageScrollY(): Promise<number> {
    return this.page.evaluate(() => window.scrollY);
  }

  /**
   * Turns the mouse wheel over an element of the page.
   *
   * @param {Locator} target The element the pointer rests on.
   * @param {number} deltaY The wheel's vertical delta.
   */
  async wheelOver(target: Locator, deltaY: number): Promise<void> {
    await target.hover();
    await this.page.mouse.wheel(0, deltaY);
  }

  /**
   * Turns the mouse wheel over the page body, away from the grid and its list.
   *
   * @param {number} deltaY The wheel's vertical delta.
   */
  async wheelOverPageBody(deltaY: number): Promise<void> {
    await this.page.mouse.move(1000, 300);
    await this.page.mouse.wheel(0, deltaY);
  }

  /**
   * Waits for the browser to draw a few frames, so a scroll the wheel started has had every chance to
   * show before a spec asserts that nothing moved.
   */
  async settleFrames(): Promise<void> {
    await this.page.evaluate(() => new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    }));
  }

  /**
   * Builds a two-column grid: the first column's editor is a class that extends
   * `Handsontable.editors.AutocompleteEditor`, the second column is a stock `autocomplete`.
   *
   * @param {string[]} choices The choices both columns list.
   */
  async buildGridWithExtendedEditor(choices: string[]): Promise<void> {
    await this.buildGridWith(async(source) => {
      const win = window as unknown as ExtendableEditorWindow;

      class ExtendedAutocompleteEditor extends win.Handsontable.editors.AutocompleteEditor {}

      await win.buildGrid({
        columns: [
          { type: 'autocomplete', editor: ExtendedAutocompleteEditor, source },
          { type: 'autocomplete', source },
        ],
      });
    }, choices);
  }

  /**
   * The ids that more than one element of the document carries.
   *
   * @returns {Promise<string[]>} Each repeated id once.
   */
  async duplicateIds(): Promise<string[]> {
    return this.page.evaluate(() => {
      const seen = new Set<string>();
      const repeated = new Set<string>();

      document.querySelectorAll('[id]').forEach((element) => {
        if (seen.has(element.id)) {
          repeated.add(element.id);
        }

        seen.add(element.id);
      });

      return [...repeated];
    });
  }

  /**
   * Resolves the open field's `aria-activedescendant` and `aria-controls` in the document, and tells
   * whether they name the current option and the list of the open popup.
   *
   * @returns {Promise<FieldReferences>} The resolution.
   */
  async fieldReferences(): Promise<FieldReferences> {
    return this.field.evaluate((field) => {
      const doc = field.ownerDocument;
      const activeId = field.getAttribute('aria-activedescendant');
      const controlsId = field.getAttribute('aria-controls');
      const named = activeId !== null ? doc.getElementById(activeId) : null;
      const controlled = controlsId !== null ? doc.getElementById(controlsId) : null;
      const openActive = doc.querySelector('.ht-popup[data-ht-open] [data-ht-active]');
      const openList = doc.querySelector('.ht-popup[data-ht-open] ul.ht-listbox');

      return {
        named: named !== null,
        namesOpenActiveOption: named !== null && named === openActive,
        controlsOpenList: controlled !== null && controlled === openList,
      };
    });
  }

  /**
   * Builds an `AutocompleteEditor` by hand and never prepares it, then makes the grid run the hooks the
   * editor registered in its constructor: a scroll, a theme change and the grid's destruction. Errors are
   * collected, not thrown, so the caller reads them. The grid is destroyed at the end.
   *
   * @returns {Promise<HandMadeEditorRun>} What happened.
   */
  async runGridHooksOnUnpreparedEditor(): Promise<HandMadeEditorRun> {
    return this.page.evaluate(() => {
      const win = window as unknown as HandMadeEditorWindow;
      const errors: string[] = [];
      const hooksRan: string[] = [];
      let built = false;

      try {
        new win.Handsontable.editors.AutocompleteEditor(win.hot);
        built = true;
      } catch (error) {
        errors.push(`constructor: ${String(error)}`);
      }

      ['afterScrollVertically', 'afterSetTheme', 'afterDestroy'].forEach((name) => {
        win.hot.addHook(name, () => hooksRan.push(name));
      });

      const steps: [string, () => void][] = [
        ['afterScrollVertically', () => win.hot.runHooks('afterScrollVertically')],
        ['afterSetTheme', () => win.hot.useTheme('horizon')],
        ['afterDestroy', () => win.hot.destroy()],
      ];

      steps.forEach(([name, run]) => {
        try {
          run();
        } catch (error) {
          errors.push(`${name}: ${String(error)}`);
        }
      });

      return { built, hooksRan, errors };
    });
  }
}
