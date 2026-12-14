import { test, expect, THEMES_TAG } from '../fixtures/test';
import { MenuScrollPage } from '../fixtures/pages/MenuScrollPage';

/**
 * The "filter by value" list draws a window of its rows and keeps the scroll height of the whole
 * list with space sized from the height of a drawn row. When that height is not the one the rows
 * render at, the list scrolls past its last value or stops before it (DEV-2515, found when the list
 * was a nested grid whose row height came from the theme variables).
 *
 * The check is the invariant, not the numbers: every value is one row tall, so the range is the
 * value count times the rendered row height. It holds in every theme.
 */
test.describe('filters by-value list', { tag: THEMES_TAG }, () => {
  test('scroll range matches the number of items it holds', async({ page, theme, bundle }) => {
    const grid = new MenuScrollPage(page, theme, bundle);

    await grid.goto();
    await grid.openDropdownMenu(1);

    // The list measures its row once it is shown, so wait for the metrics to be readable.
    await expect.poll(async () => {
      const { itemCount, rowHeight } = await grid.readFilterValueListMetrics();

      return itemCount > 0 && rowHeight > 0;
    }).toBe(true);

    const metrics = await grid.readFilterValueListMetrics();

    expect(metrics.itemCount).toBeGreaterThan(0);
    expect(metrics.rowHeight).toBeGreaterThan(0);

    // Two pixels of tolerance for rounding, and bounded below too: a range short of its content
    // cannot reach the last item.
    expect(metrics.scrollRange).toBeLessThanOrEqual(metrics.itemCount * metrics.rowHeight + 2);
    expect(metrics.scrollRange).toBeGreaterThanOrEqual(metrics.itemCount * metrics.rowHeight - 2);
  });
});
