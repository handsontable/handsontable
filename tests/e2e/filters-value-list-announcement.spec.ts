import { test, expect } from '../fixtures/test';
import { politeAnnouncements, recordAnnouncements, settleAnnouncements } from '../fixtures/announcements';
import { FiltersValueListPage } from '../fixtures/pages/FiltersValueListPage';

/**
 * A search in the "filter by value" list changes the list while the focus stays in the search input,
 * so a screen reader user hears nothing of it unless the grid says so (WCAG 4.1.3). After each search
 * the grid announces, politely, how many of the column's values the list shows.
 */
test.describe('filters value list – the search announces how many values are left', () => {
  let grid: FiltersValueListPage;

  test.beforeEach(async({ page, theme, bundle }) => {
    grid = new FiltersValueListPage(page, theme, bundle);
    // The recorder goes in before the page loads: it watches the live regions from their first write.
    await recordAnnouncements(page);
    await grid.goto();
  });

  for (const searchMode of ['show', 'apply']) {
    test(`says the count after each search (searchMode: ${searchMode})`, async({ page }) => {
      await grid.updateSettings(`{ filters: { searchMode: '${searchMode}' } }`);
      await grid.openMenuWithKeyboard(0, 0);
      await settleAnnouncements(page);

      // Opening the menu says nothing about the list: nothing was searched.
      expect((await politeAnnouncements(page)).filter(message => message.includes('values shown'))).toEqual([]);

      // "v" matches Dave and Eve out of the five names.
      await grid.searchValues('v');
      await expect(grid.valueList).toHaveCount(2);
      await settleAnnouncements(page);
      expect((await politeAnnouncements(page)).at(-1)).toBe('2 of 5 values shown');
      // The focus did not move: the message is the only way to learn of the change.
      await expect(grid.searchInput).toBeFocused();

      await grid.searchValues('nothing matches this');
      await expect(grid.valueList).toHaveCount(0);
      await settleAnnouncements(page);
      expect((await politeAnnouncements(page)).at(-1)).toBe('0 of 5 values shown');

      await grid.searchValues('');
      await expect(grid.valueList).toHaveCount(5);
      await settleAnnouncements(page);
      expect((await politeAnnouncements(page)).at(-1)).toBe('5 of 5 values shown');
    });
  }
});
