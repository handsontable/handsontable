import EventManager from '../../../../../eventManager';
import type { DateUnit, FieldDescriptor, PivotConfig } from '../../../engine';
import { mountPivot } from '../../../__tests__/helpers/mount';
import type { MountedPivot } from '../../../__tests__/helpers/mount';
import { createTestPivotContext } from '../../common/__tests__/testContext';
import { closePivotMenu, destroyPivotMenu } from '../../common/menu';
import type { PivotUiContext } from '../../context';
import { FieldListEditor } from '../fieldListEditor';
import type { FieldListOptions } from '../fieldListEditor';
import { lastMenu, menuItem, menuNames, pick } from './helpers/fieldList';

jest.mock('../../common/menu', () => {
  const actual = jest.requireActual('../../common/menu');

  return { ...actual, openPivotMenu: jest.fn(actual.openPivotMenu) };
});

const YQM: DateUnit[] = ['years', 'quarters', 'months'];
const FIELDS: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'orderDate', label: 'Order date', kind: 'date' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];
const GROUPED_FIELDS: FieldDescriptor[] = [
  FIELDS[0],
  { key: 'orderDate#years', label: 'Years (Order date)', kind: 'string', group: { field: 'orderDate', unit: 'years' } },
  {
    key: 'orderDate#quarters',
    label: 'Quarters (Order date)',
    kind: 'string',
    group: { field: 'orderDate', unit: 'quarters' },
  },
  {
    ...FIELDS[1],
    label: 'Months (Order date)',
    group: { field: 'orderDate', unit: 'months', dateLabel: 'Order date' },
  },
  FIELDS[2],
];
const EMPTY: PivotConfig = { rows: [], columns: [], values: [], sort: null };
const GROUPED: PivotConfig = {
  ...EMPTY, rows: ['region', 'orderDate#years', 'orderDate#quarters', 'orderDate'], dateGroups: { orderDate: YQM },
};

let mounted: MountedPivot;
let host: HTMLElement;
let ctx: PivotUiContext;
let eventManager: EventManager;
let root: HTMLElement;
let editor: FieldListEditor;
let onChange: jest.Mock;

/**
 * Mounts a controlled editor that re-renders with every config it reports.
 *
 * @param {object} options Options merged over the ungrouped fields and an empty config.
 */
function mountEditor(options: Partial<FieldListOptions>): void {
  onChange = jest.fn((next: PivotConfig) => editor.update({ config: next }));
  root = document.createElement('div');
  host.appendChild(root);
  editor = new FieldListEditor(ctx, root, { fields: FIELDS, config: EMPTY, onChange, ...options });
}

const lastConfig = (): PivotConfig => onChange.mock.calls[onChange.mock.calls.length - 1][0];
const dateHeading = () => root.querySelector('[data-date-group="orderDate"]') as HTMLElement;
const headingBox = () => dateHeading().querySelector('input') as HTMLInputElement;
const fieldRow = (field: string) => root
  .querySelector(`.ht-pivot-field-list__field[data-field="${field}"]`) as HTMLElement;
const fieldBox = (field: string) => fieldRow(field).querySelector('input') as HTMLInputElement;
const boxes = () => Array.from(root.querySelectorAll<HTMLInputElement>('.ht-pivot-field-list__fields input'));
const focusedId = () => (document.activeElement as HTMLElement).dataset.focusId;
const press = (name: string) => (document.activeElement as HTMLElement)
  .dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));

/**
 * Types a text into the search box and returns the focus ids of the checkboxes the list shows.
 *
 * @param {string} query The text.
 * @returns {string[]}
 */
function shown(query: string): (string | undefined)[] {
  const search = root.querySelector('.ht-pivot-field-list__search') as HTMLInputElement;

  search.value = query;
  search.dispatchEvent(new Event('input', { bubbles: true }));

  return boxes().map(box => box.dataset.focusId);
}

beforeAll(() => {
  host = document.createElement('div');
  host.dataset.shared = '';
  document.body.appendChild(host);
  mounted = mountPivot({}, host, { rows: 20, seed: 1 });
  eventManager = new EventManager({});
  ctx = createTestPivotContext({
    hot: mounted.raw,
    controller: mounted.controller,
    eventManager,
    ui: { rootDocument: document, eventManager, ariaTags: true },
  });
});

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

describe('FieldListEditor: date grouping', () => {
  it('checking Order date groups it by the automatic units in Rows', () => {
    mountEditor({ autoDateUnits: () => YQM });
    fieldBox('orderDate').click();

    expect(lastConfig()).toMatchObject({
      rows: ['orderDate#years', 'orderDate#quarters', 'orderDate'], dateGroups: { orderDate: YQM },
    });
  });

  it('shows an ungrouped date as one plain row with the DATE badge and no heading', () => {
    mountEditor({});

    expect(root.querySelector('[data-date-group]')).toBeNull();
    expect(fieldRow('orderDate').querySelector('.ht-pivot-field-list__name')!.textContent).toBe('Order date');
    expect(fieldRow('orderDate').querySelector('.ht-pivot-field-list__badge')!.textContent).toBe('DATE');
  });

  it('shows a grouped date as a heading row with DATE over its fields, indented, with short unit names', () => {
    mountEditor({ fields: GROUPED_FIELDS, config: GROUPED });

    const heading = dateHeading();

    expect(boxes().map(box => box.dataset.focusId)).toEqual([
      'field:region', 'date:orderDate', 'field:orderDate#years', 'field:orderDate#quarters', 'field:orderDate',
      'field:revenue',
    ]);
    // The heading is not a field: no data-field, no drag, no grip.
    expect(heading.dataset.field).toBeUndefined();
    expect(heading.hasAttribute('data-drag')).toBe(false);
    expect(heading.querySelector('.ht-pivot-pill__grip')).toBeNull();
    expect(heading.querySelector('.ht-pivot-field-list__name')!.textContent).toBe('Order date');
    expect(heading.querySelector('.ht-pivot-field-list__badge')!.textContent).toBe('DATE');
    expect(headingBox().checked).toBe(true);

    [
      ['orderDate#years', 'Years', 'Years (Order date)'],
      ['orderDate#quarters', 'Quarters', 'Quarters (Order date)'],
      ['orderDate', 'Months', 'Months (Order date)'],
    ].forEach(([field, name, full]) => {
      const row = fieldRow(field);

      expect(row.closest('.ht-pivot-field-list__date-fields')).not.toBeNull();
      expect(row.querySelector('.ht-pivot-field-list__name')!.textContent).toBe(name);
      // The heading carries DATE; the children carry none.
      expect(row.querySelector('.ht-pivot-field-list__badge')).toBeNull();
      expect(row.querySelector('input')!.getAttribute('aria-label')).toBe(full);
      expect(row.hasAttribute('data-drag')).toBe(true);
    });

    // The children sit in a list named after their date, inside the list item of the heading.
    const children = root.querySelector('.ht-pivot-field-list__date-fields') as HTMLElement;

    expect(children.tagName).toBe('UL');
    expect(children.getAttribute('aria-label')).toBe('Order date');
    expect(children.closest('li')!.contains(heading)).toBe(true);
  });

  it('the heading is unchecked while no field of the date is placed', () => {
    mountEditor({ fields: GROUPED_FIELDS, config: { ...EMPTY, dateGroups: { orderDate: YQM } } });

    expect(headingBox().checked).toBe(false);
    expect(headingBox().indeterminate).toBe(false);
  });

  it('unchecking the heading removes every field of the date and ungroups it', () => {
    mountEditor({ fields: GROUPED_FIELDS, config: GROUPED });
    headingBox().focus();
    headingBox().click();

    expect(lastConfig()).toMatchObject({ rows: ['region'], columns: [], values: [] });
    expect(lastConfig().dateGroups?.orderDate).toBeUndefined();
    expect(focusedId()).toBe('date:orderDate');
  });

  it('checking an unchecked heading puts the fields of the date into Rows, coarse to fine', () => {
    mountEditor({ fields: GROUPED_FIELDS, config: { ...EMPTY, dateGroups: { orderDate: YQM } } });
    headingBox().click();

    expect(lastConfig()).toMatchObject({
      rows: ['orderDate#years', 'orderDate#quarters', 'orderDate'], dateGroups: { orderDate: YQM },
    });
  });

  it('the heading is indeterminate while only some fields of the date are placed; a click checks the rest', () => {
    mountEditor({ fields: GROUPED_FIELDS, config: { ...GROUPED, rows: ['region', 'orderDate#years', 'orderDate'] } });

    expect([headingBox().checked, headingBox().indeterminate]).toEqual([false, true]);

    headingBox().click();

    expect(lastConfig().rows).toEqual(['region', 'orderDate#years', 'orderDate', 'orderDate#quarters']);
    expect([headingBox().checked, headingBox().indeterminate]).toEqual([true, false]);
  });

  it('the heading stays indeterminate over a search that hides the unplaced fields of the date', () => {
    mountEditor({ fields: GROUPED_FIELDS, config: { ...GROUPED, rows: ['orderDate#years', 'orderDate'] } });
    shown('years');

    expect(headingBox().indeterminate).toBe(true);
  });

  it('search: a match on a unit shows the heading with the matching fields; a match on the date shows all', () => {
    mountEditor({ fields: GROUPED_FIELDS, config: GROUPED });

    expect(shown('quart')).toEqual(['date:orderDate', 'field:orderDate#quarters']);
    expect(shown('order'))
      .toEqual(['date:orderDate', 'field:orderDate#years', 'field:orderDate#quarters', 'field:orderDate']);
    expect(shown('reg')).toEqual(['field:region']);
  });

  it('arrow keys reach the heading; it holds the single tab stop while focused', () => {
    mountEditor({ fields: GROUPED_FIELDS, config: GROUPED });
    fieldBox('region').focus();
    press('ArrowDown');

    expect(focusedId()).toBe('date:orderDate');
    expect(boxes().filter(box => box.tabIndex === 0).map(box => box.dataset.focusId)).toEqual(['date:orderDate']);

    press('ArrowDown');

    expect(focusedId()).toBe('field:orderDate#years');

    press('ArrowUp');
    press('ArrowUp');

    expect(focusedId()).toBe('field:region');

    press('End');

    expect(focusedId()).toBe('field:revenue');
  });

  it('Enter on the heading opens no menu: it is not a field', () => {
    mountEditor({ fields: GROUPED_FIELDS, config: GROUPED });

    const { openPivotMenu } = jest.requireMock('../../common/menu');

    openPivotMenu.mockClear();
    headingBox().focus();
    press('Enter');

    expect(openPivotMenu).not.toHaveBeenCalled();
  });

  it('a Rows pill label of a grouped date opens "Group by" under "Subtotals"; "Ungroup" ungroups', () => {
    mountEditor({
      fields: GROUPED_FIELDS,
      config: { ...GROUPED, rows: ['orderDate#years', 'orderDate#quarters', 'orderDate'] },
    });
    (root.querySelector('[data-focus-id="chip:rows:orderDate#quarters"]') as HTMLElement).click();

    expect(menuNames(lastMenu()))
      .toEqual(['Subtotals', 'Group by', 'Years', 'Quarters', 'Months', 'Days', 'Ungroup', ctx.labels.move]);
    expect(['Years', 'Quarters', 'Months', 'Days'].map(name => Boolean(menuItem(lastMenu(), name).checked)))
      .toEqual([true, true, true, false]);

    pick(lastMenu(), 'Ungroup');

    expect(lastConfig()).toMatchObject({ rows: ['orderDate'] });
    expect(lastConfig().dateGroups?.orderDate).toBeUndefined();
  });
});
