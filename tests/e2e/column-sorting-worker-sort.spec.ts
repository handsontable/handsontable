import { test, expect, THEMES_TAG, BUNDLES_TAG } from '../fixtures/test';
import { WorkerSortPage } from '../fixtures/pages/WorkerSortPage';

const ROWS = 12000;

test.describe('a header sort that compares its values in a web worker', { tag: [THEMES_TAG, BUNDLES_TAG] }, () => {
  let grid: WorkerSortPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new WorkerSortPage(page, theme, bundle);
    await grid.goto();
  });

  test('gives the order of the main thread sort, with the grid on hold while the worker sorts', async() => {
    await grid.headerLabel('C').click();
    await expect.poll(() => grid.sortConfig()).toEqual([{ column: 2, sortOrder: 'asc' }]);
    await expect.poll(() => grid.isOnHold()).toBe(false);

    const mainThreadOrder = await grid.rowOrder();

    expect(mainThreadOrder).toHaveLength(ROWS);
    expect(await grid.firstValues(2, 3)).toEqual(['C1', 'C10', 'C100']);

    await grid.clearSort();

    const startOrder = await grid.rowOrder();

    expect(startOrder.slice(0, 3)).toEqual([0, 1, 2]);

    await grid.holdWorkerAnswers();
    await grid.setWorkerSort(true);
    await grid.clearHoldLog();
    await grid.headerLabel('C').click();

    await expect.poll(() => grid.workerCounts()).toEqual({ started: 1, posted: 1, terminated: 0, heldAnswers: 1 });
    expect(await grid.isOnHold()).toBe(true);
    expect(await grid.isWorkerSortRunning()).toBe(true);
    expect(await grid.holdMarkers()).toMatchObject({ ariaBusy: 'true', held: true, spinner: true });
    expect(await grid.sortConfig()).toEqual([]);
    expect(await grid.rowOrder()).toEqual(startOrder);

    await grid.releaseWorkerAnswers();

    await expect.poll(() => grid.sortConfig()).toEqual([{ column: 2, sortOrder: 'asc' }]);
    expect(await grid.rowOrder()).toEqual(mainThreadOrder);
    expect(await grid.firstValues(2, 3)).toEqual(['C1', 'C10', 'C100']);
    await expect(grid.cell(0, 2)).toHaveText('C1');
    await expect.poll(() => grid.isOnHold()).toBe(false);
    expect(await grid.isWorkerSortRunning()).toBe(false);
    expect((await grid.holdLog()).map(entry => entry.hook)).toEqual(['beforeHold', 'afterHold', 'afterRelease']);
  });

  test('sorts the next order of the same column in the worker too', async() => {
    await grid.setWorkerSort(true);
    await grid.headerLabel('C').click();
    await expect.poll(() => grid.sortConfig()).toEqual([{ column: 2, sortOrder: 'asc' }]);
    await expect.poll(() => grid.isOnHold()).toBe(false);

    await grid.select(0, 0);
    await grid.headerLabel('C').click();
    await expect.poll(() => grid.sortConfig()).toEqual([{ column: 2, sortOrder: 'desc' }]);
    await expect.poll(() => grid.firstValues(2, 3)).toEqual(['C9999', 'C9998', 'C9997']);
    await expect.poll(() => grid.isOnHold()).toBe(false);
  });

  test('keeps the rows and ends the hold when the sort is canceled during the wait', async() => {
    await grid.holdWorkerAnswers();
    await grid.setWorkerSort(true);

    const startOrder = await grid.rowOrder();

    await grid.headerLabel('C').click();
    await expect.poll(() => grid.workerCounts()).toMatchObject({ posted: 1, heldAnswers: 1 });
    expect(await grid.isOnHold()).toBe(true);

    expect(await grid.cancelWorkerSort()).toBe(true);

    expect(await grid.isOnHold()).toBe(false);
    expect(await grid.isWorkerSortRunning()).toBe(false);
    expect((await grid.workerCounts()).terminated).toBe(1);

    await grid.releaseWorkerAnswers();

    expect(await grid.sortConfig()).toEqual([]);
    expect(await grid.rowOrder()).toEqual(startOrder);
    await expect(grid.cell(0, 2)).toHaveText('C12000');

    await grid.headerLabel('C').click();
    await expect.poll(() => grid.sortConfig()).toEqual([{ column: 2, sortOrder: 'asc' }]);
    await expect.poll(() => grid.firstValues(2, 3)).toEqual(['C1', 'C10', 'C100']);
    expect((await grid.workerCounts()).started).toBe(2);
  });
});
