import Handsontable from '../../../../../base';
import { TEST_LICENSE_KEY } from '../../../../../../test/helpers/licenseKey';
import type { HotInstance } from '../../../../../core/types';
import type { PivotConfig } from '../../../engine';
import { generateSales } from '../../../engine/__tests__/fixtures';
import type { PivotController } from '../../../controller/controller';
import { mountPivot, removeFreshMounts } from '../../../__tests__/helpers/mount';
import type { MountedPivot } from '../../../__tests__/helpers/mount';

const SEPARATOR_NAME = '---------';
/**
 * The main aggregations of a number field; the rest sit under "More".
 */
const MAIN = ['Sum', 'Count', 'Distinct Count', 'Average', 'Median', 'Min', 'Max'];
const MORE = ['Product', 'Count Numbers', 'StdDev', 'StdDevp', 'Var', 'Varp'];
/**
 * The own items of a value header: the aggregations, "More", "Show values as", and "Remove".
 */
const VALUE_ITEMS = [...MAIN, 'More', SEPARATOR_NAME, 'Show values as', SEPARATOR_NAME, 'Remove'];
/**
 * The start of "Show values as": No Calculation and the five total types.
 */
const TOTAL_SHOW_AS = [
  'No Calculation', '% of Grand Total', '% of Column Total', '% of Row Total', '% of Parent Row Total',
  '% of Parent Column Total',
];
/**
 * The class of the menu button the DropdownMenu plugin puts on a header.
 */
const BUTTON_SELECTOR = '.changeType';
/**
 * The settings the header menu tests add to the source grid: a column menu, and room for the columns.
 */
const SETTINGS = { dropdownMenu: true, width: 3000, height: 800 };

/**
 * An item of an open column menu.
 */
interface Item {
  key: string;
  name: string;
  checked?: boolean;
  submenu?: { items: Item[] };
}

/**
 * The parts of the DropdownMenu plugin the tests call.
 */
interface DropdownApi {
  enabled: boolean;
  menu: { isOpened(): boolean; hotMenu?: { getSourceData(): unknown[] } } | null;
  open(position: { top: number; left: number }): void;
  close(): void;
  executeCommand(key: string): void;
}

/**
 * The parts of the Filters plugin of the source grid the tests call.
 */
interface FiltersApi {
  clearConditions(): void;
  filter(): void;
  exportConditions(): unknown[];
}

/**
 * Returns the DropdownMenu plugin of a grid.
 *
 * @param {HotInstance} grid The grid.
 * @returns {DropdownApi}
 */
function dropdown(grid: HotInstance): DropdownApi {
  return grid.getPlugin('dropdownMenu') as unknown as DropdownApi;
}

/**
 * Opens the column menu of a header the way a press on its button does (the column selected from
 * that header row), and returns the items of the menu.
 *
 * @param {HotInstance} grid The grid.
 * @param {number} row The header row: -1 is the row next to the cells.
 * @param {number} column The visual column.
 * @returns {Item[]}
 */
function openMenu(grid: HotInstance, row: number, column: number): Item[] {
  if (dropdown(grid).menu?.isOpened()) {
    dropdown(grid).close();
  }

  grid.selectColumns(column, column, row);
  dropdown(grid).open({ top: 0, left: 0 });

  return (dropdown(grid).menu?.hotMenu?.getSourceData() ?? []) as Item[];
}

const names = (items: Item[]) => items.map(i => i.name);
// The items of the grid's own plugins may have no string key.
const pivotEntries = (items: Item[]) => items.filter(i => typeof i.key === 'string' && i.key.startsWith('pivot'));

/**
 * Returns the items of the submenu at a path of item names.
 *
 * @param {Item[]} items The items of the menu.
 * @param {...string} path The names of the submenu parents, from the top level.
 * @returns {Item[]}
 */
function submenu(items: Item[], ...path: string[]): Item[] {
  return path.reduce((level, name) => level.find(i => i.name === name)?.submenu?.items ?? [], items);
}

/**
 * Runs an item of the open menu by its key path, then closes the menu.
 *
 * @param {HotInstance} grid The grid.
 * @param {string} key The key path of the item.
 */
function run(grid: HotInstance, key: string): void {
  dropdown(grid).executeCommand(key);
  dropdown(grid).close();
}

/**
 * Shows the pivot view with `region` in rows and the given layout keys.
 *
 * @param {PivotController} controller The pivot controller.
 * @param {object} partial The config keys to set.
 * @returns {HotInstance} The nested grid of the pivot view.
 */
function pivotWith(controller: PivotController, partial: Partial<PivotConfig>): HotInstance {
  controller.setConfig({ rows: ['region'], ...partial });
  controller.enablePivot();

  return controller.getGrids().pivot;
}

/**
 * Returns the index of the source column of a field.
 *
 * @param {HotInstance} raw The source grid.
 * @param {string} field The field key.
 * @returns {number}
 */
function columnOf(raw: HotInstance, field: string): number {
  return raw.propToCol(field) as number;
}

// Drop what fresh mounts left behind; the shared grid lives in a `data-shared` host until its afterAll.
afterEach(removeFreshMounts);

describe('Pivot header menu', () => {
  describe('on a shared grid', () => {
    let shared: MountedPivot;
    let layout: PivotConfig;
    const host = document.createElement('div');

    host.dataset.shared = '';

    beforeAll(() => {
      document.body.appendChild(host);
      shared = mountPivot(SETTINGS, host);
      layout = shared.controller.getConfig();
    });

    // Each test starts from the mounted layout with the source grid shown, no menu open, no
    // selection, and no filters.
    beforeEach(() => {
      const { raw, controller } = shared;
      const { pivot } = controller.getGrids();
      const filters = raw.getPlugin('filters') as unknown as FiltersApi;

      [raw, pivot].forEach((grid) => {
        if (dropdown(grid).menu?.isOpened()) {
          dropdown(grid).close();
        }

        grid.deselectCell();
        grid.unlisten();
      });

      if (filters.exportConditions().length > 0) {
        filters.clearConditions();
        filters.filter();
      }

      controller.disablePivot();
      controller.setConfig({ dateGroups: {}, totals: undefined, ...layout });
    });

    afterAll(() => {
      shared.raw.destroy();
      host.remove();
    });

    it('draws the menu button only on the bottom header row', () => {
      const { controller } = shared;
      const pivot = pivotWith(
        controller, { columns: ['category', 'country'], values: [{ field: 'revenue', aggregation: 'sum' }] }
      );
      const hasButton = (row: number, column: number) => !!pivot.getCell(row, column, true)
        ?.querySelector(BUTTON_SELECTOR);

      expect(pivot.view.getColumnHeadersCount()).toBe(3);
      expect(hasButton(-1, 1)).toBe(true);
      expect(hasButton(-2, 1)).toBe(false);
      expect(hasButton(-3, 1)).toBe(false);
    });

    it('leaves no button on a header that stopped being the bottom row', () => {
      const { controller } = shared;
      const pivot = pivotWith(controller, { values: [{ field: 'revenue', aggregation: 'sum' }] });

      controller.setConfig({ columns: ['category', 'country'] });

      const buttons = (row: number) => [0, 1, 2]
        .filter(column => !!pivot.getCell(row, column, true)?.querySelector(BUTTON_SELECTOR));

      expect(buttons(-3)).toEqual([]);
      expect(buttons(-2)).toEqual([]);
      expect(buttons(-1)).toEqual([0, 1, 2]);
    });

    it('draws no menu button on a header whose menu would be empty', () => {
      const { controller } = shared;
      const hasButton = (pivot: HotInstance, column: number) => !!pivot.getCell(-1, column, true)
        ?.querySelector(BUTTON_SELECTOR);

      // No row fields: the Row labels header has nothing to offer; the value header has its value.
      let pivot = pivotWith(controller, { rows: [], columns: [], values: [{ field: 'revenue', aggregation: 'sum' }] });

      expect(controller.getHeaderRole(-1, 0)).toEqual({ kind: 'rowLabels' });
      expect(hasButton(pivot, 0)).toBe(false);
      expect(hasButton(pivot, 1)).toBe(true);

      // Rows only, no values: the implicit Count of records has no items and no column fields to list.
      pivot = pivotWith(controller, { rows: ['region'], columns: [], values: [] });
      expect(controller.getHeaderRole(-1, 1)).toEqual({ kind: 'value' });
      expect(hasButton(pivot, 0)).toBe(true);
      expect(hasButton(pivot, 1)).toBe(false);

      // The button comes back once the header has items again.
      controller.setConfig({ rows: ['region'], values: [{ field: 'revenue', aggregation: 'sum' }] });
      expect(hasButton(pivot, 1)).toBe(true);
    });

    it('puts one Pivot submenu at the end of the column menu of the source grid', () => {
      const { raw } = shared;
      const items = openMenu(raw, -1, columnOf(raw, 'category'));
      const entry = items.at(-1);

      expect(entry).toMatchObject({ key: 'pivot', name: 'Pivot' });
      expect(pivotEntries(items)).toHaveLength(1);
      expect(names(entry?.submenu?.items ?? [])).toEqual(['Add to Rows', 'Add to Columns', 'Add to Values']);
      expect(items.slice(0, -1).some(i => i.key === 'filter_by_value')).toBe(true);
    });

    it('Add to Rows sets the rows and turns the pivot on (from an empty, reset config)', () => {
      const { raw, controller } = shared;

      controller.reset();
      openMenu(raw, -1, columnOf(raw, 'category'));
      run(raw, 'pivot:add_to_rows');

      expect(controller.isPivotOn()).toBe(true);
      expect(controller.getConfig()).toMatchObject({ rows: ['category'], columns: [], values: [] });
    });

    it('Add to Values adds a value from the source grid (from an empty, reset config)', () => {
      const { raw, controller } = shared;

      controller.reset();
      openMenu(raw, -1, columnOf(raw, 'units'));
      run(raw, 'pivot:add_to_values:agg_avg');

      expect(controller.getConfig().values).toEqual([{ field: 'units', aggregation: 'avg' }]);
      expect(controller.isPivotOn()).toBe(true);
    });

    it('Add to Values on the source grid lists the main aggregations and More', () => {
      const { raw, controller } = shared;

      controller.reset();

      const items = submenu(openMenu(raw, -1, columnOf(raw, 'revenue')), 'Pivot', 'Add to Values');

      expect(names(items)).toEqual([...MAIN, 'More']);
      expect(names(submenu(items, 'More'))).toEqual(MORE);
      run(raw, 'pivot:add_to_values:agg_more:agg_product');

      expect(controller.getConfig().values).toEqual([{ field: 'revenue', aggregation: 'product' }]);
    });

    it('Remove on the source grid takes the field out and keeps the pivot on', () => {
      const { raw, controller } = shared;

      controller.setConfig({ rows: ['category'], columns: [], values: [{ field: 'revenue', aggregation: 'sum' }] });
      controller.enablePivot();
      expect(names(submenu(openMenu(raw, -1, columnOf(raw, 'category')), 'Pivot'))).toContain('Remove');
      run(raw, 'pivot:remove');

      expect(controller.getConfig()).toMatchObject({ rows: [], values: [{ field: 'revenue', aggregation: 'sum' }] });
      expect(controller.isPivotOn()).toBe(true);
    });

    it('an aggregation item changes the aggregation of a value header in the pivot view', () => {
      const { controller } = shared;
      const pivot = pivotWith(controller, {
        columns: ['category'],
        values: [{ field: 'revenue', aggregation: 'sum' }, { field: 'units', aggregation: 'sum' }],
      });
      // Category with two values: -1 is the value label row; column 2 is "Sum of Units" under the
      // first category.
      const items = openMenu(pivot, -1, 2);

      expect(names(items)).toEqual([...VALUE_ITEMS, SEPARATOR_NAME, 'Category']);
      expect(items.filter(i => i.checked).map(i => i.name)).toEqual(['Sum']);
      run(pivot, 'agg_avg');

      expect(controller.getConfig().values)
        .toEqual([{ field: 'revenue', aggregation: 'sum' }, { field: 'units', aggregation: 'avg' }]);
    });

    describe('aggregations and Show values as on a value header', () => {
      // Region × Category with two values: -1 is the value label row; column 2 is "Sum of Units"
      // under the first category.
      const twoValues: Partial<PivotConfig> = {
        columns: ['category'],
        values: [{ field: 'revenue', aggregation: 'sum' }, { field: 'units', aggregation: 'sum' }],
      };
      const header = (pivot: HotInstance, column: number) => pivot.getColHeader(column, -1);

      it('changes the aggregation to Distinct Count, and the header label follows', () => {
        const { controller } = shared;
        const pivot = pivotWith(controller, twoValues);

        openMenu(pivot, -1, 2);
        run(pivot, 'agg_distinctCount');

        expect(controller.getConfig().values[1]).toEqual({ field: 'units', aggregation: 'distinctCount' });
        expect(header(pivot, 2)).toBe('Distinct Count of Units');
      });

      it('changes the aggregation to one under More', () => {
        const { controller } = shared;
        const pivot = pivotWith(controller, twoValues);

        expect(names(submenu(openMenu(pivot, -1, 2), 'More'))).toEqual(MORE);
        run(pivot, 'agg_more:agg_stdDev');

        expect(controller.getConfig().values[1]).toEqual({ field: 'units', aggregation: 'stdDev' });
        expect(header(pivot, 2)).toBe('StdDev of Units');
      });

      it('sets % of Grand Total, and the header label gets the suffix', () => {
        const { controller } = shared;
        const pivot = pivotWith(controller, twoValues);

        expect(names(submenu(openMenu(pivot, -1, 2), 'Show values as'))).toContain('% of Grand Total');
        run(pivot, 'show_as:show_as_percentOfGrandTotal');

        expect(controller.getConfig().values[1])
          .toEqual({ field: 'units', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } });
        expect(header(pivot, 2)).toBe('Sum of Units (% of Grand Total)');
      });

      it('lists every calculation with its base fields and base items, and No Calculation clears a choice', () => {
        const { controller } = shared;
        const showAs = { type: 'differenceFrom' as const, field: 'category', item: { kind: 'previous' as const } };
        const pivot = pivotWith(controller, {
          ...twoValues,
          values: [{ field: 'revenue', aggregation: 'sum' }, { field: 'units', aggregation: 'sum', showAs }],
        });
        const show = submenu(openMenu(pivot, -1, 2), 'Show values as');
        const baseItems = submenu(show, 'Difference From', 'Category');

        expect(names(show).slice(0, TOTAL_SHOW_AS.length)).toEqual(TOTAL_SHOW_AS);
        expect(names(submenu(show, 'Difference From'))).toEqual(['Region', 'Category']);
        expect(names(baseItems).slice(0, 3)).toEqual(['(previous)', '(next)', SEPARATOR_NAME]);
        expect(names(baseItems).slice(3))
          .toEqual(controller.getFieldItems('category', 50).items.map(entry => entry.label));
        expect(baseItems.filter(i => i.checked).map(i => i.name)).toEqual(['(previous)']);
        // The parent of a submenu carries no check of its own: its renderer draws the mark.
        expect(show.find(i => i.name === 'Difference From')).not.toHaveProperty('checked');

        run(pivot, 'show_as:show_as_none');

        expect(controller.getConfig().values[1]).toEqual({ field: 'units', aggregation: 'sum' });
        expect(header(pivot, 2)).toBe('Sum of Units');
      });

      it('sets a calculation with a base field and a base item at the third submenu level', () => {
        const { controller } = shared;
        const pivot = pivotWith(controller, twoValues);

        openMenu(pivot, -1, 2);
        run(pivot, 'show_as:show_as_differenceFrom:base_category:item_previous');

        expect(controller.getConfig().values[1]).toEqual({
          field: 'units',
          aggregation: 'sum',
          showAs: { type: 'differenceFrom', field: 'category', item: { kind: 'previous' } },
        });
      });

      it('a column field header with one value offers Show values as inside the value submenu', () => {
        const { controller } = shared;
        const pivot = pivotWith(
          controller, { columns: ['category'], values: [{ field: 'revenue', aggregation: 'sum' }] }
        );

        openMenu(pivot, -1, 1);
        run(pivot, 'value:show_as:show_as_percentOfColumnTotal');
        expect(controller.getConfig().values)
          .toEqual([{ field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfColumnTotal' } }]);

        openMenu(pivot, -1, 1);
        run(pivot, 'value:agg_median');
        expect(controller.getConfig().values)
          .toEqual([{ field: 'revenue', aggregation: 'median', showAs: { type: 'percentOfColumnTotal' } }]);
      });
    });

    it('maps the bottom headers to their roles with one column field', () => {
      const { controller } = shared;
      const pivot = pivotWith(
        controller, { columns: ['category'], values: [{ field: 'revenue', aggregation: 'sum' }] }
      );

      expect(names(openMenu(pivot, -1, 0))).toEqual(['Region']);
      expect(names(submenu(openMenu(pivot, -1, 0), 'Region')))
        .toEqual(['Filter Region…', 'Remove', SEPARATOR_NAME, 'Subtotals (only for outer fields)']);
      // A category header with one value heads exactly one value column, so it offers both sections.
      expect(names(openMenu(pivot, -1, 1))).toEqual([
        'Filter Category…', 'Remove', SEPARATOR_NAME, 'Subtotals (only for outer fields)', SEPARATOR_NAME,
        'Sum of Revenue',
      ]);
      expect(names(submenu(openMenu(pivot, -1, 1), 'Sum of Revenue'))).toEqual(VALUE_ITEMS);
      expect(names(submenu(openMenu(pivot, -1, 1), 'Sum of Revenue', 'Show values as')).slice(0, 2))
        .toEqual(['No Calculation', '% of Grand Total']);

      run(pivot, 'remove');
      expect(controller.getConfig().columns).toEqual([]);
      expect(controller.getConfig().values).toEqual([{ field: 'revenue', aggregation: 'sum' }]);
    });

    it('maps the bottom headers to their roles with two column fields', () => {
      const { controller } = shared;
      const pivot = pivotWith(
        controller, { columns: ['category', 'country'], values: [{ field: 'revenue', aggregation: 'sum' }] }
      );
      const last = pivot.countCols() - 1;

      expect(names(openMenu(pivot, -1, 1))).toEqual([
        'Filter Country…', 'Remove', SEPARATOR_NAME, 'Subtotals (only for outer fields)', SEPARATOR_NAME,
        'Sum of Revenue', SEPARATOR_NAME, 'Category',
      ]);
      expect(names(submenu(openMenu(pivot, -1, 1), 'Category')))
        .toEqual(['Filter Category…', 'Remove', SEPARATOR_NAME, 'Subtotals']);
      expect(names(submenu(openMenu(pivot, -1, 1), 'Category', 'Subtotals')).slice(0, 2))
        .toEqual(['Automatic', 'None']);
      // Grand total spans down to the bottom row: a value header that lists every column field.
      expect(names(openMenu(pivot, -2, last))).toEqual([...VALUE_ITEMS, SEPARATOR_NAME, 'Category', 'Country']);

      // A "Subtotals" choice runs from the submenu inside the submenu of the field.
      openMenu(pivot, -1, 1);
      run(pivot, 'column_0:field_subtotals:field_subtotals_none');
      expect(controller.getConfig().totals?.fieldSubtotals).toEqual({ category: 'none' });

      openMenu(pivot, -1, 1);
      run(pivot, 'column_0:remove');
      expect(controller.getConfig().columns).toEqual(['country']);
    });

    it('Filter opens the filter of the source grid anchored at the header, once the menu closed', () => {
      const { controller } = shared;
      const pivot = pivotWith(
        controller, { columns: ['category'], values: [{ field: 'revenue', aggregation: 'sum' }] }
      );
      const openFilter = jest.spyOn(controller, 'openFilter').mockImplementation(() => {});

      try {
        openMenu(pivot, -1, 0);
        dropdown(pivot).executeCommand('row_0:filter');
        // Waits for the header menu to close, so the filter menu keeps the focus.
        expect(openFilter).not.toHaveBeenCalled();
        dropdown(pivot).close();

        expect(openFilter).toHaveBeenCalledTimes(1);
        expect(openFilter.mock.calls[0]?.slice(0, 2)).toEqual(['region', pivot.getCell(-1, 0, true)]);

        // A menu that closes without a filter pick opens nothing.
        openMenu(pivot, -1, 0);
        dropdown(pivot).close();
        expect(openFilter).toHaveBeenCalledTimes(1);
      } finally {
        openFilter.mockRestore();
      }
    });

    it('keeps the Pivot entry out of the filter-only menu that openFilter opens', () => {
      const { raw, controller } = shared;
      const anchor = document.createElement('button');

      document.body.appendChild(anchor);
      controller.openFilter('category', anchor);

      const items = (dropdown(raw).menu?.hotMenu?.getSourceData() ?? []) as Item[];

      expect(items.length).toBeGreaterThan(0);
      expect(pivotEntries(items)).toEqual([]);
    });

    it('keeps the Pivot entry on the source column of a grouped date', () => {
      const { raw, controller } = shared;

      controller.setConfig({ rows: ['orderDate'], dateGroups: { orderDate: ['years', 'months'] } });

      const fields = controller.getFields();

      expect(fields.find(field => field.key === 'orderDate')?.group)
        .toMatchObject({ field: 'orderDate', unit: 'months' });
      expect(fields.some(field => field.key === 'orderDate#years')).toBe(true);
      expect(pivotEntries(openMenu(raw, -1, columnOf(raw, 'region')))).toHaveLength(1);

      // The grouped date still has its source column, so its header offers "Remove" and "Add to Values".
      const entries = pivotEntries(openMenu(raw, -1, columnOf(raw, 'orderDate')));

      expect(entries).toHaveLength(1);
      expect(names(submenu(entries, 'Pivot'))).toContain('Remove');
    });
  });

  it('adds nothing to a source grid without dropdownMenu; the pivot view still gets its menu', () => {
    const { raw, controller } = mountPivot({ ...SETTINGS, dropdownMenu: false });

    expect(dropdown(raw).enabled).toBe(false);
    expect(names(openMenu(pivotWith(controller, { values: [{ field: 'revenue', aggregation: 'sum' }] }), -1, 0)))
      .toEqual(['Region']);

    raw.destroy();
  });

  it('headerMenu: false removes the items on both grids, and true brings them back', () => {
    const { fields } = generateSales({ rows: 200, seed: 1 });
    const options = { fields, rows: ['region'], values: [{ field: 'revenue', aggregation: 'sum' }] };
    const { raw, controller } = mountPivot(SETTINGS);
    const { pivot } = controller.getGrids();

    expect(dropdown(pivot).enabled).toBe(true);

    raw.updateSettings({ pivot: { ...options, headerMenu: false } } as never);

    const disabled = raw.getPlugin('pivot').getController();

    expect(names(openMenu(raw, -1, columnOf(raw, 'category')))).not.toContain('Pivot');
    dropdown(raw).close();
    expect(dropdown(disabled.getGrids().pivot).enabled).toBe(false);
    disabled.enablePivot();
    expect(disabled.getGrids().pivot.getCell(-1, 0, true)?.querySelector(BUTTON_SELECTOR)).toBeNull();
    disabled.disablePivot();

    raw.updateSettings({ pivot: { ...options, headerMenu: true } } as never);

    const enabled = raw.getPlugin('pivot').getController();

    expect(names(openMenu(raw, -1, columnOf(raw, 'category')))).toContain('Pivot');
    dropdown(raw).close();
    expect(names(openMenu(pivotWith(enabled, { values: [{ field: 'revenue', aggregation: 'sum' }] }), -1, 0)))
      .toEqual(['Region']);

    raw.destroy();
  });

  it('mounts no header menu with headerMenu: false from the start', () => {
    const { fields } = generateSales({ rows: 200, seed: 1 });
    const { raw, controller } = mountPivot({
      ...SETTINGS,
      pivot: { fields, rows: ['region'], values: [{ field: 'revenue', aggregation: 'sum' }], headerMenu: false },
    });

    expect(names(openMenu(raw, -1, columnOf(raw, 'category')))).not.toContain('Pivot');
    dropdown(raw).close();
    expect(dropdown(controller.getGrids().pivot).enabled).toBe(false);

    raw.destroy();
  });

  it('removes the Pivot entry when the pivot is turned off, and destroys cleanly', () => {
    const { raw } = mountPivot(SETTINGS);

    raw.updateSettings({ pivot: false } as never);
    expect(names(openMenu(raw, -1, columnOf(raw, 'category')))).not.toContain('Pivot');
    dropdown(raw).close();

    expect(() => raw.destroy()).not.toThrow();
  });

  it('finds the field of a source header by its column index key on a grid without columns (array rows)', () => {
    const container = document.createElement('div');

    document.body.appendChild(container);

    const raw = new Handsontable(container, {
      data: [['Red', 5], ['Blue', 7]],
      colHeaders: true,
      filters: true,
      dropdownMenu: true,
      licenseKey: TEST_LICENSE_KEY,
      injectCoreCss: false,
      pivot: {
        fields: [{ key: '0', label: 'Team', kind: 'string' }, { key: '1', label: 'Score', kind: 'number' }],
        defaults: false,
      },
    } as never) as unknown as HotInstance;

    expect(names(openMenu(raw, -1, 1))).toContain('Pivot');
    expect(names(submenu(openMenu(raw, -1, 1), 'Pivot'))).toEqual(['Add to Rows', 'Add to Columns', 'Add to Values']);
    expect(names(submenu(openMenu(raw, -1, 1), 'Pivot', 'Add to Values')).slice(0, 2)).toEqual(['Sum', 'Count']);

    raw.destroy();
  });
});
