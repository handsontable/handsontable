import { type Locator, expect } from '@playwright/test';
import { awaitBundle, awaitFixtureBuilt } from '../bundle';
import { MenuPage } from './MenuPage';
import { PendingChangesPage, type PendingCell } from './PendingChangesPage';

/**
 * The query params of the PendingChanges structure fixture. Each one maps to an allowlisted value in the
 * fixture's head script.
 */
export interface PendingChangesStructureOptions {
  removed?: 'strike' | 'hide';
  rows?: 'auto' | 'exact';
  headers?: boolean;
  nested?: boolean;
}

/**
 * The rows and columns a session inserted and marked, and the values typed into the inserted ones, as
 * `getChanges()` reports them.
 */
export interface PendingStructure {
  cells: PendingCell[];
  insertedCells: PendingCell[];
  insertedRows: number[];
  removedRows: number[];
  insertedColumns: number[];
  removedColumns: number[];
}

/**
 * A box in viewport coordinates, rounded to a tenth of a pixel.
 */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where the strike line of a marked cell is drawn, beside the cell and the line box of its text.
 */
export interface StrikeGeometry {
  cell: Box;
  text: Box;
  strike: Box;
}

/**
 * Page Object for the PendingChanges structure fixture: array rows `[name, qty]` (Alpha 3, Bravo 1,
 * Charlie 2) with no `columns` option, row and column headers, the context menu, the column menu,
 * ColumnSorting, Filters, UndoRedo and the resize handles, a session open from init. `cell()`,
 * `typeIntoCell()`, `commit()`, `discard()`, the undo and redo shortcuts and `recordWarnings()` come from
 * {@link PendingChangesPage}.
 */
export class PendingChangesStructurePage extends PendingChangesPage {
  /**
   * Navigate to the fixture with the given options and wait for the grid to render.
   */
  async gotoStructure(options: PendingChangesStructureOptions = {}): Promise<void> {
    const params = new URLSearchParams({
      theme: this.theme,
      bundle: this.bundle,
      removed: options.removed ?? 'strike',
      rows: options.rows ?? 'auto',
      headers: options.headers === false ? '0' : '1',
      nested: options.nested ? '1' : '0',
    });

    await this.page.goto(`/tests/fixtures/demo/pending-changes-structure.html?${params}`);
    await awaitBundle(this.page);
    await awaitFixtureBuilt(this.page);
    await expect(this.cell(0, 0)).toBeVisible();
  }

  /**
   * Opens the context menu on a cell with a real right click, picks an item by its visible label, and
   * waits for the menu to close.
   */
  async contextMenuOnCell(row: number, col: number, label: string): Promise<void> {
    const menu = new MenuPage(this.page, 'context');

    await this.cell(row, col).click({ button: 'right' });
    await menu.expectOpen();
    await menu.clickItem(label);
    await menu.expectClosed();
  }

  /**
   * The header of a visual row. Row headers are drawn in the inline-start overlay and the master table, so
   * the locator is scoped to the overlay the user sees.
   */
  rowHeader(row: number): Locator {
    return this.page.locator('.ht_clone_inline_start').getByTestId(`row-header-${row}`);
  }

  /**
   * The lowest header of a visual column, in the top overlay, the one the user sees.
   */
  colHeader(col: number): Locator {
    return this.page.locator('.ht_clone_top').getByTestId(`col-header-${col}`);
  }

  /**
   * The line drawn through a marked cell.
   */
  strike(row: number, col: number): Locator {
    return this.cell(row, col).locator('.htPendingStrike');
  }

  /**
   * The bar of an inserted row or column, inside a cell or a header.
   */
  markerIn(host: Locator): Locator {
    return host.locator('.htPendingMarker');
  }

  /**
   * The button that opens the column menu, in a column's header.
   */
  columnMenuButton(col: number): Locator {
    return this.colHeader(col).locator('button.changeType');
  }

  /**
   * The polite live region `commit()` and `discard()` announce through.
   */
  politeAnnouncer(): Locator {
    return this.page.locator('[role="status"][aria-live="polite"]');
  }

  /**
   * Everything pending, as `getChanges()` reports it, with the fields a spec compares.
   */
  async changes(): Promise<PendingStructure> {
    return this.page.evaluate(() => {
      const changes = (window as any).hot.getPlugin('pendingChanges').getChanges();
      const pick = ({ physicalRow, prop, oldValue, newValue }: PendingCell) => ({
        physicalRow, prop, oldValue, newValue,
      });

      return {
        cells: changes.cells.map(pick),
        insertedCells: changes.insertedCells.map(pick),
        insertedRows: changes.insertedRows,
        removedRows: changes.removedRows,
        insertedColumns: changes.insertedColumns,
        removedColumns: changes.removedColumns,
      };
    });
  }

  /**
   * A copy of the application's own data array.
   */
  async appRows(): Promise<unknown[][]> {
    return this.page.evaluate(() => (window as any).appData.map((row: unknown[]) => row.slice()));
  }

  /**
   * The values of the first column in visual order, as the grid reads them (pending values included).
   */
  async names(): Promise<unknown[]> {
    return this.page.evaluate(() => (window as any).hot.getDataAtCol(0));
  }

  /**
   * The sources of the `afterRemoveRow` calls since the grid was built.
   */
  async removeRowSources(): Promise<string[]> {
    return this.page.evaluate(() => [...(window as any).removeRowCalls]);
  }

  /**
   * The sources of the `afterRemoveCol` calls since the grid was built.
   */
  async removeColSources(): Promise<string[]> {
    return this.page.evaluate(() => [...(window as any).removeColCalls]);
  }

  /**
   * The sort and filter passes since the grid was built, in order (`'sort'`, `'filter'`).
   */
  async viewPasses(): Promise<string[]> {
    return this.page.evaluate(() => [...(window as any).viewPasses]);
  }

  /**
   * Sorts by a column with a real click on its header label; each click moves the column to its next order.
   * Waits until the header shows the expected order.
   */
  async clickSortLabel(col: number, expectedOrder: 'ascending' | 'descending'): Promise<void> {
    const label = this.colHeader(col).locator('span.colHeader');

    await label.click();
    await expect(label).toHaveClass(new RegExp(`\\b${expectedOrder}\\b`));
  }

  /**
   * Keeps the rows whose `qty` (column 1) is greater than the value, through the Filters API.
   */
  async filterQtyGreaterThan(value: number): Promise<void> {
    await this.page.evaluate((v) => {
      const filters = (window as any).hot.getPlugin('filters');

      filters.addCondition(1, 'gt', [v]);
      filters.filter();
    }, value);
  }

  /**
   * Runs the applied filter conditions again, through the Filters API.
   */
  async filterAgain(): Promise<void> {
    await this.page.evaluate(() => (window as any).hot.getPlugin('filters').filter());
  }

  /**
   * Whether a cell's meta is read-only, read through the grid.
   */
  async isReadOnly(row: number, col: number): Promise<boolean> {
    return this.page.evaluate(([r, c]) => (window as any).hot.getCellMeta(r, c).readOnly === true, [row, col] as const);
  }

  /**
   * The box of an element in viewport coordinates.
   */
  async box(element: Locator): Promise<Box> {
    return element.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const round = (value: number) => Math.round(value * 10) / 10;

      return { x: round(rect.x), y: round(rect.y), width: round(rect.width), height: round(rect.height) };
    });
  }

  /**
   * Where the strike line of a marked cell is, beside the cell and the line box of the cell's text.
   */
  async strikeGeometry(row: number, col: number): Promise<StrikeGeometry> {
    return this.cell(row, col).evaluate((td) => {
      const round = (value: number) => Math.round(value * 10) / 10;
      const toBox = (rect: DOMRect) => ({
        x: round(rect.x), y: round(rect.y), width: round(rect.width), height: round(rect.height),
      });
      const walker = td.ownerDocument.createTreeWalker(td, NodeFilter.SHOW_TEXT);
      const range = td.ownerDocument.createRange();

      range.selectNodeContents(walker.nextNode()!);

      return {
        cell: toBox(td.getBoundingClientRect()),
        text: toBox(range.getBoundingClientRect()),
        strike: toBox(td.querySelector('.htPendingStrike')!.getBoundingClientRect()),
      };
    });
  }

  /**
   * The `text-decoration-line` the text of a cell or a header is drawn with: the one of the element that
   * holds the text node, or `line-through` when an ancestor up to the host propagates it. A decoration does
   * not reach an inline-block or an absolutely positioned descendant, so the host's own computed value says
   * nothing about its text.
   */
  async textDecorationOfText(host: Locator): Promise<string> {
    return host.evaluate((root) => {
      const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let textNode = walker.nextNode();

      while (textNode && textNode.textContent!.trim() === '') {
        textNode = walker.nextNode();
      }

      let element = textNode?.parentElement ?? null;

      while (element) {
        const style = getComputedStyle(element);

        if (style.textDecorationLine !== 'none') {
          return style.textDecorationLine;
        }

        // The decoration of an ancestor stops here.
        if (element === root || style.position === 'absolute' || style.position === 'fixed'
          || style.display === 'inline-block' || style.float !== 'none') {
          return 'none';
        }

        element = element.parentElement;
      }

      return 'none';
    });
  }

  /**
   * The color a cell's text is drawn in, and the theme's color for a row or column marked for removal, both
   * normalized by the browser to an `rgb()` string.
   */
  async removedColors(row: number, col: number): Promise<{ color: string; removedVariable: string }> {
    return this.cell(row, col).evaluate((td) => {
      const probe = td.ownerDocument.createElement('span');

      probe.style.color = 'var(--ht-pending-removed-foreground-color)';
      td.appendChild(probe);

      const removedVariable = getComputedStyle(probe).color;

      probe.remove();

      return { color: getComputedStyle(td).color, removedVariable };
    });
  }

  /**
   * Drags the resize handle of a column header by `deltaX` pixels with the real pointer: hovers the header's
   * inline-end edge, so the handle appears, presses on it, moves and releases.
   */
  async dragColumnResizeHandle(col: number, deltaX: number): Promise<void> {
    const box = await this.box(this.colHeader(col));
    const handle = this.page.locator('.manualColumnResizer');

    await this.page.mouse.move(box.x + box.width - 3, box.y + (box.height / 2));
    await expect(handle).toBeVisible();

    const handleBox = await this.box(handle);
    const startX = handleBox.x + (handleBox.width / 2);
    const startY = handleBox.y + (handleBox.height / 2);

    await this.page.mouse.move(startX, startY);
    await this.page.mouse.down();
    await this.page.mouse.move(startX + deltaX, startY, { steps: 4 });
    await this.page.mouse.up();
  }

  /**
   * Drags the resize handle of a row header by `deltaY` pixels with the real pointer.
   */
  async dragRowResizeHandle(row: number, deltaY: number): Promise<void> {
    const box = await this.box(this.rowHeader(row));
    const handle = this.page.locator('.manualRowResizer');

    await this.page.mouse.move(box.x + (box.width / 2), box.y + box.height - 3);
    await expect(handle).toBeVisible();

    const handleBox = await this.box(handle);
    const startX = handleBox.x + (handleBox.width / 2);
    const startY = handleBox.y + (handleBox.height / 2);

    await this.page.mouse.move(startX, startY);
    await this.page.mouse.down();
    await this.page.mouse.move(startX, startY + deltaY, { steps: 4 });
    await this.page.mouse.up();
  }

  /**
   * Makes the application refuse the removal a `commit()` makes of the row whose first column holds `name`,
   * from `beforeRemoveRow`: the commit then leaves that row in the data, still marked for removal.
   */
  async vetoCommitRemovalOf(name: string): Promise<void> {
    await this.page.evaluate((kept) => {
      const hot = (window as any).hot;

      hot.addHook('beforeRemoveRow', (index: number, amount: number, physicalRows: number[], source: string) => (
        source === 'pendingChanges.commit' && physicalRows.some(row => hot.getSourceDataAtCell(row, 0) === kept)
          ? false
          : undefined
      ));
    }, name);
  }
}
