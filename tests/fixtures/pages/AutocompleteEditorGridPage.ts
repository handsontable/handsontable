import { type Page, type Locator, expect } from '@playwright/test';
import { type Bundle } from '../bundle';
import { ListEditorGridPage } from './ListEditorGridPage';

interface AutocompleteEditorWindow {
  hot: {
    getSelected(): number[][] | undefined;
    getActiveEditor(): { TEXTAREA: HTMLTextAreaElement, query?: string | null } | undefined;
    isListening(): boolean;
    updateSettings(settings: Record<string, unknown>): void;
  };
  htRecords?: { name: string, payload: unknown }[];
  htRecord?(name: string, payload?: unknown): void;
}

/**
 * The text a field holds and which part of it the caret selects.
 */
export interface FieldSelection {
  value: string;
  start: number;
  end: number;
}

/**
 * Page object for the specs of the `autocomplete` editor's behavior (what it commits, how its keys move
 * the selection and the list, what its `source` is asked). It extends `ListEditorGridPage` and adds what
 * those specs read from the grid through its public API, and a recorder for the calls a spec's own
 * `source`, validator and hooks receive: a spec that builds its grid with `buildGridWith()` calls
 * `window.htRecord(name, payload)` from those functions, after `installRecorder()`.
 */
export class AutocompleteEditorGridPage extends ListEditorGridPage {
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
   * Installs the recorder a spec's in-page functions call (`window.htRecord(name, payload)`). Call it
   * before the grid is built, and again after `goto()` only: a page load clears it.
   */
  async installRecorder(): Promise<void> {
    await this.page.evaluate(() => {
      const win = window as unknown as AutocompleteEditorWindow;

      win.htRecords = [];
      win.htRecord = (name, payload) => {
        win.htRecords!.push({ name, payload });
      };
    });
  }

  /**
   * The payloads recorded under one name, in order.
   *
   * @param {string} name The name the in-page function recorded.
   * @returns {Promise<unknown[]>} The payloads.
   */
  async recorded(name: string): Promise<unknown[]> {
    return this.page.evaluate(
      key => ((window as unknown as AutocompleteEditorWindow).htRecords ?? [])
        .filter(record => record.name === key)
        .map(record => record.payload),
      name,
    );
  }

  /**
   * Forgets everything recorded so far.
   */
  async clearRecorded(): Promise<void> {
    await this.page.evaluate(() => {
      (window as unknown as AutocompleteEditorWindow).htRecords = [];
    });
  }

  /**
   * The selection of the grid, read through `getSelected()`: one `[row, col, row, col]` per range.
   *
   * @returns {Promise<number[][]|undefined>} The ranges, or `undefined` when nothing is selected.
   */
  async selected(): Promise<number[][] | undefined> {
    return this.page.evaluate(() => (window as unknown as AutocompleteEditorWindow).hot.getSelected());
  }

  /**
   * Whether the grid listens to the keyboard.
   *
   * @returns {Promise<boolean>} `true` when it does.
   */
  async isListening(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as AutocompleteEditorWindow).hot.isListening());
  }

  /**
   * Applies settings through `updateSettings()`.
   *
   * @param {Record<string, unknown>} settings The settings, plain data only.
   */
  async updateSettings(settings: Record<string, unknown>): Promise<void> {
    await this.page.evaluate(
      value => (window as unknown as AutocompleteEditorWindow).hot.updateSettings(value),
      settings,
    );
  }

  /**
   * A cell's dropdown arrow. The renderer builds the arrow, so it carries no test id of its own.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Locator} The arrow.
   */
  arrow(row: number, col: number): Locator {
    return this.cell(row, col).locator('.htAutocompleteArrow');
  }

  /**
   * Presses the page outside the grid and the open list, the way a user leaves an edit with the mouse.
   * The body's margin keeps the grid and the list clear of the page's top-left corner.
   */
  async clickOutside(): Promise<void> {
    await this.page.mouse.click(2, 2);
  }

  /**
   * Presses a cell twice at a tenth of its width from the leading edge, mid height: far from the dropdown
   * arrow a centered press can land on, on every theme. The second press opens the editor.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async doubleClickCell(row: number, col: number): Promise<void> {
    const cell = this.cell(row, col);
    const box = (await cell.boundingBox())!;

    await cell.dblclick({ position: { x: box.width / 10, y: box.height / 2 } });
  }

  /**
   * The text the open editor's input holds and the part of it that is selected, read in one evaluation.
   *
   * @returns {Promise<FieldSelection>} The value and the selection.
   */
  async fieldSelection(): Promise<FieldSelection> {
    return this.combobox().input.evaluate(input => ({
      value: (input as HTMLTextAreaElement).value,
      start: (input as HTMLTextAreaElement).selectionStart,
      end: (input as HTMLTextAreaElement).selectionEnd,
    }));
  }

  /**
   * The text the open editor's list was last queried with, or `null` before its first query. The editor
   * defers each query, so a spec that asserts what the list shows (or does not show) for a typed text
   * polls this until it equals the text first: the list on screen then answers that text.
   *
   * @returns {Promise<string|null>} The text.
   */
  async queriedText(): Promise<string | null> {
    return this.page.evaluate(
      () => (window as unknown as AutocompleteEditorWindow).hot.getActiveEditor()?.query ?? null,
    );
  }

  /**
   * How far the grid's own holder is scrolled down.
   *
   * @returns {Promise<number>} The offset in pixels.
   */
  async gridScrollTop(): Promise<number> {
    // The grid's master comes first in the document, before the master of an open editor's list.
    return this.gridScope.locator('.ht_master .wtHolder').first().evaluate(holder => holder.scrollTop);
  }

  /**
   * Scrolls the grid down with the wheel while the pointer rests on a cell, and waits until the holder
   * moved and two animation frames passed, so the `scroll` event and what the grid does on it have run.
   * A scroll of a few pixels changes no rendered row, so no render-state probe exists to end on: the
   * holder's offset and the frames are the settle, and a spec that reads a negative after it pairs it
   * with a scroll that does close the editor. Aim it at a cell the open list does not cover.
   *
   * @param {number} deltaY The wheel delta.
   * @param {number} row The visual row of the cell under the pointer.
   * @param {number} col The visual column of the cell under the pointer.
   */
  async scrollGridBy(deltaY: number, row: number, col: number): Promise<void> {
    const before = await this.gridScrollTop();

    await this.cell(row, col).hover();
    await this.page.mouse.wheel(0, deltaY);
    await expect.poll(() => this.gridScrollTop()).toBeGreaterThan(before);
    await this.page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  }

  /**
   * Waits for the browser focus to be on the active editor's input. A selection moves the focus a task
   * later, so a spec waits for it and never reads the focus once.
   */
  async expectFieldFocused(): Promise<void> {
    await expect.poll(() => this.isEditorFieldFocused()).toBe(true);
  }

  /**
   * Lets two animation frames pass in the page, then reports whether the focus is still on the active
   * editor's input, both reads in one evaluation. A `true` proves the focus stayed only beside an earlier
   * `expectFieldFocused()`, which is its positive control.
   *
   * @returns {Promise<boolean>} `true` when the focus did not leave.
   */
  async fieldKeepsFocusAcrossFrames(): Promise<boolean> {
    return this.page.evaluate(async() => {
      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

      const field = (window as unknown as AutocompleteEditorWindow).hot.getActiveEditor()?.TEXTAREA;

      return field !== undefined && document.activeElement === field;
    });
  }
}
