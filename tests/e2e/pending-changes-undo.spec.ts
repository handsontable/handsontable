import { test, expect, CROSS_BROWSER_TAG } from '../fixtures/test';
import { PendingChangesPage } from '../fixtures/pages/PendingChangesPage';
import { PendingChangesCommittedViewsPage } from '../fixtures/pages/PendingChangesCommittedViewsPage';
import { PendingChangesStructurePage } from '../fixtures/pages/PendingChangesStructurePage';

// leg-declarations: ignore computed-style -- the structure page object's textDecorationOfText() and removedColors() read computed styles, and this spec calls neither: it asserts classes, text, ARIA and data
// leg-declarations: ignore css-token -- the structure page object's removedColors() reads a theme token, and this spec never calls it
// leg-declarations: ignore pointer-offset -- the structure page object's resize-handle drags aim near a header's edge, and this spec drags nothing: it clicks cell centres and presses keys

const PENDING = /\bhtPendingCell\b/;
const REMOVED = /\bhtPendingRemoved\b/;
const INSERTED = /\bhtPendingRow\b/;

/**
 * PendingChanges, stage 6: Ctrl+Z and Ctrl+Y with a pending layer. Inside a session Ctrl+Z takes back one
 * edit; after Save one Ctrl+Z takes the whole save back, with its rows, its re-sort, its re-filter and the
 * summary total, and nothing is pending; after Discard the session's steps are gone. The unit suite covers
 * the API; this spec proves it with the real shortcuts and typed edits on a built bundle, and the
 * ColumnSummary cases need a browser (jsdom never calculates a summary). The shortcuts are real key
 * presses, so the spec runs on the engine legs too.
 */
test.describe('pending changes: undo and redo', { tag: CROSS_BROWSER_TAG }, () => {
  test.describe('edits', () => {
    let grid: PendingChangesPage;

    test.beforeEach(async({ page, theme, bundle }) => {
      grid = new PendingChangesPage(page, theme, bundle);
      await grid.goto();
    });

    test('Ctrl+Z inside a session takes back the last edit only, and Ctrl+Y puts it back', async() => {
      await grid.typeIntoCell(0, 0, 'Zulu');
      await grid.typeIntoCell(1, 0, 'Yankee');
      await expect(grid.cell(1, 0)).toHaveText('Yankee');

      await grid.undoWithKeyboard();

      await expect(grid.cell(1, 0)).toHaveText('Bravo');
      await expect(grid.cell(1, 0)).not.toHaveClass(PENDING);
      await expect(grid.cell(0, 0)).toHaveText('Zulu');
      await expect(grid.cell(0, 0)).toHaveClass(PENDING);
      expect(await grid.pendingCells()).toEqual([
        { physicalRow: 0, prop: 'name', oldValue: 'Alpha', newValue: 'Zulu' },
      ]);

      await grid.redoWithKeyboard();

      await expect(grid.cell(1, 0)).toHaveText('Yankee');
      await expect(grid.cell(1, 0)).toHaveClass(PENDING);
      expect(await grid.pendingCells()).toEqual([
        { physicalRow: 0, prop: 'name', oldValue: 'Alpha', newValue: 'Zulu' },
        { physicalRow: 1, prop: 'name', oldValue: 'Bravo', newValue: 'Yankee' },
      ]);
      // Nothing was committed by the edits, the undo or the redo: the application heard nothing, and its
      // data is what it was.
      expect(await grid.afterChangeSources()).toEqual([]);
      expect(await grid.appValue(0, 'name')).toBe('Alpha');
      expect(await grid.appValue(1, 'name')).toBe('Bravo');
    });

    test('one Ctrl+Z after Save takes the whole save back, and Ctrl+Y saves it again', async() => {
      const before = await grid.appRecords();

      await grid.typeIntoCell(0, 0, 'Zulu');
      await grid.typeIntoCell(1, 0, 'Yankee');
      await expect(grid.cell(1, 0)).toHaveText('Yankee');

      expect(await grid.commit()).toBe(true);

      await expect(grid.cell(0, 0)).not.toHaveClass(PENDING);
      expect(await grid.appValue(0, 'name')).toBe('Zulu');
      expect(await grid.appValue(1, 'name')).toBe('Yankee');
      // The two edits and the save are one step.
      expect(await grid.undoStackSize()).toBe(1);

      await grid.undoWithKeyboard();

      await expect(grid.cell(0, 0)).toHaveText('Alpha');
      await expect(grid.cell(1, 0)).toHaveText('Bravo');
      await expect(grid.page.locator('.htPendingCell')).toHaveCount(0);
      // The application's array is back to what it held before the session, and nothing is pending.
      expect(await grid.appRecords()).toEqual(before);
      expect(await grid.pendingCells()).toEqual([]);
      expect(await grid.undoStackSize()).toBe(0);
      // One `afterChange` for the un-commit, at once.
      expect(await grid.afterChangeSources()).toEqual(['pendingChanges.commit', 'UndoRedo.undo']);

      await grid.redoWithKeyboard();

      await expect(grid.cell(0, 0)).toHaveText('Zulu');
      await expect(grid.cell(1, 0)).toHaveText('Yankee');
      await expect(grid.page.locator('.htPendingCell')).toHaveCount(0);
      expect(await grid.appValue(0, 'name')).toBe('Zulu');
      expect(await grid.appValue(1, 'name')).toBe('Yankee');
      expect(await grid.pendingCells()).toEqual([]);
      expect(await grid.afterChangeSources())
        .toEqual(['pendingChanges.commit', 'UndoRedo.undo', 'UndoRedo.redo']);
    });

    test('Ctrl+Z and Ctrl+Y after Discard bring nothing back', async() => {
      await grid.typeIntoCell(0, 0, 'Zulu');
      await grid.typeIntoCell(1, 0, 'Yankee');
      await expect(grid.cell(1, 0)).toHaveText('Yankee');
      // One undone edit, so the session has a step on the redo stack as well.
      await grid.undoWithKeyboard();
      await expect(grid.cell(1, 0)).toHaveText('Bravo');

      expect(await grid.discard()).toBe(true);

      await expect(grid.cell(0, 0)).toHaveText('Alpha');
      expect(await grid.undoStackSize()).toBe(0);
      expect(await grid.redoStackSize()).toBe(0);

      await grid.undoWithKeyboard();
      await grid.redoWithKeyboard();

      // A positive control for the two keys that must do nothing: the grid still takes keys, and the next
      // edit lands on the selected cell (the undo before the discard selected Bravo's).
      await grid.typeIntoSelected('Xray');
      await expect(grid.cell(1, 0)).toHaveText('Xray');
      await expect(grid.cell(0, 0)).toHaveText('Alpha');
      await expect(grid.cell(2, 0)).toHaveText('Charlie');
      expect(await grid.pendingCells()).toEqual([
        { physicalRow: 1, prop: 'name', oldValue: 'Bravo', newValue: 'Xray' },
      ]);
      expect(await grid.afterChangeSources()).toEqual([]);
    });

    test('Ctrl+Z after Discard reaches the save made before the discarded session', async() => {
      await grid.typeIntoCell(0, 0, 'Zulu');
      await expect(grid.cell(0, 0)).toHaveText('Zulu');
      expect(await grid.commit()).toBe(true);

      await grid.typeIntoCell(1, 0, 'Yankee');
      await expect(grid.cell(1, 0)).toHaveClass(PENDING);
      expect(await grid.undoStackSize()).toBe(2);

      expect(await grid.discard()).toBe(true);

      await expect(grid.cell(1, 0)).toHaveText('Bravo');
      // The discarded edit's step is gone; the save's step is not.
      expect(await grid.undoStackSize()).toBe(1);

      await grid.undoWithKeyboard();

      await expect(grid.cell(0, 0)).toHaveText('Alpha');
      await expect(grid.cell(1, 0)).toHaveText('Bravo');
      await expect(grid.page.locator('.htPendingCell')).toHaveCount(0);
      expect(await grid.appValue(0, 'name')).toBe('Alpha');
      expect(await grid.pendingCells()).toEqual([]);
    });

    test('Ctrl+Z of an edit after a server push shows the server value, not the one before it', async() => {
      await grid.typeIntoCell(0, 0, 'Zulu');
      await expect(grid.cell(0, 0)).toHaveText('Zulu');
      await grid.writeWithBypass('setDataAtCell', 0, 'name', 'Server');
      // The push went under the user's edit, and it is no step: the edit is the one thing to undo.
      await expect(grid.cell(0, 0)).toHaveText('Zulu');
      expect(await grid.undoStackSize()).toBe(1);

      await grid.undoWithKeyboard();

      await expect(grid.cell(0, 0)).toHaveText('Server');
      await expect(grid.cell(0, 0)).not.toHaveClass(PENDING);
      expect(await grid.appValue(0, 'name')).toBe('Server');
      expect(await grid.pendingCells()).toEqual([]);

      await grid.redoWithKeyboard();

      // The edit is pending again, over the server's value.
      await expect(grid.cell(0, 0)).toHaveText('Zulu');
      await expect(grid.cell(0, 0)).toHaveClass(PENDING);
      expect(await grid.appValue(0, 'name')).toBe('Server');
      expect(await grid.pendingCells()).toEqual([
        { physicalRow: 0, prop: 'name', oldValue: 'Server', newValue: 'Zulu' },
      ]);
    });

    test('Ctrl+Z never takes a server push back', async() => {
      await grid.typeIntoCell(0, 0, 'Zulu');
      await expect(grid.cell(0, 0)).toHaveText('Zulu');
      await grid.writeWithBypass('setDataAtCell', 2, 'name', 'Server');
      await expect(grid.cell(2, 0)).toHaveText('Server');

      // The first Ctrl+Z takes the user's edit, the second finds nothing.
      await grid.undoWithKeyboard();
      await expect(grid.cell(0, 0)).toHaveText('Alpha');
      await grid.undoWithKeyboard();

      // A positive control for the key that must do nothing: the next edit lands on the selected cell (the
      // first undo selected the cell it changed).
      await grid.typeIntoSelected('Xray');
      await expect(grid.cell(0, 0)).toHaveText('Xray');
      await expect(grid.cell(2, 0)).toHaveText('Server');
      await expect(grid.cell(2, 0)).not.toHaveClass(PENDING);
      expect(await grid.appValue(2, 'name')).toBe('Server');
      expect(await grid.afterChangeSources()).toEqual(['pendingChanges.bypass']);
    });

    test('discard() called inside another action is refused with a warning, and the edit stays', async() => {
      const warnings = grid.recordWarnings();

      await grid.typeIntoCell(0, 0, 'Zulu');
      await expect(grid.cell(0, 0)).toHaveClass(PENDING);

      expect(await grid.discardInsideBatch()).toBe(false);

      await expect.poll(() => warnings).toEqual([expect.stringMatching(/discard\(\).*inside batch\(\)/)]);
      await expect(grid.cell(0, 0)).toHaveText('Zulu');
      await expect(grid.cell(0, 0)).toHaveClass(PENDING);
      expect(await grid.pendingCells()).toEqual([
        { physicalRow: 0, prop: 'name', oldValue: 'Alpha', newValue: 'Zulu' },
      ]);

      // The refused call left the edit's step: Ctrl+Z still takes the edit back.
      await grid.undoWithKeyboard();

      await expect(grid.cell(0, 0)).toHaveText('Alpha');
      await expect(grid.cell(0, 0)).not.toHaveClass(PENDING);
      expect(await grid.pendingCells()).toEqual([]);
    });
  });

  test.describe('the views over committed values', () => {
    let grid: PendingChangesCommittedViewsPage;

    test.beforeEach(({ page, theme, bundle }) => {
      grid = new PendingChangesCommittedViewsPage(page, theme, bundle);
    });

    for (const totalType of ['text', 'numeric'] as const) {
      // A `text` total is written synchronously; a `numeric` one waits for its validator, past the return
      // of `commit()`. Both belong to the commit's step.
      test(`Ctrl+Z after Save takes the ${totalType} ColumnSummary total back in the same step`, async() => {
        await grid.goto({ totalType });
        await expect(grid.totalCell()).toHaveText('60');

        // Bravo: 10 → 15.
        await grid.typeIntoCell(1, 1, '15');
        await grid.expectPendingQty(1, 15);
        // The total is over committed values while the edit is pending.
        await expect(grid.totalCell()).toHaveText('60');

        expect(await grid.commitAsync()).toBe(true);

        await expect(grid.totalCell()).toHaveText('65');
        // The edit, the save and the summary refresh are one step.
        await expect.poll(() => grid.undoStackSize()).toBe(1);

        await grid.undoWithKeyboard();

        await expect(grid.cell(1, 1)).toHaveText('10');
        await expect(grid.totalCell()).toHaveText('60');
        await expect(grid.totalCell()).not.toHaveClass(PENDING);
        await expect(grid.page.locator('.htPendingCell')).toHaveCount(0);
        expect(await grid.appValue(1, 'qty')).toBe(10);
        expect(await grid.appValue(3, 'qty')).toBe(60);
        expect(await grid.pendingCells()).toEqual([]);
        await expect.poll(() => grid.undoStackSize()).toBe(0);

        await grid.redoWithKeyboard();

        await expect(grid.cell(1, 1)).toHaveText('15');
        await expect(grid.totalCell()).toHaveText('65');
        await expect(grid.page.locator('.htPendingCell')).toHaveCount(0);
        expect(await grid.appValue(1, 'qty')).toBe(15);
        expect(await grid.appValue(3, 'qty')).toBe(65);
        expect(await grid.pendingCells()).toEqual([]);
      });
    }

    test('Ctrl+Z after Save takes back the re-sort the save made, and keeps the sort', async() => {
      await grid.goto({ totalType: 'text' });
      // The sort is made before the first pending change, so it is a step of its own.
      await grid.clickSortLabel(1, 'ascending');
      expect(await grid.names()).toEqual(['Bravo', 'Charlie', 'Alpha']);

      // Bravo, on visual row 0: 10 → 40 sorts it last, once it is saved.
      await grid.typeIntoCell(0, 1, '40');
      await grid.expectPendingQty(1, 40);
      expect(await grid.names()).toEqual(['Bravo', 'Charlie', 'Alpha']);

      expect(await grid.commit()).toBe(true);

      await expect(grid.cell(2, 0)).toHaveText('Bravo');
      expect(await grid.names()).toEqual(['Charlie', 'Alpha', 'Bravo']);

      await grid.undoWithKeyboard();

      // Bravo is back on the first row with its old value; the column is still sorted.
      await expect(grid.cell(0, 0)).toHaveText('Bravo');
      await expect(grid.cell(0, 1)).toHaveText('10');
      expect(await grid.names()).toEqual(['Bravo', 'Charlie', 'Alpha']);
      await expect(grid.sortLabel(1)).toHaveClass(/\bascending\b/);
      await expect(grid.page.locator('.htPendingCell')).toHaveCount(0);
      expect(await grid.appValue(1, 'qty')).toBe(10);
      expect(await grid.pendingCells()).toEqual([]);

      await grid.redoWithKeyboard();

      await expect(grid.cell(2, 0)).toHaveText('Bravo');
      await expect(grid.cell(2, 1)).toHaveText('40');
      expect(await grid.names()).toEqual(['Charlie', 'Alpha', 'Bravo']);
      expect(await grid.appValue(1, 'qty')).toBe(40);
      expect(await grid.pendingCells()).toEqual([]);
    });

    // A session's steps are grouped only while something is pending. The sort is made after the only pending
    // edit was taken back, so it is no part of the session that is discarded later.
    test('a sort made after Ctrl+Z took the last pending edit back survives a later Discard', async() => {
      await grid.goto({ totalType: 'text' });

      // Charlie: 20 → 100, and back. Not the cell the next edit clicks: two clicks on one cell within the
      // browser's double-click interval open the editor with the cell's value.
      await grid.typeIntoCell(2, 1, '100');
      await grid.expectPendingQty(2, 100);
      await grid.undoWithKeyboard();
      await expect(grid.cell(2, 1)).toHaveText('20');
      expect(await grid.pendingCells()).toEqual([]);

      await grid.clickSortLabel(1, 'ascending');
      expect(await grid.names()).toEqual(['Bravo', 'Charlie', 'Alpha']);
      await expect.poll(() => grid.undoStackSize()).toBe(1);

      // Bravo, on visual row 0: 10 → 40, then Discard.
      await grid.typeIntoCell(0, 1, '40');
      await grid.expectPendingQty(1, 40);
      expect(await grid.discard()).toBe(true);

      await expect(grid.cell(0, 1)).toHaveText('10');
      expect(await grid.pendingCells()).toEqual([]);
      // The discarded edit's step is gone; the sort's step is still there.
      await expect.poll(() => grid.undoStackSize()).toBe(1);
      await expect(grid.sortLabel(1)).toHaveClass(/\bascending\b/);

      await grid.cell(0, 0).click();
      await grid.undoWithKeyboard();

      await expect(grid.sortLabel(1)).not.toHaveClass(/\bascending\b/);
      expect(await grid.names()).toEqual(['Alpha', 'Bravo', 'Charlie']);
      await expect.poll(() => grid.undoStackSize()).toBe(0);
    });

    test('Ctrl+Z after Save brings back the row the save filtered out', async() => {
      await grid.goto({ totalType: 'text' });
      await grid.filterQtyGreaterThan(15);
      await expect(grid.cell(1, 0)).toHaveText('Charlie');
      expect(await grid.names()).toEqual(['Alpha', 'Charlie']);

      // Charlie, on visual row 1: 20 → 5 fails the filter, once it is saved.
      await grid.typeIntoCell(1, 1, '5');
      await grid.expectPendingQty(2, 5);
      expect(await grid.names()).toEqual(['Alpha', 'Charlie']);

      expect(await grid.commit()).toBe(true);

      // Charlie's row is gone from the view: the pinned total row follows Alpha.
      await expect.poll(() => grid.names()).toEqual(['Alpha']);
      await expect(grid.cell(2, 0)).toHaveCount(0);

      await grid.undoWithKeyboard();

      await expect(grid.cell(1, 0)).toHaveText('Charlie');
      await expect(grid.cell(1, 1)).toHaveText('20');
      expect(await grid.names()).toEqual(['Alpha', 'Charlie']);
      await expect(grid.page.locator('.htPendingCell')).toHaveCount(0);
      expect(await grid.appValue(2, 'qty')).toBe(20);
      expect(await grid.pendingCells()).toEqual([]);

      await grid.redoWithKeyboard();

      // Charlie's row is gone from the view: the pinned total row follows Alpha.
      await expect.poll(() => grid.names()).toEqual(['Alpha']);
      await expect(grid.cell(2, 0)).toHaveCount(0);
      expect(await grid.appValue(2, 'qty')).toBe(5);
    });
  });

  test.describe('rows', () => {
    let grid: PendingChangesStructurePage;

    test.beforeEach(async({ page, theme, bundle }) => {
      grid = new PendingChangesStructurePage(page, theme, bundle);
      await grid.gotoStructure({ removed: 'strike' });
    });

    test('one Ctrl+Z after Save brings a removed row back and takes an inserted row out', async() => {
      await grid.contextMenuOnCell(0, 0, 'Insert row below');
      await grid.typeIntoCell(1, 0, 'Delta');
      await expect(grid.cell(1, 0)).toHaveText('Delta');
      // Charlie is on visual row 3 now.
      await grid.contextMenuOnCell(3, 0, 'Remove row');
      await expect(grid.cell(3, 0)).toHaveClass(REMOVED);

      expect(await grid.commit()).toBe(true);

      await expect(grid.cell(3, 0)).toHaveCount(0);
      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Delta', null], ['Bravo', 1]]);
      // The insert, the typed value, the mark and the save are one step.
      expect(await grid.undoStackSize()).toBe(1);

      await grid.cell(0, 1).click();
      await grid.undoWithKeyboard();

      await expect(grid.cell(1, 0)).toHaveText('Bravo');
      await expect(grid.cell(2, 0)).toHaveText('Charlie');
      await expect(grid.cell(3, 0)).toHaveCount(0);
      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);

      // Nothing is pending: no row is new, none is marked, no cell is changed.
      for (const row of [0, 1, 2]) {
        await expect(grid.cell(row, 0)).not.toHaveClass(REMOVED);
        await expect(grid.cell(row, 0)).not.toHaveClass(INSERTED);
        await expect(grid.cell(row, 0)).not.toHaveClass(PENDING);
        await expect(grid.strike(row, 0)).toHaveCount(0);
        await expect(grid.markerIn(grid.rowHeader(row))).toHaveCount(0);
      }

      expect(await grid.changes()).toEqual({
        cells: [], insertedCells: [], insertedRows: [], removedRows: [], insertedColumns: [], removedColumns: [],
      });
      expect(await grid.undoStackSize()).toBe(0);

      await grid.redoWithKeyboard();

      await expect(grid.cell(1, 0)).toHaveText('Delta');
      await expect(grid.cell(2, 0)).toHaveText('Bravo');
      await expect(grid.cell(3, 0)).toHaveCount(0);
      await expect(grid.cell(1, 0)).not.toHaveClass(INSERTED);
      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Delta', null], ['Bravo', 1]]);
      expect(await grid.changes()).toEqual({
        cells: [], insertedCells: [], insertedRows: [], removedRows: [], insertedColumns: [], removedColumns: [],
      });
    });

    test('a mark the save could not carry out stays on its row through Ctrl+Z and Ctrl+Y', async() => {
      // The application refuses the removal of Charlie when the save makes it.
      await grid.vetoCommitRemovalOf('Charlie');
      await grid.contextMenuOnCell(0, 0, 'Remove row');
      await expect(grid.cell(0, 0)).toHaveClass(REMOVED);
      await grid.contextMenuOnCell(2, 0, 'Remove row');
      await expect(grid.cell(2, 0)).toHaveClass(REMOVED);
      await grid.typeIntoCell(1, 0, 'Beta');
      await expect(grid.cell(1, 0)).toHaveText('Beta');

      await grid.commit();

      // Alpha is gone and Bravo is saved; Charlie is still in the data, one row up, and still marked.
      await expect(grid.cell(2, 0)).toHaveCount(0);
      await expect(grid.cell(1, 0)).toHaveText('Charlie');
      await expect(grid.cell(1, 0)).toHaveClass(REMOVED);
      await expect(grid.cell(0, 0)).not.toHaveClass(PENDING);
      expect(await grid.appRows()).toEqual([['Beta', 1], ['Charlie', 2]]);
      expect(await grid.changes()).toMatchObject({ cells: [], removedRows: [1] });

      await grid.cell(0, 1).click();
      await grid.undoWithKeyboard();

      // The data is back. The mark followed Charlie down; Alpha, which the save removed, is not marked.
      await expect(grid.cell(2, 0)).toHaveText('Charlie');
      await expect(grid.cell(2, 0)).toHaveClass(REMOVED);
      await expect(grid.strike(2, 0)).toHaveCount(1);
      await expect(grid.cell(2, 0)).toHaveAttribute('aria-readonly', 'true');
      await expect(grid.cell(0, 0)).toHaveText('Alpha');
      await expect(grid.cell(0, 0)).not.toHaveClass(REMOVED);
      await expect(grid.cell(1, 0)).toHaveText('Bravo');
      await expect(grid.cell(1, 0)).not.toHaveClass(REMOVED);
      await expect(grid.cell(1, 0)).not.toHaveClass(PENDING);
      expect(await grid.appRows()).toEqual([['Alpha', 3], ['Bravo', 1], ['Charlie', 2]]);
      expect(await grid.changes()).toMatchObject({ cells: [], insertedRows: [], removedRows: [2] });

      await grid.redoWithKeyboard();

      await expect(grid.cell(2, 0)).toHaveCount(0);
      await expect(grid.cell(0, 0)).toHaveText('Beta');
      await expect(grid.cell(0, 0)).not.toHaveClass(REMOVED);
      await expect(grid.cell(1, 0)).toHaveText('Charlie');
      await expect(grid.cell(1, 0)).toHaveClass(REMOVED);
      expect(await grid.appRows()).toEqual([['Beta', 1], ['Charlie', 2]]);
      expect(await grid.changes()).toMatchObject({ cells: [], removedRows: [1] });
    });
  });
});
