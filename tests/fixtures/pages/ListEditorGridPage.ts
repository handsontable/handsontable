import { type Page, type Locator } from '@playwright/test';
import { type Bundle } from '../bundle';
import { UiHostPage } from './UiHostPage';

/**
 * The ARIA attributes the active editor writes on its input, read whether the editor is open or not.
 */
export interface EditorFieldAria {
  role: string | null;
  expanded: string | null;
  hasPopup: string | null;
  autocomplete: string | null;
  controls: string | null;
  activeDescendant: string | null;
}

interface ListEditorWindow {
  hot: {
    getActiveEditor(): {
      isOpened(): boolean;
      TEXTAREA: HTMLElement;
    } | undefined;
    getData(): unknown[][];
    getDataAtCell(row: number, col: number): unknown;
    getSourceDataAtCell(row: number, col: number): unknown;
    setDataAtCell(row: number, col: number, value: unknown): void;
    useTheme(themeName: string | undefined): void;
    addHook(name: string, callback: () => void): void;
  };
}

/**
 * Page object for the `autocomplete` and `dropdown` editor specs. It builds one grid in the plain host
 * of `demo/ui-host.html` and reads the open list through `ComboboxPage` (`combobox()`), so no spec reads
 * the list's nested grid. The editor's own state is read through the public API of the grid and its
 * editor, never through the list.
 *
 * A spec whose settings hold functions (a `source` callback, a validator, a hook) builds the grid with
 * `buildGridWith()`.
 */
export class ListEditorGridPage extends UiHostPage {
  /**
   * Builds the page object for one theme and bundle.
   *
   * @param {Page} page The Playwright page.
   * @param {string} theme The active theme.
   * @param {Bundle} bundle The active bundle.
   */
  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    super(page, 'plain', theme, bundle);
  }

  /**
   * Whether the active editor is open. A closed editor's input stays in the DOM, so this reads the
   * editor's own state.
   *
   * @returns {Promise<boolean>} `true` when an editor is open.
   */
  async isEditorOpened(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as ListEditorWindow).hot.getActiveEditor()?.isOpened() ?? false);
  }

  /**
   * Every cell value of the grid, read through `getData()`, so a spec can tell that an edit wrote
   * nowhere but the cell it named.
   *
   * @returns {Promise<unknown[][]>} The values, row by row.
   */
  async data(): Promise<unknown[][]> {
    return this.page.evaluate(() => (window as unknown as ListEditorWindow).hot.getData());
  }

  /**
   * The value of one cell, read through `getDataAtCell()`.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<unknown>} The value.
   */
  async dataAtCell(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => (window as unknown as ListEditorWindow).hot.getDataAtCell(r, c), [row, col]);
  }

  /**
   * The raw data of one cell, read through `getSourceDataAtCell()`: the whole `source` entry a
   * key/value column stores, where `dataAtCell()` returns its `value`.
   *
   * @param {number} row The physical row index.
   * @param {number} col The visual column index.
   * @returns {Promise<unknown>} The stored data.
   */
  async sourceDataAtCell(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => (window as unknown as ListEditorWindow).hot.getSourceDataAtCell(r, c), [row, col]);
  }

  /**
   * Writes a value into a cell through `setDataAtCell()`.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @param {unknown} value The value to write.
   */
  async setDataAtCell(row: number, col: number, value: unknown): Promise<void> {
    await this.page.evaluate(([r, c, v]) => (window as unknown as ListEditorWindow).hot
      .setDataAtCell(r as number, c as number, v), [row, col, value]);
  }

  /**
   * The fill handle of the selection, the one that is not hidden: each overlay draws a corner, and
   * only one shows.
   *
   * @returns {Locator} The handle.
   */
  fillHandle(): Locator {
    return this.page.locator('.ht_master .wtBorder.corner:visible');
  }

  /**
   * The ARIA attributes on the active editor's input, open or closed. The reference attributes are
   * returned as written; `ComboboxPage.references()` follows them while the list is open.
   *
   * @returns {Promise<EditorFieldAria|null>} The attributes, or `null` when no editor is active.
   */
  async fieldAria(): Promise<EditorFieldAria | null> {
    return this.page.evaluate(() => {
      const field = (window as unknown as ListEditorWindow).hot.getActiveEditor()?.TEXTAREA;

      if (!field) {
        return null;
      }

      return {
        role: field.getAttribute('role'),
        expanded: field.getAttribute('aria-expanded'),
        hasPopup: field.getAttribute('aria-haspopup'),
        autocomplete: field.getAttribute('aria-autocomplete'),
        controls: field.getAttribute('aria-controls'),
        activeDescendant: field.getAttribute('aria-activedescendant'),
      };
    });
  }

  /**
   * Whether the active editor's input has the browser focus. A closed editor keeps its input in the
   * DOM, and `imeFastEdit` leaves the focus on it, so this reads the focus, not the editor's state.
   *
   * @returns {Promise<boolean>} `true` when the input is the focused element.
   */
  async isEditorFieldFocused(): Promise<boolean> {
    return this.page.evaluate(() => {
      const field = (window as unknown as ListEditorWindow).hot.getActiveEditor()?.TEXTAREA;
      const root = field?.getRootNode() as Document | ShadowRoot | undefined;

      return field !== undefined && root?.activeElement === field;
    });
  }

  /**
   * One attribute of the active editor's input, open or closed.
   *
   * @param {string} name The attribute name.
   * @returns {Promise<string|null>} The value, or `null` when the attribute is absent.
   */
  async editorFieldAttribute(name: string): Promise<string | null> {
    return this.page.evaluate(n => (window as unknown as ListEditorWindow).hot
      .getActiveEditor()?.TEXTAREA.getAttribute(n) ?? null, name);
  }

  /**
   * Calls `useTheme()` with no theme name, which drops the theme the grid was built with.
   */
  async useNoTheme(): Promise<void> {
    await this.page.evaluate(() => (window as unknown as ListEditorWindow).hot.useTheme(undefined));
  }

  /**
   * Whether the page's `__xssTestInjection` global is set, which an `onerror` handler in the markup of a
   * list option sets once it runs. The read settles first, in the same evaluation: it appends an image
   * that cannot load, waits for that image's `error` event, removes it, and only then reads the flag.
   * The handler of an option's image is a task of the same kind, queued before the probe's, so a handler
   * that was going to run has run by then, and the probe's own event is the proof that the page
   * delivered an image error at all.
   *
   * @returns {Promise<boolean>} `true` when the handler ran.
   */
  async injectedHandlerRan(): Promise<boolean> {
    return this.page.evaluate(() => new Promise<boolean>((resolve) => {
      const probe = document.createElement('img');

      probe.addEventListener('error', () => {
        probe.remove();
        resolve((window as unknown as { __xssTestInjection?: boolean }).__xssTestInjection === true);
      }, { once: true });
      document.body.append(probe);
      probe.src = 'data:,';
    }));
  }

  /**
   * Starts counting the `focusout` events of the active editor's input. Start it once the input has the
   * focus, so the focus a move onto the input is not counted, and a blur after that is.
   */
  async watchEditorFocusLoss(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as unknown as ListEditorWindow & { htFocusLosses?: number };
      const field = win.hot.getActiveEditor()?.TEXTAREA;

      if (!field) {
        throw new Error('watchEditorFocusLoss() needs an active editor.');
      }

      win.htFocusLosses = 0;
      field.addEventListener('focusout', () => {
        win.htFocusLosses = (win.htFocusLosses ?? 0) + 1;
      });
    });
  }

  /**
   * How many times the active editor's input lost the focus since `watchEditorFocusLoss()`, even when
   * the focus came back a moment later.
   *
   * @returns {Promise<number>} The count.
   */
  async editorFocusLossesSeen(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { htFocusLosses?: number }).htFocusLosses ?? 0);
  }

  /**
   * Scrolls the grid with the mouse wheel over a cell. Pair it with `watchScrolls()` and wait on
   * `scrollsSeen()`: a wheel write is answered a frame later.
   *
   * @param {number} row The visual row of the cell the pointer rests on.
   * @param {number} col The visual column of the cell the pointer rests on.
   * @param {number} deltaY The wheel distance in pixels.
   */
  async wheelOverCell(row: number, col: number, deltaY: number): Promise<void> {
    await this.cell(row, col).hover();
    await this.page.mouse.wheel(0, deltaY);
  }

  /**
   * Starts counting the grid's scrolls, from its `afterScroll` hook.
   */
  async watchScrolls(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as unknown as ListEditorWindow & { htScrolls?: number };

      win.htScrolls = 0;
      win.hot.addHook('afterScroll', () => {
        win.htScrolls = (win.htScrolls ?? 0) + 1;
      });
    });
  }

  /**
   * How many scrolls the grid made since `watchScrolls()`.
   *
   * @returns {Promise<number>} The count.
   */
  async scrollsSeen(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { htScrolls?: number }).htScrolls ?? 0);
  }
}
