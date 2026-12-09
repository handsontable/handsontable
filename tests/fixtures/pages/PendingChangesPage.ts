import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt, assertKnownBundle, type Bundle } from '../bundle';

/**
 * One pending cell as `getChanges()` reports it, with the fields a spec compares.
 */
export interface PendingCell {
  physicalRow: number;
  prop: string | number;
  oldValue: unknown;
  newValue: unknown;
}

/**
 * Page Object for the PendingChanges fixture: one grid over `window.appData` with a text column
 * (`name`, column 0) and a numeric column (`qty`, column 1), a session open from init, and a record
 * of the `afterChange` calls made after the grid was built.
 */
export class PendingChangesPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    assertKnownBundle(bundle, '(page, theme, bundle)');
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
  }

  /**
   * Navigate to the fixture and wait for the grid to render.
   */
  async goto(): Promise<void> {
    await this.page.goto(`/tests/fixtures/demo/pending-changes.html?theme=${this.theme}&bundle=${this.bundle}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * A data cell by visual position, via its stable test id.
   */
  cell(row: number, col: number): Locator {
    return this.page.getByTestId(`cell-${row}-${col}`);
  }

  /**
   * Selects a cell with a real click, types the value with real key presses (the grid opens the
   * editor on the first printable key) and commits it with Enter.
   */
  async typeIntoCell(row: number, col: number, value: string): Promise<void> {
    await this.cell(row, col).click();
    await this.page.keyboard.type(value);
    await this.page.keyboard.press('Enter');
  }

  /**
   * Types the value into the selected cell with real key presses and commits it with Enter. A spec that
   * edits the same cell twice moves back to it with a key: two clicks on one cell within the browser's
   * double-click interval open the editor with the cell's value, and the typed text is appended to it.
   */
  async typeIntoSelected(value: string): Promise<void> {
    await this.page.keyboard.type(value);
    await this.page.keyboard.press('Enter');
  }

  /**
   * The sources of the `afterChange` calls made since the grid was built.
   */
  async afterChangeSources(): Promise<string[]> {
    return this.page.evaluate(() => [...(window as any).afterChangeCalls]);
  }

  /**
   * One field of one record of the application's own data array.
   */
  async appValue(row: number, prop: string): Promise<unknown> {
    return this.page.evaluate(([r, p]) => (window as any).appData[r][p], [row, prop] as const);
  }

  /**
   * The pending cells, as `getChanges()` reports them.
   */
  async pendingCells(): Promise<PendingCell[]> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').getChanges().cells
      .map(({ physicalRow, prop, oldValue, newValue }: PendingCell) => ({ physicalRow, prop, oldValue, newValue })));
  }

  /**
   * Calls `commit()` and returns its result.
   */
  async commit(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').commit());
  }

  /**
   * Calls `discard()` and returns its result.
   */
  async discard(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').discard());
  }

  /**
   * Calls `commitAsync()` and returns what its promise resolves to.
   */
  async commitAsync(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').commitAsync());
  }

  /**
   * Whether a change waits for its validator.
   */
  async hasPendingValidations(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').hasPendingValidations());
  }

  /**
   * Opens a session (`autoStart: false`).
   */
  async start(): Promise<void> {
    await this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').start());
  }

  /**
   * Whether a session is open.
   */
  async isActive(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('pendingChanges').isActive());
  }

  /**
   * Whether the cell's editor is open, read through the grid's own state: a closed editor stays in the DOM.
   */
  async isEditorOpened(): Promise<boolean> {
    return this.page.evaluate(() => (window as any).hot.getActiveEditor()?.isOpened() === true);
  }

  /**
   * Writes a value the way a server push does: with the `'pendingChanges.bypass'` source, through
   * `setDataAtCell()` (visual row) or `setSourceDataAtCell()` (physical row).
   */
  async writeWithBypass(
    method: 'setDataAtCell' | 'setSourceDataAtCell', row: number, prop: string, value: unknown,
  ): Promise<void> {
    await this.page.evaluate(([m, r, p, v]) => {
      const hot = (window as any).hot;

      if (m === 'setDataAtCell') {
        hot.setDataAtCell(r, hot.propToCol(p), v, 'pendingChanges.bypass');
      } else {
        hot.setSourceDataAtCell(r, p, v, 'pendingChanges.bypass');
      }
    }, [method, row, prop, value] as const);
  }

  /**
   * Undoes with the platform's keyboard shortcut (Ctrl+Z, or Cmd+Z on macOS). The grid takes the key while
   * it listens: after a real click on a cell or a typed edit.
   */
  async undoWithKeyboard(): Promise<void> {
    await this.page.keyboard.press('ControlOrMeta+z');
  }

  /**
   * Redoes with the platform's keyboard shortcut (Ctrl+Y, or Cmd+Y on macOS).
   */
  async redoWithKeyboard(): Promise<void> {
    await this.page.keyboard.press('ControlOrMeta+y');
  }

  /**
   * The number of steps Ctrl+Z can take back.
   */
  async undoStackSize(): Promise<number> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('undoRedo').doneActions.length);
  }

  /**
   * The number of steps Ctrl+Y can put back.
   */
  async redoStackSize(): Promise<number> {
    return this.page.evaluate(() => (window as any).hot.getPlugin('undoRedo').undoneActions.length);
  }

  /**
   * A copy of the application's own data array, whole.
   */
  async appRecords(): Promise<unknown[]> {
    return this.page.evaluate(() => JSON.parse(JSON.stringify((window as any).appData)));
  }

  /**
   * Calls `discard()` inside a `batch()`, the way an application does that discards in the middle of another
   * action, and returns what `discard()` answered.
   */
  async discardInsideBatch(): Promise<boolean> {
    return this.page.evaluate(() => {
      const hot = (window as any).hot;
      let result = true;

      hot.batch(() => {
        result = hot.getPlugin('pendingChanges').discard();
      });

      return result;
    });
  }

  /**
   * Collects the text of the console warnings the page logs from now on.
   */
  recordWarnings(): string[] {
    const warnings: string[] = [];

    this.page.on('console', (message) => {
      if (message.type() === 'warning') {
        warnings.push(message.text());
      }
    });

    return warnings;
  }

  /**
   * Starts recording the sources of `afterSetSourceDataAtCell` calls, which a `setSourceDataAtCell()` write
   * fires instead of `afterChange`.
   */
  async recordSetSourceDataAtCell(): Promise<void> {
    await this.page.evaluate(() => {
      const w = window as any;

      w.afterSetSourceDataAtCellCalls = [];
      w.hot.addHook('afterSetSourceDataAtCell', (changes: unknown, source: string) => {
        w.afterSetSourceDataAtCellCalls.push(source);
      });
    });
  }

  /**
   * The sources of the `afterSetSourceDataAtCell` calls since {@link recordSetSourceDataAtCell}.
   */
  async afterSetSourceDataAtCellSources(): Promise<string[]> {
    return this.page.evaluate(() => [...(window as any).afterSetSourceDataAtCellCalls]);
  }
}
