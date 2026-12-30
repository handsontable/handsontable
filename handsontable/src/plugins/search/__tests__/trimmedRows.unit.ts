import Handsontable from '../../../index';
import type { HotInstance } from '../../../core/types';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

describe('Search: marks in trimmed rows', () => {
  let container: HTMLElement;
  let hot: HotInstance | null = null;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  /**
   * Builds a grid with one matching row per fruit.
   *
   * @param {object} [settings] Settings merged over the defaults.
   * @returns {object} The Handsontable instance.
   */
  function buildGrid(settings: Record<string, unknown> = {}): HotInstance {
    hot = new Handsontable(container, {
      data: [['Red', 'apple'], ['Green', 'pear'], ['Red', 'plum']],
      search: true,
      trimRows: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    }) as unknown as HotInstance;

    return hot;
  }

  it('should clear a match in a filtered-out row when the next query runs', () => {
    const grid = buildGrid({ filters: true });
    const search = grid.getPlugin('search');
    const filters = grid.getPlugin('filters');

    search.query('pear');
    filters.addCondition(0, 'eq', ['Red']);
    filters.filter();
    search.query('apple');
    filters.clearConditions();
    filters.filter();

    expect(grid.getCellMeta(0, 1).isSearchResult).toBe(true);
    expect(grid.getCellMeta(1, 1).isSearchResult).toBe(false);
    expect(grid.getCell(1, 1)!.className).not.toContain('htSearchResult');
  });

  it('should clear a match in a trimmed row when every row is trimmed', () => {
    const grid = buildGrid();
    const search = grid.getPlugin('search');
    const trimRows = grid.getPlugin('trimRows');

    search.query('pear');
    trimRows.trimRows([0, 1, 2]);
    grid.render();
    search.query('');
    trimRows.untrimAll();
    grid.render();

    expect(grid.getCellMeta(1, 1).isSearchResult).toBe(false);
  });

  it('should clear a match under a collapsed parent when the next query runs', () => {
    const grid = buildGrid({
      data: [{ name: 'Fruit', __children: [{ name: 'pear' }] }, { name: 'Other', __children: [{ name: 'fig' }] }],
      nestedRows: true,
      trimRows: false,
    });
    const search = grid.getPlugin('search');
    const { collapsingUI } = grid.getPlugin('nestedRows') as unknown as {
      collapsingUI: { collapseChildren(row: number): void, expandChildren(row: number): void }
    };

    search.query('pear');
    collapsingUI.collapseChildren(0);

    expect(grid.countRows()).toBe(3);

    search.query('');
    collapsingUI.expandChildren(0);

    expect(grid.getDataAtCell(1, 0)).toBe('pear');
    expect(grid.getCellMeta(1, 0).isSearchResult).toBe(false);
  });

  it('should clear a match in a trimmed row when a custom callback calls the default one', () => {
    const grid = buildGrid();
    const search = grid.getPlugin('search');
    const trimRows = grid.getPlugin('trimRows');
    const defaultCallback = search.getCallback();

    search.query('pear');
    trimRows.trimRow(1);
    grid.render();
    search.query('apple', (...args) => defaultCallback(...args));
    trimRows.untrimAll();
    grid.render();

    expect(grid.getCellMeta(1, 1).isSearchResult).toBe(false);
  });

  it('should clear a match when a custom callback calls the default one and every row is trimmed', () => {
    const grid = buildGrid();
    const search = grid.getPlugin('search');
    const trimRows = grid.getPlugin('trimRows');
    const defaultCallback = search.getCallback();

    search.query('pear');
    trimRows.trimRows([0, 1, 2]);
    grid.render();
    search.query('', (...args) => defaultCallback(...args));
    trimRows.untrimAll();
    grid.render();

    expect(grid.getCellMeta(1, 1).isSearchResult).toBe(false);
  });

  it('should clear a match in a trimmed row when only a column uses the default callback', () => {
    const grid = buildGrid();
    const search = grid.getPlugin('search');
    const trimRows = grid.getPlugin('trimRows');

    grid.updateSettings({ columns: [{}, { search: { callback: search.getCallback() } }] });
    search.query('pear');
    trimRows.trimRow(1);
    grid.render();
    search.query('apple', () => {});
    trimRows.untrimAll();
    grid.render();

    expect(grid.getCellMeta(0, 1).isSearchResult).toBe(true);
    expect(grid.getCellMeta(1, 1).isSearchResult).toBe(false);
  });

  it('should keep every match when a custom callback does not call the default one', () => {
    const grid = buildGrid();
    const search = grid.getPlugin('search');
    const trimRows = grid.getPlugin('trimRows');

    search.query('p');
    trimRows.trimRow(1);
    grid.render();
    search.query('plum', () => {});
    trimRows.untrimAll();
    grid.render();

    expect([0, 1, 2].map(row => grid.getCellMeta(row, 1).isSearchResult)).toEqual([true, true, true]);
  });

  it('should keep a match when its row is trimmed and comes back with no query in between', () => {
    const grid = buildGrid();
    const trimRows = grid.getPlugin('trimRows');

    grid.getPlugin('search').query('pear');
    trimRows.trimRow(1);
    grid.render();
    trimRows.untrimAll();
    grid.render();

    expect(grid.getCellMeta(1, 1).isSearchResult).toBe(true);
  });
});
