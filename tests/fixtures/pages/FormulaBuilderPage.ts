import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt, type Bundle } from '../bundle';
import { chromiumAccessibility } from '../accessibility';

/**
 * The grid configurations `demo/formula-builder.html` builds, one per `?variant=` value.
 */
export type FormulaBuilderVariant =
  | 'default'
  | 'sorting'
  | 'nested'
  | 'popups-host'
  | 'no-aria'
  | 'rtl'
  | 'frozen'
  | 'hidden-row'
  | 'filtered'
  | 'pagination'
  | 'read-only'
  | 'split-scroll'
  | 'window-scroll'
  | 'shadow'
  | 'menus'
  | 'dropdown'
  | 'checkboxes'
  | 'hyperlink'
  | 'theme-engine'
  | 'design-colors'
  | 'validation-messages';

/**
 * The overlay a frozen cell is drawn in, by the class of its clone.
 */
export type FormulaBuilderOverlay =
  | 'ht_master'
  | 'ht_clone_top'
  | 'ht_clone_inline_start'
  | 'ht_clone_top_inline_start_corner';

/**
 * A selection range as `getSelectedLast()` returns it: `[row, col, row2, col2]`.
 */
export type SelectionTuple = [number, number, number, number];

/**
 * The boxes of the open inline editor and the visible suggestions popup, read in one evaluation.
 */
export interface PopupAlignment {
  editorLeft: number;
  editorRight: number;
  popupLeft: number;
  popupRight: number;
}

/**
 * The fixture's globals the page object reads.
 */
interface FixtureWindow {
  hot: {
    selectCell(row: number, col: number): void;
    getSelectedLast(): SelectionTuple | undefined;
    getSelected(): SelectionTuple[] | undefined;
    getSourceDataAtCell(row: number, col: number): unknown;
    getDataAtCell(row: number, col: number): unknown;
    setDataAtCell(row: number, col: number, value: unknown): void;
    getCell(row: number, col: number): HTMLTableCellElement | null;
    markAllCellsChanged(): void;
    render(): void;
    isListening(): boolean;
    getActiveEditor(): { isOpened?: () => boolean } | undefined;
    getPlugin(name: string): {
      getSortConfig?: () => unknown[];
      getSelectedRows?: () => number[];
      sort?: (config: { column: number; sortOrder: 'asc' | 'desc' }) => void;
      open?: (position: { left: number; top: number }) => void;
    } | undefined;
    getCurrentThemeName(): string | null;
    useTheme(name: string): void;
    updateSettings(settings: Record<string, unknown>): void;
    addHook(name: string, callback: () => void): void;
    rootElement: HTMLElement;
    rootWrapperElement: HTMLElement;
    rowIndexMapper: { getIndexesSequence(): number[] };
    columnIndexMapper: { getIndexesSequence(): number[] };
  };
  FormulaBuilderModule: unknown;
  beginEditingCount?: number;
}

/**
 * Page Object for the FormulaBuilder plugin fixture (`demo/formula-builder.html`).
 *
 * Grid cells are addressed via the `data-testid` stamped by the fixture renderer, scoped to the
 * master overlay (a frozen cell is drawn in a clone as well, see `frozenCell()`). The formula bar
 * and the editor are located by role and accessible name, the way a screen reader user meets them;
 * the remaining `hyperformula-ui` surfaces without a role (the bar's layout boxes, the function
 * help) use the package's stable `hfe-*` class names. Waits are condition-based, never fixed
 * timeouts.
 */
export class FormulaBuilderPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly variant: FormulaBuilderVariant;
  readonly grid: Locator;
  /**
   * The text field the fixture puts before the grid, where a keyboard user starts.
   */
  readonly beforeGrid: Locator;
  readonly formulaBar: Locator;
  /**
   * The element the plugin registers in the grid's top layout slot to host the bar.
   */
  readonly formulaBarHost: Locator;
  readonly layoutSlotTop: Locator;
  readonly addressInput: Locator;
  /**
   * The bar's idle (click-to-edit) formula area.
   */
  readonly barFormulaArea: Locator;
  /**
   * The bar's formula cell, which the capped bar editor spans.
   */
  readonly barFormulaCell: Locator;
  /**
   * The editor root while the bar hosts the edit.
   */
  readonly barEditor: Locator;
  /**
   * The one formula editor input, shared by the bar and the inline editor.
   */
  readonly editorInput: Locator;
  /**
   * The container of the inline (in-cell) editor, which carries the layer class of its cell.
   */
  readonly inlineEditorContainer: Locator;
  /**
   * The editor root while the cell hosts the edit.
   */
  readonly inlineEditor: Locator;
  readonly suggestions: Locator;
  readonly suggestionOptions: Locator;
  readonly fnHelp: Locator;
  /**
   * The element the `popups-host` variant docks the suggestions popup into.
   */
  readonly suggestionsHost: Locator;
  /**
   * The error popup a focused or hovered error cell opens.
   */
  readonly errorPopup: Locator;
  /**
   * The DropdownMenu plugin's menu (the `menus` variant).
   */
  readonly dropdownMenu: Locator;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd', variant: FormulaBuilderVariant = 'default') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.variant = variant;
    this.grid = page.getByTestId('grid');
    this.beforeGrid = page.getByTestId('before-grid');
    this.formulaBar = page.locator('.hfe-formula-bar').first();
    this.formulaBarHost = page.locator('.ht-formula-builder__formula-bar');
    this.layoutSlotTop = page.locator('.ht-slot-top');
    this.addressInput = page.getByRole('textbox', { name: 'Cell address', exact: true });
    this.barFormulaArea = page.getByRole('textbox', { name: 'Formula input', exact: true });
    this.barFormulaCell = page.locator('.hfe-formula-bar__cell--formula');
    this.barEditor = page.locator('.hfe-formula-bar__overlay .hfe-editor');
    this.editorInput = page.getByRole('combobox', { name: 'Formula editor', exact: true });
    this.inlineEditorContainer = page.locator('div:has(> .ht-formula-builder__inline-editor)');
    this.inlineEditor = page.locator('.ht-formula-builder__inline-editor > .hfe-editor');
    this.suggestions = page.getByRole('listbox', { name: 'Formula suggestions', exact: true });
    this.suggestionOptions = this.suggestions.getByRole('option');
    this.fnHelp = page.locator('.hfe-fn-help[role="dialog"]:not([hidden])');
    this.suggestionsHost = page.getByTestId('suggestions-host');
    this.errorPopup = page.locator('.hfe-error');
    this.dropdownMenu = page.locator('.htDropdownMenu');
  }

  /**
   * Navigates to the fixture and waits for the grid. `awaitFixtureBuilt()` waits for `window.hot`
   * or the failure the fixture captured in `htBuildError` (a failed `hyperformula-ui` import or a
   * constructor throw), and rethrows the failure with its cause.
   */
  async goto(): Promise<void> {
    await this.page.goto(
      `/tests/fixtures/demo/formula-builder.html?theme=${this.theme}&bundle=${this.bundle}&variant=${this.variant}`
    );
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * A single data cell in the master overlay, by visual row/column, via its stable test id.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Locator}
   */
  cell(row: number, col: number): Locator {
    return this.grid.locator('.ht_master').getByTestId(`cell-${row}-${col}`);
  }

  /**
   * The arrow a dropdown cell draws (the `dropdown` variant).
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Locator}
   */
  dropdownArrow(row: number, col: number): Locator {
    return this.cell(row, col).locator('.htAutocompleteArrow');
  }

  /**
   * The checkbox a checkbox cell draws (the `checkboxes` variant).
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Locator}
   */
  cellCheckbox(row: number, col: number): Locator {
    return this.cell(row, col).locator('input[type="checkbox"]');
  }

  /**
   * The "check all" checkbox CheckboxHeader draws in a column header (the `checkboxes` variant).
   *
   * @returns {Locator}
   */
  headerCheckbox(): Locator {
    return this.grid.locator('.ht_clone_top input.htCheckboxHeaderInput');
  }

  /**
   * A column header's label, which a press picks the column from.
   *
   * @param {string} label The header label.
   * @returns {Locator}
   */
  columnHeaderLabel(label: string): Locator {
    return this.grid.locator('.ht_clone_top span.colHeader').getByText(label, { exact: true });
  }

  /**
   * The row header cell RowSelection adds for a row, holding the row's checkbox.
   *
   * @param {number} row The visual row index.
   * @returns {Locator}
   */
  rowSelectionHeader(row: number): Locator {
    return this.grid.locator('.ht_clone_inline_start tbody tr').nth(row).locator('th.htRowSelectionCell');
  }

  /**
   * The row header cell that shows a row's number.
   *
   * @param {number} row The visual row index.
   * @returns {Locator}
   */
  rowNumberHeader(row: number): Locator {
    return this.grid.locator('.ht_clone_inline_start tbody tr').nth(row).locator('th:not(.htRowSelectionCell)');
  }

  /**
   * The rows RowSelection has selected (the `checkboxes` variant).
   *
   * @returns {Promise<number[]>}
   */
  async selectedRows(): Promise<number[]> {
    return this.page.evaluate(
      () => (window as unknown as FixtureWindow).hot.getPlugin('rowSelection')?.getSelectedRows?.() ?? []);
  }

  /**
   * A data cell as one overlay draws it (a frozen cell is drawn in a clone and in the master).
   *
   * @param {FormulaBuilderOverlay} overlay The overlay class.
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Locator}
   */
  frozenCell(overlay: FormulaBuilderOverlay, row: number, col: number): Locator {
    return this.grid.locator(`.${overlay}`).getByTestId(`cell-${row}-${col}`);
  }

  /**
   * The selection borders Walkontable draws for a reference highlight in one overlay (the
   * highlight renders as a custom selection carrying a generated `ht-formula-ref-fill-*` class).
   *
   * @param {FormulaBuilderOverlay} overlay The overlay class.
   * @returns {Locator}
   */
  refFillBorders(overlay: FormulaBuilderOverlay): Locator {
    return this.grid.locator(`.${overlay} [class*="wtBorder"][class*="ht-formula-ref-fill-"]`);
  }

  /**
   * A column header in the top clone, by its label text (`span.colHeader`), so a sort badge cannot
   * change what the locator finds (`tests/AGENTS.md`, "A header's accessible name can change").
   *
   * @param {string} label The header label.
   * @returns {Locator}
   */
  columnHeader(label: string): Locator {
    return this.grid.locator('.ht_clone_top thead th')
      .filter({ has: this.page.locator('span.colHeader').getByText(label, { exact: true }) });
  }

  /**
   * A row header in the inline-start clone, by its label text.
   *
   * @param {string} label The header label.
   * @returns {Locator}
   */
  rowHeader(label: string): Locator {
    return this.grid.locator('.ht_clone_inline_start tbody th')
      .filter({ has: this.page.locator('span.rowHeader').getByText(label, { exact: true }) });
  }

  /**
   * The grid's own polite live region, in its portal. The formula editor keeps a live region of its
   * own, so a bare `[role="status"]` locator would find both.
   *
   * @returns {Locator}
   */
  gridPoliteAnnouncer(): Locator {
    return this.page.locator('.ht-portal > [role="status"][aria-live="polite"]');
  }

  /**
   * Assert a cell shows the expected text (web-first, auto-retrying).
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @param {string} text The expected text.
   */
  async expectCell(row: number, col: number, text: string): Promise<void> {
    await expect(this.cell(row, col)).toHaveText(text);
  }

  /**
   * Click a cell to select it.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async selectCell(row: number, col: number): Promise<void> {
    await this.cell(row, col).click();
  }

  /**
   * Selects a cell through the API, so the keyboard flow that follows starts from a known state
   * without a pointer event, and waits for the browser focus to land on the cell.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async selectCellByApi(row: number, col: number): Promise<void> {
    await this.page.evaluate(([r, c]) => (window as unknown as FixtureWindow).hot.selectCell(r, c), [row, col]);
    await expect.poll(() => this.focusedCellTestId()).toBe(`cell-${row}-${col}`);
  }

  /**
   * The test id of the cell holding the browser focus, or `null` when no cell has it. A frozen
   * cell takes the focus in the clone that draws it, not in the master, so the read goes by the
   * active element instead of one overlay's locator.
   *
   * @returns {Promise<string | null>}
   */
  async focusedCellTestId(): Promise<string | null> {
    return this.page.evaluate(() => {
      let active = document.activeElement;

      // The `shadow` variant: the document reports the shadow host, so descend into its tree.
      while (active?.shadowRoot?.activeElement) {
        active = active.shadowRoot.activeElement;
      }

      return active?.tagName === 'TD' ? active.getAttribute('data-testid') : null;
    });
  }

  /**
   * The test id of the cell drawn at a viewport point, or `null` when no cell is there. A pointer
   * gesture aimed at coordinates asserts this first, so a coordinate that went stale (the grid
   * scrolled after it was read) fails as one, not as a wrong reference several steps later. The read
   * looks through what is painted over the cell, such as a selection border.
   *
   * @param {number} x The horizontal viewport coordinate.
   * @param {number} y The vertical viewport coordinate.
   * @returns {Promise<string | null>}
   */
  async cellTestIdAtPoint(x: number, y: number): Promise<string | null> {
    return this.page.evaluate(([pointX, pointY]) => {
      for (const element of document.elementsFromPoint(pointX, pointY)) {
        const cell = element.closest('td[data-testid]');

        if (cell) {
          return cell.getAttribute('data-testid');
        }
      }

      return null;
    }, [x, y]);
  }

  /**
   * Open the formula editor on a cell via double click.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   */
  async openEditor(row: number, col: number): Promise<void> {
    await this.cell(row, col).dblclick();
    await expect(this.editorInput).toBeVisible();
  }

  /**
   * Start a bar-hosted edit of the selected cell by clicking the bar's formula area, and wait for
   * the shared editor to take focus.
   */
  async openBarEditor(): Promise<void> {
    await this.barFormulaArea.click();
    await expect(this.editorInput).toBeFocused();
  }

  /**
   * Drags the pointer from one cell to another with the primary button held.
   *
   * @param {Locator} from The element the press starts on.
   * @param {Locator} to The element the press ends on.
   */
  async drag(from: Locator, to: Locator): Promise<void> {
    await from.hover();
    await this.page.mouse.down();
    await to.hover();
    await this.page.mouse.up();
  }

  /**
   * The color the grid paints the selected cell's border with: the background of a drawn edge of
   * the master's `current` border. `null` while no edge is drawn. It reads Walkontable's
   * `.wtBorder.current` elements, so a change to how the selection border is drawn changes this read.
   *
   * @returns {Promise<string | null>}
   */
  async selectionBorderColor(): Promise<string | null> {
    return this.page.evaluate(() => {
      const master = (window as unknown as FixtureWindow).hot.rootElement.querySelector('.ht_master');
      const edge = [...(master?.querySelectorAll<HTMLElement>('.wtBorder.current') ?? [])]
        .find(border => border.offsetWidth > 0 && border.offsetHeight > 0);

      return edge ? getComputedStyle(edge).backgroundColor : null;
    });
  }

  /**
   * The theme's accent color as the browser serializes it, resolved through a probe element inside
   * the grid's root, where the theme applies.
   *
   * @returns {Promise<string>}
   */
  async accentColor(): Promise<string> {
    return this.page.evaluate(() => {
      const probe = document.createElement('div');

      probe.style.color = 'var(--ht-accent-color, transparent)';
      (window as unknown as FixtureWindow).hot.rootElement.appendChild(probe);

      const color = getComputedStyle(probe).color;

      probe.remove();

      return color;
    });
  }

  /**
   * The last selection range, as `getSelectedLast()` returns it.
   *
   * @returns {Promise<SelectionTuple | null>}
   */
  async selectedLast(): Promise<SelectionTuple | null> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).hot.getSelectedLast() ?? null);
  }

  /**
   * Every selection layer, as `getSelected()` returns it.
   *
   * @returns {Promise<SelectionTuple[] | null>}
   */
  async selectedAll(): Promise<SelectionTuple[] | null> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).hot.getSelected() ?? null);
  }

  /**
   * The source value of a cell (the formula text of a formula cell). The row is a visual index:
   * `getSourceDataAtCell()` takes a physical one, so it is translated first (under a sort or a
   * trimmed row the two differ).
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<unknown>}
   */
  async sourceAt(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(([r, c]) => {
      const { hot } = window as unknown as FixtureWindow;

      return hot.getSourceDataAtCell(hot.toPhysicalRow(r) as number, c);
    }, [row, col]);
  }

  /**
   * The visual order of the physical rows or columns, as the index mapper holds it.
   *
   * @param {'row' | 'col'} axis The axis to read.
   * @returns {Promise<number[]>}
   */
  async indexSequence(axis: 'row' | 'col'): Promise<number[]> {
    return this.page.evaluate((which) => {
      const { hot } = window as unknown as FixtureWindow;

      return (which === 'row' ? hot.rowIndexMapper : hot.columnIndexMapper).getIndexesSequence();
    }, axis);
  }

  /**
   * The computed value of a cell.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<unknown>}
   */
  async dataAt(row: number, col: number): Promise<unknown> {
    return this.page.evaluate(
      ([r, c]) => (window as unknown as FixtureWindow).hot.getDataAtCell(r, c), [row, col]);
  }

  /**
   * Writes a cell value through the API.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @param {string | number} value The value to write.
   */
  async setDataAt(row: number, col: number, value: string | number): Promise<void> {
    await this.page.evaluate(
      ([r, c, v]) => (window as unknown as FixtureWindow).hot.setDataAtCell(r as number, c as number, v),
      [row, col, value] as const);
  }

  /**
   * Paints every rendered cell again and reads a cell's `aria-describedby` in the same task, right after
   * the paint and before any `MutationObserver` callback runs, so it shows what the paint itself left
   * on the cell.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<string | null>}
   */
  async repaintAndReadDescribedBy(row: number, col: number): Promise<string | null> {
    return this.page.evaluate(([r, c]) => {
      const { hot } = window as unknown as FixtureWindow;

      hot.markAllCellsChanged();
      hot.render();

      return hot.getCell(r, c)?.getAttribute('aria-describedby') ?? null;
    }, [row, col]);
  }

  /**
   * Whether the grid listens to the keyboard.
   *
   * @returns {Promise<boolean>}
   */
  async isListening(): Promise<boolean> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).hot.isListening());
  }

  /**
   * Whether Handsontable's active editor is open. A closed editor stays in the DOM, so the
   * editor's own state is the reliable read (`tests/AGENTS.md`, "Reading grid UI state").
   *
   * @returns {Promise<boolean>}
   */
  async editorOpened(): Promise<boolean> {
    return this.page.evaluate(
      () => (window as unknown as FixtureWindow).hot.getActiveEditor()?.isOpened?.() ?? false);
  }

  /**
   * Sorts a column through the ColumnSorting plugin's API.
   *
   * @param {number} column The visual column index.
   * @param {'asc' | 'desc'} sortOrder The sort order.
   */
  async sortBy(column: number, sortOrder: 'asc' | 'desc'): Promise<void> {
    await this.page.evaluate(
      ([c, order]) => (window as unknown as FixtureWindow).hot.getPlugin('columnSorting')
        ?.sort?.({ column: c, sortOrder: order }),
      [column, sortOrder] as const);
  }

  /**
   * Starts counting `beforeBeginEditing` calls, so a test can prove a press opened no editor of its own.
   */
  async countBeginEditing(): Promise<void> {
    await this.page.evaluate(() => {
      const fixtureWindow = window as unknown as FixtureWindow;

      fixtureWindow.beginEditingCount = 0;
      fixtureWindow.hot.addHook('beforeBeginEditing', () => {
        fixtureWindow.beginEditingCount = (fixtureWindow.beginEditingCount ?? 0) + 1;
      });
    });
  }

  /**
   * The `beforeBeginEditing` calls counted since `countBeginEditing()`.
   *
   * @returns {Promise<number>}
   */
  beginEditingCount(): Promise<number> {
    return this.page.evaluate(() => (window as unknown as FixtureWindow).beginEditingCount ?? 0);
  }

  /**
   * Opens the DropdownMenu plugin's menu through its API (the `menus` variant), at a point away from
   * the cells a test picks.
   */
  async openDropdownMenuByApi(): Promise<void> {
    await this.page.evaluate(
      () => (window as unknown as FixtureWindow).hot.getPlugin('dropdownMenu')?.open?.({ left: 400, top: 40 }));
    await expect(this.dropdownMenu).toBeVisible();
  }

  /**
   * The ColumnSorting plugin's sort config.
   *
   * @returns {Promise<unknown[]>}
   */
  async sortConfig(): Promise<unknown[]> {
    return this.page.evaluate(
      () => (window as unknown as FixtureWindow).hot.getPlugin('columnSorting')?.getSortConfig?.() ?? []);
  }

  /**
   * Updates the `formulaBuilder` setting with a NEW object carrying the same `builder` module the
   * fixture built the grid with, the way a framework wrapper re-sends its props.
   *
   * @param {boolean} showFormulaBar The `showFormulaBar` value to send.
   */
  async updateFormulaBuilderSettings(showFormulaBar: boolean): Promise<void> {
    await this.page.evaluate((show) => {
      const fixture = window as unknown as FixtureWindow;

      fixture.hot.updateSettings({
        formulaBuilder: { builder: fixture.FormulaBuilderModule, showFormulaBar: show },
      });
    }, showFormulaBar);
  }

  /**
   * Sends grid settings through `hot.updateSettings()`.
   *
   * @param {object} settings The settings to send.
   */
  async updateGridSettings(settings: Record<string, unknown>): Promise<void> {
    await this.page.evaluate((next) => {
      (window as unknown as FixtureWindow).hot.updateSettings(next);
    }, settings);
  }

  /**
   * The computed `color-scheme` of the grid's root element, which every cell inherits.
   *
   * @returns {Promise<string>}
   */
  async rootColorScheme(): Promise<string> {
    return this.page.evaluate(
      () => getComputedStyle((window as unknown as FixtureWindow).hot.rootElement).colorScheme);
  }

  /**
   * The `ht-theme-*` classes on the grid's root element. Core keeps the theme class on the root
   * wrapper; one on the root element makes the cells match that theme's own token block.
   *
   * @returns {Promise<string[]>}
   */
  async rootElementThemeClasses(): Promise<string[]> {
    return this.page.evaluate(() => Array.from((window as unknown as FixtureWindow).hot.rootElement.classList)
      .filter(name => name.startsWith('ht-theme-')));
  }

  /**
   * The theme tokens a cell resolves that differ from the ones on the grid's root wrapper, which
   * carries the current theme class. An empty list means the cell is drawn in the current theme.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<string[]>}
   */
  async cellTokensOffTheme(row: number, col: number): Promise<string[]> {
    return this.page.evaluate(([r, c]) => {
      const hot = (window as unknown as FixtureWindow).hot;
      const cell = hot.rootElement.querySelector(`.ht_master [data-testid="cell-${r}-${c}"]`);
      const tokens = ['--ht-font-size', '--ht-line-height', '--ht-cell-horizontal-padding',
        '--ht-cell-vertical-padding', '--ht-foreground-color', '--ht-background-color', '--ht-border-color',
        '--ht-cell-selection-border-color', '--ht-row-header-odd-background-color'];
      const cellStyle = getComputedStyle(cell as Element);
      const wrapperStyle = getComputedStyle(hot.rootWrapperElement);

      return tokens.filter(name => cellStyle.getPropertyValue(name) !== wrapperStyle.getPropertyValue(name));
    }, [row, col]);
  }

  /**
   * Switches the grid to a theme other than the one it runs on, through `hot.useTheme()`, after
   * the target theme's stylesheet has loaded. The target is picked in the page from the grid's
   * current theme, so every leg switches to a different one.
   *
   * @returns {Promise<string>} The class name of the theme switched to.
   */
  async switchToAnotherTheme(): Promise<string> {
    return this.page.evaluate(async() => {
      const hot = (window as unknown as FixtureWindow).hot;
      const current = hot.getCurrentThemeName();
      const target = ['ht-theme-main', 'ht-theme-horizon', 'ht-theme-classic'].find(name => name !== current)!;
      const link = document.createElement('link');

      link.rel = 'stylesheet';
      link.href = `/handsontable/styles/${target}.min.css`;
      await new Promise<void>((resolve, reject) => {
        link.onload = () => resolve();
        link.onerror = () => reject(new Error(`The stylesheet of ${target} did not load`));
        document.head.appendChild(link);
      });
      hot.useTheme(target);

      return target;
    });
  }

  /**
   * Whether the open inline editor is what a press at its own centre would hit, read in one
   * evaluation (a frozen pane drawn above it would take the press instead).
   *
   * @returns {Promise<boolean>}
   */
  async inlineEditorIsTopmost(): Promise<boolean> {
    return this.page.evaluate(() => {
      const editor = document.querySelector('.ht-formula-builder__inline-editor');
      const container = editor?.parentElement;

      if (!editor || !container) {
        return false;
      }

      const box = container.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + (box.width / 2), box.top + (box.height / 2));

      return hit !== null && editor.contains(hit);
    });
  }

  /**
   * The horizontal edges of the inline editor root and the visible suggestions popup, read in one
   * evaluation so both describe the same frame.
   *
   * @returns {Promise<PopupAlignment | null>}
   */
  async popupAlignment(): Promise<PopupAlignment | null> {
    return this.page.evaluate(() => {
      const editor = document.querySelector('.ht-formula-builder__inline-editor > .hfe-editor');
      const popup = document.querySelector('[role="listbox"]')?.closest('.hfe-popup');

      if (!editor || !popup) {
        return null;
      }

      const editorBox = editor.getBoundingClientRect();
      const popupBox = popup.getBoundingClientRect();

      return {
        editorLeft: editorBox.left,
        editorRight: editorBox.right,
        popupLeft: popupBox.left,
        popupRight: popupBox.right,
      };
    });
  }

  /**
   * The name and the description Chromium's own accessibility tree gives a cell, which is what a screen
   * reader on Chromium reads from it. Chromium only: it reads the tree over CDP.
   *
   * @param {number} row The visual row index.
   * @param {number} col The visual column index.
   * @returns {Promise<{ name: string, description: string }>}
   */
  async chromiumAccessibility(row: number, col: number): Promise<{ name: string; description: string }> {
    const { name, description } = await chromiumAccessibility(this.page, `[data-testid="cell-${row}-${col}"]`);

    return { name: name.trim(), description: description.trim() };
  }
}
