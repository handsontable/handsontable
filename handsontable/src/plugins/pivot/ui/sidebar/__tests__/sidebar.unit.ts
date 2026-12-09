import EventManager from '../../../../../eventManager';
import { announce } from '../../../../../utils/a11yAnnouncer';
import { generateSales } from '../../../engine/__tests__/fixtures';
import type { PivotConfig } from '../../../engine';
import { mountPivot } from '../../../__tests__/helpers/mount';
import type { MountedPivot } from '../../../__tests__/helpers/mount';
import { createLabels } from '../../common/labels';
import { createTestPivotContext } from '../../common/__tests__/testContext';
import { closePivotMenu, destroyPivotMenu } from '../../common/menu';
import { createFieldsUiState } from '../../fieldsUi';
import { lastMenu, menuNames, openPath, openSubMenu, pick } from '../../fieldList/__tests__/helpers/fieldList';
import { createSidebar } from '../sidebar';

jest.mock('../../common/menu', () => {
  const actual = jest.requireActual('../../common/menu');

  return { ...actual, openPivotMenu: jest.fn(actual.openPivotMenu) };
});
jest.mock('../../../../../utils/a11yAnnouncer', () => {
  const actual = jest.requireActual('../../../../../utils/a11yAnnouncer');

  return { ...actual, announce: jest.fn(actual.announce) };
});

const DATASET = { rows: 60, seed: 1 };
const SUM_REVENUE = { field: 'revenue', aggregation: 'sum' } as const;
const LAYOUT: Partial<PivotConfig> = { rows: ['region'], columns: [], values: [SUM_REVENUE], dateGroups: {} };
const EMPTY: Partial<PivotConfig> = { rows: [], columns: [], values: [], dateGroups: {} };
const labels = createTestPivotContext().labels;
const hosts: HTMLElement[] = [];

/**
 * Mounts a grid with the sidebar as its fields UI.
 *
 * @param {object} [pivot] Keys merged over the default `pivot` option.
 * @param {object} [extra] Grid settings merged over the defaults.
 * @returns {MountedPivot}
 */
function mountSidebar(pivot: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): MountedPivot {
  const host = document.createElement('div');
  const { fields } = generateSales(DATASET);

  host.dataset.shared = '';
  document.body.appendChild(host);
  hosts.push(host);

  return mountPivot({
    dropdownMenu: true,
    ...extra,
    pivot: { fields, ...LAYOUT, fieldsUi: 'sidebar', wizard: false, ...pivot },
  }, host, DATASET);
}

/**
 * Returns the panes in the `end` slot of a grid's root wrapper.
 *
 * @param {MountedPivot} mounted The mounted grid.
 * @returns {HTMLElement[]}
 */
function panes(mounted: MountedPivot): HTMLElement[] {
  return Array.from(mounted.container.querySelectorAll<HTMLElement>('.ht-slot-end > .ht-pivot-sidebar'));
}

/**
 * Returns an element of a grid's pane.
 *
 * @param {MountedPivot} mounted The mounted grid.
 * @param {string} selector The selector inside the pane.
 * @returns {HTMLElement}
 */
function $(mounted: MountedPivot, selector: string): HTMLElement {
  return panes(mounted)[0].querySelector(selector) as HTMLElement;
}

/**
 * Returns the texts of the pills of a zone.
 *
 * @param {MountedPivot} mounted The mounted grid.
 * @param {string} zone The zone.
 * @returns {string[]}
 */
function chipTexts(mounted: MountedPivot, zone: string): (string | null)[] {
  return Array.from(panes(mounted)[0].querySelectorAll(`[data-zone="${zone}"] .ht-pivot-pill__text`))
    .map(el => el.textContent);
}

/**
 * Returns the messages announced since the last `mockClear()`.
 *
 * @returns {string[]}
 */
function announced(): string[] {
  return (announce as jest.Mock).mock.calls.map(call => call[0]);
}

afterAll(() => {
  hosts.forEach(host => host.remove());
});

describe('sidebar (shared grid)', () => {
  let mounted: MountedPivot;

  beforeAll(() => {
    mounted = mountSidebar();
  });

  beforeEach(() => {
    const { raw, controller } = mounted;
    const filters = raw.getPlugin('filters');

    closePivotMenu({ hot: raw });

    if (panes(mounted)[0].hasAttribute('data-ht-collapsed')) {
      $(mounted, '.ht-pivot-field-pane__collapse').click();
    }

    if (controller.isPivotOn()) {
      controller.disablePivot();
    }

    if (filters.exportConditions().length > 0) {
      filters.clearConditions();
      filters.filter();
    }

    controller.setConfig(LAYOUT);
    (document.activeElement as HTMLElement | null)?.blur();
    (announce as jest.Mock).mockClear();
  });

  afterAll(() => {
    mounted.raw.destroy();
  });

  it('mounts one named pane in the `end` slot, with the `handsontable` class', () => {
    const [pane] = panes(mounted);

    expect(panes(mounted).length).toBe(1);
    expect(pane.tagName).toBe('ASIDE');
    expect(pane.getAttribute('aria-label')).toBe(labels.pivotFields);
    expect(pane.classList.contains('handsontable')).toBe(true);
    expect(pane.classList.contains('ht-pivot-field-pane')).toBe(true);
    expect(pane.closest('.ht-root-wrapper')).toBe(mounted.container.querySelector('.ht-root-wrapper'));
  });

  it('orders the header: switch, Reset, More, collapse', () => {
    const header = $(mounted, '.ht-pivot-field-pane__header');

    expect(Array.from(header.children).map(el => el.className.match(/ht-pivot-field-pane__([a-z-]+)/)![1]))
      .toEqual(['start-title', 'switch', 'reset', 'more', 'collapse']);
    expect($(mounted, '.ht-pivot-field-pane__switch').classList.contains('ht-switch')).toBe(true);
  });

  it('uses the shared switch and control classes next to its own', () => {
    expect($(mounted, '.ht-pivot-field-pane__switch').classList.contains('ht-pivot-switch')).toBe(true);
    expect($(mounted, '.ht-pivot-field-pane__switch').getAttribute('role')).toBe('switch');
    expect($(mounted, '.ht-pivot-field-pane__collapse').classList.contains('ht-button--icon-only')).toBe(true);
    expect(panes(mounted)[0].querySelector('.ht-pivot-field-list')).not.toBeNull();
  });

  it('Reset is a shared button in the header, between the switch and More', () => {
    const reset = $(mounted, '.ht-pivot-field-pane__reset');

    expect(reset.classList.contains('ht-button')).toBe(true);
    expect(reset.textContent).toBe('Reset');
    expect(reset.previousElementSibling === $(mounted, '.ht-pivot-field-pane__switch')).toBe(true);
    expect(reset.nextElementSibling === $(mounted, '.ht-pivot-field-pane__more')).toBe(true);
  });

  it('stays editable while the pivot is off: the first edit turns it on', () => {
    const { controller } = mounted;
    const country = () => $(mounted, '[data-focus-id="field:country"]') as HTMLInputElement;

    // The defaults are seeded on load; start from an empty layout.
    controller.reset();

    expect(country().disabled).toBe(false);

    country().click();

    expect(controller.isPivotOn()).toBe(true);
    expect(controller.getConfig().rows).toEqual(['country']);
    expect($(mounted, '.ht-pivot-field-pane__switch').getAttribute('aria-checked')).toBe('true');
  });

  it('keeps the one pane in place when the pivot view is shown and hidden', () => {
    const [pane] = panes(mounted);

    mounted.controller.enablePivot();

    expect(panes(mounted)).toEqual([pane]);
    expect($(mounted, '.ht-pivot-field-pane__switch').getAttribute('aria-checked')).toBe('true');

    mounted.controller.disablePivot();

    expect(panes(mounted)).toEqual([pane]);
    expect($(mounted, '.ht-pivot-field-pane__switch').getAttribute('aria-checked')).toBe('false');
  });

  it('the switch shows and hides the pivot view and keeps the focus', () => {
    const toggle = $(mounted, '.ht-pivot-field-pane__switch');

    toggle.focus();
    toggle.click();

    expect(mounted.controller.isPivotOn()).toBe(true);
    // Showing the pivot view must not move the focus into it.
    expect(document.activeElement === toggle).toBe(true);

    toggle.click();

    expect(mounted.controller.isPivotOn()).toBe(false);
  });

  it('applies every edit to the controller at once', () => {
    $(mounted, '.ht-pivot-field-pane__switch').click();
    (announce as jest.Mock).mockClear();
    $(mounted, '[data-focus-id="field:country"]').click();

    expect(mounted.controller.getConfig().rows).toEqual(['region', 'country']);
    expect(mounted.controller.isPivotOn()).toBe(true);
    expect(chipTexts(mounted, 'rows')).toEqual(['Region', 'Country']);
    expect(($(mounted, '[data-focus-id="field:country"]') as HTMLInputElement).checked).toBe(true);
    expect(announced()).toEqual([labels.announce.added('Country', 'rows')]);
  });

  it('checking a small number field while off puts it in Values, not Columns', () => {
    mounted.controller.reset();
    $(mounted, '[data-focus-id="field:units"]').click();

    expect(mounted.controller.getConfig().columns).toEqual([]);
    expect(mounted.controller.getConfig().values).toEqual([{ field: 'units', aggregation: 'sum' }]);
  });

  it('follows config changes made elsewhere, and announces nothing for them', () => {
    mounted.controller.enablePivot();
    mounted.controller.setConfig({
      ...LAYOUT, rows: ['category'], columns: ['region'], values: [{ field: 'units', aggregation: 'avg' }],
    });

    expect(chipTexts(mounted, 'rows')).toEqual(['Category']);
    expect(chipTexts(mounted, 'columns')).toEqual(['Region']);
    expect(chipTexts(mounted, 'values')).toEqual(['Average of Units']);
    expect(($(mounted, '[data-focus-id="field:category"]') as HTMLInputElement).checked).toBe(true);
    expect(announced()).toEqual([]);
  });

  it('removing a pill announces the removal once', () => {
    $(mounted, '[data-focus-id="remove:rows:region"]').click();

    expect(mounted.controller.getConfig().rows).toEqual([]);
    expect(announced().length).toBe(1);
    expect(announced()[0]).toContain('Region');
  });

  it('a Rows pill menu moves the pill to Columns and announces the move', () => {
    $(mounted, '[data-focus-id="chip:rows:region"]').click();
    pick(openSubMenu(lastMenu(), labels.move), labels.moveTo('columns'));

    expect(mounted.controller.getConfig().rows).toEqual([]);
    expect(mounted.controller.getConfig().columns).toEqual(['region']);
    expect(announced()).toEqual([labels.announce.moved('Region', 'columns', 1, 1)]);
  });

  it('a Rows pill menu "Subtotals", "None" reaches the controller', () => {
    const { controller } = mounted;

    // With the pivot off: the pick turns it on, so the pivot is computed once.
    controller.setConfig({ ...LAYOUT, rows: ['region', 'country'] });

    const label = $(mounted, '[data-focus-id="chip:rows:region"]');

    label.focus();
    label.click();
    pick(openPath(labels.subtotals), labels.none);

    expect(controller.getConfig().totals?.fieldSubtotals).toEqual({ region: 'none' });
    expect(controller.getConfig().rows).toEqual(['region', 'country']);
    expect(controller.isPivotOn()).toBe(true);
    expect((document.activeElement as HTMLElement).dataset.focusId).toBe('chip:rows:region');

    controller.setConfig({ totals: { fieldSubtotals: {} } } as Partial<PivotConfig>);
  });

  it('a Rows pill menu "Move to Columns" leaves the focus on the moved pill', () => {
    mounted.controller.setConfig({ ...LAYOUT, rows: ['region', 'country'] });

    const label = $(mounted, '[data-focus-id="chip:rows:country"]');

    label.focus();
    label.click();
    pick(openSubMenu(lastMenu(), labels.move), labels.moveTo('columns'));

    expect(mounted.controller.getConfig().columns).toEqual(['country']);
    expect((document.activeElement as HTMLElement).dataset.focusId).toBe('chip:columns:country');
  });

  it('the swap button swaps rows and columns and announces it', () => {
    mounted.controller.setConfig({ ...LAYOUT, columns: ['category'] });
    (announce as jest.Mock).mockClear();
    $(mounted, '[data-focus-id="swap"]').click();

    expect(mounted.controller.getConfig().rows).toEqual(['category']);
    expect(mounted.controller.getConfig().columns).toEqual(['region']);
    expect(announced()).toEqual([labels.announce.swapped()]);
  });

  it('Reset empties the layout and the filters, keeps the pivot off, and announces it', () => {
    mounted.controller.setFieldFilter('region', ['Europe']);
    (announce as jest.Mock).mockClear();
    $(mounted, '.ht-pivot-field-pane__reset').click();

    const { rows, columns, values } = mounted.controller.getConfig();

    expect([rows, columns, values]).toEqual([[], [], []]);
    expect(mounted.controller.getFilteredFields()).toEqual([]);
    expect(mounted.controller.isPivotOn()).toBe(false);
    expect(panes(mounted)[0].querySelectorAll('[data-zone] .ht-pivot-pill').length).toBe(0);
    expect(announced()).toEqual([labels.announce.reset()]);

    // The emptied layout stays empty: showing the pivot does not seed the defaults again.
    mounted.controller.enablePivot();
    mounted.controller.disablePivot();
    mounted.controller.enablePivot();

    expect(mounted.controller.getConfig()).toMatchObject({ rows: [], columns: [], values: [] });
  });

  it('Reset while the pivot is on keeps it on', () => {
    mounted.controller.enablePivot();
    $(mounted, '.ht-pivot-field-pane__reset').click();

    expect(mounted.controller.getConfig().rows).toEqual([]);
    expect(mounted.controller.isPivotOn()).toBe(true);
  });

  it('More sits between Reset and collapse; "Grand total row", "Off" turns the pivot on, and focus comes back',
    () => {
      const { controller } = mounted;
      const more = $(mounted, '.ht-pivot-field-pane__more');
      const totals = controller.getConfig().totals;

      expect(more.getAttribute('aria-label')).toBe('More options');
      expect(more.previousElementSibling === $(mounted, '.ht-pivot-field-pane__reset')).toBe(true);
      expect(more.nextElementSibling === $(mounted, '.ht-pivot-field-pane__collapse')).toBe(true);

      more.focus();
      more.click();

      expect(menuNames(lastMenu())).toContain('Grand total row');

      pick(openPath(labels.grandTotalRow), labels.off);

      expect(controller.getConfig().totals?.grandRow).toBe('off');
      expect(controller.isPivotOn()).toBe(true);
      expect(document.activeElement === more).toBe(true);

      controller.setConfig({ totals } as Partial<PivotConfig>);
    });

  it('More opens the global options, and a pick applies through the controller', () => {
    const totals = mounted.controller.getConfig().totals;

    $(mounted, '.ht-pivot-field-pane__more').click();

    const menu = lastMenu();

    expect(menuNames(menu).length).toBeGreaterThan(0);

    const sub = openSubMenu(menu, menuNames(menu)[0]);
    const before = JSON.stringify(mounted.controller.getConfig().totals ?? null);

    pick(sub, menuNames(sub).find(name => !sub.hotMenu!.getSourceData()
      .some((row: Record<string, unknown>) => row.name === name && row.checked)) as string);

    expect(JSON.stringify(mounted.controller.getConfig().totals ?? null)).not.toBe(before);
    expect(mounted.controller.isPivotOn()).toBe(true);

    mounted.controller.setConfig({ totals } as Partial<PivotConfig>);
  });

  it('shows a filter pill for a filtered field; its remove button clears the filter and announces it', () => {
    mounted.controller.setFieldFilter('region', ['Europe']);

    expect(chipTexts(mounted, 'filters').length).toBe(1);
    expect($(mounted, '[data-field="region"] .ht-pivot-field-list__filtered')).not.toBeNull();

    (announce as jest.Mock).mockClear();
    $(mounted, '[data-focus-id="remove:filters:region"]').click();

    expect(mounted.controller.getFilteredFields()).toEqual([]);
    expect(chipTexts(mounted, 'filters')).toEqual([]);
    expect(announced()).toEqual([labels.announce.filterCleared('Region')]);
  });

  it('"Clear all filters" clears every filter and announces it', () => {
    mounted.controller.setFieldFilter('region', ['Europe']);
    mounted.controller.setFieldFilter('category', ['Bikes']);
    (announce as jest.Mock).mockClear();
    $(mounted, '[data-action="clear-filters"]').click();

    expect(mounted.controller.getFilteredFields()).toEqual([]);
    expect(announced()).toEqual([labels.announce.filtersCleared()]);
  });

  it('"Clear all filters" shows in the Filters zone only while a filter of the source grid is active', () => {
    const { raw, controller } = mounted;
    const filters = raw.getPlugin('filters');
    const clearAll = () => $(mounted, '[data-zone="filters"] .ht-pivot-field-list__clear-filters');

    expect(clearAll()).toBeNull();

    filters.addCondition(raw.propToCol('region') as number, 'eq', ['Europe']);
    filters.filter();

    expect(controller.getFilteredFields().length).toBe(1);

    clearAll().click();

    expect(controller.getFilteredFields().length).toBe(0);
    expect(clearAll()).toBeNull();
  });

  it('the filter pill follows a date filter that moves to another field over a regrouping', () => {
    const { controller } = mounted;

    controller.setConfig({
      rows: ['orderDate#years', 'orderDate#quarters', 'orderDate'],
      dateGroups: { orderDate: ['years', 'quarters', 'months'] },
    });
    controller.setFieldFilter('orderDate#quarters', ['Qtr1']);

    expect(chipTexts(mounted, 'filters')).toEqual(['Quarters (Order date): 1 of 4']);

    // Quarters becomes the finest unit: the same filter is now the date field's, named after Quarters.
    controller.setDateGroup('orderDate', ['years', 'quarters']);

    expect(chipTexts(mounted, 'filters')).toEqual(['Quarters (Order date): 1 of 4']);

    // Ungroup: a filter of the source column Order date.
    controller.setDateGroup('orderDate', null);

    expect(chipTexts(mounted, 'filters')).toEqual([`Order date: ${controller.getFilteredFields()[0]?.summary}`]);
    expect(chipTexts(mounted, 'filters')[0]).not.toBe('Quarters (Order date): 1 of 4');

    controller.clearAllFilters();
  });

  it('focuses the filter pill again when the filter UI closes after re-rendering the zones', () => {
    const { raw } = mounted;
    const filters = raw.getPlugin('filters');
    const pill = () => $(mounted, '[data-zone="filters"] [data-action="chip"]');

    filters.addCondition(raw.propToCol('region') as number, 'eq', ['Europe']);
    filters.filter();

    const opened = pill();

    opened.click();
    // OK: the filter changes, the zones re-render, and the closing menu gives the focus to the grid.
    filters.clearConditions();
    filters.addCondition(raw.propToCol('region') as number, 'eq', ['Asia']);
    filters.filter();

    expect(opened.isConnected).toBe(false);

    (document.activeElement as HTMLElement | null)?.blur();
    raw.getPlugin('dropdownMenu').close();

    expect(pill()).not.toBeNull();
    expect(document.activeElement === pill()).toBe(true);
  });

  it('unchecking every field of a grouped date ungroups it, so checking it again groups it afresh', () => {
    const { controller } = mounted;
    const box = (field: string) => $(mounted, `[data-focus-id="field:${field}"]`);

    controller.reset();
    box('orderDate').click();
    controller.setDateGroup('orderDate', ['years']);

    expect(controller.getConfig().rows).toEqual(['orderDate']);

    box('orderDate').click();

    expect(controller.getConfig().dateGroups?.orderDate).toBeUndefined();
    expect(box('orderDate#years')).toBeNull();

    box('orderDate').click();

    expect(controller.getConfig()).toMatchObject({
      rows: ['orderDate#years', 'orderDate#quarters', 'orderDate'],
      dateGroups: { orderDate: ['years', 'quarters', 'months'] },
    });
  });

  it('a grouped date shows a heading; unchecking it removes the fields of the date, ungroups it, and focuses the row of the date',
    () => {
      const { controller } = mounted;

      controller.reset();
      $(mounted, '[data-focus-id="field:orderDate"]').click();

      expect(Object.keys(controller.getConfig().dateGroups ?? {})).toEqual(['orderDate']);

      const heading = $(mounted, '[data-date-group="orderDate"]');
      const box = heading.querySelector('input') as HTMLInputElement;

      expect(heading.querySelector('.ht-pivot-field-list__name')!.textContent).toBe('Order date');
      const unitNames = panes(mounted)[0]
        .querySelectorAll('.ht-pivot-field-list__date-fields .ht-pivot-field-list__name');

      expect(Array.from(unitNames).map(name => name.textContent)).toEqual(['Years', 'Quarters', 'Months']);
      expect(box.checked).toBe(true);

      box.focus();
      box.click();

      expect(controller.getConfig().rows).not.toContain('orderDate');
      expect(controller.getConfig().dateGroups?.orderDate).toBeUndefined();
      expect($(mounted, '[data-date-group]')).toBeNull();
      expect((document.activeElement as HTMLElement).dataset.focusId).toBe('field:orderDate');
    });

  it('collapses and expands, and keeps the state in the pane', () => {
    const collapse = $(mounted, '.ht-pivot-field-pane__collapse');

    mounted.controller.enablePivot();

    expect(collapse.getAttribute('aria-expanded')).toBe('true');

    collapse.click();

    expect(collapse.getAttribute('aria-expanded')).toBe('false');

    expect(panes(mounted)[0].hasAttribute('data-ht-collapsed')).toBe(true);
    expect($(mounted, '.ht-pivot-field-pane__body').hidden).toBe(true);
    expect(collapse.getAttribute('aria-label')).toBe(labels.expandPanel);

    collapse.click();

    expect(panes(mounted)[0].hasAttribute('data-ht-collapsed')).toBe(false);
    expect(collapse.getAttribute('aria-expanded')).toBe('true');
    expect($(mounted, '.ht-pivot-field-pane__body').hidden).toBe(false);
  });
});

describe('sidebar: start state', () => {
  it('opens the field list directly with `wizard: false` on an empty layout', () => {
    const mounted = mountSidebar({ ...EMPTY, defaults: false, wizard: false });

    expect(panes(mounted)[0].hasAttribute('data-ht-start')).toBe(false);
    expect($(mounted, '.ht-pivot-start')).toBeNull();

    mounted.raw.destroy();
  });

  it('shows the start prompt alone with `wizard: true` on an empty layout', () => {
    const mounted = mountSidebar({ ...EMPTY, defaults: false, wizard: true });

    expect(panes(mounted)[0].hasAttribute('data-ht-start')).toBe(true);
    expect($(mounted, '.ht-pivot-sidebar__start').hidden).toBe(false);
    expect($(mounted, '.ht-pivot-sidebar__start > .ht-pivot-start--block')).not.toBeNull();
    expect($(mounted, '.ht-pivot-field-pane__start-title').textContent).toBe(labels.pivotTable);

    mounted.raw.destroy();
  });

  it('"Start from scratch" shows the field list for the mount and focuses the switch', () => {
    const mounted = mountSidebar({ ...EMPTY, defaults: false, wizard: true });
    const buttons = Array.from(panes(mounted)[0].querySelectorAll<HTMLButtonElement>('.ht-pivot-start button'));

    buttons[buttons.length - 1].click();

    expect(panes(mounted)[0].hasAttribute('data-ht-start')).toBe(false);
    expect($(mounted, '.ht-pivot-start')).toBeNull();
    expect(document.activeElement === $(mounted, '.ht-pivot-field-pane__switch')).toBe(true);

    // Still the field list after a layout comes and goes.
    mounted.controller.setConfig(LAYOUT);
    mounted.controller.setConfig(EMPTY);

    expect(panes(mounted)[0].hasAttribute('data-ht-start')).toBe(false);

    mounted.raw.destroy();
  });

  it('a layout ends the start state; emptying it brings the prompt back; an empty pivot that is on keeps the list',
    () => {
      const mounted = mountSidebar({ ...EMPTY, defaults: false, wizard: true });

      mounted.controller.setConfig(LAYOUT);

      expect(panes(mounted)[0].hasAttribute('data-ht-start')).toBe(false);

      mounted.controller.setConfig(EMPTY);

      expect(panes(mounted)[0].hasAttribute('data-ht-start')).toBe(true);

      mounted.controller.enablePivot();

      expect(panes(mounted)[0].hasAttribute('data-ht-start')).toBe(false);

      mounted.raw.destroy();
    });

  it('an emptied layout while the pivot is on keeps the field list and the switch, so the pivot can be turned off',
    () => {
      const mounted = mountSidebar({ ...EMPTY, defaults: false, wizard: true });

      mounted.controller.setConfig(LAYOUT);
      mounted.controller.enablePivot();
      mounted.controller.setConfig(EMPTY);

      expect(panes(mounted)[0].hasAttribute('data-ht-start')).toBe(false);

      $(mounted, '.ht-pivot-field-pane__switch').click();

      expect(mounted.controller.isPivotOn()).toBe(false);
      expect(panes(mounted)[0].hasAttribute('data-ht-start')).toBe(true);

      mounted.raw.destroy();
    });

  it('the start prompt names what it starts: a heading and "Start from scratch"', () => {
    const mounted = mountSidebar({ ...EMPTY, defaults: false, wizard: true });
    const prompt = $(mounted, '.ht-pivot-sidebar__start > .ht-pivot-start--block');

    expect(prompt.textContent).toContain(labels.startHeading);
    expect(Array.from(prompt.querySelectorAll('button')).filter(button => !button.hidden).map(b => b.textContent))
      .toContain(labels.startFromScratch);

    mounted.raw.destroy();
  });
});

describe('sidebar: lifecycle', () => {
  it('`updateSettings({ pivot: { fieldsUi: "toolbar" } })` removes the pane', () => {
    const mounted = mountSidebar();
    const { fields } = generateSales(DATASET);

    mounted.raw.updateSettings({ pivot: { fields, ...LAYOUT, fieldsUi: 'toolbar', wizard: false } } as never);

    expect(mounted.container.querySelector('.ht-pivot-sidebar')).toBeNull();
    expect(mounted.container.querySelector('.ht-slot-end')).toBeNull();
    expect(mounted.container.querySelector('.ht-root-wrapper')!.classList.contains('ht-slot-end-filled')).toBe(false);

    mounted.raw.updateSettings({ pivot: { fields, ...LAYOUT, fieldsUi: 'sidebar', wizard: false } } as never);

    expect(panes(mounted).length).toBe(1);

    mounted.raw.destroy();
  });

  it('starts collapsed when the state of the fields UI says so', () => {
    const mounted = mountPivot({ dropdownMenu: true }, hosts[0], DATASET);
    const eventManager = new EventManager({});
    const ctx = createTestPivotContext({
      hot: mounted.raw,
      controller: mounted.controller,
      eventManager,
      ui: { rootDocument: document, eventManager, ariaTags: true },
      wizard: false,
    });
    const ui = createSidebar(ctx, { ...createFieldsUiState(), collapsed: true });
    const pane = mounted.container.querySelector('.ht-slot-end > .ht-pivot-sidebar') as HTMLElement;

    expect(pane.hasAttribute('data-ht-collapsed')).toBe(true);
    expect(pane.querySelector('.ht-pivot-field-pane__collapse')!.getAttribute('aria-expanded')).toBe('false');

    ui.destroy();
    destroyPivotMenu(ctx);
    eventManager.destroy();
    mounted.raw.destroy();
  });

  it('rebinds to the new controller after `updateSettings({ pivot })`', () => {
    const mounted = mountSidebar();
    const { fields } = generateSales(DATASET);
    const before = mounted.controller;

    mounted.raw.updateSettings({ pivot: { fields, ...LAYOUT, fieldsUi: 'sidebar', wizard: false } } as never);

    const controller = (mounted.raw.getPlugin('pivot') as unknown as MountedPivot['plugin']).getController();

    expect(controller === before).toBe(false);
    expect(panes(mounted).length).toBe(1);

    $(mounted, '.ht-pivot-field-pane__switch').click();

    expect(controller.isPivotOn()).toBe(true);
    expect($(mounted, '.ht-pivot-field-pane__switch').getAttribute('aria-checked')).toBe('true');

    mounted.raw.destroy();
  });

  it('keeps the collapsed state across `updateSettings({ pivot })`', () => {
    const mounted = mountSidebar();
    const { fields } = generateSales(DATASET);

    $(mounted, '.ht-pivot-field-pane__collapse').click();
    mounted.raw.updateSettings({
      pivot: { fields, ...LAYOUT, rows: ['category'], fieldsUi: 'sidebar', wizard: false },
    } as never);

    expect(panes(mounted).length).toBe(1);
    expect(panes(mounted)[0].hasAttribute('data-ht-collapsed')).toBe(true);
    expect(chipTexts(mounted, 'rows')).toEqual(['Category']);

    $(mounted, '[data-focus-id="field:country"]').click();

    expect((mounted.raw.getPlugin('pivot') as unknown as MountedPivot['plugin']).getController().getConfig().rows)
      .toEqual(['category', 'country']);

    mounted.raw.destroy();
  });

  it('destroying the grid removes the pane', () => {
    const mounted = mountSidebar();

    mounted.raw.destroy();

    expect(document.querySelector('.ht-pivot-sidebar')).toBeNull();
  });

  it('destroy leaves no listener, no hook, and no controller subscription', () => {
    const mounted = mountPivot({ dropdownMenu: true }, hosts[0], DATASET);
    const eventManager = new EventManager({});
    const { raw, controller } = mounted;
    const on = jest.spyOn(controller, 'on');
    const off = jest.spyOn(controller, 'off');
    const addHook = jest.spyOn(raw, 'addHook');
    const removeHook = jest.spyOn(raw, 'removeHook');
    const ctx = createTestPivotContext({
      hot: raw,
      controller,
      eventManager,
      ui: { rootDocument: document, eventManager, ariaTags: true },
      labels: createLabels(key => raw.getTranslatedPhrase(key) ?? key),
      wizard: false,
    });
    const state = createFieldsUiState();
    const ui = createSidebar(ctx, state);

    expect(mounted.container.querySelectorAll('.ht-slot-end > .ht-pivot-sidebar').length).toBe(1);
    expect(eventManager.context?.eventListeners.length).toBeGreaterThan(0);

    ui.destroy();
    destroyPivotMenu(ctx);

    expect(mounted.container.querySelector('.ht-pivot-sidebar')).toBeNull();
    expect(mounted.container.querySelector('.ht-slot-end')).toBeNull();
    expect(eventManager.context?.eventListeners.length).toBe(0);
    expect(off.mock.calls.map(call => call[0]).sort()).toEqual(on.mock.calls.map(call => call[0]).sort());
    off.mock.calls.forEach((call) => {
      expect(on.mock.calls.some(added => added[0] === call[0] && added[1] === call[1])).toBe(true);
    });
    expect(removeHook.mock.calls.filter(call => call[0] === 'afterDropdownMenuHide').map(call => call[1]))
      .toEqual(addHook.mock.calls.filter(call => call[0] === 'afterDropdownMenuHide').map(call => call[1]));

    (announce as jest.Mock).mockClear();
    controller.setConfig({ ...LAYOUT, rows: ['category'] });

    expect(announced()).toEqual([]);

    eventManager.destroy();
    raw.destroy();
  });
});
