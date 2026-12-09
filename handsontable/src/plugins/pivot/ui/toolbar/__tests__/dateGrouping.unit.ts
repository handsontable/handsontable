import type { PivotConfig } from '../../../engine';
import {
  barOf, lastMenu, menuRows, mountToolbar, pick, restoreToolbar, unmountToolbar,
} from './helpers/toolbar';
import type { MountedToolbar } from './helpers/toolbar';

jest.mock('../../common/menu', () => {
  const actual = jest.requireActual('../../common/menu');

  return { ...actual, openPivotMenu: jest.fn(actual.openPivotMenu) };
});

const LAYOUT: Partial<PivotConfig> = {
  rows: ['region'], columns: [], values: [{ field: 'revenue', aggregation: 'sum' }], dateGroups: {}, totals: undefined,
};
const YQM: PivotConfig['dateGroups'] = { orderDate: ['years', 'quarters', 'months'] };

describe('date grouping in the zone bar', () => {
  // One grid for the file; each test starts from LAYOUT (no grouping), the pivot off.
  let mounted: MountedToolbar;
  const bar = () => barOf(mounted);

  beforeAll(() => {
    mounted = mountToolbar({ defaults: false });
  });

  beforeEach(() => {
    restoreToolbar(mounted, LAYOUT);
  });

  afterAll(() => {
    unmountToolbar(mounted);
  });

  it('adding Order date to Columns from the add menu groups it by Years, Quarters, Months', () => {
    (bar().querySelector('[data-focus-id="add:columns"]') as HTMLButtonElement).click();
    pick(lastMenu(), 'Order date');

    expect(mounted.controller.getConfig()).toMatchObject({
      columns: ['orderDate#years', 'orderDate#quarters', 'orderDate'],
      dateGroups: YQM,
    });
    expect(Array.from(bar().querySelectorAll('[data-zone="columns"] .ht-pivot-pill__text')).map(el => el.textContent))
      .toEqual(['Years (Order date)', 'Quarters (Order date)', 'Months (Order date)']);
  });

  it('a Columns label of a grouped date offers Group by; unchecking Months moves Order date to Quarters', () => {
    const { controller } = mounted;

    controller.setConfig({ columns: ['orderDate#years', 'orderDate#quarters', 'orderDate'], dateGroups: YQM });
    (bar().querySelector('[data-focus-id="chip:columns:orderDate#years"]') as HTMLButtonElement).click();

    expect(menuRows(lastMenu()).map(row => (row.key === undefined ? '' : row.name))).toEqual([
      'Subtotals', '', 'Group by', 'Years', 'Quarters', 'Months', 'Days', 'Ungroup', 'Move',
    ]);

    pick(lastMenu(), 'Months');

    expect(controller.getConfig()).toMatchObject({
      columns: ['orderDate#years', 'orderDate'], dateGroups: { orderDate: ['years', 'quarters'] },
    });
  });

  it('the Years filter pill opens the value checklist of years and filters through it', () => {
    const { controller } = mounted;

    controller.setConfig({ columns: ['orderDate#years'], dateGroups: YQM });
    controller.setFieldFilter('orderDate#years', ['2023']);

    (bar().querySelector('[data-focus-id="chip:filters:orderDate#years"]') as HTMLButtonElement).click();

    const boxes = Array.from(document.querySelectorAll<HTMLInputElement>('.ht-pivot-value-filter__list input'));

    expect(boxes.map(box => box.checked)).toEqual([false, true, false]);

    boxes[0].click();
    (document.querySelector('.ht-pivot-value-filter__ok') as HTMLButtonElement).click();

    expect(controller.getFieldFilter('orderDate#years')).toEqual({ kind: 'values', keep: ['2022', '2023'] });
    expect(document.querySelector('.ht-pivot-value-filter')).toBeNull();
    controller.clearAllFilters();
  });
});
