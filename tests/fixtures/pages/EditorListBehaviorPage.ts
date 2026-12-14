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
        // An option that marks a match holds a hidden copy of its label: read the drawn one.
        activeLabel: active === null
          ? null
          : ((active.querySelector(':scope > .ht-listbox__label') ?? active).textContent ?? '').trim(),
        activeInView: rect === undefined ? null : rect.top >= top - 1 && rect.bottom <= bottom + 1,
      };
    });
  }

  /**
   * Whether the field's `aria-activedescendant` names the current option and that option lies inside the
   * list's own box, read in one evaluation. A list trimmed to the room scrolls to the current option for
   * the height it has after the trim.
   *
   * @returns {Promise<{ named: boolean, inside: boolean }>} What the field names and where the option is.
   */
  async activeOptionInsideList(): Promise<{ named: boolean, inside: boolean }> {
    return this.listbox.evaluate((list) => {
      const field = list.ownerDocument.querySelector('.ht-editor__input.handsontableInput');
      const activeId = field?.getAttribute('aria-activedescendant') ?? null;
      const active = list.querySelector('[data-ht-active]');
      const listRect = list.getBoundingClientRect();
      const rect = active?.getBoundingClientRect();

      return {
        named: activeId !== null && active !== null && active.id === activeId,
        inside: rect !== undefined && rect.top >= listRect.top - 1 && rect.bottom <= listRect.bottom + 1,
      };
    });
  }

  /**
   * The height of the open popup's box.
   *
   * @returns {Promise<number>} The height in CSS pixels.
   */
  async popupHeight(): Promise<number> {
    return this.openPopup.evaluate(popup => popup.getBoundingClientRect().height);
  }

  /**
   * Whether the open popup draws a border of its own, a strip the list does not cover. The horizon theme
   * draws none.
   *
   * @returns {Promise<boolean>} True when a press can land on the popup and miss the list.
   */
  async popupHasBorder(): Promise<boolean> {
    return this.openPopup.evaluate((popup) => {
      const list = popup.querySelector('ul')!.getBoundingClientRect();
      const box = popup.getBoundingClientRect();

      return list.left > box.left || list.top > box.top;
    });
  }

  /**
   * Dispatches a cancelable `mousedown` on the open popup element itself, as a press on its border
   * would, and tells whether the editor cancelled the default (which would have moved the focus away).
   *
   * @returns {Promise<boolean>} True when the default was prevented.
   */
  async popupMousedownIsPrevented(): Promise<boolean> {
    return this.openPopup.evaluate((popup) => {
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 });

      popup.dispatchEvent(event);

      return event.defaultPrevented;
    });
  }

  /**
   * Presses the left mouse button on the 1px border of the open popup, which is the popup's own element
   * and not its list, and keeps it down.
   *
   * @returns {Promise<boolean>} Whether the point pressed on belongs to the popup element itself.
   */
  async pressPopupBorder(): Promise<boolean> {
    const point = await this.openPopup.evaluate((popup) => {
      const rect = popup.getBoundingClientRect();
      // The very first pixel column: a hit test snaps a point inside the border to the list.
      const x = rect.left;
      const y = rect.top + rect.height / 2;

      return { x, y, onPopup: popup.ownerDocument.elementFromPoint(x, y) === popup };
    });

    await this.page.mouse.move(point.x, point.y);
    await this.page.mouse.down();

    return point.onPopup;
  }

  /**
   * Whether the keyboard focus sits in the editor's field.
   *
   * @returns {Promise<boolean>} `true` when the field is the focused element.
   */
  async fieldHasFocus(): Promise<boolean> {
    return this.field.evaluate(field => field.ownerDocument.activeElement === field);
  }

  /**
   * Writes the two scrollbar variables on the open list's popup. The popup carries the theme class, which
   * declares the variables itself, so a value written on the grid's root never reaches it.
   *
   * @param {string} thumb The thumb color.
   * @param {string} track The track color.
   */
  async setScrollbarVariables(thumb: string, track: string): Promise<void> {
    await this.openPopup.evaluate((popup, [thumbColor, trackColor]) => {
      popup.style.setProperty('--ht-scrollbar-thumb-color', thumbColor);
      popup.style.setProperty('--ht-scrollbar-track-color', trackColor);
    }, [thumb, track]);
  }

  /**
   * The computed `scrollbar-color` of the list.
   *
   * @returns {Promise<string>} The computed value.
   */
  async listScrollbarColor(): Promise<string> {
    return this.listbox.evaluate(list => getComputedStyle(list).scrollbarColor);
  }

  /**
   * Starts counting the option elements the list receives, so a draw that creates more rows than the
   * list ends up showing is seen even when a later draw removes them again.
   */
  async countAddedOptions(): Promise<void> {
    await this.listbox.evaluate((list) => {
      const win = list.ownerDocument.defaultView as unknown as { htAddedOptions?: number };

      win.htAddedOptions = 0;

      new MutationObserver((records) => {
        records.forEach((record) => {
          record.addedNodes.forEach((node) => {
            if (node instanceof HTMLElement && node.tagName === 'LI') {
              win.htAddedOptions! += 1;
            }
          });
        });
      }).observe(list, { childList: true });
    });
  }

  /**
   * The option elements the list received since {@link EditorListBehaviorPage#countAddedOptions}.
   *
   * @returns {Promise<number>} The count.
   */
  async addedOptionCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { htAddedOptions?: number }).htAddedOptions ?? 0);
  }

  /**
   * Starts recording what the field's `aria-expanded` and `aria-activedescendant` look like at the moment the
   * list opens. A mutation observer reads them at the end of the task that expanded the field, so the
   * reading is of the same task as the open.
   */
  async watchActiveReferenceAtOpen(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as unknown as { htOpenReading?: { described: boolean, hasCurrentOption: boolean } };
      const field = document.querySelector('.ht-editor__input.handsontableInput');

      if (field === null) {
        throw new Error('The editor has no field to watch');
      }

      const observer = new MutationObserver(() => {
        if (win.htOpenReading === undefined && field.getAttribute('aria-expanded') === 'true') {
          win.htOpenReading = {
            described: field.hasAttribute('aria-activedescendant'),
            hasCurrentOption: document.querySelector('.ht-popup[data-ht-open] [data-ht-active]') !== null,
          };
        }
      });

      observer.observe(field, { attributes: true, attributeFilter: ['aria-expanded', 'aria-activedescendant'] });
    });
  }

  /**
   * What {@link EditorListBehaviorPage#watchActiveReferenceAtOpen} read when the field expanded.
   *
   * @returns {Promise<{ described: boolean, hasCurrentOption: boolean } | null>} The reading, `null` before the
   * field expanded.
   */
  async activeReferenceAtOpen(): Promise<{ described: boolean, hasCurrentOption: boolean } | null> {
    return this.page.evaluate(() => (window as unknown as {
      htOpenReading?: { described: boolean, hasCurrentOption: boolean };
    }).htOpenReading ?? null);
  }

  /**
   * The `aria-setsize` and `aria-posinset` of the first drawn option, `null` for an attribute it lacks.
   *
   * @returns {Promise<{ setSize: string | null, position: string | null }>} The two values.
   */
  async firstOptionPlace(): Promise<{ setSize: string | null, position: string | null }> {
    return this.options.first().evaluate(option => ({
      setSize: option.getAttribute('aria-setsize'),
      position: option.getAttribute('aria-posinset'),
    }));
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
