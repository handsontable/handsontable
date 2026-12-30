import { test, expect } from '../fixtures/test';
import { FiltersValueListPage } from '../fixtures/pages/FiltersValueListPage';

/**
 * A query tests the rows the grid shows. A match in a row that was filtered out before the next query
 * kept its mark, and the row came back highlighted although the search box was already empty.
 */
test.describe('Search - highlights in filtered-out rows', () => {
  test('clears the highlight of a row that was filtered out when the search was cleared',
    async({ page, theme, bundle }) => {
      const grid = new FiltersValueListPage(page, theme, bundle);
      const search = (query: string) => page.evaluate((value) => {
        const { hot } = window as unknown as {
          hot: { getPlugin(name: string): { query(text: string): void }, render(): void }
        };

        hot.getPlugin('search').query(value);
        hot.render();
      }, query);

      await grid.goto();
      await page.evaluate(() => (window as unknown as {
        hot: { updateSettings(settings: object): void }
      }).hot.updateSettings({ search: true }));

      await search('Charlie');
      await expect(grid.cell(2, 0)).toHaveClass(/htSearchResult/);

      await grid.openMenu('Color');
      await grid.uncheckValue('Blue');
      await grid.confirmMenu();
      expect(await grid.columnValues(0)).toEqual(['Alice', 'Bob', 'Dave', 'Eve']);

      await search('');

      await grid.openMenu('Color');
      await grid.checkValue('Blue');
      await grid.confirmMenu();

      await expect(grid.cell(2, 0)).toHaveText('Charlie');
      await expect(grid.cell(2, 0)).not.toHaveClass(/htSearchResult/);
    });
});
