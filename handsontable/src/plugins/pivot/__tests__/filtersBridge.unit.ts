import Handsontable from '../../../base';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import type { HotInstance } from '../../../core/types';
import { FiltersBridge } from '../controller/filtersBridge';
import { generateSales } from '../engine/__tests__/fixtures';
import { mountPivot, removeFreshMounts } from './helpers/mount';

const DATASET = { rows: 100, seed: 1 };

/**
 * The parts of the Filters plugin the tests call.
 */
interface FiltersApi {
  exportConditions(): unknown[];
  addCondition(column: number, name: string, args: unknown[]): void;
  removeConditions(column: number): void;
  clearConditions(): void;
  filter(): void;
}

/**
 * The parts of the DropdownMenu plugin the tests call.
 */
interface DropdownMenuApi {
  menu: { isOpened(): boolean; menuItems: { key?: string }[] | null } | null;
  close(): void;
}

/**
 * Returns the Filters plugin of `raw`.
 */
function filtersOf(raw: HotInstance): FiltersApi {
  return raw.getPlugin('filters') as unknown as FiltersApi;
}

/**
 * Returns the DropdownMenu plugin of `raw`.
 */
function dropdownMenuOf(raw: HotInstance): DropdownMenuApi {
  return raw.getPlugin('dropdownMenu') as unknown as DropdownMenuApi;
}

/**
 * Returns the visual column of the data prop `field`.
 */
function columnOf(raw: HotInstance, field: string): number {
  return raw.propToCol(field) as number;
}

/**
 * Builds a plain source grid (no Pivot plugin) with the Filters plugin over 100 sales rows.
 */
function mountPlain(parent: HTMLElement): HotInstance {
  const container = document.createElement('div');

  parent.appendChild(container);

  const { data, columns } = generateSales(DATASET);

  return new Handsontable(container, {
    data,
    columns,
    colHeaders: true,
    filters: true,
    dropdownMenu: true,
    licenseKey: TEST_LICENSE_KEY,
    injectCoreCss: false,
  } as never) as unknown as HotInstance;
}

/**
 * Mounts a source grid with the Pivot plugin over 100 sales rows. The plugin forwards the hooks and
 * the document `pointerdown` to its filters bridge, which the controller's filter methods reach.
 */
function mount(dropdownMenu = true) {
  return mountPivot({ dropdownMenu }, document.body, DATASET);
}

/**
 * Appends a button to the body, as a UI's filter button.
 */
function addAnchor(): HTMLButtonElement {
  const anchor = document.createElement('button');

  document.body.appendChild(anchor);

  return anchor;
}

afterEach(removeFreshMounts);

describe('FiltersBridge', () => {
  // One raw grid for the tests that only filter it: building it is most of a test's cost. Each test
  // gets its own FiltersBridge and starts with no raw filters.
  describe('on a shared raw grid', () => {
    let shared: HotInstance;
    const host = document.createElement('div');

    host.setAttribute('data-shared', '');

    beforeAll(() => {
      document.body.appendChild(host);
      shared = mountPlain(host);
    });

    beforeEach(() => {
      const filters = filtersOf(shared);

      if (filters.exportConditions().length > 0) {
        filters.clearConditions();
        filters.filter();
      }
    });

    afterAll(() => {
      shared.destroy();
      host.remove();
    });

    const mountShared = () => ({ raw: shared, bridge: new FiltersBridge(shared) });

    it('lists filtered fields with summaries in stack order', () => {
      const { raw, bridge } = mountShared();
      const filters = filtersOf(raw);

      filters.addCondition(columnOf(raw, 'revenue'), 'gt', [1000]);
      filters.addCondition(columnOf(raw, 'region'), 'by_value', [['Europe', 'Asia']]);
      filters.filter();

      expect(bridge.getFilteredFields()).toEqual([
        { field: 'revenue', summary: '> 1000' },
        { field: 'region', summary: '2 of 3' },
      ]);
    });

    it('clears one field or all filters', () => {
      const { raw, bridge } = mountShared();
      const filters = filtersOf(raw);

      filters.addCondition(columnOf(raw, 'revenue'), 'gt', [1000]);
      filters.addCondition(columnOf(raw, 'units'), 'lt', [5]);
      filters.filter();
      bridge.clearFilter('revenue');
      expect(bridge.getFilteredFields().map(f => f.field)).toEqual(['units']);
      bridge.clearAllFilters();
      expect(bridge.getFilteredFields()).toEqual([]);
      expect(raw.countRows()).toBe(100);
    });

    describe('by-value field filters', () => {
      const column = (raw: HotInstance, field: string) => raw.getSourceDataAtCol(columnOf(raw, field)) as unknown[];

      it('sets, replaces, and clears a by-value filter with one filter pass each', () => {
        const { raw, bridge } = mountShared();
        const passes = jest.fn();

        raw.addHook('afterFilter', passes);

        try {
          bridge.setFieldFilter('region', ['Europe', 'Asia']);
          expect(passes).toHaveBeenCalledTimes(1);
          expect(bridge.getFieldFilter('region'))
            .toEqual({ kind: 'values', values: expect.arrayContaining(['Europe', 'Asia']) });
          expect(new Set(raw.getDataAtCol(columnOf(raw, 'region')))).toEqual(new Set(['Europe', 'Asia']));

          bridge.setFieldFilter('region', ['Americas']);
          expect(passes).toHaveBeenCalledTimes(2);
          expect(new Set(raw.getDataAtCol(columnOf(raw, 'region')))).toEqual(new Set(['Americas']));
          expect(filtersOf(raw).exportConditions()).toHaveLength(1);

          bridge.setFieldFilter('region', null);
          expect(passes).toHaveBeenCalledTimes(3);
          expect(bridge.getFieldFilter('region')).toBeNull();
          expect(raw.countRows()).toBe(100);
        } finally {
          raw.removeHook('afterFilter', passes);
        }
      });

      it('filters a number field by its display labels (Handsontable compares the raw numbers strictly)', () => {
        const { raw, bridge } = mountShared();
        const units = column(raw, 'units') as number[];
        const unit = units[0] as number;
        const expected = units.filter(u => u === unit).length;

        bridge.setFieldFilter('units', [String(unit)]);
        expect(raw.countRows()).toBe(expected);
        expect(bridge.getFieldFilter('units')).toEqual({ kind: 'values', values: [unit] });

        // A string label passed straight to Handsontable matches nothing: the column holds numbers.
        filtersOf(raw).removeConditions(columnOf(raw, 'units'));
        filtersOf(raw).addCondition(columnOf(raw, 'units'), 'by_value', [[String(unit)]]);
        filtersOf(raw).filter();
        expect(raw.countRows()).toBe(0);
      });

      it('filters a decimal number field by the engine labels', () => {
        const { raw, bridge } = mountShared();
        const revenue = column(raw, 'revenue') as number[];
        const picked = [revenue[0] as number, revenue[1] as number];

        bridge.setFieldFilter('revenue', picked.map(String));
        expect(raw.countRows()).toBe(revenue.filter(r => picked.includes(r)).length);
      });

      it('filters a date field by its stored ISO strings, not the formatted cell text', () => {
        const { raw, bridge } = mountShared();
        const dates = column(raw, 'orderDate') as string[];
        const picked = dates[0] as string;

        expect(picked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        bridge.setFieldFilter('orderDate', [picked]);
        expect(raw.countRows()).toBe(dates.filter(d => d === picked).length);
        expect(bridge.getFieldFilter('orderDate')).toEqual({ kind: 'values', values: [picked] });
      });

      it('keeps blank cells with the (blank) label', () => {
        const { raw, bridge } = mountShared();
        const products = column(raw, 'product');
        const blanks = products.filter(p => p === null || p === undefined || p === '').length;

        expect(blanks).toBeGreaterThan(0);
        bridge.setFieldFilter('product', ['(blank)']);
        expect(raw.countRows()).toBe(blanks);
        expect(bridge.getFieldFilter('product')).toEqual({ kind: 'values', values: [''] });
      });

      it('reads any other filter on the field as a condition with the chip summary and a sentence', () => {
        const { raw, bridge } = mountShared();
        const filters = filtersOf(raw);

        filters.addCondition(columnOf(raw, 'revenue'), 'gt', [1000]);
        filters.filter();
        expect(bridge.getFieldFilter('revenue'))
          .toEqual({ kind: 'condition', summary: '> 1000', sentence: 'greater than 1,000' });
        bridge.setFieldFilter('revenue', null);
        expect(bridge.getFieldFilter('revenue')).toBeNull();
      });
    });
  });

  it('counts distinct values only for by-value filters, once until the raw data changes', () => {
    const { raw, controller } = mount();

    try {
      const filters = filtersOf(raw);
      const target = raw as unknown as Record<string, (...args: unknown[]) => unknown>;
      const atCol = target.getSourceDataAtCol!.bind(raw);
      let reads = 0;

      target.getSourceDataAtCol = (...args) => {
        reads += 1;

        return atCol(...args);
      };
      filters.addCondition(columnOf(raw, 'revenue'), 'gt', [1000]);
      filters.filter();
      controller.getFilteredFields();
      expect(reads).toBe(0);

      filters.addCondition(columnOf(raw, 'region'), 'by_value', [['Europe', 'Asia']]);
      filters.filter();
      controller.getFilteredFields();
      controller.getFilteredFields();
      expect(reads).toBe(1);

      // The plugin forwards the source data hooks to the bridge's `clearCounts()`.
      raw.setSourceDataAtCell(0, 'region', 'Oceania');
      expect(controller.getFilteredFields()[1]).toEqual({ field: 'region', summary: '2 of 4' });
      expect(reads).toBe(2);
    } finally {
      raw.destroy();
    }
  });

  it('opens a filter-only dropdown menu anchored to the element and restores focus and selection', () => {
    const { raw, controller } = mount();

    try {
      const anchor = addAnchor();

      raw.selectCell(2, 2);
      controller.openFilter('category', anchor);

      const menu = dropdownMenuOf(raw).menu;

      expect(menu?.isOpened()).toBe(true);

      const keys = (menu?.menuItems ?? []).map(i => i.key);

      expect(keys.length).toBeGreaterThan(0);
      expect(keys.every(k => k?.startsWith('filter_'))).toBe(true);

      dropdownMenuOf(raw).close();
      expect(document.activeElement).toBe(anchor);
      expect(raw.getSelected()).toEqual([[2, 2, 2, 2]]);
    } finally {
      raw.destroy();
    }
  });

  it('gives focus back through the restoreFocus callback when one is passed (the anchor may be re-rendered)', () => {
    const { raw, controller } = mount();

    try {
      const anchor = addAnchor();
      const replacement = addAnchor();

      controller.openFilter('category', anchor, { restoreFocus: () => replacement.focus() });
      // A filterChange re-render replaces the anchor before the menu hides.
      anchor.remove();
      dropdownMenuOf(raw).close();
      expect(document.activeElement).toBe(replacement);
    } finally {
      raw.destroy();
    }
  });

  it('does not focus a detached anchor', () => {
    const { raw, controller } = mount();

    try {
      const anchor = addAnchor();
      const focus = jest.spyOn(anchor, 'focus');

      controller.openFilter('category', anchor);
      expect(dropdownMenuOf(raw).menu?.isOpened()).toBe(true);
      anchor.remove();
      dropdownMenuOf(raw).close();
      expect(focus).not.toHaveBeenCalled();
    } finally {
      raw.destroy();
    }
  });

  it('restores the selection captured on pointerdown even after Handsontable deselects', () => {
    const { raw, controller } = mount();

    try {
      const anchor = addAnchor();

      raw.selectCells([[5, 2, 7, 3]]);
      // The plugin's capture-phase listener on the document forwards it to `snapshotSelection()`.
      anchor.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      raw.deselectCell();
      expect(raw.getSelected()).toBeUndefined();
      controller.openFilter('category', anchor);
      dropdownMenuOf(raw).close();
      expect(raw.getSelected()).toEqual([[5, 2, 7, 3]]);
      expect(document.activeElement).toBe(anchor);
    } finally {
      raw.destroy();
    }
  });

  it('resets the toolbar-only state when the dropdown menu cannot open', () => {
    const { raw, controller } = mount(false);

    try {
      const anchor = addAnchor();

      raw.selectCell(2, 2);
      expect(() => controller.openFilter('category', anchor)).not.toThrow();
      expect(raw.getSelected()).toEqual([[2, 2, 2, 2]]);
      expect(document.activeElement).not.toBe(anchor);

      raw.updateSettings({ dropdownMenu: true } as never);

      const items: { key?: string }[] = [{ key: 'filter_by_value' }, { key: 'col_left' }];

      raw.runHooks('beforeDropdownMenuSetItems', items as never);
      expect(items.map(i => i.key)).toEqual(['filter_by_value', 'col_left']);
    } finally {
      raw.destroy();
    }
  });
});

describe('FiltersBridge on a grid without columns (array rows, fields keyed by column index)', () => {
  it('filters, reads, and clears a field keyed "1" on column 1', () => {
    const container = document.createElement('div');

    document.body.appendChild(container);

    const raw = new Handsontable(container, {
      data: [['Red', '5'], ['Blue', '7'], ['Red', '1']],
      colHeaders: true,
      filters: true,
      dropdownMenu: true,
      licenseKey: TEST_LICENSE_KEY,
      injectCoreCss: false,
    } as never) as unknown as HotInstance;
    const bridge = new FiltersBridge(raw);

    try {
      bridge.setFieldFilter('0', ['Red']);
      expect(raw.countRows()).toBe(2);
      expect(bridge.getFieldFilter('0')).toEqual({ kind: 'values', values: ['Red'] });
      expect(bridge.getFilteredFields().map(f => f.field)).toEqual(['0']);
      bridge.clearFilter('0');
      expect(raw.countRows()).toBe(3);
    } finally {
      raw.destroy();
      container.remove();
    }
  });
});
