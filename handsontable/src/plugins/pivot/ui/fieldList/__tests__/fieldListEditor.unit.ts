import EventManager from '../../../../../eventManager';
import { BLANK } from '../../../engine';
import type { FieldItem, PivotConfig } from '../../../engine';
import { mountPivot } from '../../../__tests__/helpers/mount';
import type { MountedPivot } from '../../../__tests__/helpers/mount';
import { countListeners, createTestPivotContext } from '../../common/__tests__/testContext';
import { closePivotMenu, destroyPivotMenu } from '../../common/menu';
import type { PivotUiContext } from '../../context';
import { FieldListEditor } from '../fieldListEditor';
import type { FieldListOptions } from '../fieldListEditor';
import { lastMenu, menuItem, menuNames, openPath, openSubMenu, pick } from './helpers/fieldList';

jest.mock('../../common/menu', () => {
  const actual = jest.requireActual('../../common/menu');

  return { ...actual, openPivotMenu: jest.fn(actual.openPivotMenu) };
});

const SUM_REVENUE = { field: 'revenue', aggregation: 'sum' } as const;
const SUM_UNITS = { field: 'units', aggregation: 'sum' } as const;

let mounted: MountedPivot;
let host: HTMLElement;
let ctx: PivotUiContext;
let eventManager: EventManager;
let root: HTMLElement;
let editor: FieldListEditor;
let onChange: jest.Mock;

/**
 * Builds a config over the mounted grid's default one.
 *
 * @param {object} partial The keys to replace.
 * @returns {PivotConfig}
 */
function configOf(partial: Partial<PivotConfig>): PivotConfig {
  mounted.controller.setConfig({ rows: [], columns: [], values: [], dateGroups: {}, ...partial });

  return mounted.controller.getConfig();
}

/**
 * Mounts a controlled editor that re-renders with every config it reports.
 *
 * @param {object} partial The config keys to start from.
 * @param {object} [options] Options merged over the defaults.
 * @returns {FieldListEditor}
 */
function mountEditor(partial: Partial<PivotConfig>, options: Partial<FieldListOptions> = {}): FieldListEditor {
  const config = configOf(partial);

  onChange = jest.fn((next: PivotConfig) => editor.update({ config: next }));
  root = document.createElement('div');
  host.appendChild(root);
  editor = new FieldListEditor(ctx, root, {
    fields: mounted.controller.getFields(),
    config,
    onChange,
    onFilter: jest.fn(),
    ...options,
  });

  return editor;
}

/**
 * Returns the last config the editor reported.
 *
 * @returns {PivotConfig}
 */
function lastConfig(): PivotConfig {
  return onChange.mock.calls[onChange.mock.calls.length - 1][0];
}

/**
 * Returns the checkbox of a field row.
 *
 * @param {string} field The field key.
 * @returns {HTMLInputElement}
 */
function box(field: string): HTMLInputElement {
  return root.querySelector(`[data-focus-id="field:${field}"]`) as HTMLInputElement;
}

/**
 * Returns the label button of a pill.
 *
 * @param {string} zone The zone.
 * @param {string} key The pill's key.
 * @returns {HTMLButtonElement}
 */
function chip(zone: string, key: string): HTMLButtonElement {
  return root.querySelector(`[data-focus-id="chip:${zone}:${key}"]`) as HTMLButtonElement;
}

/**
 * Returns the texts of the pills of a zone.
 *
 * @param {string} zone The zone.
 * @returns {string[]}
 */
function chipTexts(zone: string): (string | null)[] {
  return Array.from(root.querySelectorAll(`[data-zone="${zone}"] .ht-pivot-pill__text`)).map(el => el.textContent);
}

/**
 * Dispatches a `keydown` on an element.
 *
 * @param {Element} el The element.
 * @param {string} name The `key` of the event.
 */
function key(el: Element, name: string): void {
  el.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
}

beforeAll(() => {
  host = document.createElement('div');
  host.dataset.shared = '';
  document.body.appendChild(host);
  mounted = mountPivot({}, host, { rows: 40, seed: 1 });
  eventManager = new EventManager({});
  ctx = createTestPivotContext({
    hot: mounted.raw,
    controller: mounted.controller,
    eventManager,
    ui: { rootDocument: document, eventManager, ariaTags: true },
  });
});

/**
 * Returns a zone.
 *
 * @param {string} name The zone.
 * @returns {HTMLElement}
 */
function zone(name: string): HTMLElement {
  return root.querySelector(`[data-zone="${name}"]`) as HTMLElement;
}

/**
 * Returns the row of a field.
 *
 * @param {string} field The field key.
 * @returns {HTMLElement}
 */
function fieldRow(field: string): HTMLElement {
  return root.querySelector(`.ht-pivot-field-list__field[data-field="${field}"]`) as HTMLElement;
}

/**
 * Types a text into the search box.
 *
 * @param {string} value The text.
 */
function type(value: string): void {
  const search = root.querySelector('.ht-pivot-field-list__search') as HTMLInputElement;

  search.value = value;
  search.dispatchEvent(new Event('input', { bubbles: true }));
}

/**
 * Returns the focus id of the focused element.
 *
 * @returns {string|undefined}
 */
function focusedId(): string | undefined {
  return (document.activeElement as HTMLElement).dataset.focusId;
}

afterEach(() => {
  closePivotMenu(ctx);
  editor.destroy();
  root.remove();
});

afterAll(() => {
  destroyPivotMenu(ctx);
  eventManager.destroy();
  mounted.raw.destroy();
  host.remove();
});

describe('FieldListEditor: the view', () => {
  it('renders the search box, every field with a type badge and a checkbox, and pills from the config', () => {
    mountEditor(
      { rows: ['region'], columns: ['category'], values: [SUM_REVENUE] },
      { filters: [{ field: 'category', summary: '1 of 4' }] },
    );

    const search = root.querySelector('.ht-pivot-field-list__search') as HTMLInputElement;
    const list = root.querySelector('.ht-pivot-field-list__list') as HTMLElement;

    expect(root.classList.contains('ht-pivot-field-list')).toBe(true);
    expect(search.dataset.focusId).toBe('search');
    expect(search.placeholder).toBe(ctx.labels.view.search);
    expect(list.tagName).toBe('UL');
    expect(list.getAttribute('aria-label')).toBe(ctx.labels.view.fields);
    expect(Array.from(list.querySelectorAll(':scope > li[data-field]')).map(li => (li as HTMLElement).dataset.field))
      .toEqual(['region', 'country', 'category', 'product', 'orderDate', 'units', 'revenue']);
    expect(fieldRow('region').querySelector('.ht-pivot-field-list__badge')!.textContent).toBe('ABC');
    expect(fieldRow('revenue').querySelector('.ht-pivot-field-list__badge')!.textContent).toBe('123');
    expect(fieldRow('orderDate').querySelector('.ht-pivot-field-list__badge')!.textContent).toBe('DATE');
    expect(box('region').checked).toBe(true);
    expect(box('country').checked).toBe(false);
    expect(Array.from(root.querySelectorAll('[data-zone]')).map(el => (el as HTMLElement).dataset.zone))
      .toEqual(['filters', 'columns', 'rows', 'values']);
    expect(chipTexts('rows')).toEqual(['Region']);
    expect(chipTexts('columns')).toEqual(['Category']);
    expect(chipTexts('values')).toEqual(['Sum of Revenue']);
    expect(chipTexts('filters')).toEqual(['Category: 1 of 4']);
  });

  it('shows the icon of each zone before its name', () => {
    mountEditor({});

    ['filters', 'columns', 'rows', 'values'].forEach((name) => {
      const label = zone(name).querySelector('.ht-pivot-field-list__zone-label') as HTMLElement;
      const icon = label.firstElementChild as HTMLElement;

      expect(icon.classList.contains(`ht-icon-pivot-${name}`)).toBe(true);
      expect(icon.getAttribute('aria-hidden')).toBe('true');
      expect(label.textContent).toBe(ctx.labels.zone(name as 'rows'));
    });

    expect(zone('rows').querySelector('.ht-pivot-field-list__zone-label')!.textContent).toBe('Rows');
  });

  it('names each zone as a group and shows a hint in an empty one', () => {
    mountEditor({ rows: ['region'] });

    const columns = zone('columns');
    const rows = zone('rows');

    expect(columns.getAttribute('role')).toBe('group');
    expect(columns.getAttribute('aria-label')).toBe(ctx.labels.zone('columns'));
    expect(columns.querySelector('.ht-pivot-field-list__hint')!.textContent).toBe('Drag fields here');
    expect(columns.querySelector('.ht-pivot-field-list__chips')!.hasAttribute('role')).toBe(false);
    expect(rows.querySelector('.ht-pivot-field-list__hint')).toBeNull();
    expect(rows.querySelector('.ht-pivot-field-list__chips')!.getAttribute('role')).toBe('list');
  });

  it('omits the ARIA roles with `ariaTags: false` and keeps the names', () => {
    const plain = { ...ctx, ui: { ...ctx.ui, ariaTags: false } };
    const plainRoot = document.createElement('div');
    const plainEditor = new FieldListEditor(plain, plainRoot, {
      fields: mounted.controller.getFields(), config: configOf({ rows: ['region'] }), onChange: () => {},
    });
    const rows = plainRoot.querySelector('[data-zone="rows"]') as HTMLElement;

    expect(rows.hasAttribute('role')).toBe(false);
    expect(rows.getAttribute('aria-label')).toBe(ctx.labels.zone('rows'));
    expect(plainRoot.querySelector('[role]')).toBeNull();

    plainEditor.destroy();
    mountEditor({});
  });

  it('omits the Filters zone without `onFilter` and shows a hint in empty zones', () => {
    mountEditor({}, { onFilter: undefined });

    expect(zone('filters')).toBeNull();
    expect(root.querySelectorAll('[data-zone]').length).toBe(3);
    expect(zone('rows').querySelector('.ht-pivot-field-list__hint')!.textContent).toBe(ctx.labels.dropHint);
  });

  it('marks every field row and every draggable pill with a hidden grip; filter pills have none', () => {
    mountEditor(
      { rows: ['region'], columns: ['category'], values: [SUM_REVENUE] },
      { filters: [{ field: 'category', summary: '1 of 4' }] },
    );

    const rows = Array.from(root.querySelectorAll('.ht-pivot-field-list__field'));

    expect(rows.length).toBe(7);
    rows.forEach((row) => {
      expect(row.hasAttribute('data-drag')).toBe(true);
      expect(row.querySelectorAll('.ht-pivot-pill__grip[aria-hidden="true"]').length).toBe(1);
      expect(row.firstElementChild!.classList.contains('ht-pivot-pill__grip')).toBe(true);
    });

    ['rows', 'columns', 'values'].forEach((name) => {
      const label = zone(name).querySelector('.ht-pivot-pill__label') as HTMLElement;

      expect(label.closest('[data-drag]')).not.toBeNull();
      expect(label.closest('[data-chip]')).not.toBeNull();
      expect(label.firstElementChild!.classList.contains('ht-pivot-pill__grip')).toBe(true);
    });

    expect(zone('filters').querySelector('.ht-pivot-pill')!.hasAttribute('data-drag')).toBe(false);
    expect(zone('filters').querySelector('.ht-pivot-pill__grip')).toBeNull();
    expect(root.querySelectorAll('.ht-pivot-pill__grip').length).toBe(root.querySelectorAll('[data-drag]').length);
  });

  it('pills have a grip, a label, and a remove button, and no menu arrow', () => {
    mountEditor(
      { rows: ['region'], columns: ['category'], values: [SUM_REVENUE] },
      { filters: [{ field: 'category', summary: '1 of 4' }] },
    );

    expect(root.querySelector('.ht-icon-arrow-down, .ht-icon-menu')).toBeNull();

    ['filters', 'rows', 'columns', 'values'].forEach((name) => {
      const pillEl = zone(name).querySelector('.ht-pivot-pill') as HTMLElement;

      expect(pillEl.querySelector(':scope > .ht-pivot-pill__label')).not.toBeNull();
      expect(pillEl.lastElementChild!.matches('.ht-pivot-pill__remove')).toBe(true);
      expect(pillEl.querySelector('.ht-pivot-pill__remove .ht-icon-chip-close')).not.toBeNull();
    });
  });

  it('field rows render as pills with a grip, a checkbox, and a type badge, and no remove button', () => {
    mountEditor({ rows: ['region'] });

    const row = fieldRow('region');

    expect(row.classList.contains('ht-pivot-pill')).toBe(true);
    expect(row.firstElementChild!.classList.contains('ht-pivot-pill__grip')).toBe(true);
    expect(row.querySelector('input[type="checkbox"]')).not.toBeNull();
    expect(row.querySelector('.ht-pivot-field-list__badge')!.textContent).toBe('ABC');
    expect(row.querySelector('.ht-pivot-pill__remove, .ht-icon-chip-close')).toBeNull();
  });

  it('shows a funnel between the label and the type badge of a filtered field only', () => {
    mountEditor({}, { filters: [{ field: 'region', summary: '2 of 3' }] });

    const funnel = (field: string) => fieldRow(field).querySelector('.ht-pivot-field-list__filtered');
    const parts = Array.from(fieldRow('region').children).slice(-3);

    expect(parts[0].contains(fieldRow('region').querySelector('.ht-pivot-field-list__name'))).toBe(true);
    expect(parts[1].classList.contains('ht-pivot-field-list__filtered')).toBe(true);
    expect(parts[1].classList.contains('ht-icon-pivot-filters')).toBe(true);
    expect(parts[2].classList.contains('ht-pivot-field-list__badge')).toBe(true);
    expect(funnel('region')!.getAttribute('aria-hidden')).toBe('true');
    expect(funnel('country')).toBeNull();

    editor.update({ filters: [] });

    expect(funnel('region')).toBeNull();
  });

  it('gives every pill label a title with its full text, so a truncated one shows it on hover', () => {
    mountEditor(
      { rows: ['region'], values: [{ ...SUM_REVENUE, showAs: { type: 'percentOfGrandTotal' } }] },
      { filters: [{ field: 'category', summary: '1 of 4' }] },
    );

    expect(chip('values', '0').title).toBe('Sum of Revenue (% of Grand Total)');
    expect(chip('rows', 'region').title).toBe('Region');
    expect(chip('filters', 'category').title).toBe('Category: 1 of 4');
  });

  it('search filters the field list by label, case-insensitively', () => {
    mountEditor({});
    type('oRdEr');

    expect(Array.from(root.querySelectorAll('li[data-field]')).map(li => (li as HTMLElement).dataset.field))
      .toEqual(['orderDate']);

    type('RE');

    expect(Array.from(root.querySelectorAll('li[data-field]')).map(li => (li as HTMLElement).dataset.field))
      .toEqual(['region', 'revenue']);
  });

  it('a search that matches nothing shows "No fields match" in place of the list, and a match hides it again', () => {
    mountEditor({});

    const fields = root.querySelector('.ht-pivot-field-list__fields') as HTMLElement;

    expect(fields.querySelector('.ht-pivot-field-list__empty')).toBeNull();

    type('zzz');

    expect(fields.querySelectorAll('.ht-pivot-field-list__field').length).toBe(0);
    expect(fields.querySelector('.ht-pivot-field-list__empty')!.textContent).toBe('No fields match');
    // An empty list is no list: the message is not a stray child of a list.
    expect(fields.querySelector('ul, [role="list"]')).toBeNull();

    type('order');

    expect(fields.querySelector('.ht-pivot-field-list__empty')).toBeNull();
    expect(fields.querySelector('ul')).not.toBeNull();

    type('');

    expect(root.querySelectorAll('li[data-field]').length).toBe(7);
  });
});

describe('FieldListEditor: edits', () => {
  it('checking adds a field with its default placement and unchecking removes it everywhere', () => {
    mountEditor({});

    box('region').click();

    expect(lastConfig().rows).toEqual(['region']);

    box('revenue').click();

    expect(lastConfig().values).toEqual([SUM_REVENUE]);
    expect(chipTexts('values')).toEqual(['Sum of Revenue']);

    box('region').click();

    expect(lastConfig().rows).toEqual([]);
    expect(box('region').checked).toBe(false);
    expect(focusedId()).toBe('field:region');
  });

  it('checking never puts a field in Columns: every number goes to Values, however few values it has', () => {
    mountEditor({});

    box('units').click();

    expect(lastConfig()).toMatchObject({ columns: [], values: [SUM_UNITS] });

    box('revenue').click();

    expect(lastConfig().columns).toEqual([]);
    expect(lastConfig().values.map(value => value.field)).toEqual(['units', 'revenue']);
  });

  it('unchecking a field removes every copy of its values', () => {
    mountEditor({ rows: ['region'], values: [SUM_REVENUE, SUM_UNITS, SUM_REVENUE] });

    expect(box('revenue').checked).toBe(true);

    box('revenue').click();

    expect(lastConfig()).toMatchObject({ rows: ['region'], values: [SUM_UNITS] });
  });

  it('does not re-render on its own: a rejected edit leaves the box unchecked', () => {
    mountEditor({});
    onChange.mockImplementation(() => {});

    box('country').click();

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(box('country').checked).toBe(false);
  });

  it.each([
    ['rows', { rows: [], columns: ['category'], values: [SUM_REVENUE] }],
    ['columns', { rows: ['region'], columns: [], values: [SUM_REVENUE] }],
    ['values', { rows: ['region'], columns: ['category'], values: [] }],
  ])('the remove button takes the %s pill out', (name, expected) => {
    mountEditor({ rows: ['region'], columns: ['category'], values: [SUM_REVENUE] });

    const remove = zone(name).querySelector('.ht-pivot-pill__remove') as HTMLButtonElement;

    expect(remove.getAttribute('aria-label')).toBe(ctx.labels.removePill(chipTexts(name)[0] as string));

    remove.click();

    expect(lastConfig()).toMatchObject(expected);
  });

  it('the second click of a double-click on a remove button does not remove the pill that moved under it', () => {
    mountEditor({ rows: ['region', 'country'] });

    const removeFirst = (detail: number) => (zone('rows').querySelector('.ht-pivot-pill__remove') as HTMLElement)
      .dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail }));

    removeFirst(1);

    expect(lastConfig().rows).toEqual(['country']);

    removeFirst(2);

    expect(onChange).toHaveBeenCalledTimes(1);

    // Keyboard activation (Enter, Space) sends `detail` 0.
    removeFirst(0);

    expect(lastConfig().rows).toEqual([]);
  });

  it('a filter pill click opens its filter', () => {
    const onFilter = jest.fn();

    mountEditor({}, { onFilter, filters: [{ field: 'category', summary: '1 of 4' }] });

    const label = chip('filters', 'category');

    label.click();

    expect(onFilter).toHaveBeenCalledTimes(1);
    expect(onFilter.mock.calls[0][0]).toBe('category');
    expect(onFilter.mock.calls[0][1] === label).toBe(true);
  });

  it('the remove button of a filter pill clears the filter', () => {
    const onClearFilter = jest.fn();

    mountEditor({}, { onClearFilter, filters: [{ field: 'category', summary: '1 of 4' }] });
    (root.querySelector('[data-focus-id="remove:filters:category"]') as HTMLButtonElement).click();

    expect(onClearFilter).toHaveBeenCalledWith('category');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows "Clear all filters" in the Filters zone header only while a filter is active', () => {
    const onClearAllFilters = jest.fn();

    mountEditor({}, { onClearAllFilters });

    const clearAll = () => zone('filters')
      .querySelector<HTMLButtonElement>('.ht-pivot-field-list__zone-header .ht-pivot-field-list__clear-filters');

    expect(clearAll()).toBeNull();

    editor.update({ filters: [{ field: 'category', summary: '1 of 4' }] });

    expect(clearAll()!.textContent).toBe('Clear all filters');

    clearAll()!.click();

    expect(onClearAllFilters).toHaveBeenCalledTimes(1);
  });
});

describe('FieldListEditor: swap rows and columns', () => {
  const swapButton = () => root.querySelector('.ht-pivot-field-list__swap') as HTMLButtonElement;

  it('sits at the end of the Rows zone header, right under Columns', () => {
    mountEditor({ rows: ['region'] });

    const swap = swapButton();

    expect((swap.closest('.ht-pivot-field-list__zone-header')!.parentElement as HTMLElement).dataset.zone).toBe('rows');
    expect(swap.previousElementSibling!.classList.contains('ht-pivot-field-list__zone-label')).toBe(true);
    expect(swap.nextElementSibling).toBeNull();
    expect(zone('rows').previousElementSibling === zone('columns')).toBe(true);
    expect(swap.getAttribute('aria-label')).toBe('Swap rows and columns');
    expect(swap.dataset.focusId).toBe('swap');
  });

  it('reports the swapped config, keeps values, and keeps the focus on the swap', () => {
    mountEditor({ rows: ['region', 'country'], columns: ['category'], values: [SUM_REVENUE] });
    swapButton().focus();
    swapButton().click();

    expect(lastConfig()).toMatchObject({ rows: ['category'], columns: ['region', 'country'], values: [SUM_REVENUE] });
    expect(chipTexts('columns')).toEqual(['Region', 'Country']);
    expect(chipTexts('rows')).toEqual(['Category']);
    expect(document.activeElement === swapButton()).toBe(true);
  });

  it('is disabled only with nothing to swap', () => {
    mountEditor({ values: [SUM_REVENUE] });

    const isDisabled = () => swapButton().disabled || swapButton().getAttribute('aria-disabled') === 'true';

    expect(isDisabled()).toBe(true);
    expect(swapButton().title).toBe(ctx.labels.nothingToSwap);

    swapButton().click();

    expect(onChange).not.toHaveBeenCalled();

    editor.update({ config: configOf({ rows: ['orderDate'] }) });

    expect(isDisabled()).toBe(false);

    swapButton().click();

    expect(lastConfig()).toMatchObject({ rows: [], columns: ['orderDate'] });
  });
});

describe('FieldListEditor: keyboard', () => {
  it('the list has one tab stop, and the arrows, Home, and End move it', () => {
    mountEditor({});

    const stops = () => Array.from(root.querySelectorAll<HTMLInputElement>('.ht-pivot-field-list__fields input'))
      .filter(input => input.tabIndex === 0).map(input => input.dataset.focusId);

    expect(stops()).toEqual(['field:region']);

    box('region').focus();
    key(box('region'), 'ArrowDown');

    expect(focusedId()).toBe('field:country');
    expect(stops()).toEqual(['field:country']);

    key(box('country'), 'ArrowUp');

    expect(focusedId()).toBe('field:region');

    key(box('region'), 'End');

    expect(focusedId()).toBe('field:revenue');

    key(box('revenue'), 'ArrowDown');

    expect(focusedId()).toBe('field:revenue');

    key(box('revenue'), 'Home');

    expect(focusedId()).toBe('field:region');
    expect(stops()).toEqual(['field:region']);
  });

  it('ArrowDown in the search box moves the focus to the list', () => {
    mountEditor({});

    const search = root.querySelector('.ht-pivot-field-list__search') as HTMLInputElement;

    search.focus();
    key(search, 'ArrowDown');

    expect(focusedId()).toBe('field:region');
  });

  it('restoreFocus() refocuses the filter pill after the filter UI closed and the zones re-rendered', () => {
    mountEditor({}, { filters: [{ field: 'category', summary: '1 of 4' }] });

    const opened = chip('filters', 'category');

    opened.click();
    // OK applies the filter: the zones re-render, the old pill is detached, focus falls to the body.
    editor.update({ filters: [{ field: 'category', summary: '2 of 4' }] });

    expect(opened.isConnected).toBe(false);

    (document.activeElement as HTMLElement | null)?.blur();
    editor.restoreFocus();

    expect(focusedId()).toBe('chip:filters:category');
    expect(document.activeElement === chip('filters', 'category')).toBe(true);

    (document.activeElement as HTMLElement).blur();
    editor.restoreFocus();

    expect(document.activeElement === document.body).toBe(true);
  });
});

describe('FieldListEditor: the "Add to" menu of a field', () => {
  it('Enter on a field opens "Add to" and adds the field; the focus returns to its checkbox', () => {
    mountEditor({});
    box('country').focus();
    key(box('country'), 'Enter');

    const menu = lastMenu();

    expect(menuNames(menu).slice(0, 3)).toEqual(['Add to Rows', 'Add to Columns', 'Add to Values']);
    expect(menuItem(menu, 'Add to Values').key).toBeDefined();

    pick(menu, ctx.labels.addTo('columns'));

    expect(lastConfig().columns).toEqual(['country']);
    expect(focusedId()).toBe('field:country');
  });

  it('"Add to Values" adds the picked aggregation, a copy of an existing one too', () => {
    mountEditor({ values: [SUM_REVENUE] });
    box('revenue').focus();
    key(box('revenue'), 'Enter');

    const sub = openPath(ctx.labels.addTo('values'));

    expect(menuNames(sub)[0]).toBe('Sum');
    expect(menuItem(sub, 'Sum').checked).toBeFalsy();

    pick(sub, 'Sum');

    expect(lastConfig().values).toEqual([SUM_REVENUE, SUM_REVENUE]);
  });

  it('"Add to Values" lists the main aggregations and "More", without "Show values as"', () => {
    mountEditor({});
    box('revenue').focus();
    key(box('revenue'), 'Enter');

    expect(menuNames(openPath(ctx.labels.addTo('values'))))
      .toEqual(['Sum', 'Count', 'Distinct Count', 'Average', 'Median', 'Min', 'Max', 'More']);

    pick(openPath(ctx.labels.addTo('values'), ctx.labels.more), 'Var');

    expect(lastConfig().values).toEqual([{ field: 'revenue', aggregation: 'var' }]);
  });
});

describe('FieldListEditor: the menu of a Rows or Columns pill', () => {
  it.each([['rows', 'region'], ['columns', 'category']] as const)(
    'a %s pill label opens "Subtotals"; None sets the override of that field', (name, field) => {
      const onFilter = jest.fn();

      mountEditor({ rows: ['region', 'country'], columns: ['category', 'product'] }, { onFilter });

      const label = chip(name, field);

      expect(label.getAttribute('aria-haspopup')).toBe('menu');

      label.focus();
      label.click();

      // "Move" is the no-drag path of the core port (WCAG 2.5.7); the POC menu held "Subtotals" alone.
      expect(menuNames(lastMenu())).toEqual([ctx.labels.subtotals, ctx.labels.move]);

      pick(openPath(ctx.labels.subtotals), ctx.labels.none);

      expect(lastConfig().totals?.fieldSubtotals).toEqual({ [field]: 'none' });
      expect(lastConfig()).toMatchObject({ rows: ['region', 'country'], columns: ['category', 'product'] });
      expect(onFilter).not.toHaveBeenCalled();
      expect(focusedId()).toBe(`chip:${name}:${field}`);
    });

  it('the Subtotals item of the innermost Rows field is disabled', () => {
    mountEditor({ rows: ['region', 'country'] });
    chip('rows', 'country').click();

    const [first] = menuNames(lastMenu());

    expect(first).toBe(ctx.labels.onlyOuterFields(ctx.labels.subtotals));
    expect(first).toBe('Subtotals (only for outer fields)');
    expect(menuItem(lastMenu(), first).disabled).toBe(true);
  });

  it('"Move down" moves the pill, and the focus stays on it', () => {
    mountEditor({ rows: ['region', 'country'] });
    chip('rows', 'region').focus();
    chip('rows', 'region').click();

    const move = openSubMenu(lastMenu(), ctx.labels.move);

    expect(menuItem(move, ctx.labels.moveUp).disabled).toBe(true);

    pick(move, ctx.labels.moveDown);

    expect(lastConfig().rows).toEqual(['country', 'region']);
    expect(chipTexts('rows')).toEqual(['Country', 'Region']);
    expect(focusedId()).toBe('chip:rows:region');
  });

  it('"Move to Columns" moves the pill, and the focus lands on its label in the new zone', () => {
    mountEditor({ rows: ['region', 'country'] });
    chip('rows', 'country').focus();
    chip('rows', 'country').click();
    pick(openSubMenu(lastMenu(), ctx.labels.move), ctx.labels.moveTo('columns'));

    expect(lastConfig().rows).toEqual(['region']);
    expect(lastConfig().columns).toEqual(['country']);
    expect(focusedId()).toBe('chip:columns:country');
  });

  it('"Move to Values" turns the pill into a value, and the focus lands on the new value pill', () => {
    mountEditor({ rows: ['region', 'units'], values: [SUM_REVENUE] });
    chip('rows', 'units').focus();
    chip('rows', 'units').click();
    pick(openSubMenu(lastMenu(), ctx.labels.move), ctx.labels.moveTo('values'));

    expect(lastConfig().rows).toEqual(['region']);
    expect(lastConfig().values).toEqual([SUM_REVENUE, SUM_UNITS]);
    expect(focusedId()).toBe('chip:values:1');
  });
});

describe('FieldListEditor: the menu of a Values pill', () => {
  /**
   * Mounts an editor and opens the menu of its first Values pill.
   *
   * @param {object} config The config, passed as is (the controller would not keep every test value).
   * @param {object} [options] Options merged over the defaults.
   */
  function open(config: Partial<PivotConfig>, options: Partial<FieldListOptions> = {}): void {
    const full = { rows: [], columns: [], values: [], sort: null, ...config } as PivotConfig;

    mountEditor({}, { config: full, ...options });
    chip('values', '0').focus();
    chip('values', '0').click();
  }

  it('opens the aggregation list, "Show values as", and "Move"; a pick changes the aggregation', () => {
    open({ values: [{ field: 'revenue', aggregation: 'avg' }, SUM_REVENUE] });

    expect(menuNames(lastMenu())).toEqual([
      'Sum', 'Count', 'Distinct Count', 'Average', 'Median', 'Min', 'Max', 'More', 'Show values as', ctx.labels.move,
    ]);
    expect(menuItem(lastMenu(), 'Average').checked).toBe(true);

    pick(lastMenu(), 'Count');

    expect(lastConfig().values).toEqual([{ field: 'revenue', aggregation: 'count' }, SUM_REVENUE]);
    expect(chipTexts('values')).toEqual(['Count of Revenue', 'Sum of Revenue']);
  });

  it('changes the aggregation to Distinct Count and the pill label follows', () => {
    open({ rows: ['region'], values: [{ field: 'product', aggregation: 'count' }] });
    pick(lastMenu(), 'Distinct Count');

    expect(lastConfig().values).toEqual([{ field: 'product', aggregation: 'distinctCount' }]);
    expect(chipTexts('values')).toEqual(['Distinct Count of Product']);
  });

  it('changes the aggregation to one under "More"', () => {
    open({ rows: ['region'], values: [SUM_REVENUE] });
    pick(openPath(ctx.labels.more), 'StdDev');

    expect(lastConfig().values).toEqual([{ field: 'revenue', aggregation: 'stdDev' }]);
    expect(chipTexts('values')).toEqual(['StdDev of Revenue']);
  });

  it('sets % of Grand Total; the pill label gets the suffix', () => {
    open({ rows: ['region'], values: [SUM_REVENUE] });
    pick(openPath(ctx.labels.showValuesAs), '% of Grand Total');

    expect(lastConfig().values).toEqual([{ ...SUM_REVENUE, showAs: { type: 'percentOfGrandTotal' } }]);
    expect(chipTexts('values')).toEqual(['Sum of Revenue (% of Grand Total)']);
  });

  it('sets Difference From Category (previous), with base items from `fieldItems`', () => {
    const fieldItems = jest.fn((_field: string, _limit: number) => ({
      items: [{ key: 'Accessories', label: 'Accessories' }, { key: 'Bikes', label: 'Bikes' }] as FieldItem[],
      total: 2,
    }));

    open({ rows: ['region'], columns: ['category'], values: [SUM_REVENUE] }, { fieldItems });

    const items = openPath(ctx.labels.showValuesAs, 'Difference From', 'Category');

    expect(menuNames(items)).toEqual(['(previous)', '(next)', 'Accessories', 'Bikes']);
    expect(fieldItems).toHaveBeenCalledWith('category', 50);

    pick(items, '(previous)');

    expect(lastConfig().values).toEqual([{
      ...SUM_REVENUE, showAs: { type: 'differenceFrom', field: 'category', item: { kind: 'previous' } },
    }]);
    expect(chipTexts('values')).toEqual(['Sum of Revenue (Difference From)']);
  });

  it('picks a (blank) base item and keeps the BLANK key', () => {
    open(
      { rows: ['region'], values: [SUM_REVENUE] },
      { fieldItems: () => ({ items: [{ key: 'East', label: 'East' }, { key: BLANK, label: '(blank)' }], total: 2 }) },
    );
    pick(openPath(ctx.labels.showValuesAs, '% Of', 'Region'), '(blank)');

    expect(lastConfig().values[0].showAs)
      .toEqual({ type: 'percentOf', field: 'region', item: { kind: 'value', key: BLANK } });
    expect((lastConfig().values[0].showAs as { item: { key: unknown } }).item.key).toBe(BLANK);
  });

  it('reports a change JSON cannot tell apart (base item Infinity → -Infinity)', () => {
    const showAs = { type: 'differenceFrom', field: 'units', item: { kind: 'value', key: Infinity } } as const;

    open(
      { rows: ['units'], values: [{ ...SUM_REVENUE, showAs }] },
      {
        fieldItems: () => ({
          items: [{ key: Infinity, label: 'Infinity' }, { key: -Infinity, label: '-Infinity' }], total: 2,
        }),
      },
    );
    pick(openPath(ctx.labels.showValuesAs, 'Difference From', 'Units'), '-Infinity');

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(lastConfig().values[0].showAs)
      .toEqual({ type: 'differenceFrom', field: 'units', item: { kind: 'value', key: -Infinity } });
  });

  it('"Move down" keeps the focus on the moved value, whose index changed', () => {
    open({ values: [SUM_REVENUE, SUM_UNITS] });
    pick(openPath(ctx.labels.move), ctx.labels.moveDown);

    expect(lastConfig().values).toEqual([SUM_UNITS, SUM_REVENUE]);
    expect(focusedId()).toBe('chip:values:1');
  });

  it('"Move to Rows" turns the value into a field, and the focus lands on its pill in Rows', () => {
    open({ rows: ['region'], values: [SUM_UNITS, SUM_REVENUE] });
    pick(openPath(ctx.labels.move), ctx.labels.moveTo('rows'));

    expect(lastConfig().rows).toEqual(['region', 'units']);
    expect(lastConfig().values).toEqual([SUM_REVENUE]);
    expect(focusedId()).toBe('chip:rows:units');
  });
});

describe('FieldListEditor: destroy', () => {
  it('empties the root and removes every listener', () => {
    const own = new EventManager({});
    const ownCtx = { ...ctx, eventManager: own, ui: { ...ctx.ui, eventManager: own } };
    const ownRoot = document.createElement('div');
    const ownEditor = new FieldListEditor(ownCtx, ownRoot, {
      fields: mounted.controller.getFields(),
      config: configOf({ rows: ['region'], columns: ['category'] }),
      onChange: () => {},
      onFilter: () => {},
    });

    expect(own.context?.eventListeners.length).toBeGreaterThan(0);

    ownEditor.destroy();

    expect(ownRoot.childElementCount).toBe(0);
    expect(ownRoot.classList.contains('ht-pivot-field-list')).toBe(false);
    expect(own.context?.eventListeners.length).toBe(0);
    expect(countListeners(own, ownRoot)).toBe(0);

    own.destroy();
    mountEditor({});
  });
});
