import { test, expect } from '../fixtures/test';
import { PendingChangesPage } from '../fixtures/pages/PendingChangesPage';

/**
 * PendingChanges, stage 1: an edit typed into a cell stays out of the application's data and holds back
 * `afterChange` until `commit()`, and `discard()` drops it. The unit suite covers the API in depth; this
 * spec proves the same through real key presses on a built bundle.
 */
test.describe('pending changes', () => {
  let grid: PendingChangesPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new PendingChangesPage(page, theme, bundle);
    await grid.goto();
  });

  test('a typed edit shows in the cell and stays out of the data until commit()', async() => {
    await grid.typeIntoCell(0, 0, 'Zulu');

    await expect(grid.cell(0, 0)).toHaveText('Zulu');
    // The edit reached the pending layer, so the two reads below are not a race with it.
    await expect.poll(() => grid.pendingCells())
      .toEqual([{ physicalRow: 0, prop: 'name', oldValue: 'Alpha', newValue: 'Zulu' }]);
    expect(await grid.afterChangeSources()).toEqual([]);
    expect(await grid.appValue(0, 'name')).toBe('Alpha');

    expect(await grid.commit()).toBe(true);

    expect(await grid.afterChangeSources()).toEqual(['pendingChanges.commit']);
    expect(await grid.appValue(0, 'name')).toBe('Zulu');
    expect(await grid.pendingCells()).toEqual([]);
    await expect(grid.cell(0, 0)).toHaveText('Zulu');
  });

  test('discard() after a commit puts the committed value back and fires no afterChange', async() => {
    await grid.typeIntoCell(0, 0, 'Zulu');
    await expect.poll(() => grid.pendingCells()).toHaveLength(1);
    expect(await grid.commit()).toBe(true);

    // Enter moved the selection down a row; ArrowUp brings it back without a second click on the cell.
    await grid.page.keyboard.press('ArrowUp');
    await grid.typeIntoSelected('Yankee');
    await expect(grid.cell(0, 0)).toHaveText('Yankee');
    await expect.poll(() => grid.pendingCells())
      .toEqual([{ physicalRow: 0, prop: 'name', oldValue: 'Zulu', newValue: 'Yankee' }]);

    expect(await grid.discard()).toBe(true);

    await expect(grid.cell(0, 0)).toHaveText('Zulu');
    expect(await grid.appValue(0, 'name')).toBe('Zulu');
    expect(await grid.pendingCells()).toEqual([]);
    expect(await grid.afterChangeSources()).toEqual(['pendingChanges.commit']);
  });

  test('a numeric edit reaches getChanges() once its validator has answered', async() => {
    await grid.typeIntoCell(1, 1, '42');

    // A numeric cell is validated, and the value reaches the pending layer a task after the key.
    await expect.poll(() => grid.pendingCells())
      .toEqual([{ physicalRow: 1, prop: 'qty', oldValue: 2, newValue: 42 }]);
    await expect(grid.cell(1, 1)).toHaveText('42');
    expect(await grid.appValue(1, 'qty')).toBe(2);
    expect(await grid.afterChangeSources()).toEqual([]);
  });
});
