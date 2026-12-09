import { test, expect, BUNDLES_TAG, CROSS_BROWSER_TAG } from '../fixtures/test';
import { PendingChangesFormulasPage } from '../fixtures/pages/PendingChangesFormulasPage';

const PENDING = /\bhtPendingCell\b/;
const REMOVED = /\bhtPendingRemoved\b/;

const COMMITTED_ROWS = [
  ['Bolts', 2, 10, '=B1*C1'],
  ['Nuts', 3, 20, '=B2*C2'],
  ['Washers', 4, 30, '=B3*C3'],
  ['Total', null, null, '=SUM(D1:D3)'],
];

/**
 * PendingChanges, stage 7: formulas are calculated from the pending values, so a total follows an edit at
 * once. Discard puts the results back, Save keeps them, and only the cell the user edited is a pending
 * change: the application's data gets the typed input, never a calculated value. The fixture holds Bolts
 * 2 x 10, Nuts 3 x 20, Washers 4 x 30 and a SUM of the values (200) in the last row. Edits are typed with
 * real key presses, undo and redo use the real shortcuts, so the spec runs on the engine legs too; it loads
 * HyperFormula, so it runs on both bundles. After each step that changes the pending layer the engine is
 * read back: it must hold what the grid shows, cell for cell.
 */
test.describe('pending changes and formulas', { tag: [BUNDLES_TAG, CROSS_BROWSER_TAG] }, () => {
  let grid: PendingChangesFormulasPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new PendingChangesFormulasPage(page, theme, bundle);
  });

  /**
   * Waits until the formula engine holds what the grid shows.
   */
  async function expectEngineOnGrid() {
    // One read of both per poll, so a failure prints the two side by side.
    await expect.poll(async() => {
      const { engine, grid: shown } = await grid.engineAndGrid();

      return JSON.stringify(engine) === JSON.stringify(shown) ? 'the engine holds what the grid shows' : { engine, shown };
    }).toBe('the engine holds what the grid shows');
  }

  test('a SUM follows a pending edit and returns on Discard', async() => {
    await grid.gotoFormulas();
    await expect(grid.cell(3, 3)).toHaveText('200');

    await grid.typeIntoCell(0, 1, '5');

    await expect(grid.cell(0, 1)).toHaveClass(PENDING);
    await expect(grid.cell(0, 3)).toHaveText('50');
    await expect(grid.cell(3, 3)).toHaveText('230');
    // The results are not pending changes.
    await expect(grid.cell(0, 3)).not.toHaveClass(PENDING);
    await expect(grid.cell(3, 3)).not.toHaveClass(PENDING);
    expect(await grid.pendingCells()).toEqual([{ physicalRow: 0, prop: 1, oldValue: 2, newValue: 5 }]);
    expect(await grid.appRows()).toEqual(COMMITTED_ROWS);
    await expectEngineOnGrid();

    expect(await grid.discard()).toBe(true);

    await expect(grid.cell(0, 1)).toHaveText('2');
    await expect(grid.cell(0, 3)).toHaveText('20');
    await expect(grid.cell(3, 3)).toHaveText('200');
    await expect(grid.cell(0, 1)).not.toHaveClass(PENDING);
    await expectEngineOnGrid();
    expect(await grid.afterChangeCalls()).toEqual([]);
    expect(await grid.appRows()).toEqual(COMMITTED_ROWS);
  });

  test('a later edit after a Discard is calculated from the committed values', async() => {
    await grid.gotoFormulas();
    await grid.typeIntoCell(0, 1, '5');
    await expect(grid.cell(3, 3)).toHaveText('230');
    expect(await grid.discard()).toBe(true);
    await expect(grid.cell(3, 3)).toHaveText('200');

    await grid.typeIntoCell(1, 1, '4');

    // 20 + 4 x 20 + 120: the discarded 5 is gone from the calculation.
    await expect(grid.cell(1, 3)).toHaveText('80');
    await expect(grid.cell(3, 3)).toHaveText('220');
    await expectEngineOnGrid();
  });

  test('Save keeps the results, writes the typed input and reports the edited cell only', async() => {
    await grid.gotoFormulas();
    await grid.typeIntoCell(0, 1, '5');
    await expect(grid.cell(3, 3)).toHaveText('230');

    expect(await grid.commitAsync()).toBe(true);

    await expect(grid.cell(3, 3)).toHaveText('230');
    await expect(grid.cell(0, 3)).toHaveText('50');
    await expect(grid.cell(0, 1)).not.toHaveClass(PENDING);
    // The input, not a calculated value: the formulas keep their text.
    expect(await grid.appRows()).toEqual([
      ['Bolts', 5, 10, '=B1*C1'],
      ...COMMITTED_ROWS.slice(1),
    ]);
    expect(await grid.afterChangeCalls()).toEqual([{ source: 'pendingChanges.commit', cells: [[0, 1]] }]);
    await expectEngineOnGrid();
  });

  test('Ctrl+Z after Save takes back the input and the SUM, and Ctrl+Y saves both again', async() => {
    await grid.gotoFormulas();
    await grid.typeIntoCell(0, 1, '5');
    await expect(grid.cell(3, 3)).toHaveText('230');
    expect(await grid.commitAsync()).toBe(true);
    await expect(grid.cell(0, 1)).not.toHaveClass(PENDING);

    await grid.undoWithKeyboard();

    await expect(grid.cell(0, 1)).toHaveText('2');
    await expect(grid.cell(0, 3)).toHaveText('20');
    await expect(grid.cell(3, 3)).toHaveText('200');
    await expect(grid.page.locator('.htPendingCell')).toHaveCount(0);
    expect(await grid.appRows()).toEqual(COMMITTED_ROWS);
    expect(await grid.pendingCells()).toEqual([]);
    await expectEngineOnGrid();

    await grid.redoWithKeyboard();

    await expect(grid.cell(0, 1)).toHaveText('5');
    await expect(grid.cell(3, 3)).toHaveText('230');
    await expect(grid.page.locator('.htPendingCell')).toHaveCount(0);
    expect(await grid.appRows()).toEqual([
      ['Bolts', 5, 10, '=B1*C1'],
      ...COMMITTED_ROWS.slice(1),
    ]);
    await expectEngineOnGrid();
  });

  test('a formula typed into a cell is pending as text, shows its result, and Discard restores the old value', async() => {
    await grid.gotoFormulas();
    await grid.typeIntoCell(0, 2, '=B1*100');

    await expect(grid.cell(0, 2)).toHaveText('200');
    await expect(grid.cell(0, 2)).toHaveClass(PENDING);
    await expect(grid.cell(0, 3)).toHaveText('400');
    await expect(grid.cell(3, 3)).toHaveText('580');
    await expect.poll(async() => (await grid.pendingCells()).map(cell => cell.newValue)).toEqual(['=B1*100']);
    expect(await grid.appRows()).toEqual(COMMITTED_ROWS);
    await expectEngineOnGrid();

    expect(await grid.discard()).toBe(true);

    await expect(grid.cell(0, 2)).toHaveText('10');
    await expect(grid.cell(0, 3)).toHaveText('20');
    await expect(grid.cell(3, 3)).toHaveText('200');
    await expect(grid.cell(0, 2)).not.toHaveClass(PENDING);
    await expectEngineOnGrid();
  });

  test('Save of a typed formula writes its text into the data, not its result', async() => {
    await grid.gotoFormulas();
    await grid.typeIntoCell(0, 2, '=B1*100');
    await expect(grid.cell(3, 3)).toHaveText('580');

    expect(await grid.commitAsync()).toBe(true);

    await expect(grid.cell(0, 2)).toHaveText('200');
    await expect(grid.cell(3, 3)).toHaveText('580');
    await expect(grid.cell(0, 2)).not.toHaveClass(PENDING);
    expect(await grid.appRows()).toEqual([
      ['Bolts', 2, '=B1*100', '=B1*C1'],
      ...COMMITTED_ROWS.slice(1),
    ]);
    await expectEngineOnGrid();
  });

  test('showPrevious crosses out the old raw value of a cell that became a formula, not its new result', async() => {
    await grid.gotoFormulas({ showPrevious: true });
    await grid.typeIntoCell(0, 2, '=B1*100');

    await expect(grid.cell(0, 2)).toHaveClass(PENDING);
    await expect(grid.previousValue(0, 2)).toHaveText('10');
    await expect(grid.newValue(0, 2)).toHaveText('200');
    await expect(grid.cell(3, 3)).toHaveText('580');
  });

  test('showPrevious crosses out the old formula text of an edited formula cell', async() => {
    await grid.gotoFormulas({ showPrevious: true });
    await grid.typeIntoCell(0, 3, '=B1*C1*2');

    await expect(grid.cell(0, 3)).toHaveClass(PENDING);
    await expect(grid.newValue(0, 3)).toHaveText('40');
    await expect(grid.previousValue(0, 3)).toHaveText('=B1*C1');
    await expect(grid.cell(3, 3)).toHaveText('220');

    expect(await grid.discard()).toBe(true);

    await expect(grid.cell(0, 3)).toHaveText('20');
    await expect(grid.cell(3, 3)).toHaveText('200');
    await expect(grid.previousValue(0, 3)).toHaveCount(0);
    await expectEngineOnGrid();
  });

  test('a server write to a cell a formula reads leaves the user\'s pending value in the calculation', async() => {
    await grid.gotoFormulas();
    await grid.typeIntoCell(0, 1, '5');
    await expect(grid.cell(3, 3)).toHaveText('230');

    // The server sets Bolts' quantity to 7 under the user's pending 5.
    await grid.serverWrite('setSourceDataAtCell', 0, 1, 7);

    await expect.poll(async() => (await grid.appRows())[0]).toEqual(['Bolts', 7, 10, '=B1*C1']);
    // The grid shows the user's 5, and the formulas are calculated from it, not from the server's 7.
    await expect(grid.cell(0, 1)).toHaveText('5');
    await expect(grid.cell(0, 1)).toHaveClass(PENDING);
    await expect(grid.cell(0, 3)).toHaveText('50');
    await expect(grid.cell(3, 3)).toHaveText('230');
    expect(await grid.pendingCells()).toEqual([{ physicalRow: 0, prop: 1, oldValue: 7, newValue: 5 }]);
    await expectEngineOnGrid();

    expect(await grid.discard()).toBe(true);

    // Discard goes back to the server's value.
    await expect(grid.cell(0, 1)).toHaveText('7');
    await expect(grid.cell(0, 3)).toHaveText('70');
    await expect(grid.cell(3, 3)).toHaveText('250');
    await expectEngineOnGrid();
  });

  test('a server write through setDataAtCell keeps the pending value in the calculation too', async() => {
    await grid.gotoFormulas();
    await grid.typeIntoCell(0, 1, '5');
    await expect(grid.cell(3, 3)).toHaveText('230');

    await grid.serverWrite('setDataAtCell', 0, 1, 7);

    await expect.poll(async() => (await grid.appRows())[0]).toEqual(['Bolts', 7, 10, '=B1*C1']);
    await expect(grid.cell(0, 1)).toHaveText('5');
    await expect(grid.cell(0, 3)).toHaveText('50');
    await expect(grid.cell(3, 3)).toHaveText('230');
    await expectEngineOnGrid();
  });

  test('a row marked for removal still counts in the SUM until Save, and Save rewrites the formulas', async() => {
    await grid.gotoFormulas();
    await grid.typeIntoCell(0, 1, '5');
    await expect(grid.cell(3, 3)).toHaveText('230');

    await grid.contextMenuOnCell(1, 0, 'Remove row');

    await expect(grid.cell(1, 0)).toHaveClass(REMOVED);
    // The marked row is still in the engine: 50 + 60 + 120.
    await expect(grid.cell(1, 3)).toHaveText('60');
    await expect(grid.cell(3, 3)).toHaveText('230');
    expect(await grid.appRows()).toEqual(COMMITTED_ROWS);

    expect(await grid.commitAsync()).toBe(true);

    // The row is gone, and the formulas below it read the rows they read before: 50 + 120.
    await expect(grid.cell(1, 0)).toHaveText('Washers');
    await expect(grid.cell(1, 3)).toHaveText('120');
    await expect(grid.cell(2, 3)).toHaveText('170');
    await expect(grid.cell(3, 0)).toHaveCount(0);
    expect(await grid.appRows()).toEqual([
      ['Bolts', 5, 10, '=B1*C1'],
      ['Washers', 4, 30, '=B2*C2'],
      ['Total', null, null, '=SUM(D1:D2)'],
    ]);
    expect(await grid.pendingCells()).toEqual([]);
    await expectEngineOnGrid();
  });
  test('Save of an edited formula that reads a marked row writes the formula rewritten for the removal', async() => {
    await grid.gotoFormulas();
    await grid.typeIntoCell(3, 3, '=SUM(D1:D3)+1');
    await expect(grid.cell(3, 3)).toHaveText('201');

    await grid.contextMenuOnCell(1, 0, 'Remove row');
    await expect(grid.cell(1, 0)).toHaveClass(REMOVED);
    await expect(grid.cell(3, 3)).toHaveText('201');

    expect(await grid.commitAsync()).toBe(true);

    // 20 + 120 + 1: the pending formula was saved and then rewritten for the removed row, in the data too.
    await expect(grid.cell(2, 3)).toHaveText('141');
    await expect(grid.cell(3, 0)).toHaveCount(0);
    expect(await grid.appRows()).toEqual([
      ['Bolts', 2, 10, '=B1*C1'],
      ['Washers', 4, 30, '=B2*C2'],
      ['Total', null, null, '=SUM(D1:D2)+1'],
    ]);
    expect(await grid.pendingCells()).toEqual([]);
    await expectEngineOnGrid();
  });

  test('keeps a pending edit, and its total in another sheet, through a sheet switch and back', async() => {
    await grid.gotoFormulas({ sheets: true });

    await grid.typeIntoCell(0, 1, '5');

    await expect(grid.cell(0, 1)).toHaveClass(PENDING);
    await expect(grid.cell(3, 3)).toHaveText('230');

    await grid.clickSheetTab('Summary');

    // The other sheet reads the pending value through the engine.
    await expect(grid.cell(0, 3)).toHaveText('230');
    await expect(grid.cell(0, 3)).not.toHaveClass(PENDING);

    await grid.clickSheetTab('Items');

    await expect(grid.cell(0, 1)).toHaveText('5');
    await expect(grid.cell(0, 1)).toHaveClass(PENDING);
    await expect(grid.cell(3, 3)).toHaveText('230');
    expect(await grid.pendingCells()).toEqual([{ physicalRow: 0, prop: 1, oldValue: 2, newValue: 5 }]);
    expect(await grid.appRows()).toEqual(COMMITTED_ROWS);
    await expectEngineOnGrid();

    expect(await grid.discard()).toBe(true);

    await expect(grid.cell(0, 1)).toHaveText('2');
    await grid.clickSheetTab('Summary');
    await expect(grid.cell(0, 3)).toHaveText('200');
  });
});
