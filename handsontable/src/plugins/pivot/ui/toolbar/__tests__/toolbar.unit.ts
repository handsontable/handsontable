import EventManager from '../../../../../eventManager';
import plPL from '../../../../../i18n/languages/pl-PL';
import { registerLanguageDictionary } from '../../../../../i18n/registry';
import { announce } from '../../../../../utils/a11yAnnouncer';
import { generateSales } from '../../../engine/__tests__/fixtures';
import { totalsOf } from '../../../engine';
import type { PivotConfig } from '../../../engine';
import type { Pivot } from '../../../pivot';
import { englishLabels } from '../../common/__tests__/helpers/labels';
import { createTestPivotContext } from '../../common/__tests__/testContext';
import { destroyPivotMenu } from '../../common/menu';
import { createFieldsUiState } from '../../fieldsUi';
import { createToolbar } from '../toolbar';
import {
  DATASET, barOf, bars, chipTexts, click, isMenuOpen, lastMenu, menuItem, menuNames, mountToolbar, openSubMenu, pick,
  restoreToolbar, unmountToolbar,
} from './helpers/toolbar';
import type { MountedToolbar } from './helpers/toolbar';

jest.mock('../../common/menu', () => {
  const actual = jest.requireActual('../../common/menu');

  return { ...actual, openPivotMenu: jest.fn(actual.openPivotMenu) };
});
jest.mock('../../../../../utils/a11yAnnouncer', () => {
  const actual = jest.requireActual('../../../../../utils/a11yAnnouncer');

  return { ...actual, announce: jest.fn(actual.announce) };
});

/**
 * Order date grouped, so the tests can use Years and Quarters as column fields with few values.
 */
const DATE_GROUPS: PivotConfig['dateGroups'] = { orderDate: ['years', 'quarters', 'months'] };
const SUM_REVENUE = { field: 'revenue', aggregation: 'sum' } as const;
const DEFAULT_LAYOUT: Partial<PivotConfig> = {
  rows: ['region'], columns: ['orderDate#years'], values: [SUM_REVENUE], dateGroups: DATE_GROUPS,
};
const EMPTY_LAYOUT = { rows: [], columns: [], values: [] };
const labels = englishLabels();

/**
 * Dispatches a `keydown` on the focused element.
 *
 * @param {string} name The `key` of the event.
 */
function key(name: string): void {
  (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
}

/**
 * Returns the messages announced since the last `mockClear()`.
 *
 * @returns {string[]}
 */
function announced(): string[] {
  return (announce as jest.Mock).mock.calls.map(call => call[0]);
}

/**
 * Filters the source grid to the rows with a revenue above 1000.
 *
 * @param {MountedToolbar} mounted The mounted grid.
 */
function filterRevenue(mounted: MountedToolbar): void {
  const filters = mounted.raw.getPlugin('filters');

  filters.addCondition(mounted.raw.propToCol('revenue') as number, 'gt', [1000]);
  filters.filter();
}

describe('the pivot zone bar', () => {
  // One grid for the tests that keep its settings: building it is most of a test's cost. Each test
  // starts from the seeded layout with the pivot off and no filters.
  let mounted: MountedToolbar;
  let layout: PivotConfig;
  const bar = () => barOf(mounted);

  beforeAll(() => {
    mounted = mountToolbar({ defaults: DEFAULT_LAYOUT });
    // An explicit `totals` and `dateGroups`, so `setConfig(layout)` also undoes a test's change of them.
    layout = {
      dateGroups: {}, ...mounted.controller.getConfig(), totals: totalsOf(mounted.controller.getConfig()),
    };
  });

  beforeEach(() => {
    restoreToolbar(mounted, layout);
    (announce as jest.Mock).mockClear();
  });

  afterAll(() => {
    unmountToolbar(mounted);
  });

  it('mounts one bar, in the top slot of the root wrapper', () => {
    expect(bars()).toHaveLength(1);
    expect(bar().parentElement?.classList.contains('ht-slot-top')).toBe(true);
    expect(bar().classList.contains('handsontable')).toBe(true);
    expect(bar().classList.contains('ht-slot-element')).toBe(true);
    expect(bar().getAttribute('role')).toBe('group');
    expect(bar().getAttribute('aria-label')).toBe('Pivot fields');
  });

  it('stays registered once, in place, when the pivot view is shown and hidden', () => {
    const { controller } = mounted;
    const element = bar();
    const slot = element.parentElement;

    controller.enablePivot();
    expect(bars()).toHaveLength(1);
    expect(bar().parentElement).toBe(slot);
    expect(bar()).toBe(element);
    controller.disablePivot();
    expect(bars()).toHaveLength(1);
    expect(bar()).toBe(element);
  });

  it('the switch toggles the pivot; every control stays enabled while it is off', () => {
    const { controller } = mounted;
    const toggle = bar().querySelector<HTMLButtonElement>('.ht-pivot-toolbar__switch') as HTMLButtonElement;

    expect(toggle.getAttribute('aria-checked')).toBe('false');
    expect(toggle.getAttribute('role')).toBe('switch');
    expect(toggle.classList.contains('ht-pivot-switch')).toBe(true);
    expect(toggle.textContent).toBe('Pivot');
    expect(Array.from(bar().querySelectorAll<HTMLButtonElement>('button')).some(button => button.disabled)).toBe(false);
    toggle.click();
    expect(controller.isPivotOn()).toBe(true);
    expect(bar().querySelector('.ht-pivot-toolbar__switch')?.getAttribute('aria-checked')).toBe('true');
    expect(bar().querySelector<HTMLButtonElement>('.ht-pivot-toolbar__add')?.disabled).toBe(false);
  });

  it('the first change while off turns the pivot on with exactly that change', () => {
    const { controller } = mounted;

    controller.reset();
    click(bar(), '[data-zone="rows"] .ht-pivot-toolbar__add');
    pick(lastMenu(), 'Category');
    expect(controller.isPivotOn()).toBe(true);
    expect(controller.getConfig()).toMatchObject({ rows: ['category'], columns: [], values: [] });
    expect(chipTexts(bar(), 'rows')).toEqual(['Category']);
  });

  it('shows the default chips from load, and an emptied layout stays empty after switching off and on', () => {
    const { controller } = mounted;

    expect(controller.isPivotOn()).toBe(false);
    expect(chipTexts(bar(), 'rows')).toEqual(['Region']);
    click(bar(), '.ht-pivot-toolbar__switch');
    expect(chipTexts(bar(), 'rows')).toEqual(['Region']);
    expect(chipTexts(bar(), 'columns')).toEqual(['Years (Order date)']);
    expect(chipTexts(bar(), 'values')).toEqual(['Sum of Revenue']);

    controller.reset();
    controller.disablePivot();
    controller.enablePivot();
    expect(controller.getConfig()).toMatchObject(EMPTY_LAYOUT);
    expect(bar().querySelector('.ht-pivot-pill')).toBeNull();
  });

  it('renders chips from the config', () => {
    mounted.controller.setConfig({
      dateGroups: DATE_GROUPS,
      rows: ['region'],
      columns: ['orderDate#years', 'orderDate#quarters'],
      values: [SUM_REVENUE],
    });

    expect(chipTexts(bar(), 'rows')).toEqual(['Region']);
    expect(chipTexts(bar(), 'columns')).toEqual(['Years (Order date)', 'Quarters (Order date)']);
    expect(chipTexts(bar(), 'values')).toEqual(['Sum of Revenue']);
    expect(bar().querySelector('[data-zone="columns"] .ht-pivot-toolbar__add')).not.toBeNull();
  });

  it('pills have grip, label, and a named remove button', () => {
    filterRevenue(mounted);

    ['filters', 'rows', 'columns', 'values'].forEach((zone) => {
      const pill = bar().querySelector(`[data-zone="${zone}"] .ht-pivot-pill`) as HTMLElement;
      const remove = pill.lastElementChild as HTMLButtonElement;

      expect(pill.querySelector(':scope > .ht-pivot-pill__label')).not.toBeNull();
      expect(remove.matches('.ht-pivot-pill__remove')).toBe(true);
      expect(remove.getAttribute('aria-label'))
        .toBe(`Remove ${pill.querySelector('.ht-pivot-pill__text')?.textContent}`);
      expect(remove.querySelector('.ht-icon')).not.toBeNull();
    });
  });

  describe('Subtotals from a Rows or Columns pill label', () => {
    /**
     * Sets a layout with two fields per axis and opens the menu of a pill.
     *
     * @param {string} zone The zone of the pill.
     * @param {string} field The field of the pill.
     */
    function setup(zone: 'rows' | 'columns', field: string): void {
      // No date field in Columns: the label of a grouped date adds Group by to this menu.
      mounted.controller.setConfig({
        rows: ['region', 'country'], columns: ['category', 'product'], values: [SUM_REVENUE],
      });

      const label = bar().querySelector(`[data-focus-id="chip:${zone}:${field}"]`) as HTMLButtonElement;

      label.focus();
      label.click();
    }

    it.each([['rows', 'region'], ['columns', 'category']] as const)(
      'a %s label opens Subtotals; None sets the override of that field',
      (zone, field) => {
        const { controller } = mounted;
        const openFilter = jest.spyOn(controller, 'openFilter');

        setup(zone, field);
        expect(menuNames(lastMenu())).toEqual(['Subtotals', 'Move']);

        const subtotals = openSubMenu(lastMenu(), 'Subtotals');

        expect(menuNames(subtotals)).toEqual(expect.arrayContaining(['Automatic', 'None', 'Sum', 'Count']));
        pick(subtotals, 'None');
        expect(controller.getConfig().totals?.fieldSubtotals).toEqual({ [field]: 'none' });
        expect(controller.getConfig()).toMatchObject({ rows: ['region', 'country'], columns: ['category', 'product'] });
        expect(openFilter).not.toHaveBeenCalled();
        openFilter.mockRestore();
      }
    );

    it('the Subtotals of the innermost field is disabled', () => {
      setup('rows', 'country');

      expect(menuItem(lastMenu(), 'Subtotals (only for outer fields)').disabled).toBe(true);
    });

    it('marks Rows and Columns labels as menu openers', () => {
      setup('rows', 'region');

      ['rows', 'columns'].forEach((zone) => {
        expect(bar().querySelector(`[data-zone="${zone}"] .ht-pivot-pill__label`)?.getAttribute('aria-haspopup'))
          .toBe('menu');
      });
    });
  });

  it.each([
    ['rows', 'region', { rows: [], columns: ['orderDate#years'], values: [SUM_REVENUE] }, 'Region removed from Rows'],
    ['columns', 'orderDate#years', { rows: ['region'], columns: [], values: [SUM_REVENUE] },
      'Years (Order date) removed from Columns'],
    ['values', '0', { rows: ['region'], columns: ['orderDate#years'], values: [] },
      'Sum of Revenue removed from Values'],
  ])('the remove button takes the %s pill out, announces it, focuses the add button', (zone, id, expected, said) => {
    const { controller } = mounted;

    controller.enablePivot();
    (announce as jest.Mock).mockClear();

    const remove = bar().querySelector(`[data-focus-id="remove:${zone}:${id}"]`) as HTMLButtonElement;

    remove.focus();
    remove.click();
    expect(controller.getConfig()).toMatchObject(expected);
    expect(announced()).toEqual([said]);
    expect((document.activeElement as HTMLElement).dataset.focusId).toBe(`add:${zone}`);
  });

  it('Delete on a pill label removes the pill', () => {
    const { controller } = mounted;
    const label = bar().querySelector('[data-focus-id="chip:rows:region"]') as HTMLButtonElement;

    label.focus();
    key('Delete');
    expect(controller.getConfig().rows).toEqual([]);
    expect((document.activeElement as HTMLElement).dataset.focusId).toBe('add:rows');
  });

  it('a double-click on a remove button removes one pill, not the next one that slides under the pointer', () => {
    const { controller } = mounted;

    controller.setConfig({ rows: ['region', 'country'], columns: [], values: [] });
    controller.enablePivot();
    // The double-click of the browser: the first click removes Region and the remove button of Country
    // moves under the pointer, so the second click (detail 2) lands on it.
    click(bar(), '[data-focus-id="remove:rows:region"]');
    bar().querySelector('[data-focus-id="remove:rows:country"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
    expect(controller.getConfig()).toMatchObject({ rows: ['country'] });
  });

  it('removing the last field while the pivot is off keeps it off', () => {
    const { controller } = mounted;

    controller.setConfig({ rows: ['region'], columns: [], values: [] });
    click(bar(), '[data-focus-id="remove:rows:region"]');
    expect(controller.getConfig()).toMatchObject(EMPTY_LAYOUT);
    expect(controller.isPivotOn()).toBe(false);
  });

  it('the add menu of Rows lists a column field and moves it off the columns', () => {
    const { controller } = mounted;

    controller.enablePivot();
    (announce as jest.Mock).mockClear();
    click(bar(), '[data-zone="rows"] .ht-pivot-toolbar__add');
    expect(menuNames(lastMenu())).toContain('Years (Order date)');
    expect(menuNames(lastMenu())).not.toContain('Region');
    pick(lastMenu(), 'Years (Order date)');
    expect(controller.getConfig()).toMatchObject({ rows: ['region', 'orderDate#years'], columns: [] });
    expect(announced()).toEqual(['Years (Order date) moved to Rows, position 2 of 2']);
  });

  it('announces a field added from an add menu, once', () => {
    click(bar(), '[data-zone="rows"] .ht-pivot-toolbar__add');
    pick(lastMenu(), 'Category');
    expect(announced()).toEqual(['Category added to Rows']);
  });

  describe('Move from a pill menu (the keyboard alternative of a drag)', () => {
    const SUM_UNITS = { field: 'units', aggregation: 'sum' } as const;

    /**
     * Sets a layout, focuses a pill label, and opens the Move submenu of its menu.
     *
     * @param {object} config The layout.
     * @param {string} id The focus id of the pill label.
     * @returns {Menu}
     */
    function openMove(config: Partial<PivotConfig>, id: string) {
      mounted.controller.setConfig({ rows: [], columns: [], values: [], ...config });
      mounted.controller.enablePivot();
      (announce as jest.Mock).mockClear();

      const label = bar().querySelector(`[data-focus-id="${id}"]`) as HTMLButtonElement;

      label.focus();
      label.click();

      const names = menuNames(lastMenu());

      expect(names[names.length - 1]).toBe(labels.move);

      return openSubMenu(lastMenu(), labels.move);
    }

    /**
     * Returns the focus id of the focused element.
     *
     * @returns {string|undefined}
     */
    function focusedId(): string | undefined {
      return (document.activeElement as HTMLElement).dataset.focusId;
    }

    it('lists the moves within the zone and to the other zones; a move that changes nothing is disabled', () => {
      const move = openMove({ rows: ['region', 'country'] }, 'chip:rows:region');

      expect(menuNames(move)).toEqual([
        labels.moveUp, labels.moveDown, labels.moveToBeginning, labels.moveToEnd,
        labels.moveTo('columns'), labels.moveTo('values'),
      ]);
      expect(menuItem(move, labels.moveUp).disabled).toBe(true);
      expect(menuItem(move, labels.moveToBeginning).disabled).toBe(true);
      expect(menuItem(move, labels.moveDown).disabled).not.toBe(true);
    });

    it('moves a Rows pill down, keeps the focus on its label, and announces its new place', () => {
      pick(openMove({ rows: ['region', 'country'] }, 'chip:rows:region'), labels.moveDown);

      expect(mounted.controller.getConfig().rows).toEqual(['country', 'region']);
      expect(chipTexts(bar(), 'rows')).toEqual(['Country', 'Region']);
      expect(focusedId()).toBe('chip:rows:region');
      expect(announced()).toEqual([labels.announce.moved('Region', 'rows', 2, 2)]);
    });

    it('moves a Rows pill to Columns and focuses its label there', () => {
      pick(openMove({ rows: ['region', 'country'], columns: ['category'] }, 'chip:rows:country'),
        labels.moveTo('columns'));

      expect(mounted.controller.getConfig()).toMatchObject({ rows: ['region'], columns: ['category', 'country'] });
      expect(focusedId()).toBe('chip:columns:country');
      expect(announced()).toEqual([labels.announce.moved('Country', 'columns', 2, 2)]);
    });

    it('moves a Rows pill to Values with its default aggregation and focuses the new value', () => {
      pick(openMove({ rows: ['region', 'units'], values: [SUM_REVENUE] }, 'chip:rows:units'), labels.moveTo('values'));

      expect(mounted.controller.getConfig()).toMatchObject({ rows: ['region'], values: [SUM_REVENUE, SUM_UNITS] });
      expect(focusedId()).toBe('chip:values:1');
      expect(announced()).toEqual([labels.announce.moved('Sum of Units', 'values', 2, 2)]);
    });

    it('moves a Values pill to the end and focuses the label at its new index', () => {
      pick(openMove({ rows: ['region'], values: [SUM_REVENUE, SUM_UNITS] }, 'chip:values:0'), labels.moveToEnd);

      expect(mounted.controller.getConfig().values).toEqual([SUM_UNITS, SUM_REVENUE]);
      expect(focusedId()).toBe('chip:values:1');
      expect(announced()).toEqual([labels.announce.moved('Sum of Revenue', 'values', 2, 2)]);
    });

    it('moves a Values pill to Rows and focuses the pill of its field there', () => {
      pick(openMove({ rows: ['region'], values: [SUM_REVENUE, SUM_UNITS] }, 'chip:values:1'), labels.moveTo('rows'));

      expect(mounted.controller.getConfig()).toMatchObject({ rows: ['region', 'units'], values: [SUM_REVENUE] });
      expect(focusedId()).toBe('chip:rows:units');
      expect(announced()).toEqual([labels.announce.moved('Units', 'rows', 2, 2)]);
    });
  });

  it('a Values pill label opens the aggregation list: the current one checked; a pick changes it', () => {
    const { controller } = mounted;

    controller.setConfig({ rows: ['region'], values: [SUM_REVENUE, { field: 'revenue', aggregation: 'avg' }] });
    controller.enablePivot();
    (announce as jest.Mock).mockClear();
    click(bar(), '[data-zone="values"] .ht-pivot-pill__label');

    expect(menuNames(lastMenu())).toEqual([
      'Sum', 'Count', 'Distinct Count', 'Average', 'Median', 'Min', 'Max', 'More', 'Show values as', 'Move',
    ]);
    expect(menuItem(lastMenu(), 'Sum').checked).toBe(true);
    // A copy of another value is allowed.
    expect(menuItem(lastMenu(), 'Average').disabled).not.toBe(true);
    pick(lastMenu(), 'Average');
    expect(controller.getConfig().values).toEqual([
      { field: 'revenue', aggregation: 'avg' }, { field: 'revenue', aggregation: 'avg' },
    ]);
    expect(chipTexts(bar(), 'values')).toEqual(['Average of Revenue', 'Average of Revenue 2']);
    expect(announced()).toEqual([]);
  });

  describe('value chip menu: aggregations and Show values as', () => {
    const base = {
      dateGroups: DATE_GROUPS, rows: ['region'], columns: ['orderDate#years'], values: [SUM_REVENUE],
    };

    /**
     * Sets a layout, shows the pivot, and opens the menu of the first value pill.
     *
     * @param {object} [config] The layout.
     */
    function setup(config: Partial<PivotConfig> = base): void {
      mounted.controller.setConfig(config);
      mounted.controller.enablePivot();
      click(bar(), '[data-zone="values"] .ht-pivot-pill__label');
    }

    it('changes the aggregation to Distinct Count; the chip updates', () => {
      setup({ ...base, values: [{ field: 'product', aggregation: 'count' }] });
      pick(lastMenu(), 'Distinct Count');
      expect(mounted.controller.getConfig().values).toEqual([{ field: 'product', aggregation: 'distinctCount' }]);
      expect(chipTexts(bar(), 'values')).toEqual(['Distinct Count of Product']);
    });

    it('changes the aggregation to one under More', () => {
      setup();
      pick(openSubMenu(lastMenu(), 'More'), 'StdDev');
      expect(mounted.controller.getConfig().values).toEqual([{ field: 'revenue', aggregation: 'stdDev' }]);
      expect(chipTexts(bar(), 'values')).toEqual(['StdDev of Revenue']);
    });

    it('sets % of Grand Total; the chip shows the suffix', () => {
      setup();

      const showAs = openSubMenu(lastMenu(), 'Show values as');

      expect(menuItem(showAs, 'No Calculation').checked).toBe(true);
      pick(showAs, '% of Grand Total');
      expect(mounted.controller.getConfig().values).toEqual([
        { field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } },
      ]);
      expect(chipTexts(bar(), 'values')).toEqual(['Sum of Revenue (% of Grand Total)']);
    });

    it('sets Difference From Years (previous) through four menu levels', () => {
      setup();

      const type = openSubMenu(openSubMenu(lastMenu(), 'Show values as'), 'Difference From');

      pick(openSubMenu(type, 'Years (Order date)'), '(previous)');
      expect(mounted.controller.getConfig().values).toEqual([{
        field: 'revenue',
        aggregation: 'sum',
        showAs: { type: 'differenceFrom', field: 'orderDate#years', item: { kind: 'previous' } },
      }]);
      expect(chipTexts(bar(), 'values')).toEqual(['Sum of Revenue (Difference From)']);
    });

    it('lists the values of the base field (from getFieldItems) and keeps a picked value as its key', () => {
      setup();

      const { controller } = mounted;
      const years = controller.getFieldItems('orderDate#years', 50).items;
      const type = openSubMenu(openSubMenu(lastMenu(), 'Show values as'), 'Difference From');
      const items = openSubMenu(type, 'Years (Order date)');

      expect(menuNames(items)).toEqual(expect.arrayContaining(years.map(year => year.label)));
      pick(items, years[1].label);
      expect(controller.getConfig().values[0]?.showAs).toEqual({
        type: 'differenceFrom', field: 'orderDate#years', item: { kind: 'value', key: years[1].key },
      });
    });

    it('gives a chip label a title tooltip with the full label', () => {
      mounted.controller.setConfig({
        ...base, values: [{ field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } }],
      });

      expect(bar().querySelector('[data-zone="values"] .ht-pivot-pill__label')?.getAttribute('title'))
        .toBe('Sum of Revenue (% of Grand Total)');
      expect(bar().querySelector('[data-zone="rows"] .ht-pivot-pill__label')?.getAttribute('title')).toBe('Region');
    });
  });

  it('marks draggable chips with a hidden grip before the label; filter chips have none', () => {
    filterRevenue(mounted);

    ['rows', 'columns', 'values'].forEach((zone) => {
      const label = bar().querySelector<HTMLElement>(`[data-zone="${zone}"] .ht-pivot-pill__label`) as HTMLElement;

      expect(label.firstElementChild?.matches('.ht-pivot-pill__grip[aria-hidden="true"]')).toBe(true);
      expect(label.closest('[data-chip]')?.querySelector('.ht-pivot-pill__remove .ht-pivot-pill__grip')).toBeNull();
    });

    expect(bar().querySelector('[data-zone="filters"] .ht-pivot-pill__label')).not.toBeNull();
    expect(bar().querySelector('[data-zone="filters"] .ht-pivot-pill__grip')).toBeNull();
    expect(bar().querySelectorAll('.ht-pivot-pill__grip'))
      .toHaveLength(bar().querySelectorAll('[data-drag-handle]').length);
  });

  it('renders filter pills from the filters of the source grid; the label opens the filter and remove clears it', () => {
    const { controller } = mounted;

    filterRevenue(mounted);

    const chip = bar().querySelector('[data-zone="filters"] .ht-pivot-pill__label') as HTMLButtonElement;
    const openFilter = jest.spyOn(controller, 'openFilter').mockImplementation(() => {});

    expect(chip.textContent).toBe('Revenue: > 1000');
    chip.click();
    expect(openFilter).toHaveBeenCalledWith('revenue', chip);
    openFilter.mockRestore();
    (announce as jest.Mock).mockClear();
    click(bar(), '[data-zone="filters"] .ht-pivot-pill__remove');
    expect(controller.getFilteredFields()).toHaveLength(0);
    expect(bar().querySelector('[data-zone="filters"] .ht-pivot-pill')).toBeNull();
    expect(announced()).toEqual(['Filter cleared: Revenue']);
  });

  it.each([
    ['the add button', 'add:filters', 'add:filters'],
    ['a filter pill whose filter is cleared', 'chip:filters:revenue', 'add:filters'],
  ])('a filter opened from %s gives the focus back to the bar after it applies', (_, opener, expected) => {
    const { raw } = mounted;
    const filters = raw.getPlugin('filters');
    const column = raw.propToCol('revenue') as number;

    if (opener !== 'add:filters') {
      filterRevenue(mounted);
    }

    const anchor = bar().querySelector<HTMLButtonElement>(`[data-focus-id="${opener}"]`) as HTMLButtonElement;

    anchor.focus();
    anchor.click();

    if (opener === 'add:filters') {
      pick(lastMenu(), 'Revenue');
      filters.addCondition(column, 'gt', [1000]);
    } else {
      filters.removeConditions(column);
    }

    expect(raw.getPlugin('dropdownMenu').menu?.isOpened()).toBe(true);
    // In a browser the open filter menu holds the focus (jsdom leaves it on the opener).
    anchor.blur();
    // As the OK button of the Filters menu: apply (the bar re-renders, so the opener is replaced), then
    // close the menu.
    filters.filter();
    raw.getPlugin('dropdownMenu').close();
    expect((document.activeElement as HTMLElement | null)?.dataset.focusId).toBe(expected);
    expect(bar().contains(document.activeElement)).toBe(true);
  });

  describe('swap rows and columns', () => {
    const swapButton = () => bar().querySelector<HTMLButtonElement>('.ht-pivot-toolbar__swap') as HTMLButtonElement;

    it('sits in the Rows header right before its add button, as a named icon button', () => {
      const swap = swapButton();

      expect(swap.getAttribute('aria-label')).toBe('Swap rows and columns');
      expect(swap.closest('.ht-pivot-toolbar__zone-header')?.parentElement?.getAttribute('data-zone')).toBe('rows');
      expect(swap.nextElementSibling?.getAttribute('data-focus-id')).toBe('add:rows');
      expect(swap.disabled).toBe(false);
    });

    it('moves the rows to columns and back, keeps values, turns the pivot on, and keeps the focus', () => {
      const { controller } = mounted;

      controller.setConfig({
        dateGroups: DATE_GROUPS, rows: ['region', 'category'], columns: ['orderDate#years'], values: [SUM_REVENUE],
      });
      (announce as jest.Mock).mockClear();
      swapButton().focus();
      swapButton().click();

      expect(controller.isPivotOn()).toBe(true);
      expect(controller.getConfig()).toMatchObject({
        rows: ['orderDate#years'], columns: ['region', 'category'], values: [SUM_REVENUE],
      });
      expect(chipTexts(bar(), 'columns')).toEqual(['Region', 'Category']);
      expect(document.activeElement).toBe(swapButton());
      expect(announced()).toEqual(['Rows and columns swapped']);

      swapButton().click();
      expect(controller.getConfig()).toMatchObject({ rows: ['region', 'category'], columns: ['orderDate#years'] });
    });

    it('is disabled only with nothing to swap', () => {
      const { controller } = mounted;

      controller.setConfig({ rows: [], columns: [], values: [SUM_REVENUE] });
      expect(swapButton().disabled).toBe(true);
      expect(swapButton().title).toBe('Nothing to swap');

      controller.setConfig({ dateGroups: DATE_GROUPS, rows: ['orderDate'], columns: ['orderDate#years'] });
      expect(swapButton().disabled).toBe(false);
      expect(swapButton().title).toBe('Swap rows and columns');
    });
  });

  it('shows the icon of each zone before its name, and names each zone group', () => {
    const zones = Array.from(bar().querySelectorAll<HTMLElement>('.ht-pivot-toolbar__zone'));

    expect(zones).toHaveLength(4);

    zones.forEach((zone) => {
      const label = zone.querySelector('.ht-pivot-toolbar__label') as HTMLElement;

      expect(label.firstElementChild?.matches('.ht-pivot-zone-label__icon')).toBe(true);
      expect(zone.getAttribute('role')).toBe('group');
      expect(zone.getAttribute('aria-label')).toBe(label.textContent);
    });

    expect(bar().querySelector('[data-zone="rows"] .ht-pivot-toolbar__label')?.textContent).toBe('Rows');
  });

  it('lays out one row: the switch, the four zones as columns in the order of the field pane, the actions', () => {
    expect(Array.from(bar().children).map(el => el.className.split(' ').pop())).toEqual([
      'ht-pivot-toolbar__switch', 'ht-pivot-toolbar__zones', 'ht-pivot-toolbar__actions',
    ]);

    const zones = Array.from(bar().querySelectorAll<HTMLElement>('.ht-pivot-toolbar__zones > [data-zone]'));

    expect(zones.map(zone => zone.dataset.zone)).toEqual(['filters', 'columns', 'rows', 'values']);

    zones.forEach((zone) => {
      // A header (icon, name, add button) over a list of stacked pills.
      expect(Array.from(zone.children).map(el => el.className))
        .toEqual(['ht-pivot-toolbar__zone-header', 'ht-pivot-toolbar__chips']);
      expect(zone.dataset.zoneDirection).toBe('column');
      expect(zone.querySelector('.ht-pivot-toolbar__zone-header')?.lastElementChild
        ?.classList.contains('ht-pivot-toolbar__add')).toBe(true);
    });

    expect(Array.from(zones[2].querySelectorAll('.ht-pivot-toolbar__chips > .ht-pivot-pill .ht-pivot-pill__label'))
      .map(label => label.textContent)).toEqual(['Region']);
    expect(Array.from(bar().querySelectorAll('.ht-pivot-toolbar__actions > button'))
      .map(button => button.getAttribute('data-focus-id'))).toEqual(['reset', 'more']);
  });

  it('an empty zone shows the "Drag fields here" hint under its header; a zone with a pill does not', () => {
    const zoneOf = (zone: string) => bar().querySelector(`[data-zone="${zone}"]`) as HTMLElement;
    const hintOf = (zone: string) => zoneOf(zone).querySelector('.ht-pivot-toolbar__hint');
    const filters = hintOf('filters') as HTMLElement;

    expect(filters.textContent).toBe(labels.dropHint);
    expect(filters.textContent).toBe('Drag fields here');
    // The shared hint of the drag feedback, as in the field pane; the only child of the pill list.
    expect(filters.classList.contains('ht-pivot-drop-hint')).toBe(true);
    expect(filters.parentElement?.classList.contains('ht-pivot-toolbar__chips')).toBe(true);
    expect(filters.parentElement?.children).toHaveLength(1);
    // Plain text: no control, no tab stop, and the insertion line stays under the header.
    expect(filters.tagName).toBe('SPAN');
    expect(filters.hasAttribute('tabindex')).toBe(false);
    expect(filters.hasAttribute('data-drop-end')).toBe(false);
    expect(hintOf('rows')).toBeNull();
    expect(hintOf('columns')).toBeNull();
    expect(hintOf('values')).toBeNull();
  });

  it('the hint leaves the names of the zone and of its add button as they are', () => {
    const filters = bar().querySelector('[data-zone="filters"]') as HTMLElement;

    expect(filters.getAttribute('aria-label')).toBe('Filters');
    expect(filters.querySelector('.ht-pivot-toolbar__label')?.textContent).toBe('Filters');
    expect(filters.querySelector('[data-focus-id="add:filters"]')?.getAttribute('aria-label'))
      .toBe(labels.addFieldButton('filters'));
    expect(filters.querySelector('[data-focus-id="add:filters"]')?.hasAttribute('data-drop-end')).toBe(true);
  });

  it('the hint goes when a field lands in the zone and comes back when its last pill is removed', () => {
    const { controller } = mounted;
    const hints = () => Array.from(bar().querySelectorAll('.ht-pivot-toolbar__hint'))
      .map(hint => (hint.closest('[data-zone]') as HTMLElement).dataset.zone);

    expect(hints()).toEqual(['filters']);
    click(bar(), '[data-focus-id="remove:rows:region"]');
    expect(hints()).toEqual(['filters', 'rows']);
    controller.setConfig({ rows: ['country'] });
    expect(hints()).toEqual(['filters']);
    controller.setConfig(EMPTY_LAYOUT);
    expect(hints()).toEqual(['filters', 'columns', 'rows', 'values']);
  });

  it('the hint follows the language of the grid', () => {
    const { raw, controller } = mounted;
    const hint = () => bar().querySelector('[data-zone="filters"] .ht-pivot-toolbar__hint') as HTMLElement;

    registerLanguageDictionary(plPL);
    raw.updateSettings({ language: 'pl-PL' });
    controller.setConfig({ rows: ['country'] });
    expect(hint().textContent).toBe('Przeciągnij pola tutaj');
    raw.updateSettings({ language: 'en-US' });
    controller.setConfig({ rows: ['region'] });
    expect(hint().textContent).toBe('Drag fields here');
  });

  it('Reset is a button of the shared UI layer, followed only by More', () => {
    const reset = bar().querySelector<HTMLButtonElement>('.ht-pivot-toolbar__reset') as HTMLButtonElement;

    expect(reset.classList.contains('ht-button')).toBe(true);
    expect(reset.textContent).toBe('Reset');
    expect(reset.type).toBe('button');
    expect(reset.nextElementSibling?.classList.contains('ht-pivot-toolbar__more')).toBe(true);
    expect(reset.nextElementSibling?.nextElementSibling).toBeNull();
  });

  it('marks a zone with more than four pills (a bottom fade) until it is scrolled to its end', () => {
    const { controller } = mounted;
    const rows = () => bar().querySelector('[data-zone="rows"] .ht-pivot-toolbar__chips') as HTMLElement;

    controller.setConfig({ rows: ['region', 'country', 'category', 'product'] });
    expect(rows().hasAttribute('data-ht-more')).toBe(false);
    controller.setConfig({ rows: ['region', 'country', 'category', 'product', 'units'] });
    expect(rows().hasAttribute('data-ht-more')).toBe(true);

    // jsdom has no layout: fake the scroll box at its end.
    Object.defineProperties(rows(), {
      scrollHeight: { value: 200 }, clientHeight: { value: 160 }, scrollTop: { value: 40, writable: true },
    });
    rows().dispatchEvent(new Event('scroll'));
    expect(rows().hasAttribute('data-ht-more')).toBe(false);
  });

  it('shows the usual bar for an empty layout while the `wizard` option is off', () => {
    mounted.controller.setConfig(EMPTY_LAYOUT);

    expect(bar().querySelector('.ht-pivot-toolbar__start')).toBeNull();
    expect(bar().hasAttribute('data-ht-start')).toBe(false);
    expect(bar().querySelector('.ht-pivot-toolbar__switch')).not.toBeNull();
  });

  describe('the More button', () => {
    const more = () => bar().querySelector<HTMLButtonElement>('.ht-pivot-toolbar__more') as HTMLButtonElement;

    it('is a named icon button that opens a menu', () => {
      const button = more();

      expect(button.type).toBe('button');
      expect(button.classList.contains('ht-button--icon-only')).toBe(true);
      expect(button.getAttribute('aria-label')).toBe('More options');
      expect(button.getAttribute('aria-haspopup')).toBe('menu');
      expect(button.dataset.focusId).toBe('more');
      expect(button.querySelector('.ht-icon')).not.toBeNull();
      expect(button.textContent).toBe('');
    });

    it('lists the totals settings; Grand total row, Off turns the Grand total row off', () => {
      const { controller } = mounted;

      controller.enablePivot();
      more().click();
      expect(menuNames(lastMenu())).toEqual([
        'Grand total row', 'Grand total column', 'Subtotals', 'Include filtered items in totals',
      ]);
      expect(lastMenu().container?.getAttribute('aria-label')).toBe('More options');
      expect(more().getAttribute('aria-expanded')).toBe('true');
      pick(openSubMenu(lastMenu(), 'Grand total row'), 'Off');
      expect(controller.getConfig().totals?.grandRow).toBe('off');
      expect(controller.getConfig().rows).toEqual(layout.rows);
    });

    it('selects the first item for a keyboard opening only', () => {
      more().click();
      expect(lastMenu().getSelectedItem()?.key).toBe('grand_row');
      more().dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      expect(lastMenu().hasSelectedItem()).toBe(false);
    });

    it('turns the pivot on from a pick and returns the focus to More', () => {
      const { controller } = mounted;

      more().focus();
      more().click();
      pick(lastMenu(), 'Include filtered items in totals');
      expect(controller.getConfig().totals?.includeFiltered).toBe(true);
      expect(controller.isPivotOn()).toBe(true);
      expect(document.activeElement).toBe(more());
    });

    it('returns the focus to More after its menu closes without a pick', () => {
      mounted.controller.enablePivot();
      more().focus();
      more().click();
      lastMenu().close();
      expect(document.activeElement).toBe(more());
      expect(more().getAttribute('aria-expanded')).toBe('false');
    });
  });

  it('Reset empties the layout and clears every filter, while the pivot is off too', () => {
    const { controller } = mounted;

    filterRevenue(mounted);
    expect(controller.getFilteredFields()).toHaveLength(1);
    (announce as jest.Mock).mockClear();

    click(bar(), '.ht-pivot-toolbar__reset');
    expect(controller.getConfig()).toMatchObject({ ...EMPTY_LAYOUT, sort: null });
    expect(controller.getFilteredFields()).toEqual([]);
    expect(controller.isPivotOn()).toBe(false);
    expect(bar().querySelectorAll('.ht-pivot-pill')).toHaveLength(0);
    expect(announced()).toEqual(['Pivot layout reset']);
  });

  it('Reset while the pivot view is shown empties the layout and the filters, and keeps the focus', () => {
    const { controller } = mounted;

    controller.enablePivot();
    filterRevenue(mounted);

    const reset = bar().querySelector('.ht-pivot-toolbar__reset') as HTMLButtonElement;

    reset.focus();
    reset.click();
    expect(controller.getConfig()).toMatchObject({ ...EMPTY_LAYOUT, sort: null });
    expect(controller.getFilteredFields()).toEqual([]);
    expect(bar().querySelectorAll('.ht-pivot-pill')).toHaveLength(0);
    expect((document.activeElement as HTMLElement).dataset.focusId).toBe('reset');
  });

  it('an add button opens a pivot menu in the portal of the grid', () => {
    const { raw, controller } = mounted;

    controller.enablePivot();
    click(bar(), '[data-zone="rows"] .ht-pivot-toolbar__add');
    expect(isMenuOpen(raw)).toBe(true);
    expect(lastMenu().container?.classList.contains('htPivotMenu')).toBe(true);
    expect(raw.rootPortalElement.contains(lastMenu().container)).toBe(true);
    expect(lastMenu().container?.getAttribute('aria-label')).toBe('Add rows field');
  });

  it('the add menu of Columns offers every field, however many values it has', () => {
    const { controller } = mounted;

    controller.enablePivot();
    controller.setConfig({ dateGroups: DATE_GROUPS, columns: ['orderDate#years'] });
    click(bar(), '[data-zone="columns"] .ht-pivot-toolbar__add');

    expect(menuItem(lastMenu(), 'Quarters (Order date)').disabled).not.toBe(true);
    expect(menuItem(lastMenu(), 'Months (Order date)').disabled).not.toBe(true);
  });

  it('restores the focus to the add button after a pick re-rendered the bar', () => {
    const { controller } = mounted;

    controller.enablePivot();
    controller.reset();

    const add = bar().querySelector('[data-zone="rows"] .ht-pivot-toolbar__add') as HTMLButtonElement;

    add.focus();
    add.click();
    pick(lastMenu(), menuNames(lastMenu())[0]);
    expect(controller.getConfig().rows).toHaveLength(1);
    expect(add.isConnected).toBe(false);
    expect(document.activeElement?.matches('[data-zone="rows"] .ht-pivot-toolbar__add')).toBe(true);
  });

  it('keeps the focus on the switch after toggling', () => {
    const { controller } = mounted;
    const toggle = bar().querySelector('.ht-pivot-toolbar__switch') as HTMLButtonElement;

    toggle.focus();
    toggle.click();
    expect(controller.isPivotOn()).toBe(true);
    expect(document.activeElement?.classList.contains('ht-pivot-toolbar__switch')).toBe(true);
    expect(bar().contains(document.activeElement)).toBe(true);
  });

  it('takes no focus on a re-render while the focus is outside the bar', () => {
    const outside = document.createElement('button');

    mounted.host.appendChild(outside);
    outside.focus();
    mounted.controller.setConfig({ rows: ['region', 'country'] });
    expect(document.activeElement).toBe(outside);
    outside.remove();
  });
});

describe('the start state of the zone bar (the `wizard` option)', () => {
  let mounted: MountedToolbar;
  const startWizard = jest.fn();
  const bar = () => barOf(mounted);

  beforeAll(() => {
    mounted = mountToolbar({ defaults: DEFAULT_LAYOUT, wizard: true });
    (mounted.plugin as unknown as { _startWizard: () => void })._startWizard = startWizard;
  });

  beforeEach(() => {
    restoreToolbar(mounted, { dateGroups: {}, ...DEFAULT_LAYOUT });
    startWizard.mockClear();
  });

  afterAll(() => {
    unmountToolbar(mounted);
  });

  it('an empty layout shows only the start prompt: the heading and "Start from scratch"', () => {
    mounted.controller.setConfig(EMPTY_LAYOUT);

    const group = bar().querySelector(':scope > .ht-pivot-toolbar__start > .ht-pivot-start--row') as HTMLElement;
    const buttons = Array.from(bar().querySelectorAll('button'));

    expect(bar().hasAttribute('data-ht-start')).toBe(true);
    expect(group.getAttribute('role')).toBe('group');
    expect(document.getElementById(group.getAttribute('aria-labelledby') as string)?.textContent)
      .toBe('Create a pivot table');
    expect(group.firstElementChild?.textContent).toBe('Create a pivot table');
    expect(buttons.map(button => button.dataset.focusId)).toEqual(['guide', 'scratch']);
    expect(buttons.map(button => button.textContent)).toEqual(['Guide me', 'Start from scratch']);
    expect(bar().querySelector(
      '[data-zone], .ht-pivot-toolbar__switch, .ht-pivot-toolbar__reset, .ht-pivot-toolbar__more'
    )).toBeNull();
  });

  it('an emptied layout while the pivot is on keeps the usual bar, so the switch can turn it off', () => {
    const { controller } = mounted;

    controller.enablePivot();
    controller.setConfig(EMPTY_LAYOUT);
    expect(bar().querySelector('.ht-pivot-toolbar__switch')).not.toBeNull();
    expect(bar().querySelector('.ht-pivot-start')).toBeNull();
    controller.disablePivot();
    expect(bar().querySelector('.ht-pivot-start')).not.toBeNull();
  });

  it('a layout shows the usual bar', () => {
    expect(bar().querySelector('.ht-pivot-toolbar__switch')).not.toBeNull();
    expect(bar().querySelector('.ht-pivot-toolbar__start, .ht-pivot-start')).toBeNull();
  });

  it('"Guide me" starts the wizard of the plugin', () => {
    mounted.controller.setConfig(EMPTY_LAYOUT);
    click(bar(), '[data-focus-id="guide"]');
    expect(startWizard).toHaveBeenCalledTimes(1);
  });

  it('Reset with the pivot off moves the focus to the start prompt that takes the place of the bar', () => {
    const reset = bar().querySelector('.ht-pivot-toolbar__reset') as HTMLButtonElement;

    reset.focus();
    reset.click();
    expect(bar().querySelector('.ht-pivot-start')).not.toBeNull();
    expect((document.activeElement as HTMLElement).dataset.focusId).toBe('scratch');
  });
});

// These tests change the settings of the grid or destroy it, so each builds its own.
describe('the pivot zone bar', () => {
  let mounted: MountedToolbar | null = null;

  afterEach(() => {
    if (mounted) {
      unmountToolbar(mounted);
      mounted = null;
    }
  });

  it('"Start from scratch" shows the usual empty bar for the rest of the mount and focuses the switch', () => {
    mounted = mountToolbar({ defaults: false, wizard: true });

    const { controller } = mounted;
    const bar = () => barOf(mounted as MountedToolbar);
    const scratch = bar().querySelector<HTMLButtonElement>('[data-focus-id="scratch"]') as HTMLButtonElement;

    scratch.focus();
    scratch.click();
    expect(bar().querySelector('.ht-pivot-toolbar__start')).toBeNull();
    expect(bar().querySelectorAll('[data-zone]')).toHaveLength(4);
    expect(bar().querySelectorAll('.ht-pivot-pill')).toHaveLength(0);
    expect(document.activeElement).toBe(bar().querySelector('.ht-pivot-toolbar__switch'));
    // Still empty, still the usual bar after a re-render.
    controller.setConfig({ rows: ['region'] });
    controller.setConfig({ rows: [] });
    expect(bar().querySelector('.ht-pivot-toolbar__start')).toBeNull();
    expect(controller.getConfig()).toMatchObject(EMPTY_LAYOUT);
  });

  it('follows the new controller when the `pivot` option is updated', () => {
    mounted = mountToolbar({ defaults: DEFAULT_LAYOUT });

    const { raw } = mounted;
    const { fields } = generateSales(DATASET);

    raw.updateSettings({ pivot: { fields, rows: ['country'], fieldsUi: 'toolbar', wizard: false } } as never);
    expect(bars()).toHaveLength(1);
    expect(chipTexts(barOf(mounted), 'rows')).toEqual(['Country']);

    const controller = (raw.getPlugin('pivot') as unknown as Pivot).getController();

    controller.setConfig({ rows: ['region'] });
    expect(chipTexts(barOf(mounted), 'rows')).toEqual(['Region']);
  });

  it('mounts the bar when the pivot is enabled after init', () => {
    mounted = mountToolbar();

    const { raw } = mounted;
    const { fields } = generateSales(DATASET);

    raw.updateSettings({ pivot: false } as never);
    expect(bars()).toHaveLength(0);
    raw.updateSettings({ pivot: { fields, fieldsUi: 'toolbar', wizard: false } } as never);
    expect(bars()).toHaveLength(1);
    click(barOf(mounted), '.ht-pivot-toolbar__switch');
    expect((raw.getPlugin('pivot') as unknown as Pivot).getController().isPivotOn()).toBe(true);
  });

  it('mounts no bar while the fields UI is the sidebar, and `fieldsUi` switches through updateSettings', () => {
    mounted = mountToolbar({ fieldsUi: 'sidebar' });

    const { raw } = mounted;
    const { fields } = generateSales(DATASET);

    expect(bars()).toHaveLength(0);
    raw.updateSettings({ pivot: { fields, fieldsUi: 'toolbar', wizard: false } } as never);
    expect(bars()).toHaveLength(1);
    raw.updateSettings({ pivot: { fields, fieldsUi: 'sidebar', wizard: false } } as never);
    expect(bars()).toHaveLength(0);
    expect(mounted.container.querySelector('.ht-slot-top .ht-pivot-toolbar')).toBeNull();
  });

  it('removes the bar on destroy', () => {
    mounted = mountToolbar();
    mounted.raw.destroy();
    expect(bars()).toHaveLength(0);
  });

  it('destroy leaves no listener, no hook, and no controller subscription', () => {
    // The sidebar is the fields UI of the plugin, so the bar under test is the only one.
    mounted = mountToolbar({ fieldsUi: 'sidebar', defaults: DEFAULT_LAYOUT });

    const { raw, controller } = mounted;
    const eventManager = new EventManager({});
    const ctx = createTestPivotContext({ hot: raw, controller, eventManager, wizard: false });
    const on = jest.spyOn(controller, 'on');
    const off = jest.spyOn(controller, 'off');
    const addHook = jest.spyOn(raw, 'addHook');
    const removeHook = jest.spyOn(raw, 'removeHook');
    const toolbar = createToolbar(ctx, createFieldsUiState());
    const bar = barOf(mounted);

    // A re-render, an open menu, and a press leave listeners behind unless they are removed.
    controller.setConfig({ rows: ['region', 'country', 'category', 'product', 'units'] });
    click(bar, '[data-focus-id="more"]');
    bar.querySelector('[data-focus-id="chip:rows:region"]')
      ?.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, button: 0 }));
    expect(eventManager.context?.eventListeners.length).toBeGreaterThan(0);

    destroyPivotMenu(ctx);
    toolbar.destroy();

    expect(eventManager.context?.eventListeners).toHaveLength(0);
    expect(off.mock.calls.map(call => call.join())).toEqual(on.mock.calls.map(call => call.join()));
    expect(on.mock.calls.map(call => call[0])).toEqual(['configChange', 'toggle', 'filterChange']);
    expect(removeHook.mock.calls.filter(call => call[0] === 'afterDropdownMenuHide'))
      .toEqual(addHook.mock.calls.filter(call => call[0] === 'afterDropdownMenuHide'));
    expect(bars()).toHaveLength(0);

    const rendered = bar.innerHTML;

    controller.setConfig({ rows: ['region'] });
    expect(bar.innerHTML).toBe(rendered);
    eventManager.destroy();
    document.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }));
  });
});
