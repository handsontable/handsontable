import { test, expect, THEMES_TAG } from '../fixtures/test';
import { MenuPage } from '../fixtures/pages/MenuPage';
import { PendingChangesStructurePage } from '../fixtures/pages/PendingChangesStructurePage';

/**
 * PendingChanges: a row or column the user removes from the context menu stays in the data, struck
 * through or hidden, until `commit()`; one the user inserts is new until `commit()`, stays where it was put
 * under a sort or a filter, and goes on `discard()`. The unit suite covers the API; this spec proves it
 * through the real menu, real keys, the accessibility tree and the drawn geometry on a built bundle. The
 * colors, paddings and row heights come from the theme, so the spec runs on every theme leg.
 */
test.describe('pending changes: rows and columns', { tag: THEMES_TAG }, () => {
  let grid: PendingChangesStructurePage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new PendingChangesStructurePage(page, theme, bundle);
  });

  test.describe('an inserted row', () => {
    test('"Insert row below" and a typed value are pending; commit() gives the app data the row', async() => {
      await grid.gotoStructure();
      await grid.contextMenuOnCell(0, 0, 'Insert row below');
      await grid.typeIntoCell(1, 0, 'Delta');

      await expect(grid.cell(1, 0)).toHaveText('Delta');
      // The row is in the data from the insert on (it is inserted through `alter()`), and its typed value is not.
      expect(await grid.appRows()).toEqual([['Alpha', 3], [null, null], ['Bravo', 1], ['Charlie', 2]]);
      // The typed value belongs to the inserted row: it is no changed cell of its own.
      expect(await grid.changes()).toEqual({
        cells: [],
        insertedCells: [{ physicalRow: 1, prop: 0, oldValue: null, newValue: 'Delta' }],
        insertedRows: [1],
        removedRows: [],
        insertedColumns: [],
        removedColumns: [],
      });

      expect(await grid.commit()).toBe(true);

      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Delta', null], ['Bravo', 1], ['Charlie', 2]]);
      expect(await grid.changes()).toMatchObject({ insertedCells: [], insertedRows: [] });
      await expect(grid.cell(1, 0)).toHaveText('Delta');
      await expect(grid.cell(1, 0)).not.toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.markerIn(grid.rowHeader(1))).toHaveCount(0);
      // The inserted row is the one change; its value is part of it.
      await expect(grid.politeAnnouncer()).toHaveText('1 change saved');
    });

    test('every cell and the header are drawn and described as a new row', async() => {
      await grid.gotoStructure();
      await grid.contextMenuOnCell(0, 0, 'Insert row below');

      for (const col of [0, 1]) {
        await expect(grid.cell(1, col)).toHaveClass(/\bhtPendingRow\b/);
        await expect(grid.cell(1, col)).toHaveAccessibleDescription(/\bnew row$/);
        // The header carries the bar, so no cell does.
        await expect(grid.markerIn(grid.cell(1, col))).toHaveCount(0);
      }

      await expect(grid.rowHeader(1)).toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.markerIn(grid.rowHeader(1))).toHaveCount(1);
      await expect(grid.markerIn(grid.rowHeader(1))).toHaveAttribute('aria-hidden', 'true');
      // The rows around it stay plain.
      await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.cell(2, 0)).not.toHaveAccessibleDescription(/new row/);
      await expect(grid.rowHeader(2)).not.toHaveClass(/\bhtPendingRow\b/);
    });

    test('discard() removes the inserted row and announces it', async() => {
      await grid.gotoStructure();
      await grid.contextMenuOnCell(0, 0, 'Insert row below');
      await grid.typeIntoCell(1, 0, 'Delta');
      await expect(grid.cell(1, 0)).toHaveText('Delta');

      expect(await grid.discard()).toBe(true);

      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);
      await expect(grid.cell(1, 0)).toHaveText('Bravo');
      await expect(grid.cell(1, 0)).not.toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.cell(3, 0)).toHaveCount(0);
      await expect(grid.markerIn(grid.rowHeader(1))).toHaveCount(0);
      expect(await grid.changes()).toMatchObject({ insertedCells: [], insertedRows: [] });
      await expect(grid.politeAnnouncer()).toHaveText('Changes discarded');
    });

    test('with no row headers the bar goes on the first cell of the row', async() => {
      await grid.gotoStructure({ headers: false });
      await grid.contextMenuOnCell(0, 0, 'Insert row below');

      await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.markerIn(grid.cell(1, 0))).toHaveCount(1);
      await expect(grid.markerIn(grid.cell(1, 1))).toHaveCount(0);
    });
  });

  test.describe('a row marked for removal', () => {
    test('"Remove row" strikes the row, keeps it in the data and makes it read-only', async({ page }) => {
      await grid.gotoStructure({ removed: 'strike' });
      await grid.contextMenuOnCell(1, 0, 'Remove row');

      for (const col of [0, 1]) {
        await expect(grid.cell(1, col)).toBeVisible();
        await expect(grid.cell(1, col)).toHaveClass(/\bhtPendingRemoved\b/);
        await expect(grid.strike(1, col)).toHaveCount(1);
        await expect(grid.strike(1, col)).toHaveAttribute('aria-hidden', 'true');
        await expect(grid.cell(1, col)).toHaveAttribute('aria-readonly', 'true');
        await expect(grid.cell(1, col)).toHaveAccessibleDescription(/\bmarked for removal, read only$/);
        expect(await grid.isReadOnly(1, col)).toBe(true);
      }

      await expect(grid.cell(1, 0)).toHaveText('Bravo');
      await expect(grid.cell(1, 0)).toHaveAccessibleName('Bravo');
      await expect(grid.rowHeader(1)).toHaveClass(/\bhtPendingRemoved\b/);
      // The rows around it stay plain and editable.
      await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingRemoved\b/);
      await expect(grid.cell(0, 0)).not.toHaveAccessibleDescription(/marked for removal/);
      expect(await grid.isReadOnly(0, 0)).toBe(false);
      // No removal happened: the record is in the data, and no `afterRemoveRow` fired.
      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);
      expect(await grid.removeRowSources()).toEqual([]);
      expect(await grid.changes()).toMatchObject({ cells: [], insertedRows: [], removedRows: [1] });

      // Real keys on a marked cell open no editor and change nothing.
      await grid.cell(1, 1).click();
      await page.keyboard.type('9');
      expect(await grid.isEditorOpened()).toBe(false);
      await page.keyboard.press('Enter');

      await expect(grid.cell(1, 1)).toHaveText('1');
      expect(await grid.changes()).toMatchObject({ cells: [], removedRows: [1] });
    });

    test('the strike line runs through the text and spans the cell', async() => {
      await grid.gotoStructure({ removed: 'strike' });
      await grid.contextMenuOnCell(1, 0, 'Remove row');
      await expect(grid.strike(1, 0)).toHaveCount(1);
      await expect(grid.cell(1, 0)).toHaveCSS('text-decoration-line', 'line-through');
      expect(await grid.textDecorationOfText(grid.cell(1, 0))).toBe('line-through');

      const { cell, text, strike } = await grid.strikeGeometry(1, 0);

      // The line is level with the middle of the text, and reaches both inline edges of the cell, so the
      // lines of a row's cells join into one.
      expect(Math.abs(strike.y - (text.y + (text.height / 2)))).toBeLessThanOrEqual(1.5);
      expect(Math.abs(strike.x - cell.x)).toBeLessThanOrEqual(1);
      expect(Math.abs((strike.x + strike.width) - (cell.x + cell.width))).toBeLessThanOrEqual(1);
    });

    // In a row with an exact height the engine moves the cell's nodes into the absolutely positioned
    // `.htCellClip` wrapper, which a decoration set on the cell does not reach and which is inset by the cell
    // padding. The stylesheet strikes the wrapper's text, stretches the wrapper to the cell's inline edges
    // and puts the line on the middle of the text line.
    test('in an exact-height row (rowHeights: 40) the strike line runs through the text ' +
      'and spans the cell', async() => {
      await grid.gotoStructure({ removed: 'strike', rows: 'exact' });
      await grid.contextMenuOnCell(1, 0, 'Remove row');
      await expect(grid.strike(1, 0)).toHaveCount(1);
      expect(await grid.textDecorationOfText(grid.cell(1, 0))).toBe('line-through');

      const { cell, text, strike } = await grid.strikeGeometry(1, 0);

      expect(Math.abs(strike.y - (text.y + (text.height / 2)))).toBeLessThanOrEqual(1.5);
      expect(Math.abs(strike.x - cell.x)).toBeLessThanOrEqual(1);
      expect(Math.abs((strike.x + strike.width) - (cell.x + cell.width))).toBeLessThanOrEqual(1);
    });

    test('in an exact-height row (rowHeights: 40) the strike line is drawn inside the cell', async() => {
      await grid.gotoStructure({ removed: 'strike', rows: 'exact' });
      await grid.contextMenuOnCell(1, 0, 'Remove row');
      await expect(grid.strike(1, 0)).toHaveCount(1);
      await expect(grid.strike(1, 0)).toHaveCSS('border-block-start-width', '1px');

      const { cell, strike } = await grid.strikeGeometry(1, 0);

      // The line is laid out inside the cell's box on both axes, so the clip wrapper does not cut it.
      expect(strike.width).toBeGreaterThan(cell.width / 2);
      expect(strike.x).toBeGreaterThanOrEqual(cell.x);
      expect(strike.x + strike.width).toBeLessThanOrEqual(cell.x + cell.width);
      expect(strike.y).toBeGreaterThan(cell.y);
      expect(strike.y).toBeLessThan(cell.y + cell.height);
    });

    // The number is drawn by `span.rowHeader`, an inline-block, which a decoration set on the `th` does not
    // reach: the stylesheet sets it on the span too.
    test('the row header of a marked row is struck through', async() => {
      await grid.gotoStructure({ removed: 'strike' });
      await grid.contextMenuOnCell(1, 0, 'Remove row');
      await expect(grid.rowHeader(1)).toHaveClass(/\bhtPendingRemoved\b/);

      expect(await grid.textDecorationOfText(grid.rowHeader(1))).toBe('line-through');
    });

    // A marked cell is read-only, and `.handsontable .htDimmed` sets the read-only color with `!important`.
    // The removed color must still win: on horizon the read-only color is the plain foreground.
    test('the text of a marked cell is drawn in the removed color of the theme', async() => {
      await grid.gotoStructure({ removed: 'strike' });
      await grid.contextMenuOnCell(1, 0, 'Remove row');
      await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingRemoved\b/);

      const { color, removedVariable } = await grid.removedColors(1, 0);

      expect(color).toBe(removedVariable);
      // A second value for the token, so equal defaults cannot pass for the token being read.
      // On the element that carries the theme class nearest to the cell: the theme declares the token there, so
      // an override further out would lose to it.
      await grid.cell(1, 0).evaluate((td) => {
        td.closest<HTMLElement>('[class*="ht-theme-"]')!
          .style.setProperty('--ht-pending-removed-foreground-color', 'rgb(1, 2, 3)');
      });
      await expect(grid.cell(1, 0)).toHaveCSS('color', 'rgb(1, 2, 3)');
    });

    test('commit() removes the marked row from the data and announces it', async() => {
      await grid.gotoStructure({ removed: 'strike' });
      await grid.contextMenuOnCell(1, 0, 'Remove row');
      await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingRemoved\b/);

      expect(await grid.commit()).toBe(true);

      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Charlie', 2]]);
      expect(await grid.removeRowSources()).toEqual(['pendingChanges.commit']);
      await expect(grid.cell(1, 0)).toHaveText('Charlie');
      await expect(grid.cell(1, 0)).not.toHaveClass(/\bhtPendingRemoved\b/);
      await expect(grid.cell(1, 0)).not.toHaveAttribute('aria-readonly', 'true');
      await expect(grid.strike(1, 0)).toHaveCount(0);
      await expect(grid.cell(2, 0)).toHaveCount(0);
      expect(await grid.changes()).toMatchObject({ removedRows: [] });
      await expect(grid.politeAnnouncer()).toHaveText('1 change saved');
    });

    test('discard() brings the marked row back, editable again', async() => {
      await grid.gotoStructure({ removed: 'strike' });
      await grid.contextMenuOnCell(1, 0, 'Remove row');
      await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingRemoved\b/);

      expect(await grid.discard()).toBe(true);

      await expect(grid.cell(1, 0)).toHaveText('Bravo');
      await expect(grid.cell(1, 0)).not.toHaveClass(/\bhtPendingRemoved\b/);
      await expect(grid.strike(1, 0)).toHaveCount(0);
      await expect(grid.cell(1, 0)).not.toHaveAttribute('aria-readonly', 'true');
      await expect(grid.cell(1, 0)).not.toHaveAccessibleDescription(/marked for removal/);
      await expect(grid.rowHeader(1)).not.toHaveClass(/\bhtPendingRemoved\b/);
      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);
      expect(await grid.removeRowSources()).toEqual([]);
      expect(await grid.changes()).toMatchObject({ removedRows: [] });
      await expect(grid.politeAnnouncer()).toHaveText('Changes discarded');

      // The row takes an edit again.
      await grid.typeIntoCell(1, 1, '7');
      await expect(grid.cell(1, 1)).toHaveText('7');
      expect((await grid.changes()).cells).toEqual([{ physicalRow: 1, prop: 1, oldValue: 1, newValue: '7' }]);
    });

    test('removed: hide takes the row off the screen; commit() removes it from the data', async() => {
      await grid.gotoStructure({ removed: 'hide' });
      await grid.contextMenuOnCell(1, 0, 'Remove row');

      // Hidden, not removed: the row keeps its visual index, so its neighbor is still row 2.
      await expect(grid.cell(1, 0)).toHaveCount(0);
      await expect(grid.page.getByText('Bravo', { exact: true })).toHaveCount(0);
      await expect(grid.rowHeader(1)).toHaveCount(0);
      await expect(grid.cell(2, 0)).toHaveText('Charlie');
      await expect(grid.page.locator('.htPendingRemoved')).toHaveCount(0);
      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);
      expect(await grid.changes()).toMatchObject({ removedRows: [1] });

      expect(await grid.commit()).toBe(true);

      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Charlie', 2]]);
      expect(await grid.removeRowSources()).toEqual(['pendingChanges.commit']);
      await expect(grid.cell(1, 0)).toHaveText('Charlie');
      await expect(grid.politeAnnouncer()).toHaveText('1 change saved');
    });

    test('removed: hide: discard() shows the row again', async() => {
      await grid.gotoStructure({ removed: 'hide' });
      await grid.contextMenuOnCell(1, 0, 'Remove row');
      await expect(grid.cell(1, 0)).toHaveCount(0);

      expect(await grid.discard()).toBe(true);

      await expect(grid.cell(1, 0)).toHaveText('Bravo');
      await expect(grid.rowHeader(1)).toBeVisible();
      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);
      expect(await grid.changes()).toMatchObject({ removedRows: [] });
    });

    test('Ctrl+Z takes the mark off', async({ page }) => {
      await grid.gotoStructure({ removed: 'strike' });
      await grid.contextMenuOnCell(1, 0, 'Remove row');
      await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingRemoved\b/);

      await grid.cell(0, 0).click();
      await page.keyboard.press('ControlOrMeta+z');

      await expect(grid.cell(1, 0)).not.toHaveClass(/\bhtPendingRemoved\b/);
      await expect(grid.cell(1, 0)).not.toHaveAttribute('aria-readonly', 'true');
      expect(await grid.changes()).toMatchObject({ insertedRows: [], removedRows: [] });
    });

    test('"Restore row", reached with the keyboard, takes the mark off and keeps the row on commit', async({ page }) => {
      await grid.gotoStructure({ removed: 'strike' });
      await grid.contextMenuOnCell(1, 0, 'Remove row');
      await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingRemoved\b/);

      const menu = new MenuPage(page, 'context');

      // A row that is not marked offers no "Restore row".
      await grid.cell(0, 0).click();
      await page.keyboard.press('Shift+F10');
      await menu.expectOpen();
      expect(await menu.itemLabels()).not.toContain('Restore row');
      await page.keyboard.press('Escape');
      await menu.expectClosed();

      // On the marked row it is a menu item the menu's own keys reach.
      await grid.cell(1, 1).click();
      await page.keyboard.press('Shift+F10');
      await menu.expectOpen();
      await expect(page.getByRole('menuitem', { name: 'Restore row', exact: true })).toHaveCount(1);
      await expect(page.getByRole('menuitem', { name: 'Restore column', exact: true })).toHaveCount(0);

      // Arrow down to the item, the way a keyboard user gets there, then run it.
      for (let step = 0; step < 30 && await menu.highlightedItem() !== 'Restore row'; step += 1) {
        await page.keyboard.press('ArrowDown');
      }

      expect(await menu.highlightedItem()).toBe('Restore row');
      await page.keyboard.press('Enter');
      await menu.expectClosed();

      for (const col of [0, 1]) {
        await expect(grid.cell(1, col)).not.toHaveClass(/\bhtPendingRemoved\b/);
        await expect(grid.strike(1, col)).toHaveCount(0);
        await expect(grid.cell(1, col)).not.toHaveAttribute('aria-readonly', 'true');
        await expect(grid.cell(1, col)).not.toHaveAccessibleDescription(/marked for removal/);
        expect(await grid.isReadOnly(1, col)).toBe(false);
      }

      expect(await grid.changes()).toMatchObject({ removedRows: [] });
      expect(await grid.commit()).toBe(false);
      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);
    });

    test('"Restore column", reached with the keyboard, takes the mark off and keeps the column on commit', async({ page }) => {
      await grid.gotoStructure({ removed: 'strike' });
      await grid.contextMenuOnCell(0, 1, 'Remove column');
      await expect(grid.cell(0, 1)).toHaveClass(/\bhtPendingRemoved\b/);

      const menu = new MenuPage(page, 'context');

      // A column that is not marked offers no "Restore column".
      await grid.cell(0, 0).click();
      await page.keyboard.press('Shift+F10');
      await menu.expectOpen();
      expect(await menu.itemLabels()).not.toContain('Restore column');
      await page.keyboard.press('Escape');
      await menu.expectClosed();

      // On the marked column it is a menu item the menu's own keys reach.
      await grid.cell(1, 1).click();
      await page.keyboard.press('Shift+F10');
      await menu.expectOpen();
      await expect(page.getByRole('menuitem', { name: 'Restore column', exact: true })).toHaveCount(1);
      await expect(page.getByRole('menuitem', { name: 'Restore row', exact: true })).toHaveCount(0);

      // Arrow down to the item, the way a keyboard user gets there, then run it.
      for (let step = 0; step < 30 && await menu.highlightedItem() !== 'Restore column'; step += 1) {
        await page.keyboard.press('ArrowDown');
      }

      expect(await menu.highlightedItem()).toBe('Restore column');
      await page.keyboard.press('Enter');
      await menu.expectClosed();

      for (const row of [0, 1, 2]) {
        await expect(grid.cell(row, 1)).not.toHaveClass(/\bhtPendingRemoved\b/);
        await expect(grid.strike(row, 1)).toHaveCount(0);
        await expect(grid.cell(row, 1)).not.toHaveAttribute('aria-readonly', 'true');
        await expect(grid.cell(row, 1)).not.toHaveAccessibleDescription(/marked for removal/);
        expect(await grid.isReadOnly(row, 1)).toBe(false);
      }

      await expect(grid.colHeader(1)).not.toHaveClass(/\bhtPendingRemoved\b/);
      expect(await grid.changes()).toMatchObject({ removedColumns: [] });
      expect(await grid.commit()).toBe(false);
      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);
    });

    test('an edit made before the mark is never written', async() => {
      await grid.gotoStructure({ removed: 'strike' });
      await grid.typeIntoCell(1, 0, 'Edited');
      await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingCell\b/);
      expect((await grid.changes()).cells).toEqual([{ physicalRow: 1, prop: 0, oldValue: 'Bravo', newValue: 'Edited' }]);

      await grid.contextMenuOnCell(1, 1, 'Remove row');

      // The cell of a marked row is part of that row, not a change of its own, and is drawn as marked.
      await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingRemoved\b/);
      await expect(grid.cell(1, 0)).not.toHaveClass(/\bhtPendingCell\b/);
      expect(await grid.changes()).toMatchObject({ cells: [], insertedCells: [], removedRows: [1] });

      // A filter hides the marked row, so the commit cannot reach it: the mark is carried over, and the
      // record keeps its committed value, not the edit.
      const warnings = grid.recordWarnings();

      await grid.filterQtyGreaterThan(1);
      await expect(grid.cell(1, 0)).toHaveText('Charlie');

      await grid.commit();
      await grid.commit();

      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);
      expect(await grid.removeRowSources()).toEqual([]);
      expect(await grid.changes()).toMatchObject({ cells: [], removedRows: [1] });
      // One warning per grid, however many commits leave the mark behind.
      expect(warnings.filter(text => text.includes('marked for removal were not removed'))).toHaveLength(1);
    });
  });

  test.describe('under a sort or a filter', () => {
    test('an inserted row stays where it was put under an active sort until commit()', async() => {
      await grid.gotoStructure();
      await grid.clickSortLabel(0, 'ascending');
      expect(await grid.names()).toEqual(['Alpha', 'Bravo', 'Charlie']);

      await grid.contextMenuOnCell(0, 1, 'Insert row below');
      await grid.typeIntoCell(1, 0, 'Aaa');

      await expect(grid.cell(1, 0)).toHaveText('Aaa');
      await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingRow\b/);
      expect(await grid.names()).toEqual(['Alpha', 'Aaa', 'Bravo', 'Charlie']);

      // The user sorts the other way: the committed rows turn around, and the new row keeps row 1. Sorted
      // with the rest, `Aaa` would be last.
      await grid.clickSortLabel(0, 'descending');

      expect(await grid.names()).toEqual(['Charlie', 'Aaa', 'Bravo', 'Alpha']);
      await expect(grid.cell(1, 0)).toHaveText('Aaa');
      await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.markerIn(grid.rowHeader(1))).toHaveCount(1);

      const passesBefore = (await grid.viewPasses()).length;

      expect(await grid.commit()).toBe(true);

      // The commit sorts again, and the row takes its place in the order.
      expect(await grid.names()).toEqual(['Charlie', 'Bravo', 'Alpha', 'Aaa']);
      expect((await grid.viewPasses()).slice(passesBefore)).toContain('sort');
      await expect(grid.cell(3, 0)).toHaveText('Aaa');
      await expect(grid.cell(1, 0)).not.toHaveClass(/\bhtPendingRow\b/);
      expect(await grid.appRows()).toContainEqual(['Aaa', null]);
    });

    test('a first sort made after the insert leaves the new row in place', async() => {
      await grid.gotoStructure();
      await grid.contextMenuOnCell(0, 1, 'Insert row below');
      await grid.typeIntoCell(1, 0, 'Zzz');
      await expect(grid.cell(1, 0)).toHaveText('Zzz');

      await grid.clickSortLabel(0, 'ascending');

      // The other rows are sorted around it: sorted with them, `Zzz` would be last.
      expect(await grid.names()).toEqual(['Alpha', 'Zzz', 'Bravo', 'Charlie']);
      await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.markerIn(grid.rowHeader(1))).toHaveCount(1);
    });

    test('an inserted row stays visible under an active filter until commit()', async() => {
      await grid.gotoStructure();
      await grid.filterQtyGreaterThan(1);
      expect(await grid.names()).toEqual(['Alpha', 'Charlie']);

      await grid.contextMenuOnCell(0, 0, 'Insert row below');
      // The value goes into the name: the filtered column, `qty`, stays empty, which the filter rejects.
      await grid.typeIntoCell(1, 0, 'Delta');

      await expect(grid.cell(1, 0)).toHaveText('Delta');
      await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingRow\b/);
      expect(await grid.names()).toEqual(['Alpha', 'Delta', 'Charlie']);

      // The rows are filtered again while the row is pending: it stays, though its `qty` fails the condition.
      const passesBeforeRefilter = (await grid.viewPasses()).length;

      await grid.filterAgain();

      expect((await grid.viewPasses()).slice(passesBeforeRefilter)).toEqual(['filter']);
      expect(await grid.names()).toEqual(['Alpha', 'Delta', 'Charlie']);
      await expect(grid.cell(1, 0)).toHaveText('Delta');
      await expect(grid.cell(1, 0)).toHaveClass(/\bhtPendingRow\b/);

      const passesBefore = (await grid.viewPasses()).length;

      expect(await grid.commit()).toBe(true);

      // The commit filters again whichever column was typed into: the row is saved, and filtered out.
      expect((await grid.viewPasses()).slice(passesBefore)).toContain('filter');
      expect(await grid.names()).toEqual(['Alpha', 'Charlie']);
      await expect(grid.page.getByText('Delta', { exact: true })).toHaveCount(0);
      expect(await grid.appRows()).toContainEqual(['Delta', null]);
      expect(await grid.appRows()).toHaveLength(4);
    });
  });

  test.describe('columns', () => {
    test('"Insert column right" adds a new column; commit() gives every record the value', async() => {
      await grid.gotoStructure();
      await grid.contextMenuOnCell(0, 0, 'Insert column right');

      for (const row of [0, 1, 2]) {
        await expect(grid.cell(row, 1)).toHaveClass(/\bhtPendingRow\b/);
        await expect(grid.cell(row, 1)).toHaveAccessibleDescription(/\bnew column$/);
        await expect(grid.markerIn(grid.cell(row, 1))).toHaveCount(0);
      }

      await expect(grid.colHeader(1)).toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.markerIn(grid.colHeader(1))).toHaveCount(1);
      await expect(grid.markerIn(grid.colHeader(1))).toHaveClass(/\bhtPendingMarkerColumn\b/);
      await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.cell(0, 2)).toHaveText('3');

      await grid.typeIntoCell(0, 1, 'x');
      await expect(grid.cell(0, 1)).toHaveText('x');
      expect(await grid.changes()).toEqual({
        cells: [],
        insertedCells: [{ physicalRow: 0, prop: 1, oldValue: null, newValue: 'x' }],
        insertedRows: [],
        removedRows: [],
        insertedColumns: [1],
        removedColumns: [],
      });

      expect(await grid.commit()).toBe(true);

      expect(await grid.appRows()).toEqual([['Alpha', 'x', 3], ['Bravo', null, 1], ['Charlie', null, 2]]);
      await expect(grid.cell(0, 1)).not.toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.markerIn(grid.colHeader(1))).toHaveCount(0);
      await expect(grid.politeAnnouncer()).toHaveText('1 change saved');
    });

    test('discard() removes the inserted column', async() => {
      await grid.gotoStructure();
      await grid.contextMenuOnCell(0, 0, 'Insert column right');
      await expect(grid.cell(0, 1)).toHaveClass(/\bhtPendingRow\b/);

      expect(await grid.discard()).toBe(true);

      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);
      await expect(grid.cell(0, 1)).toHaveText('3');
      await expect(grid.cell(0, 1)).not.toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.cell(0, 2)).toHaveCount(0);
      expect(await grid.changes()).toMatchObject({ insertedColumns: [] });
    });

    test('"Remove column" strikes the column; commit() removes it from every record', async() => {
      await grid.gotoStructure({ removed: 'strike' });
      await grid.contextMenuOnCell(0, 1, 'Remove column');

      for (const row of [0, 1, 2]) {
        await expect(grid.cell(row, 1)).toHaveClass(/\bhtPendingRemoved\b/);
        await expect(grid.strike(row, 1)).toHaveCount(1);
        await expect(grid.cell(row, 1)).toHaveAttribute('aria-readonly', 'true');
        await expect(grid.cell(row, 1)).toHaveAccessibleDescription(/\bmarked for removal, read only$/);
      }

      await expect(grid.colHeader(1)).toHaveClass(/\bhtPendingRemoved\b/);
      expect(await grid.textDecorationOfText(grid.colHeader(1))).toBe('line-through');
      await expect(grid.cell(0, 0)).not.toHaveClass(/\bhtPendingRemoved\b/);
      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);
      expect(await grid.changes()).toMatchObject({ removedColumns: [1], removedRows: [] });

      expect(await grid.commit()).toBe(true);

      expect(await grid.appRows()).toEqual([['Alpha'], ['Bravo'], ['Charlie']]);
      expect(await grid.removeColSources()).toEqual(['pendingChanges.commit']);
      await expect(grid.cell(0, 1)).toHaveCount(0);
      await expect(grid.page.locator('.htPendingRemoved')).toHaveCount(0);
      await expect(grid.politeAnnouncer()).toHaveText('1 change saved');
    });

    test('discard() brings the marked column back', async() => {
      await grid.gotoStructure({ removed: 'strike' });
      await grid.contextMenuOnCell(0, 1, 'Remove column');
      await expect(grid.cell(0, 1)).toHaveClass(/\bhtPendingRemoved\b/);

      expect(await grid.discard()).toBe(true);

      await expect(grid.cell(0, 1)).toHaveText('3');
      await expect(grid.cell(0, 1)).not.toHaveClass(/\bhtPendingRemoved\b/);
      await expect(grid.colHeader(1)).not.toHaveClass(/\bhtPendingRemoved\b/);
      expect(await grid.removeColSources()).toEqual([]);
      expect(await grid.changes()).toMatchObject({ removedColumns: [] });
    });

    test('removed: hide takes the marked column off the screen', async() => {
      await grid.gotoStructure({ removed: 'hide' });
      await grid.contextMenuOnCell(0, 1, 'Remove column');

      await expect(grid.cell(0, 1)).toHaveCount(0);
      await expect(grid.colHeader(1)).toHaveCount(0);
      await expect(grid.cell(0, 0)).toHaveText('Alpha');
      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);
      expect(await grid.changes()).toMatchObject({ removedColumns: [1] });
    });

    test('with no column headers the bar goes on the first cell of the column', async() => {
      await grid.gotoStructure({ headers: false });
      await grid.contextMenuOnCell(1, 0, 'Insert column right');

      await expect(grid.cell(0, 1)).toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.markerIn(grid.cell(0, 1))).toHaveCount(1);
      await expect(grid.markerIn(grid.cell(0, 1))).toHaveClass(/\bhtPendingMarkerColumn\b/);
      await expect(grid.markerIn(grid.cell(1, 1))).toHaveCount(0);
    });

    test('a cell is drawn as marked before new row, and as new row before new column', async() => {
      await grid.gotoStructure({ removed: 'strike' });
      await grid.contextMenuOnCell(0, 0, 'Insert row below');
      await grid.contextMenuOnCell(0, 0, 'Insert column right');

      // Row 1 is new and column 1 is new: their crossing is a cell of the new row.
      await expect(grid.cell(1, 1)).toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.cell(1, 1)).toHaveAccessibleDescription(/\bnew row$/);
      await expect(grid.cell(0, 1)).toHaveAccessibleDescription(/\bnew column$/);

      await grid.contextMenuOnCell(2, 0, 'Remove row');

      // Row 2 is marked: where it crosses the new column the cell is marked, with no "new column" left.
      await expect(grid.cell(2, 1)).toHaveClass(/\bhtPendingRemoved\b/);
      await expect(grid.cell(2, 1)).not.toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.cell(2, 1)).toHaveAccessibleDescription(/\bmarked for removal, read only$/);
      await expect(grid.cell(2, 1)).not.toHaveAccessibleDescription(/new column/);
      expect(await grid.changes()).toMatchObject({
        insertedRows: [1], removedRows: [2], insertedColumns: [1], removedColumns: [],
      });

      expect(await grid.commit()).toBe(true);

      expect(await grid.appRows()).toEqual([['Alpha', null, 3], [null, null, null], ['Charlie', null, 2]]);
      // An inserted row, a removed row and an inserted column.
      await expect(grid.politeAnnouncer()).toHaveText('3 changes saved');
    });
  });

  test.describe('the headers of pending rows and columns', () => {
    test('the header of a new row or column keeps its box, and so does its menu button', async() => {
      await grid.gotoStructure();

      const before = {
        rowHeader: await grid.box(grid.rowHeader(1)),
        colHeader: await grid.box(grid.colHeader(1)),
        menuButton: await grid.box(grid.columnMenuButton(1)),
      };

      // Row 2 moves down to make room, so the new row takes row 1's place, and the new column column 1's.
      await grid.contextMenuOnCell(0, 0, 'Insert row below');
      await grid.contextMenuOnCell(0, 0, 'Insert column right');
      await expect(grid.rowHeader(1)).toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.colHeader(1)).toHaveClass(/\bhtPendingRow\b/);
      // The marker is positioned against the header, which `position: relative` makes its containing block.
      await expect(grid.rowHeader(1)).toHaveCSS('position', 'relative');
      await expect(grid.colHeader(1)).toHaveCSS('position', 'relative');

      expect(await grid.box(grid.rowHeader(1))).toEqual(before.rowHeader);
      expect(await grid.box(grid.colHeader(1))).toEqual(before.colHeader);
      expect(await grid.box(grid.columnMenuButton(1))).toEqual(before.menuButton);

      // The bars are the cue that is not a color (WCAG 1.4.1), so they are drawn in every mode, also where
      // forced colors drop the header's background. They lie on the header's own edge, inside its box.
      await expect(grid.markerIn(grid.rowHeader(1))).toBeVisible();
      await expect(grid.markerIn(grid.colHeader(1))).toBeVisible();

      const rowHeader = await grid.box(grid.rowHeader(1));
      const rowMarker = await grid.box(grid.markerIn(grid.rowHeader(1)));
      const colHeader = await grid.box(grid.colHeader(1));
      const colMarker = await grid.box(grid.markerIn(grid.colHeader(1)));

      expect(rowMarker.width).toBe(3);
      expect(rowMarker.x - rowHeader.x).toBeLessThanOrEqual(1);
      expect(rowMarker.x).toBeGreaterThanOrEqual(rowHeader.x);
      expect(Math.abs(rowMarker.height - rowHeader.height)).toBeLessThanOrEqual(1);
      expect(colMarker.height).toBe(3);
      expect(colMarker.y - colHeader.y).toBeLessThanOrEqual(1);
      expect(colMarker.y).toBeGreaterThanOrEqual(colHeader.y);
      expect(Math.abs(colMarker.width - colHeader.width)).toBeLessThanOrEqual(1);
    });

    test('the menu button of a new column opens the column menu', async() => {
      await grid.gotoStructure();
      await grid.contextMenuOnCell(0, 0, 'Insert column right');
      await expect(grid.colHeader(1)).toHaveClass(/\bhtPendingRow\b/);

      await grid.columnMenuButton(1).click();

      const menu = new MenuPage(grid.page, 'dropdown');

      await menu.expectOpen();
      expect(await menu.itemLabels()).toContain('Insert column left');
    });

    test('the resize handles of a new row and a new column still resize them', async() => {
      await grid.gotoStructure();
      await grid.contextMenuOnCell(0, 0, 'Insert row below');
      await grid.contextMenuOnCell(0, 0, 'Insert column right');
      await expect(grid.colHeader(1)).toHaveClass(/\bhtPendingRow\b/);

      const colBefore = await grid.box(grid.colHeader(1));
      const rowBefore = await grid.box(grid.rowHeader(1));

      await grid.dragColumnResizeHandle(1, 40);
      await expect.poll(async() => (await grid.box(grid.colHeader(1))).width).toBe(colBefore.width + 40);

      await grid.dragRowResizeHandle(1, 20);
      await expect.poll(async() => (await grid.box(grid.rowHeader(1))).height).toBe(rowBefore.height + 20);

      // The resized header is still the pending one, with its bar.
      await expect(grid.colHeader(1)).toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.markerIn(grid.rowHeader(1))).toHaveCount(1);
    });

    test('nested headers keep their boxes beside a new and a marked row', async() => {
      await grid.gotoStructure({ nested: true });

      const before = {
        colHeader0: await grid.box(grid.colHeader(0)),
        colHeader1: await grid.box(grid.colHeader(1)),
        rowHeader1: await grid.box(grid.rowHeader(1)),
        rowHeader2: await grid.box(grid.rowHeader(2)),
      };

      await grid.contextMenuOnCell(0, 0, 'Insert row below');
      await grid.contextMenuOnCell(2, 0, 'Remove row');
      await expect(grid.rowHeader(1)).toHaveClass(/\bhtPendingRow\b/);
      await expect(grid.rowHeader(2)).toHaveClass(/\bhtPendingRemoved\b/);
      await expect(grid.markerIn(grid.rowHeader(1))).toHaveCount(1);

      expect({
        colHeader0: await grid.box(grid.colHeader(0)),
        colHeader1: await grid.box(grid.colHeader(1)),
        rowHeader1: await grid.box(grid.rowHeader(1)),
        rowHeader2: await grid.box(grid.rowHeader(2)),
      }).toEqual(before);
    });
  });

  test('forced colors keep the strike line and the bar of a new row', async({ page }) => {
    await grid.gotoStructure({ removed: 'strike' });
    await grid.contextMenuOnCell(1, 0, 'Remove row');
    await grid.contextMenuOnCell(0, 0, 'Insert row below');
    await expect(grid.strike(2, 0)).toHaveCount(1);
    await expect(grid.markerIn(grid.rowHeader(1))).toHaveCount(1);

    try {
      await page.emulateMedia({ forcedColors: 'active' });
      await expect.poll(() => page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);

      // Both are borders: forced colors drop backgrounds and shadows, and repaint a border in a system color.
      await expect(grid.strike(2, 0)).toHaveCSS('border-block-start-width', '1px');
      await expect(grid.strike(2, 0)).toHaveCSS('border-block-start-style', 'solid');
      await expect(grid.markerIn(grid.rowHeader(1))).toHaveCSS('border-inline-start-width', '3px');
      await expect(grid.markerIn(grid.rowHeader(1))).toHaveCSS('border-inline-start-style', 'solid');
      expect((await grid.box(grid.strike(2, 0))).width).toBeGreaterThan(0);
    } finally {
      await page.emulateMedia({ forcedColors: null });
    }

    await expect.poll(() => page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(false);
  });
});
