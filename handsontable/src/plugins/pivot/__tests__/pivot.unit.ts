import type { PivotConfig } from '../engine';
import { generateSales } from '../engine/__tests__/fixtures';
import { mountPivot, removeFreshMounts } from './helpers/mount';
import type { MountedPivot } from './helpers/mount';

const DATE_GROUPS: PivotConfig['dateGroups'] = { orderDate: ['years', 'quarters', 'months'] };
const EMPTY_LAYOUT_MESSAGE = 'Add a row field and a value to build the pivot';
const EMPTY_FILTERS_MESSAGE = 'No rows match the current filters';

/**
 * The parts of the Filters plugin of the source grid the tests call.
 */
interface FiltersApi {
  addCondition(column: number, name: string, args: unknown[]): void;
  clearConditions(): void;
  filter(): void;
  exportConditions(): unknown[];
}

/**
 * A row of the pivot tree with its first value cell.
 */
interface TreeRow {
  label: string;
  c1: number;
}

/**
 * Returns the Filters plugin of the source grid.
 *
 * @param {MountedPivot['raw']} raw The source grid.
 * @returns {FiltersApi}
 */
function filtersOf(raw: MountedPivot['raw']): FiltersApi {
  return raw.getPlugin('filters') as unknown as FiltersApi;
}

/**
 * Returns the display labels of the distinct numbers in `values`, sorted, with `(blank)` last for
 * empty ones.
 *
 * @param {Array<number | null>} values The raw values.
 * @returns {string[]}
 */
function labelsOf(values: (number | null)[]): string[] {
  const numbers = [...new Set(values.filter((v): v is number => typeof v === 'number'))]
    .sort((a, b) => a - b)
    .map(String);

  return values.some(v => typeof v !== 'number') ? [...numbers, '(blank)'] : numbers;
}

/**
 * Returns the Grand total row of the pivot tree loaded into the pivot view.
 *
 * @param {MountedPivot['controller']} controller The pivot controller.
 * @returns {TreeRow | undefined}
 */
function grandTotalOf(controller: MountedPivot['controller']): TreeRow | undefined {
  return (controller.getGrids().pivot.getSourceData() as unknown as TreeRow[]).find(r => r.label === 'Grand total');
}

/**
 * Returns the element of the pivot view in the grid area of the source grid.
 *
 * @param {MountedPivot['raw']} raw The source grid.
 * @returns {HTMLElement | null}
 */
function viewOf(raw: MountedPivot['raw']): HTMLElement | null {
  return raw.rootGridElement.querySelector<HTMLElement>('.ht-pivot-view');
}

// Drop what fresh mounts left behind; a shared grid lives in a `data-shared` host until its afterAll.
afterEach(removeFreshMounts);

describe('Pivot plugin', () => {
  it('turning the pivot on neither selects a pivot grid cell nor moves the focus', () => {
    const { controller } = mountPivot();
    const button = document.createElement('button');

    document.body.appendChild(button);
    button.focus();
    controller.enablePivot();
    expect(controller.getGrids().pivot.getSelected()).toBeUndefined();
    expect(document.activeElement).toBe(button);
    controller.getGrids().raw.destroy();
  });

  // One grid for the tests that only read, filter, switch the view, or change the layout: building it is
  // most of a test's cost. Each test starts with the pivot off, the initial layout, and no raw filters;
  // `setConfig` with an equal config does nothing, so a test that only reads resets for free.
  describe('on a shared grid', () => {
    let shared: MountedPivot;
    let layout: PivotConfig;
    const host = document.createElement('div');

    host.dataset.shared = '';

    beforeAll(() => {
      document.body.appendChild(host);
      shared = mountPivot({}, host);
      layout = shared.controller.getConfig();
    });

    beforeEach(() => {
      const filters = filtersOf(shared.raw);

      shared.controller.disablePivot();

      if (filters.exportConditions().length > 0) {
        filters.clearConditions();
        filters.filter();
      }

      shared.controller.setConfig({ dateGroups: {}, ...layout });
    });

    afterAll(() => {
      shared.raw.destroy();
      host.remove();
    });

    it('stretches the only column across the pivot grid while the layout is empty', () => {
      const { raw, controller } = shared;

      controller.enablePivot();
      expect(controller.getGrids().pivot.getSettings().stretchH).toBe('none');
      expect(viewOf(raw)?.querySelector<HTMLElement>('.ht-pivot-view__empty')?.hidden).toBe(true);
      controller.reset();
      expect(controller.getGrids().pivot.getSettings().stretchH).toBe('all');
      expect(viewOf(raw)?.querySelector('.ht-pivot-view__empty')?.textContent).toBe(EMPTY_LAYOUT_MESSAGE);
      controller.setConfig({ rows: ['region'], values: [{ field: 'revenue', aggregation: 'sum' }] });
      expect(controller.getGrids().pivot.getSettings().stretchH).toBe('none');
      expect(viewOf(raw)?.querySelector<HTMLElement>('.ht-pivot-view__empty')?.hidden).toBe(true);
    });

    describe('field values and by-value filters on a real raw grid', () => {
      it('lists a field\'s values with the other filters applied, but not its own', () => {
        const { controller, data } = shared;
        const europeUnits = labelsOf(data.filter(r => r.region === 'Europe').map(r => r.units));

        controller.setFieldFilter('region', ['Europe']);
        expect(controller.getFieldValues('region').values).toEqual(['Americas', 'Asia', 'Europe']);
        expect(controller.getFieldValues('country').values).toEqual(['France', 'Germany', 'Poland', 'Spain']);
        expect(controller.getFieldValues('units').values).toEqual(europeUnits);
        expect(controller.getFieldValues('units').total).toBe(europeUnits.length);
        // A grouping nothing places is dropped, so read the added field with a draft's grouping.
        expect(controller.getFieldValues('orderDate#years', undefined, DATE_GROUPS).values)
          .toEqual(['2022', '2023', '2024']);
        expect(controller.getFieldValues('orderDate#years', undefined, DATE_GROUPS).total).toBe(3);
      });

      it('round-trips a number and a date field through setFieldFilter, getFieldFilter, and getFieldValues', () => {
        const { raw, controller, data } = shared;
        const [firstDate] = controller.getFieldValues('orderDate', 1).values;
        const unit = data.find(r => r.orderDate === firstDate)?.units as number;

        controller.setFieldFilter('units', [String(unit)]);
        expect(controller.getFieldFilter('units')).toEqual({ kind: 'values', keep: [String(unit)] });
        expect(raw.countRows()).toBe(data.filter(r => r.units === unit).length);

        controller.setFieldFilter('orderDate', [firstDate as string]);
        expect(controller.getFieldFilter('orderDate')).toEqual({ kind: 'values', keep: [firstDate] });
        expect(raw.countRows()).toBe(data.filter(r => r.units === unit && r.orderDate === firstDate).length);
        expect(controller.getFieldValues('units').values).toEqual(labelsOf(data.map(r => r.units)));
      });

      it('reads a filter set in the raw filter menu with raw numbers back as labels', () => {
        const { raw, controller } = shared;
        const filters = filtersOf(raw);
        const units = (raw.getSourceData() as unknown as { units: number | null }[]).map(r => r.units);
        const [low, high] = labelsOf(units).map(Number);

        filters.addCondition(raw.propToCol('units') as number, 'by_value', [[high, low]]);
        filters.filter();
        expect(controller.getFieldFilter('units')).toEqual({ kind: 'values', keep: [String(low), String(high)] });
      });

      it('filters once and recomputes the pivot once per call', () => {
        const { raw, controller } = shared;
        const filterChanges = jest.fn();
        const afterFilter = jest.fn();
        const { pivot } = controller.getGrids();
        const countReload = jest.fn();

        try {
          controller.enablePivot();
          pivot.addHook('afterLoadData', countReload);
          controller.on('filterChange', filterChanges);
          raw.addHook('afterFilter', afterFilter);
          controller.setFieldFilter('category', ['Bikes']);
          expect(afterFilter).toHaveBeenCalledTimes(1);
          expect(filterChanges).toHaveBeenCalledTimes(1);
          expect(countReload).toHaveBeenCalledTimes(1);
          expect(controller.getFieldValues('category').values).toEqual(['Accessories', 'Bikes', 'Parts']);

          controller.setFieldFilter('category', null);
          expect(afterFilter).toHaveBeenCalledTimes(2);
          expect(countReload).toHaveBeenCalledTimes(2);
          expect(controller.getFieldFilter('category')).toBeNull();
        } finally {
          pivot.removeHook('afterLoadData', countReload);
          raw.removeHook('afterFilter', afterFilter);
          controller.off('filterChange', filterChanges);
        }
      });
    });

    it('creates a hidden pivot view in the grid area and swaps visibility', () => {
      const { raw, controller } = shared;
      const { pivot } = controller.getGrids();

      expect(viewOf(raw)).not.toBeNull();
      expect(raw.rootGridElement.contains(pivot.rootElement)).toBe(true);
      expect(raw.getLayoutManager().getActiveGridReplacement()).toBeNull();
      expect(raw.rootGridElement.classList.contains('ht-grid-replaced')).toBe(false);
      controller.enablePivot();
      expect(raw.getLayoutManager().getActiveGridReplacement()).toBe('pivot');
      expect(raw.rootGridElement.classList.contains('ht-grid-replaced')).toBe(true);
      controller.disablePivot();
      expect(raw.getLayoutManager().getActiveGridReplacement()).toBeNull();
      expect(raw.rootGridElement.classList.contains('ht-grid-replaced')).toBe(false);
    });

    it('loads the pivot tree into the pivot grid', () => {
      const { controller, data } = shared;

      controller.enablePivot();

      const expected = data.reduce((s, r) => s + r.revenue, 0);

      expect(grandTotalOf(controller)?.c1).toBeCloseTo(expected, 5);
    });

    it('aggregates only rows that survive raw filters', () => {
      const { raw, controller, data } = shared;
      const filters = filtersOf(raw);

      controller.enablePivot();
      filters.addCondition(raw.propToCol('region') as number, 'by_value', [['Europe']]);
      filters.filter();

      const expected = data.filter(r => r.region === 'Europe').reduce((s, r) => s + r.revenue, 0);

      expect(grandTotalOf(controller)?.c1).toBeCloseTo(expected, 5);
    });

    it('shows the filters empty state when every row is filtered out', () => {
      const { raw, controller } = shared;
      const filters = filtersOf(raw);

      controller.enablePivot();
      filters.addCondition(raw.propToCol('region') as number, 'by_value', [[]]);
      filters.filter();
      expect(controller.getLastResult()?.isEmpty).toBe(true);
      expect(controller.getGrids().pivot.countRows()).toBe(0);

      const empty = viewOf(raw)?.querySelector<HTMLElement>('.ht-pivot-view__empty');

      expect(empty?.hidden).toBe(false);
      expect(empty?.textContent).toBe(EMPTY_FILTERS_MESSAGE);
      expect(viewOf(raw)?.classList.contains('ht-pivot-view--empty')).toBe(true);

      filters.clearConditions();
      filters.filter();
      expect(empty?.hidden).toBe(true);
      expect(viewOf(raw)?.classList.contains('ht-pivot-view--empty')).toBe(false);
    });

    it('stretches the columns across the pivot grid while every row is filtered out', () => {
      const { raw, controller } = shared;
      const filters = filtersOf(raw);

      controller.enablePivot();
      expect(controller.getGrids().pivot.getSettings().stretchH).toBe('none');
      filters.addCondition(raw.propToCol('region') as number, 'by_value', [[]]);
      filters.filter();
      expect(controller.getGrids().pivot.getSettings().stretchH).toBe('all');
      filters.clearConditions();
      filters.filter();
      expect(controller.getGrids().pivot.getSettings().stretchH).toBe('none');
    });

    describe('wide columns', () => {
      it('accepts columns that make more than 50 groups, without a warning', () => {
        const { controller } = shared;
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

        try {
          controller.setConfig({ columns: ['category', 'orderDate'] });
          expect(controller.getConfig().columns).toEqual(['category', 'orderDate']);
          expect(warn).not.toHaveBeenCalled();
        } finally {
          warn.mockRestore();
        }
      });

      it('renders nested columns with their totals', () => {
        const { controller } = shared;

        controller.enablePivot();
        controller.setConfig({ columns: ['orderDate#years', 'orderDate#quarters'], dateGroups: DATE_GROUPS });
        expect(controller.getConfig().columns).toEqual(['orderDate#years', 'orderDate#quarters']);
        // Row labels + 12 quarters + 3 year totals + Grand total.
        expect(controller.getGrids().pivot.countCols()).toBe(17);
      });
    });
  });

  it('seeds the default config on load, before the pivot is turned on', () => {
    const { fields } = generateSales({ rows: 50, seed: 1 });
    const defaults = {
      rows: ['region'],
      columns: ['orderDate#years'],
      values: [{ field: 'revenue', aggregation: 'sum' as const }],
      dateGroups: DATE_GROUPS,
    };
    const { raw, controller } = mountPivot({ pivot: { fields, defaults } }, document.body, { rows: 50, seed: 1 });

    expect(controller.isPivotOn()).toBe(false);
    expect(controller.getConfig()).toMatchObject(defaults);
    raw.destroy();
  });

  it('seeds nothing on load with defaults: false', () => {
    const { fields } = generateSales({ rows: 50, seed: 1 });
    const { raw, controller } = mountPivot(
      { pivot: { fields, defaults: false } }, document.body, { rows: 50, seed: 1 },
    );

    expect(controller.getConfig()).toMatchObject({ rows: [], columns: [], values: [] });
    raw.destroy();
  });

  // The tests below change the raw data or settings, count renders or reads, or destroy the grid,
  // so each mounts its own.
  it('marks dirty on raw edits and recomputes on the next enable', async() => {
    const { raw, controller } = mountPivot();

    controller.enablePivot();
    controller.disablePivot();
    raw.setDataAtRowProp(0, 'revenue', 1_000_000);
    // Handsontable applies edits after async cell validation, so wait for the afterChange hook.
    await new Promise(resolve => setTimeout(resolve, 0));
    controller.enablePivot();

    expect(grandTotalOf(controller)?.c1).toBeGreaterThan(1_000_000);
    raw.destroy();
  });

  it('renders the pivot grid once when the pivot turns on, and again only on a reload', () => {
    const { raw, controller } = mountPivot();
    let renders = 0;

    controller.getGrids().pivot.addHook('afterRender', () => { renders += 1; });
    controller.enablePivot();
    expect(renders).toBe(1);
    controller.disablePivot();
    controller.enablePivot();
    expect(renders).toBe(2);
    raw.destroy();
  });

  it('reads the raw rows once for turning on and adding a column field', () => {
    const { raw, controller } = mountPivot();
    const counts = { all: 0, row: 0 };
    const target = raw as unknown as Record<string, (...args: unknown[]) => unknown>;
    const all = target.getSourceData!.bind(raw);
    const row = target.getSourceDataAtRow!.bind(raw);

    target.getSourceData = (...args) => {
      counts.all += 1;

      return all(...args);
    };
    target.getSourceDataAtRow = (...args) => {
      counts.row += 1;

      return row(...args);
    };
    controller.markDirty();
    controller.enablePivot();
    controller.setConfig({ columns: ['category'] });
    expect(controller.getConfig().columns).toEqual(['category']);
    expect(counts).toEqual({ all: 1, row: 0 });
    raw.destroy();
  });

  it('runs afterPivotToggle and afterPivotConfigChange hooks', () => {
    const toggles: boolean[] = [];
    const configs: unknown[] = [];
    const { raw, controller } = mountPivot({
      afterPivotToggle: (on: boolean) => toggles.push(on),
      afterPivotConfigChange: (c: unknown) => configs.push(c),
    });

    controller.enablePivot();
    controller.setConfig({ rows: [] });
    expect(toggles).toEqual([true]);
    expect(configs).toHaveLength(1);
    raw.destroy();
  });

  it('passes theme changes to the pivot grid', () => {
    const { raw, controller } = mountPivot();
    const { pivot } = controller.getGrids();

    expect(pivot.getCurrentThemeName()).toBe(raw.getCurrentThemeName());
    raw.useTheme('ht-theme-horizon');
    expect(raw.getCurrentThemeName()).toBe('ht-theme-horizon');
    expect(pivot.getCurrentThemeName()).toBe('ht-theme-horizon');
    raw.destroy();
  });

  it('survives rapid toggling and cleans up on destroy', () => {
    const { raw, controller, container } = mountPivot();

    for (let i = 0; i < 10; i += 1) {
      controller.enablePivot();
      controller.disablePivot();
    }

    controller.enablePivot();
    expect(raw.getLayoutManager().getActiveGridReplacement()).toBe('pivot');
    raw.destroy();
    expect(container.nextElementSibling).toBeNull();
    expect(document.querySelector('.ht-pivot-view')).toBeNull();
  });

  it('styles group and grand total rows', () => {
    const { raw, controller } = mountPivot({
      pivot: { rows: ['region', 'country'], values: [{ field: 'revenue', aggregation: 'sum' }] },
    });

    controller.enablePivot();

    const { pivot } = controller.getGrids();
    const last = pivot.countRows() - 1;

    expect(String(pivot.getCellMeta(last, 1).className)).toContain('ht-pivot-row--grand-total');
    expect(String(pivot.getCellMeta(0, 1).className)).toContain('ht-pivot-row--group');
    raw.destroy();
  });

  it('renders data-derived header labels as text', () => {
    const { raw, controller, data } = mountPivot();

    data[0]!.region = '<img src=x onerror=alert(1)>';
    controller.markDirty();
    controller.setConfig({ rows: ['category'], columns: ['region'] });
    controller.enablePivot();

    const pivotRoot = controller.getGrids().pivot.rootElement;

    expect(pivotRoot.querySelector('thead img')).toBeNull();
    expect(pivotRoot.querySelector('thead')?.textContent).toContain('<img src=x onerror=alert(1)>');
    raw.destroy();
  });

  it('shows the view again when new `fields` replace the controller while the view is on', () => {
    const { raw, plugin, controller } = mountPivot();
    const toggles: boolean[] = [];

    raw.addHook('afterPivotToggle', (on: boolean) => toggles.push(on));
    controller.enablePivot();
    raw.updateSettings({ pivot: { fields: controller.getFields() } } as never);
    expect(toggles).toEqual([true, false, true]);
    expect(plugin.getController()).not.toBe(controller);
    expect(plugin.getController().isPivotOn()).toBe(true);
    raw.destroy();
  });

  describe('updateSettings({ pivot }) keeps the runtime state', () => {
    it('keeps the controller, the layout, and the shown view when only a UI option changes', () => {
      const { raw, plugin, controller } = mountPivot();
      const toggles: boolean[] = [];

      controller.setConfig({ rows: ['category'], columns: ['region'] });
      controller.enablePivot();
      raw.addHook('afterPivotToggle', (on: boolean) => toggles.push(on));
      raw.updateSettings({ pivot: { fieldsUi: 'toolbar' } } as never);

      expect(plugin.getController()).toBe(controller);
      expect(controller.isPivotOn()).toBe(true);
      expect(controller.getConfig().rows).toEqual(['category']);
      expect(controller.getConfig().columns).toEqual(['region']);
      expect(toggles).toEqual([]);
      expect(raw.rootWrapperElement.querySelector('.ht-pivot-toolbar')).not.toBeNull();
      expect(raw.rootWrapperElement.querySelector('.ht-pivot-sidebar')).toBeNull();
      raw.destroy();
    });

    it('keeps a hidden view hidden when the update does not name `enabled`', () => {
      const { raw, controller } = mountPivot();

      raw.updateSettings({ pivot: { wizard: false } } as never);
      expect(controller.isPivotOn()).toBe(false);
      raw.destroy();
    });

    it('changes only the layout keys the update names', () => {
      const { raw, controller } = mountPivot();
      const values = controller.getConfig().values;

      controller.setConfig({ rows: ['category'] });
      raw.updateSettings({ pivot: { columns: ['region'] } } as never);

      expect(controller.getConfig().rows).toEqual(['category']);
      expect(controller.getConfig().columns).toEqual(['region']);
      expect(controller.getConfig().values).toEqual(values);
      raw.destroy();
    });

    it('shows and hides the view by the `enabled` key of the update', () => {
      const { raw, controller } = mountPivot();

      raw.updateSettings({ pivot: { enabled: true } } as never);
      expect(controller.isPivotOn()).toBe(true);
      raw.updateSettings({ pivot: { enabled: false } } as never);
      expect(controller.isPivotOn()).toBe(false);
      raw.destroy();
    });

    it('keeps the layout and the view when an update of another option reaches the plugin', () => {
      const { raw, plugin, controller } = mountPivot();

      controller.setConfig({ rows: ['category'] });
      controller.enablePivot();
      raw.updateSettings({ pivot: { headerMenu: false, drillThrough: false } } as never);

      expect(plugin.getController()).toBe(controller);
      expect(controller.isPivotOn()).toBe(true);
      expect(controller.getConfig().rows).toEqual(['category']);
      raw.destroy();
    });

    it('carries the layout into the controller that new `fields` build', () => {
      const { raw, plugin, controller } = mountPivot();

      controller.setConfig({ rows: ['category'], columns: ['region'] });
      raw.updateSettings({ pivot: { fields: controller.getFields(), values: [] } } as never);

      const next = plugin.getController().getConfig();

      expect(next.rows).toEqual(['category']);
      expect(next.columns).toEqual(['region']);
      expect(next.values).toEqual([]);
      expect(plugin.getController().isPivotOn()).toBe(false);
      raw.destroy();
    });

    it('keeps a layout the user emptied empty when new `fields` build a controller', () => {
      const { raw, plugin, controller } = mountPivot();

      controller.setConfig({ rows: [], columns: [], values: [] });
      raw.updateSettings({ pivot: { fields: controller.getFields() } } as never);

      const next = plugin.getController().getConfig();

      expect([next.rows, next.columns, next.values]).toEqual([[], [], []]);
      raw.destroy();
    });
  });

  describe('showPivot() and hidePivot()', () => {
    it('shows the view with the field pane open, and hides it', () => {
      const { raw, plugin, controller } = mountPivot();
      const pane = raw.rootWrapperElement.querySelector('.ht-pivot-field-pane') as HTMLElement;

      (pane.querySelector('.ht-pivot-field-pane__collapse') as HTMLElement).click();
      expect(pane.hasAttribute('data-ht-collapsed')).toBe(true);
      plugin.showPivot();
      expect(controller.isPivotOn()).toBe(true);
      expect(plugin.isPivotShown()).toBe(true);
      expect(pane.hasAttribute('data-ht-collapsed')).toBe(false);
      plugin.hidePivot();
      expect(plugin.isPivotShown()).toBe(false);
      raw.destroy();
    });

    it('ignores a destination that does not exist yet', () => {
      const { raw, plugin } = mountPivot();

      plugin.showPivot({ destination: 'sheet' as never });
      expect(plugin.isPivotShown()).toBe(false);
      raw.destroy();
    });
  });

  describe('the focus scope of the pivot view', () => {
    it('enters the nested grid on a Tab from above or below, and only while the view is shown', () => {
      const { raw, controller } = mountPivot();
      const scopes = raw.getFocusScopeManager();
      const nested = controller.getGrids().pivot;

      controller.enablePivot();
      scopes.activateScope('pivot', 'tab_from_above');
      expect(nested.getSelected()).toEqual([[0, 0, 0, 0]]);
      expect(nested.isListening()).toBe(true);

      nested.deselectCell();
      scopes.deactivateScope('pivot');
      expect(nested.isListening()).toBe(false);
      scopes.activateScope('pivot', 'tab_from_below');
      expect(nested.getSelected()).toEqual([[nested.countRows() - 1, nested.countCols() - 1,
        nested.countRows() - 1, nested.countCols() - 1]]);

      // A click activates the scope and selects nothing: the nested grid selects the pressed cell.
      nested.deselectCell();
      scopes.deactivateScope('pivot');
      scopes.activateScope('pivot', 'click');
      expect(nested.getSelected()).toBeUndefined();
      raw.destroy();
    });

    it('is unregistered with the plugin', () => {
      const { raw } = mountPivot();

      raw.updateSettings({ pivot: false });
      expect(() => raw.getFocusScopeManager().activateScope('pivot')).toThrow();
      raw.destroy();
    });
  });

  describe('the "Create pivot table" entry of the context menu', () => {
    it('is in the default items, shows the view, and is hidden while the view is shown', () => {
      const { raw, plugin } = mountPivot({ contextMenu: true });
      const contextMenu = raw.getPlugin('contextMenu') as unknown as {
        menu: { menuItems: { key: string; name: unknown; hidden?: () => boolean }[] };
        executeCommand(name: string): void;
        open(position: { top: number; left: number }): void;
        close(): void;
      };

      raw.selectCell(0, 0);
      contextMenu.open({ top: 0, left: 0 });

      const entry = contextMenu.menu.menuItems.find(item => item.key === 'pivot_create');

      expect(entry).toBeDefined();
      expect((entry?.name as () => string)()).toBe('Create pivot table');
      expect(entry?.hidden?.()).toBe(false);
      contextMenu.close();
      contextMenu.executeCommand('pivot_create');
      expect(plugin.isPivotShown()).toBe(true);
      expect(entry?.hidden?.()).toBe(true);
      raw.destroy();
    });
  });

  it.each([
    ['visible', false],
    ['hidden', true],
  ])('destroys a filled, %s pivot grid without errors or orphans', (_name, hide) => {
    const { raw, controller } = mountPivot();

    controller.enablePivot();

    if (hide) {
      controller.disablePivot();
    }

    expect(() => raw.destroy()).not.toThrow();
    expect(document.querySelector('.ht-pivot-view')).toBeNull();
  });

  it('disables a visible pivot without errors or orphans', () => {
    const { raw, plugin, controller } = mountPivot();

    controller.enablePivot();
    expect(() => raw.updateSettings({ pivot: false } as never)).not.toThrow();
    expect(document.querySelector('.ht-pivot-view')).toBeNull();
    expect(raw.getLayoutManager().getActiveGridReplacement()).toBeNull();
    expect(raw.rootGridElement.classList.contains('ht-grid-replaced')).toBe(false);
    expect(() => plugin.getController()).toThrow();
    raw.destroy();
  });

  describe('column group count', () => {
    it('recounts after the raw data is reloaded', () => {
      const { raw, controller, data } = mountPivot();

      expect(controller.getColumnGroupCount(['orderDate'])).toBe(51);
      raw.loadData(data.slice(0, 10) as never);
      expect(controller.getColumnGroupCount(['orderDate'])).toBeLessThanOrEqual(10);
      controller.setConfig({ columns: ['orderDate'] });
      expect(controller.getConfig().columns).toEqual(['orderDate']);
      raw.destroy();
    });
  });
});
