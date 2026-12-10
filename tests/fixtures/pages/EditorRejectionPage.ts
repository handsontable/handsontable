import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt, type Bundle } from '../bundle';
import './windowTypes';

/**
 * Columns of the editor-rejection fixture. Every one keeps its editor open on a value its validator
 * rejects (`allowInvalid: false`).
 */
export const COLUMN = {
  text: 0,
  date: 1,
  select: 2,
  customNamed: 3,
  customUnnamed: 4,
  customOwnState: 5,
  multiselect: 6,
  multiselectNoSearch: 7,
  numeric: 8,
  multiselectHeld: 9,
  multiselectAllowInvalid: 10,
} as const;

/**
 * Page Object for the editor-rejection fixture: a text, a date, a select, three custom `BaseEditor`, three
 * multiselect and a numeric column whose validators reject some values under `allowInvalid: false`. One more
 * multiselect column keeps `allowInvalid` at `true`, and the third multiselect's validator holds its answers
 * until the spec releases them.
 */
export class EditorRejectionPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
  }

  /**
   * Navigate to the fixture and wait for the grid to render.
   *
   * @param options.aria `off` builds the grid with `ariaTags: false`.
   */
  async goto(options: { aria?: 'on' | 'off' } = {}): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/editor-rejection.html?theme=${this.theme}&bundle=${this.bundle}` +
      `&aria=${options.aria ?? 'on'}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * A single data cell, by visual row/column, via its stable test id.
   */
  cell(row: number, col: number): Locator {
    return this.page.locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * The text editor's field (text, numeric, and the editors built on them).
   */
  textField(): Locator {
    return this.page.locator('textarea.handsontableInput');
  }

  /**
   * The date editor's native input.
   */
  dateField(): Locator {
    return this.page.locator('input[type="date"].handsontableInput');
  }

  /**
   * The select editor's `<select>`.
   */
  selectField(): Locator {
    return this.page.locator('.htSelectEditor select');
  }

  /**
   * The input of a custom editor of the fixture (`named`, `unnamed` or `own`).
   */
  customField(kind: 'named' | 'unnamed' | 'own'): Locator {
    return this.page.getByTestId(`custom-input-${kind}`);
  }

  /**
   * The assertive live region a rejection is announced through.
   */
  assertiveAnnouncer(): Locator {
    return this.page.locator('[role="status"][aria-live="assertive"]');
  }

  /**
   * The multiselect editor's search input.
   */
  multiselectSearch(): Locator {
    return this.page.locator('input.ht-multi-select-editor-search-input');
  }

  /**
   * The checkbox of a multiselect option, by its value.
   */
  multiselectOption(value: string): Locator {
    return this.page.locator(`input[type="checkbox"][data-value="${value}"]`);
  }

  /**
   * Every element of the multiselect editor that carries `aria-invalid`.
   */
  multiselectInvalidElements(): Locator {
    return this.page.locator('.ht-multi-select-editor [aria-invalid]');
  }

  /**
   * Select a cell through the API, so the keys that follow reach the grid.
   */
  async selectCell(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => {
      (window as unknown as { hot: { selectCell(row: number, col: number): void } }).hot.selectCell(r, c);
    }, [row, col] as const);
  }

  /**
   * Whether the active editor is open.
   */
  async isEditorOpened(): Promise<boolean> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as {
        hot: { getActiveEditor(): { isOpened(): boolean } | undefined };
      };

      return hot.getActiveEditor()?.isOpened() ?? false;
    });
  }

  /**
   * Whether the active editor waits for the validator to answer a confirm.
   */
  async isEditorWaiting(): Promise<boolean> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as {
        hot: { getActiveEditor(): { isWaiting(): boolean } | undefined };
      };

      return hot.getActiveEditor()?.isWaiting() ?? false;
    });
  }

  /**
   * The source value of a cell.
   */
  async sourceAt(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => {
      const { hot } = window as unknown as { hot: { getSourceDataAtCell(row: number, col: number): unknown } };

      return hot.getSourceDataAtCell(r, c);
    }, [row, col] as const);
  }

  /**
   * The value the active editor holds.
   */
  async editorValue(): Promise<unknown> {
    return this.page.evaluate(() => {
      const { hot } = window as unknown as { hot: { getActiveEditor(): { getValue(): unknown } } };

      return hot.getActiveEditor().getValue();
    });
  }

  /**
   * How many validator answers the grid has had (the fixture counts `afterValidate`).
   */
  async validatedCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { validatedCount: number }).validatedCount);
  }

  /**
   * How many answers the held validator of the `multiselectHeld` column keeps, released or not.
   */
  async heldAnswerCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as { heldAnswerCount(): number }).heldAnswerCount());
  }

  /**
   * Lets one answer of the held validator through, by the order the validations were asked for.
   */
  async releaseHeldAnswer(index: number): Promise<void> {
    await this.page.evaluate((i) => {
      (window as unknown as { releaseHeldAnswer(index: number): void }).releaseHeldAnswer(i);
    }, index);
  }

  /**
   * The last selection range as `[row, col, row2, col2]`.
   */
  async selectedLast(): Promise<number[] | undefined> {
    return this.page.evaluate(() => window.hot.getSelectedLast());
  }

  /**
   * Whether the browser focus is on `body`, and which focus scope is active (`null` for none).
   */
  async focusState(): Promise<{ focusOnBody: boolean, activeScope: string | null }> {
    return this.page.evaluate(() => ({
      focusOnBody: document.activeElement === document.body,
      activeScope: window.hot.getFocusScopeManager().getActiveScopeId(),
    }));
  }

  /**
   * The name of the active shortcuts context.
   */
  async shortcutsContext(): Promise<string> {
    return this.page.evaluate(() => window.hot.getShortcutManager().getActiveContextName());
  }

  /**
   * Turns on the Comments and Dialog plugins.
   */
  async enableCommentsAndDialog(): Promise<void> {
    await this.page.evaluate(() => window.hot.updateSettings({ comments: true, dialog: true }));
  }

  /**
   * Turns on the Comments plugin with `navigableHeaders` and no row or column headers, which disables the
   * grid's focus scope.
   */
  async enableCommentsWithoutHeaders(): Promise<void> {
    await this.page.evaluate(() => window.hot.updateSettings({
      comments: true,
      navigableHeaders: true,
      colHeaders: false,
      rowHeaders: false,
    }));
  }

  /**
   * Puts a comment on a cell.
   */
  async setComment(row: number, col: number, value: string): Promise<void> {
    await this.page.evaluate(([r, c, v]) => {
      window.hot.getPlugin('comments').setCommentAtCell(r, c, v);
    }, [row, col, value] as const);
  }

  /**
   * The comment of a cell, `undefined` for none.
   */
  async commentAt(row: number, col: number): Promise<string | undefined> {
    return this.page.evaluate(([r, c]) => window.hot.getPlugin('comments').getCommentAtCell(r, c), [row, col]);
  }

  /**
   * Whether the grid listens to the keyboard.
   */
  async isListening(): Promise<boolean> {
    return this.page.evaluate(() => window.hot.isListening());
  }

  /**
   * Waits until the browser focus has fallen to `body`, after a hidden field gave it up.
   */
  async waitForFocusOnBody(): Promise<void> {
    await expect.poll(() => this.page.evaluate(() => document.activeElement === document.body)).toBe(true);
  }

  /**
   * Registers an application's focus scope around the grid, with a field of its own next to it. With a
   * context name, the scope switches to that context, which counts the Enter presses it gets.
   *
   * @param contextName The scope's shortcuts context, or none to keep the default `grid` one.
   */
  async addAppScopeAroundGrid(contextName?: string): Promise<Locator> {
    return this.addAppScope('around-grid', contextName);
  }

  /**
   * Registers an application's focus scope with a field of its own on the page. Where the scope sits decides
   * what it holds:
   * - `around-grid`: its toolbar and the grid's element, not the grid's portal (the comment editor's field);
   * - `toolbar`: its toolbar alone, next to the grid;
   * - `body`: `document.body`, so the grid and its portal too. It installs no focus catchers, which would land
   *   outside `body`.
   *
   * With a context name, the scope switches to that context, which counts the Enter presses it gets.
   *
   * @param placement Where the scope sits.
   * @param contextName The scope's shortcuts context, or none to keep the default `grid` one.
   */
  async addAppScope(placement: 'around-grid' | 'toolbar' | 'body', contextName?: string): Promise<Locator> {
    await this.page.evaluate(([where, name]) => {
      const { hot } = window;
      const toolbar = document.createElement('div');
      const field = document.createElement('input');
      const gridElement = document.querySelector('[data-testid="grid"]') as HTMLElement;

      field.type = 'text';
      field.setAttribute('aria-label', 'Search');
      field.setAttribute('data-testid', 'app-field');
      toolbar.appendChild(field);
      document.body.appendChild(toolbar);
      (window as any).appEnterCount = 0;

      if (name) {
        hot.getShortcutManager().addContext(name).addShortcut({
          keys: [['Enter']],
          group: 'app',
          callback: () => {
            (window as any).appEnterCount += 1;
          },
        });
      }

      const contextOption = name ? { shortcutsContextName: name } : {};

      if (where === 'body') {
        hot.getFocusScopeManager().registerScope('app', document.body, { ...contextOption, enableFocusCatchers: false });
      } else {
        hot.getFocusScopeManager().registerScope('app', toolbar, {
          ...contextOption,
          contains: (target: HTMLElement) => toolbar.contains(target) ||
            (where === 'around-grid' && gridElement.contains(target)),
        });
      }
    }, [placement, contextName] as const);

    return this.page.getByTestId('app-field');
  }

  /**
   * Adds a field to the page outside every focus scope.
   */
  async addPageField(): Promise<Locator> {
    await this.page.evaluate(() => {
      const field = document.createElement('input');

      field.type = 'text';
      field.setAttribute('aria-label', 'Notes');
      field.setAttribute('data-testid', 'page-field');
      document.body.appendChild(field);
    });

    return this.page.getByTestId('page-field');
  }

  /**
   * Loads an empty data set. With no cells drawn and `navigableHeaders` off, the grid's focus scope is
   * disabled while the column headers stay on screen.
   */
  async loadNoRows(): Promise<void> {
    await this.page.evaluate(() => window.hot.updateSettings({ data: [] }));
  }

  /**
   * A column header of the master's top overlay, by its text.
   */
  columnHeader(name: string): Locator {
    return this.page.locator('.ht_clone_top').getByRole('columnheader', { name, exact: true });
  }

  /**
   * The id of the focus scope that holds the keyboard, or `null`.
   */
  async activeScopeId(): Promise<string | null> {
    return this.page.evaluate(() => window.hot.getFocusScopeManager().getActiveScopeId());
  }

  /**
   * Keeps the selection when a click lands outside the grid.
   */
  async keepSelectionOnOutsideClick(): Promise<void> {
    await this.page.evaluate(() => window.hot.updateSettings({ outsideClickDeselects: false }));
  }

  /**
   * How many Enter presses the application scope's context got.
   */
  async appEnterCount(): Promise<number> {
    return this.page.evaluate(() => (window as any).appEnterCount);
  }

  /**
   * Shows the dialog and hides it in one task, which deactivates its focus scope explicitly.
   */
  async showAndHideDialog(): Promise<void> {
    await this.page.evaluate(() => {
      const dialog = window.hot.getPlugin('dialog');

      dialog.show({ content: 'Hello', closable: true });
      dialog.hide();
    });
  }
}
