import type { HotInstance } from '../../../core/types';
import type { PivotController } from '../controller/controller';
import { mountPivot, removeFreshMounts } from './helpers/mount';

const columns = [
  { data: 'region', title: 'Region', type: 'text' },
  { data: 'country', title: 'Country', type: 'text' },
  { data: 'revenue', title: 'Revenue', type: 'numeric' },
];

interface Mounted {
  raw: HotInstance;
  controller: PivotController;
  grid: HotInstance;
}

interface LoosePlugin {
  [method: string]: (...args: unknown[]) => unknown;
}

const mounted: HotInstance[] = [];

/**
 * The source rows of every test in this file.
 *
 * @returns {object[]}
 */
function rows() {
  return [
    { region: 'Europe', country: 'Germany', revenue: 10 },
    { region: 'Europe', country: 'France', revenue: 20 },
    { region: 'Europe', country: 'Germany', revenue: 30 },
    { region: 'Asia', country: 'Japan', revenue: 40 },
    { region: 'Africa', country: 'Kenya', revenue: 50 },
  ];
}

/**
 * Mounts a source grid over `rows()` with the pivot view shown: region in rows and the sum of
 * revenue. The `afterEach` of this file destroys it.
 *
 * @returns {Mounted}
 */
function mount(): Mounted {
  const { raw, controller } = mountPivot({
    data: rows(),
    columns,
    columnSorting: true,
    pivot: { rows: ['region'], values: [{ field: 'revenue', aggregation: 'sum' }], enabled: true },
  });

  mounted.push(raw);

  return { raw, controller, grid: controller.getGrids().pivot };
}

/**
 * Returns a plugin of `hot` with loose types.
 *
 * @param {HotInstance} hot The grid.
 * @param {string} key The plugin key.
 * @returns {LoosePlugin}
 */
function pluginOf(hot: HotInstance, key: string): LoosePlugin {
  return hot.getPlugin(key as never) as unknown as LoosePlugin;
}

/**
 * The pivot grid's value for one row label, or undefined when the label is not shown.
 *
 * @param {HotInstance} grid The pivot grid.
 * @param {string} label The row label.
 * @returns {unknown}
 */
function total(grid: HotInstance, label: string): unknown {
  for (let row = 0; row < grid.countRows(); row += 1) {
    if (grid.getDataAtCell(row, 0) === label) {
      return grid.getDataAtCell(row, 1);
    }
  }

  return undefined;
}

/**
 * The `country` of every source row of `raw`.
 *
 * @param {HotInstance} raw The source grid.
 * @returns {string[]}
 */
function countries(raw: HotInstance): string[] {
  return (raw.getSourceData() as { country: string }[]).map(r => r.country);
}

const NO_CHANGES = { edits: [], removed: [], added: [] };

afterEach(() => {
  mounted.splice(0).forEach((raw) => {
    if (!raw.isDestroyed) {
      raw.destroy();
    }
  });
  removeFreshMounts();
  jest.restoreAllMocks();
});

describe('PivotController#commitSourceChanges', () => {
  it('writes edits to the physical rows and recomputes', () => {
    const { raw, controller, grid } = mount();

    controller.commitSourceChanges({ ...NO_CHANGES, edits: [{ physicalRow: 0, prop: 'revenue', value: 100 }] });

    expect(raw.getSourceDataAtRow(0)).toMatchObject({ region: 'Europe', revenue: 100 });
    expect(total(grid, 'Europe')).toBe(150);
  });

  it('removes physical rows', () => {
    const { raw, controller, grid } = mount();

    controller.commitSourceChanges({ ...NO_CHANGES, removed: [1, 3] });

    expect(countries(raw)).toEqual(['Germany', 'Germany', 'Kenya']);
    expect(total(grid, 'Europe')).toBe(40);
    expect(total(grid, 'Asia')).toBeUndefined();
  });

  it('appends added rows at the end of the source data, missing fields null', () => {
    const { raw, controller, grid } = mount();

    controller.commitSourceChanges({
      ...NO_CHANGES, added: [{ region: 'Asia', revenue: 5 }, { region: 'Oceania', country: 'Fiji' }],
    });

    expect(raw.countSourceRows()).toBe(7);
    expect(raw.getSourceDataAtRow(5)).toEqual({ region: 'Asia', country: null, revenue: 5 });
    expect(raw.getSourceDataAtRow(6)).toEqual({ region: 'Oceania', country: 'Fiji', revenue: null });
    expect(total(grid, 'Asia')).toBe(45);
    expect(total(grid, 'Oceania')).toBeNull();
  });

  it('applies edits, then removals, then additions', () => {
    const { raw, controller, grid } = mount();

    controller.commitSourceChanges({
      edits: [{ physicalRow: 2, prop: 'revenue', value: 33 }],
      removed: [0, 1],
      added: [{ region: 'Europe', country: 'Spain', revenue: 7 }],
    });

    expect(raw.getSourceData()).toEqual([
      { region: 'Europe', country: 'Germany', revenue: 33 },
      { region: 'Asia', country: 'Japan', revenue: 40 },
      { region: 'Africa', country: 'Kenya', revenue: 50 },
      { region: 'Europe', country: 'Spain', revenue: 7 },
    ]);
    expect(total(grid, 'Europe')).toBe(40);
  });

  it('recomputes the pivot once for all changes', () => {
    const { controller, grid } = mount();
    const loadData = jest.spyOn(grid, 'loadData');
    const configChange = jest.fn();

    controller.on('configChange', configChange);
    controller.commitSourceChanges({
      edits: [{ physicalRow: 0, prop: 'revenue', value: 1 }],
      removed: [3],
      added: [{ region: 'Asia', revenue: 2 }],
    });

    expect(loadData).toHaveBeenCalledTimes(1);
    expect(configChange).not.toHaveBeenCalled();
  });

  it('does nothing for an empty change set', () => {
    const { controller, grid } = mount();
    const loadData = jest.spyOn(grid, 'loadData');

    controller.commitSourceChanges(NO_CHANGES);

    expect(loadData).not.toHaveBeenCalled();
  });

  it('writes but does not recompute while the pivot is off, and recomputes on enable', () => {
    const { raw, controller, grid } = mount();
    const loadData = jest.spyOn(grid, 'loadData');

    controller.disablePivot();
    controller.commitSourceChanges({ ...NO_CHANGES, edits: [{ physicalRow: 3, prop: 'revenue', value: 1 }] });
    expect(raw.getSourceDataAtRow(3)).toMatchObject({ revenue: 1 });
    expect(loadData).not.toHaveBeenCalled();

    controller.enablePivot();
    expect(total(grid, 'Asia')).toBe(1);
  });

  describe('with raw filters and sorting', () => {
    /**
     * Mounts a grid whose raw rows are filtered and sorted.
     *
     * @returns {Mounted}
     */
    function filtered(): Mounted {
      const setup = mount();
      const filters = pluginOf(setup.raw, 'filters');

      // Hides France (physical row 1); sorting puts Kenya (physical 4) first.
      filters.addCondition(1, 'by_value', [['Germany', 'Japan', 'Kenya']]);
      filters.filter();
      pluginOf(setup.raw, 'columnSorting').sort({ column: 2, sortOrder: 'desc' });

      return setup;
    }

    it('removes the right physical rows by their visual indexes', () => {
      const { raw, controller, grid } = filtered();

      controller.commitSourceChanges({ ...NO_CHANGES, removed: [0, 4] });

      expect(countries(raw)).toEqual(['France', 'Germany', 'Japan']);
      expect(total(grid, 'Europe')).toBe(30);
      expect(total(grid, 'Africa')).toBeUndefined();
    });

    it('skips a removed row that is filtered out, with a warning', () => {
      const { raw, controller } = filtered();
      const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

      controller.commitSourceChanges({ ...NO_CHANGES, removed: [1] });

      expect(raw.countSourceRows()).toBe(5);
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('edits a row by its physical index', () => {
      const { raw, controller } = filtered();

      controller.commitSourceChanges({ ...NO_CHANGES, edits: [{ physicalRow: 4, prop: 'revenue', value: 5 }] });

      expect(raw.getSourceDataAtRow(4)).toMatchObject({ country: 'Kenya', revenue: 5 });
    });

    it('appends an added row that matches the filter, and the pivot counts it', () => {
      const { raw, controller, grid } = filtered();

      controller.commitSourceChanges({ ...NO_CHANGES, added: [{ region: 'Asia', country: 'Japan', revenue: 1 }] });

      expect(raw.getSourceDataAtRow(5)).toEqual({ region: 'Asia', country: 'Japan', revenue: 1 });
      expect(raw.countRows()).toBe(5);
      expect(total(grid, 'Asia')).toBe(41);
    });

    it('keeps an added row that does not match the filter visible (and counted) until the filters run again', () => {
      const { raw, controller, grid } = filtered();

      controller.commitSourceChanges({ ...NO_CHANGES, added: [{ region: 'Europe', country: 'Spain', revenue: 1 }] });

      expect(raw.getSourceDataAtRow(5)).toEqual({ region: 'Europe', country: 'Spain', revenue: 1 });
      expect(raw.countRows()).toBe(5);
      expect(total(grid, 'Europe')).toBe(41);

      pluginOf(raw, 'filters').filter();

      expect(raw.countRows()).toBe(4);
      expect(total(grid, 'Europe')).toBe(40);
    });

    it('recomputes once with filters on', () => {
      const { controller, grid } = filtered();
      const loadData = jest.spyOn(grid, 'loadData');

      controller.commitSourceChanges({
        edits: [{ physicalRow: 0, prop: 'revenue', value: 1 }],
        removed: [3],
        added: [{ region: 'Asia', revenue: 2 }],
      });

      expect(loadData).toHaveBeenCalledTimes(1);
    });
  });
});

describe('Pivot raw data hooks', () => {
  it('marks the pivot dirty on afterSetSourceDataAtCell', () => {
    const { raw, controller, grid } = mount();

    raw.setSourceDataAtCell(3, 'revenue' as never, 1);
    controller.disablePivot();
    controller.enablePivot();

    expect(total(grid, 'Asia')).toBe(1);
  });

  it('marks the pivot dirty when rows are inserted and removed', () => {
    const { raw, controller, grid } = mount();

    raw.alter('remove_row', 3, 1);
    controller.disablePivot();
    controller.enablePivot();
    expect(total(grid, 'Asia')).toBeUndefined();

    // The new empty row joins the pivot as a (blank) group: no edit marks the pivot dirty here.
    raw.alter('insert_row_above', 0, 1);
    controller.disablePivot();
    controller.enablePivot();
    expect(total(grid, '(blank)')).not.toBeUndefined();
  });

  it('marks the pivot dirty on loadData and updateData', () => {
    const { raw, controller, grid } = mount();

    raw.loadData(rows().slice(0, 3));
    controller.disablePivot();
    controller.enablePivot();
    expect(total(grid, 'Europe')).toBe(60);
    expect(total(grid, 'Asia')).toBeUndefined();

    raw.updateData(rows().slice(3));
    controller.disablePivot();
    controller.enablePivot();
    expect(total(grid, 'Europe')).toBeUndefined();
    expect(total(grid, 'Asia')).toBe(40);
  });
});
