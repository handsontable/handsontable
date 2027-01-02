import { test, expect } from '../fixtures/test';
import { FiltersAvailableConditionsPage } from '../fixtures/pages/FiltersAvailableConditionsPage';

const GRID_WITH_EMPTY_QUANTITIES = {
  data: [
    ['Apple', 5],
    ['Banana', null],
    ['Cherry', 0],
    ['Date', ''],
    ['Elderberry', 25],
    ['Fig', -3],
  ],
  colHeaders: ['Name', 'Qty'],
  columns: [
    { type: 'text' },
    { type: 'numeric' },
  ],
};

/**
 * An empty cell is not the number 0: numeric comparisons must not keep it.
 */
test.describe('Filters - empty cells in a numeric column', () => {
  let grid: FiltersAvailableConditionsPage;

  test.afterEach(() => {
    expect(grid.pageErrors).toEqual([]);
  });

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FiltersAvailableConditionsPage(page, theme, bundle);
    await grid.goto();
    await grid.rebuild(GRID_WITH_EMPTY_QUANTITIES);
    await grid.openMenu('Qty');
    await grid.openConditionSelect();
  });

  test('drops empty cells on "Less than"', async() => {
    await grid.pickCondition('Less than');
    await grid.typeConditionValue('10');
    await grid.confirmMenu();

    await expect.poll(() => grid.columnValues(1)).toEqual([5, 0, -3]);
  });

  test('drops empty cells on "Is between"', async() => {
    await grid.pickCondition('Is between');
    await grid.conditionInputs().nth(0).fill('-5');
    await grid.conditionInputs().nth(1).fill('10');
    await grid.confirmMenu();

    await expect.poll(() => grid.columnValues(1)).toEqual([5, 0, -3]);
  });

  test('still finds empty cells with "Is empty"', async() => {
    await grid.pickCondition('Is empty');
    await grid.confirmMenu();

    await expect.poll(() => grid.columnValues(1)).toEqual([null, '']);
  });
});
