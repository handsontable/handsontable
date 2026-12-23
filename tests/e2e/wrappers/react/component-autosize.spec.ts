import { test, expect } from '../../../fixtures/test';
import { ReactComponentAutosizePage } from '../../../fixtures/pages/ReactComponentAutosizePage';

/**
 * AutoColumnSize and AutoRowSize measure a cell by rendering it into a hidden table. A React component was left
 * out of that table, so its column got the default width, and its row a header of the default height next to
 * content of another height.
 *
 * Core measures synchronously, mostly while React runs an effect of the wrapper, when React commits nothing. The
 * sizes therefore settle in a microtask, and every check here polls.
 */
test.describe('React component renderers and the auto-size plugins', () => {
  let grid: ReactComponentAutosizePage;

  test.beforeEach(({ page, theme, bundle }) => {
    grid = new ReactComponentAutosizePage(page, theme, bundle);
  });

  ['badge', 'strict', 'fixed', 'inline'].forEach((scenario) => {
    test(`fits the columns and the row headers to the components on mount (${scenario})`, async() => {
      await grid.goto(scenario);
      await grid.expectSizesToFit();

      expect(grid.errors).toEqual([]);
    });
  });

  test('fits a component that changed with its context', async() => {
    await grid.goto('badge');
    await grid.expectSizesToFit();

    const width = await grid.columnWidth(0);

    await grid.changeLabel('a longer label ');

    await expect.poll(() => grid.columnWidth(0)).toBeGreaterThan(width);
    await grid.expectSizesToFit();
    expect(grid.errors).toEqual([]);
  });

  test('fits the components after an edit and after a change of the data prop', async() => {
    await grid.goto('badge');
    await grid.expectSizesToFit();

    const width = await grid.columnWidth(0);

    await grid.setCell(1, 0, 'x'.repeat(40));

    await expect.poll(() => grid.columnWidth(0)).toBeGreaterThan(width);
    await grid.expectSizesToFit();

    await grid.setCell(1, 0, 'x');

    await expect.poll(() => grid.columnWidth(0)).toBe(width);

    await grid.loadLongerTexts();

    await expect.poll(() => grid.columnWidth(0)).toBeGreaterThan(width);
    await grid.expectSizesToFit();
    expect(grid.errors).toEqual([]);
  });

  test('fits the components of a grid that changed while it was hidden', async() => {
    await grid.goto('badge');
    await grid.expectSizesToFit();
    await grid.setHidden(true);
    await grid.setCell(1, 0, 'x'.repeat(40));
    await grid.setHidden(false);

    await grid.expectSizesToFit();
    expect(grid.errors).toEqual([]);
  });

  test('keeps the first row in view while it measures and when the content changes', async() => {
    await grid.goto('badge', 3000);
    await grid.scrollToRow(1500);

    // The positive control: rows are still being measured in idle tasks.
    expect(await grid.isMeasuring()).toBe(true);

    await grid.waitForSweepsToEnd();

    expect(await grid.firstVisibleRow()).toBe(1500);

    await grid.changeLabel('tall');
    await grid.waitForSweepsToEnd();
    await grid.expectSizesToFit();

    expect(await grid.firstVisibleRow()).toBe(1500);
    expect(grid.errors).toEqual([]);
  });

  test('autofits a column to its components on a double-click', async() => {
    await grid.goto('badge');
    await grid.expectSizesToFit();

    const width = await grid.columnWidth(0);

    await grid.autofitColumn(0);

    // A double-click on a column that fits already keeps its width.
    await expect.poll(() => grid.columnWidth(0)).toBe(width);
    await grid.expectSizesToFit();
    expect(grid.errors).toEqual([]);
  });

  test('stops measuring a component that updates its parent on each mount and shows it', async() => {
    await grid.goto('counting');
    await grid.waitForSweepsToEnd();

    // The count stands still only when the measurements ended.
    await expect.poll(async() => {
      const before = await grid.mountedCount();

      await grid.render();

      return (await grid.mountedCount()) - before;
    }).toBe(0);
    await grid.expectSizesToFit();
    expect(grid.errors).toEqual([]);
  });

  test('does not measure again for the ids React generates', async() => {
    await grid.goto('id');
    await grid.expectSizesToFit();
    await grid.waitForSweepsToEnd();

    const width = await grid.columnWidth(0);

    await grid.scrollToRow(50);
    await expect.poll(() => grid.firstVisibleRow()).toBe(50);

    expect(await grid.isMeasuring()).toBe(false);
    expect(await grid.columnWidth(0)).toBe(width);
    expect(grid.errors).toEqual([]);
  });

  test('widens the columns under a merged component', async() => {
    await grid.goto('merged');
    await grid.expectSizesToFit();

    expect(grid.errors).toEqual([]);
  });

  test('keeps the grid when a component below the viewport throws while it is measured', async() => {
    await grid.goto('throwing');

    await grid.expectSizesToFit();
  });

  test('fits a component once it stops suspending', async() => {
    await grid.goto('suspending');
    await grid.finishLoading();
    await expect(grid.badges.first()).toBeVisible();
    await grid.render();

    await grid.expectSizesToFit();
    expect(grid.errors).toEqual([]);
  });

  test('leaves the focus and the radio groups of the page alone', async() => {
    await grid.goto('focusing');
    await grid.outsideButton.focus();
    await grid.loadLongerTexts();
    await grid.expectSizesToFit();

    await expect(grid.outsideButton).toBeFocused();

    await grid.goto('radio');
    await grid.expectSizesToFit();
    await grid.changeLabel('x');
    await grid.render();

    await expect(grid.badges.first().locator('input').first()).toBeChecked();
  });

  test('reports nothing when the grid is removed before the components are measured', async() => {
    await grid.goto('badge');
    await grid.expectSizesToFit();
    await grid.editAndUnmount();

    await expect(grid.root).toBeEmpty();
    expect(grid.errors).toEqual([]);
  });
});
