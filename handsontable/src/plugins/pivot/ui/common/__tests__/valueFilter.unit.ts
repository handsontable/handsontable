import EventManager from '../../../../../eventManager';
import type { HotInstance } from '../../../../../core/types';
import type { PivotController, FieldFilter } from '../../../controller/controller';
import type { FieldDescriptor } from '../../../engine';
import { mountPivot } from '../../../__tests__/helpers/mount';
import { createPivotUiContext } from '../../context';
import type { PivotUiContext } from '../../context';
import { createTestPivotContext } from './testContext';
import {
  closeValueFilter, computeValueFilterPosition, isValueFilterOpen, openFieldFilter, openValueFilter,
} from '../valueFilter';

const FIELDS: FieldDescriptor[] = [
  { key: 'orderDate', label: 'Order date', kind: 'date', group: { field: 'orderDate', unit: 'months' } },
  { key: 'orderDate#years', label: 'Years', kind: 'string', group: { field: 'orderDate', unit: 'years' } },
  { key: 'region', label: 'Region', kind: 'string' },
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

describe('the value filter', () => {
  let host: HTMLElement;
  let hot: HotInstance;
  let eventManager: EventManager;
  let ctx: PivotUiContext;
  let filter: FieldFilter | null;
  let calls: { set: [string, string[] | null][]; hot: string[] };
  let anchors: HTMLElement[] = [];

  /**
   * Builds a context over the shared grid whose controller answers from the test's own data.
   *
   * @param {HotInstance} grid The grid the popup belongs to.
   * @returns {PivotUiContext}
   */
  function createContext(grid: HotInstance): PivotUiContext {
    const controller = {
      getFields: () => FIELDS,
      getFieldValues: (field: string) => (field === 'orderDate#years'
        ? { values: ['2022', '2023', '2024'], total: 3 }
        : { values: MONTHS, total: 12 }),
      getFieldFilter: () => filter,
      setFieldFilter: (field: string, keep: string[] | null) => calls.set.push([field, keep]),
      openFilter: (field: string) => calls.hot.push(field),
    };

    return {
      ...createPivotUiContext({
        hot: grid,
        controller: controller as unknown as PivotController,
        eventManager,
        wizard: false,
        startWizard: () => {},
      }),
      // Read straight from the dictionary: `hot.getTranslatedPhrase(key)` without arguments runs the
      // `substitute` formatter, which empties `[field]` before the labels fill it in.
      labels: createTestPivotContext().labels,
    };
  }

  /**
   * Adds a button to open the popup at.
   *
   * @returns {HTMLButtonElement}
   */
  function anchor(): HTMLButtonElement {
    const button = document.createElement('button');

    document.body.appendChild(button);
    anchors.push(button);

    return button;
  }

  const popup = () => document.querySelector<HTMLElement>('.ht-pivot-value-filter');
  const boxes = () => [...document.querySelectorAll<HTMLInputElement>('.ht-pivot-value-filter__list input')];
  const values = () => boxes().map(box => box.closest('label')?.textContent);
  const part = <T extends HTMLElement>(selector: string) => popup()?.querySelector<T>(selector) as T;
  const allBox = () => part<HTMLInputElement>('.ht-pivot-value-filter__all input');
  const okButton = () => part<HTMLButtonElement>('.ht-pivot-value-filter__ok');
  const key = (target: Element, name: string) => target.dispatchEvent(
    new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })
  );

  beforeAll(() => {
    host = document.createElement('div');
    host.setAttribute('data-shared', '');
    document.body.appendChild(host);
    hot = mountPivot({}, host).raw;
    eventManager = new EventManager({});
  });

  afterAll(() => {
    eventManager.destroy();
    hot.destroy();
    host.remove();
  });

  beforeEach(() => {
    filter = null;
    calls = { set: [], hot: [] };
    ctx = createContext(hot);
  });

  afterEach(() => {
    closeValueFilter(ctx);
    anchors.forEach(button => button.remove());
    anchors = [];
  });

  describe('openFieldFilter', () => {
    it('opens the value checklist for a field of a grouped date, the Filters menu otherwise', async() => {
      openFieldFilter(ctx, 'region', anchor());
      expect(calls.hot).toEqual(['region']);
      expect(popup()).toBeNull();

      openFieldFilter(ctx, 'orderDate#years', anchor());
      expect(calls.hot).toEqual(['region']);
      expect(popup()?.getAttribute('aria-label')).toBe('Filter Years');
      expect(popup()?.getAttribute('role')).toBe('dialog');
      expect(values()).toEqual(['2022', '2023', '2024']);
    });
  });

  describe('openValueFilter', () => {
    it('lists the unit labels of a grouped date, checked as the filter keeps them, in the grid\'s portal', async() => {
      filter = { kind: 'values', keep: ['Jan'] } as FieldFilter;
      openValueFilter(ctx, 'orderDate', anchor());

      expect(values()).toEqual(MONTHS);
      expect(boxes().filter(box => box.checked).map(box => box.closest('label')?.textContent)).toEqual(['Jan']);
      expect(popup()?.parentElement).toBe(hot.rootPortalElement);
      expect(popup()?.classList.contains('handsontable')).toBe(true);
      expect(popup()?.hasAttribute('data-ht-open')).toBe(true);
      expect(popup()?.style.position).toBe('fixed');
      expect(document.activeElement).toBe(boxes()[0]);
      expect(isValueFilterOpen(ctx)).toBe(true);
    });

    it('has a search box from 9 values, named after the field, that narrows the list', async() => {
      openValueFilter(ctx, 'orderDate', anchor());

      const search = part<HTMLInputElement>('input[type="search"]');

      expect(search.type).toBe('search');
      expect(search.placeholder).toBe('Search');
      expect(search.labels?.[0]?.textContent).toBe('Search: Order date');

      search.value = ' JU ';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      expect(values()).toEqual(['Jun', 'Jul']);

      // Select all reaches the values the search shows, and the hidden ones keep their state.
      allBox().click();
      search.value = '';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      expect(boxes().filter(box => !box.checked).map(box => box.closest('label')?.textContent)).toEqual(['Jun', 'Jul']);

      closeValueFilter(ctx);
      openValueFilter(ctx, 'orderDate#years', anchor());
      expect(popup()?.querySelector('input[type="search"]')).toBeNull();
    });

    it('applies the checked labels on OK, and no filter when every label is checked', async() => {
      openValueFilter(ctx, 'orderDate#years', anchor());
      boxes()[1].click();
      okButton().click();
      expect(calls.set).toEqual([['orderDate#years', ['2022', '2024']]]);
      expect(isValueFilterOpen(ctx)).toBe(false);
      expect(popup()).toBeNull();

      openValueFilter(ctx, 'orderDate#years', anchor());
      okButton().click();
      expect(calls.set[1]).toEqual(['orderDate#years', null]);
    });

    it('counts as closed while the filter is applied, so a host may re-render', async() => {
      const seen: boolean[] = [];

      (ctx.controller as unknown as { setFieldFilter: () => void }).setFieldFilter = () => {
        seen.push(isValueFilterOpen(ctx));
      };
      openValueFilter(ctx, 'orderDate#years', anchor());
      boxes()[0].click();
      okButton().click();

      expect(seen).toEqual([false]);
    });

    it('Select all toggles every box; OK is disabled with none checked', async() => {
      openValueFilter(ctx, 'orderDate#years', anchor());

      const all = allBox();

      expect(all.closest('label')?.textContent).toBe('Select all');
      expect(all.checked).toBe(true);
      all.click();
      expect(boxes().every(box => !box.checked)).toBe(true);
      expect(okButton().disabled).toBe(true);
      boxes()[0].click();
      expect(all.indeterminate).toBe(true);
      expect(okButton().disabled).toBe(false);
    });

    it('moves with the arrows, cancels with Escape, and gives the focus back', async() => {
      const button = anchor();

      openValueFilter(ctx, 'orderDate#years', button);
      key(boxes()[0], 'ArrowDown');
      expect(document.activeElement).toBe(boxes()[1]);
      key(boxes()[1], 'ArrowUp');
      key(boxes()[0], 'ArrowUp');
      expect(document.activeElement).toBe(allBox());
      key(allBox(), 'ArrowDown');
      expect(document.activeElement).toBe(boxes()[0]);

      boxes()[1].click();
      key(boxes()[1], 'Escape');
      expect(calls.set).toEqual([]);
      expect(popup()).toBeNull();
      expect(isValueFilterOpen(ctx)).toBe(false);
      expect(document.activeElement).toBe(button);
    });

    it('cancels with Escape pressed on a control outside the list, through the popup\'s focus layer', async() => {
      const button = anchor();

      openValueFilter(ctx, 'orderDate#years', button);
      boxes()[0].click();
      okButton().focus();
      key(okButton(), 'Escape');

      expect(popup()).toBeNull();
      expect(calls.set).toEqual([]);
      expect(document.activeElement).toBe(button);
    });

    it('checks a value with Enter, and applies with Enter on Select all', async() => {
      openValueFilter(ctx, 'orderDate#years', anchor());
      key(boxes()[2], 'ArrowUp');
      boxes()[2].focus();
      key(boxes()[2], 'Enter');
      expect(boxes()[2].checked).toBe(false);
      expect(calls.set).toEqual([]);

      key(allBox(), 'Enter');
      expect(calls.set).toEqual([['orderDate#years', ['2022', '2023']]]);
      expect(popup()).toBeNull();
    });

    it('closes without applying on Cancel and on a press outside', async() => {
      openValueFilter(ctx, 'orderDate#years', anchor());
      boxes()[0].click();
      part<HTMLButtonElement>('.ht-pivot-value-filter__cancel').click();
      expect(popup()).toBeNull();

      openValueFilter(ctx, 'orderDate#years', anchor());
      boxes()[0].click();
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      expect(popup()).toBeNull();
      expect(calls.set).toEqual([]);
    });

    it('gives the focus back through restoreFocus when the host passes it', async() => {
      const restoreFocus = jest.fn();

      openValueFilter(ctx, 'orderDate#years', anchor(), { restoreFocus });
      okButton().click();

      expect(restoreFocus).toHaveBeenCalledTimes(1);
    });

    it('keeps one popup at a time per grid, and one state per context', async() => {
      const other = createContext(hot);

      openValueFilter(ctx, 'orderDate#years', anchor());
      openValueFilter(ctx, 'orderDate', anchor());

      expect(document.querySelectorAll('.ht-pivot-value-filter').length).toBe(1);
      expect(values()).toEqual(MONTHS);
      expect(isValueFilterOpen(ctx)).toBe(true);
      expect(isValueFilterOpen(other)).toBe(false);

      closeValueFilter(other);
      expect(isValueFilterOpen(ctx)).toBe(true);
    });

    it('leaves no listener behind after it closes', async() => {
      const before = eventManager.context?.eventListeners?.length ?? 0;

      openValueFilter(ctx, 'orderDate', anchor());
      expect(eventManager.context?.eventListeners?.length ?? 0).toBeGreaterThan(before);

      closeValueFilter(ctx);
      expect(eventManager.context?.eventListeners?.length ?? 0).toBe(before);
    });
  });

  describe('computeValueFilterPosition', () => {
    const area = { left: 0, top: 0, width: 1000, height: 600 };
    const size = { width: 200, height: 300 };

    it('opens under the anchor, on its inline-start edge', async() => {
      expect(computeValueFilterPosition({ left: 100, top: 50, width: 80, height: 20 }, size, area, false))
        .toEqual({ left: 100, top: 70 });
    });

    it('lines up the right edges in a right-to-left grid', async() => {
      expect(computeValueFilterPosition({ left: 500, top: 50, width: 80, height: 20 }, size, area, true))
        .toEqual({ left: 380, top: 70 });
    });

    it('opens above the anchor when there is no room below, and stays inside the area', async() => {
      expect(computeValueFilterPosition({ left: 950, top: 500, width: 80, height: 20 }, size, area, false))
        .toEqual({ left: 800, top: 200 });
      expect(computeValueFilterPosition(
        { left: -40, top: 200, width: 80, height: 20 }, { width: 200, height: 500 }, area, true
      )).toEqual({ left: 0, top: 0 });
    });
  });
});
