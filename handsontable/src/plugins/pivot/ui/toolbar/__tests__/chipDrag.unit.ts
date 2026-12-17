import { announce } from '../../../../../utils/a11yAnnouncer';
import type { PivotConfig } from '../../../engine';
import { rectOf } from '../../drag/__tests__/helpers/dragEnv';
import {
  barOf, chipTexts, isMenuOpen, mountToolbar, restoreToolbar, unmountToolbar,
} from './helpers/toolbar';
import type { MountedToolbar } from './helpers/toolbar';

jest.mock('../../../../../utils/a11yAnnouncer', () => {
  const actual = jest.requireActual('../../../../../utils/a11yAnnouncer');

  return { ...actual, announce: jest.fn(actual.announce) };
});

const W = 100;
const H = 20;
/**
 * The height of the bar: a zone header and up to four pills, plus room below them.
 */
const BAR_H = H * 6;
/**
 * A Y below the bar: "outside the bar".
 */
const OUTSIDE_Y = BAR_H + (H * 4);
const ZERO = rectOf(0, 0, 0, 0);

/**
 * Returns the rect of an element inside a zone column.
 *
 * @param {Element} el The element.
 * @param {Element} column The zone.
 * @param {number} left The left edge of the zone.
 * @returns {DOMRect}
 */
function zoneRect(el: Element, column: Element, left: number): DOMRect {
  if (el.closest('.ht-pivot-toolbar__zone-header')) {
    return rectOf(left, 0, W, H);
  }

  const list = column.querySelector('.ht-pivot-toolbar__chips') as Element;

  if (el === list) {
    return rectOf(left, H, W, BAR_H - H);
  }

  const pill = el.closest('.ht-pivot-toolbar__chips > *') as Element;

  return rectOf(left, H + (Array.from(list.children).indexOf(pill) * H), W, H);
}

/**
 * jsdom has no layout. Lays the bar out from its current DOM order, as the CSS does: the controls of
 * the bar (switch, actions) and each zone are W-wide columns from the left; in a zone the header is
 * the first H, and its pills stack below it, H each. Every control, zone, and the bar are BAR_H high.
 * The insertion line is out of the flow: it takes no room.
 *
 * @this {Element}
 * @returns {DOMRect}
 */
function fakeRect(this: Element): DOMRect {
  const bar = this.closest('.ht-pivot-toolbar');

  if (!bar) {
    return ZERO;
  }

  const columns = Array.from(bar.children)
    .flatMap(el => (el.classList.contains('ht-pivot-toolbar__zones') ? Array.from(el.children) : [el]));

  if (this === bar) {
    return rectOf(0, 0, columns.length * W, BAR_H);
  }

  const index = columns.findIndex(column => column.contains(this));
  const left = index * W;
  const column = columns[index];

  if (index < 0) {
    // The zones wrapper.
    const zones = Array.from(this.children).map(el => columns.indexOf(el));

    return rectOf(Math.min(...zones) * W, 0, zones.length * W, BAR_H);
  }

  if (this === column || !(column as HTMLElement).dataset.zone) {
    return rectOf(left, 0, W, this === column ? BAR_H : H);
  }

  return zoneRect(this, column, left);
}

/**
 * A pointer position.
 */
interface Point {
  x: number;
  y: number;
}

let frames: FrameRequestCallback[] = [];

/**
 * Runs the pending animation frames: pointer moves after the first are handled once per frame.
 */
function frame(): void {
  const run = frames;

  frames = [];
  run.forEach(callback => callback(0));
}

/**
 * Dispatches a `MouseEvent` named `pointer*` with a `pointerId`, as the tests of the drag controller do.
 *
 * @param {EventTarget} target The element the event is dispatched on.
 * @param {string} type The event name.
 * @param {Point} point The client position.
 */
function pointer(target: EventTarget, type: string, { x, y }: Point): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });

  Object.defineProperty(event, 'pointerId', { value: 1 });
  target.dispatchEvent(event);
}

const rect = (el: Element) => el.getBoundingClientRect();
const center = (el: Element): Point => ({
  x: rect(el).left + (rect(el).width / 2), y: rect(el).top + (rect(el).height / 2),
});
const near = (el: Element, dx: number, dy = 0): Point => ({ x: center(el).x + dx, y: center(el).y + dy });
/**
 * A point just above (before) or below (after) the middle of the pill whose label is `el`: pills stack.
 *
 * @param {Element} el The label of the pill.
 * @returns {Point}
 */
const before = (el: Element): Point => ({ x: center(el).x, y: rect(el).top + 4 });
const after = (el: Element): Point => ({ x: center(el).x, y: rect(el).bottom - 4 });
const outside = (el: Element): Point => ({ x: center(el).x, y: OUTSIDE_Y });

/**
 * Presses `handle` at its center and moves past the threshold to `to`. The drag has begun.
 *
 * @param {HTMLElement} handle The label of a pill.
 * @param {Point} to Where the pointer moves.
 */
function press(handle: HTMLElement, to: Point): void {
  pointer(handle, 'pointerdown', center(handle));
  pointer(handle, 'pointermove', to);
}

/**
 * Drags `handle` to `to` and releases there.
 *
 * @param {HTMLElement} handle The label of a pill.
 * @param {Point} to Where the pointer is released.
 */
function drag(handle: HTMLElement, to: Point): void {
  press(handle, to);
  pointer(handle, 'pointerup', to);
}

const SUM_REVENUE = { field: 'revenue', aggregation: 'sum' } as const;
const SUM_UNITS = { field: 'units', aggregation: 'sum' } as const;
/**
 * Order date grouped, so the tests can use Years and Quarters as column fields with few values.
 */
const DATE_GROUPS: PivotConfig['dateGroups'] = { orderDate: ['years', 'quarters', 'months'] };
const STATE = 'data-ht-pivot-drop-state';

let mounted: MountedToolbar;
let layout: PivotConfig;

const bar = () => barOf(mounted);
const zoneEl = (zone: string) => bar().querySelector(`[data-zone="${zone}"]`) as HTMLElement;
const label = (zone: string, id: string) => bar().querySelector(`[data-focus-id="chip:${zone}:${id}"]`) as HTMLElement;
const ghost = () => mounted.raw.rootPortalElement.querySelector('.ht-pivot-toolbar__ghost') as HTMLElement | null;
const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

/**
 * Sets a layout on the shared grid and shows the pivot view unless `on` is `false`.
 *
 * @param {object} config The layout.
 * @param {boolean} [on] Whether the pivot view is shown.
 * @returns {MountedToolbar}
 */
function setup(config: Partial<PivotConfig>, on = true): MountedToolbar {
  mounted.controller.setConfig({ dateGroups: DATE_GROUPS, ...config });

  if (on) {
    mounted.controller.enablePivot();
  }

  (announce as jest.Mock).mockClear();

  return mounted;
}

beforeEach(() => {
  frames = [];
  jest.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(fakeRect);
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback);

    return frames.length;
  });
  jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
    frames = [];
  });
});

afterEach(() => {
  // Ends the wait for a click after a drag.
  pointer(document.body, 'pointerdown', { x: 0, y: 0 });
  pointer(document.body, 'pointerup', { x: 0, y: 0 });
  jest.restoreAllMocks();
});

describe('the chip drag of the zone bar', () => {
  // One grid for the describe: building it is most of the cost of a test.
  beforeAll(() => {
    mounted = mountToolbar();
    layout = { dateGroups: {}, ...mounted.controller.getConfig() };
  });

  beforeEach(() => {
    restoreToolbar(mounted, layout);
    // A ghost that snapped back stays for its slide.
    mounted.raw.rootPortalElement.querySelectorAll('.ht-pivot-drag-ghost').forEach(el => el.remove());
  });

  afterAll(() => {
    unmountToolbar(mounted);
  });

  it('marks Rows, Columns, and Values chips as draggable by their label; filter chips are not', () => {
    const { raw } = setup({ rows: ['region'], columns: ['orderDate#years'], values: [SUM_REVENUE] }, false);

    raw.getPlugin('filters').addCondition(raw.propToCol('revenue') as number, 'gt', [1000]);
    raw.getPlugin('filters').filter();

    expect(bar().querySelector('[data-zone="rows"] [data-chip]')?.getAttribute('data-chip')).toBe('rows:region');
    expect(bar().querySelector('[data-zone="values"] [data-chip]')?.getAttribute('data-chip')).toBe('values:0');
    expect(label('rows', 'region').hasAttribute('data-drag-handle')).toBe(true);
    expect(bar().querySelector('[data-zone="rows"] .ht-pivot-pill__remove')?.hasAttribute('data-drag-handle'))
      .toBe(false);
    expect(bar().querySelector('[data-zone="filters"] .ht-pivot-pill')).not.toBeNull();
    expect(bar().querySelector('[data-zone="filters"] [data-chip]')).toBeNull();
    expect(bar().querySelector('[data-zone="filters"] [data-drag-handle]')).toBeNull();
  });

  it('reorders within Rows, focuses the moved chip, and announces its new place', () => {
    const { controller } = setup({ rows: ['region', 'category'], columns: ['orderDate#years'], values: [SUM_REVENUE] });

    drag(label('rows', 'region'), after(label('rows', 'category')));
    expect(controller.getConfig()).toMatchObject({ rows: ['category', 'region'], columns: ['orderDate#years'] });
    expect(chipTexts(bar(), 'rows')).toEqual(['Category', 'Region']);
    expect(document.activeElement).toBe(label('rows', 'region'));
    expect((announce as jest.Mock).mock.calls.map(call => call[0]))
      .toEqual(['Region moved to Rows, position 2 of 2']);
  });

  it('shows a ghost and an insertion line, lights the accepting zones, dims the source, and commits on release', () => {
    const { controller, raw } = setup({
      rows: ['region', 'category'], columns: ['orderDate#years'], values: [SUM_REVENUE],
    });
    const root = bar();
    const region = label('rows', 'region');
    const group = region.parentElement as HTMLElement;
    const year = label('columns', 'orderDate#years').parentElement as HTMLElement;

    pointer(region, 'pointerdown', center(region));
    expect(root.hasAttribute('data-ht-pivot-pressing')).toBe(true);
    pointer(region, 'pointermove', after(year));
    expect(root.hasAttribute('data-ht-pivot-dragging')).toBe(true);

    const dragged = ghost() as HTMLElement;

    expect(dragged.parentElement).toBe(raw.rootPortalElement);
    expect(dragged.textContent).toBe('Region');
    expect(dragged.style.transform).toMatch(/^translate\(/);
    // The source stays in its slot, dimmed; the line marks the slot after Years, out of the flow.
    expect(group.closest('[data-zone]')).toBe(zoneEl('rows'));
    expect(group.hasAttribute('data-ht-pivot-leaving')).toBe(true);
    expect(group.style.transform).toBe('');
    expect(zoneEl('columns').querySelector(':scope > .ht-pivot-drop-line')).not.toBeNull();
    expect(root.querySelectorAll('.ht-pivot-drop-line')).toHaveLength(1);
    expect(year.nextElementSibling).toBeNull();
    expect(['filters', 'rows', 'columns', 'values'].map(zone => zoneEl(zone).getAttribute(STATE)))
      .toEqual(['available', 'available', 'target', 'available']);
    // Nothing changes before the release.
    expect(controller.getConfig().columns).toEqual(['orderDate#years']);
    pointer(region, 'pointerup', after(year));
    expect(root.hasAttribute('data-ht-pivot-pressing')).toBe(false);
    expect(root.hasAttribute('data-ht-pivot-dragging')).toBe(false);
    expect(ghost()).toBeNull();
    expect(controller.getConfig()).toMatchObject({ rows: ['category'], columns: ['orderDate#years', 'region'] });
  });

  it('a drop flashes the dropped pill', () => {
    setup({ rows: ['region', 'category'], columns: ['orderDate#years'], values: [SUM_REVENUE] });
    drag(label('rows', 'region'), after(label('columns', 'orderDate#years')));

    expect((label('columns', 'region').parentElement as HTMLElement).hasAttribute('data-ht-pivot-dropped')).toBe(true);
  });

  it('a slot next to the chip in its own zone shows no line, and a drop there snaps back', () => {
    setup({ rows: ['region', 'category'], columns: ['orderDate#years'], values: [SUM_REVENUE] });

    const region = label('rows', 'region');

    press(region, near(region, 0, -7));
    expect(bar().querySelector('.ht-pivot-drop-line')).toBeNull();
    pointer(region, 'pointerup', near(region, 0, -7));
    expect(ghost()?.hasAttribute('data-ht-pivot-drag-returning')).toBe(true);
  });

  it('an empty zone takes a drop: a horizontal line under its header, then the pill lands', () => {
    const { controller } = setup({ rows: ['region', 'category'], columns: [], values: [SUM_REVENUE] });
    const columns = zoneEl('columns');
    const handle = label('rows', 'category');

    // The hint of the empty zone is not the marker of the line: the line stays under the header.
    expect(columns.querySelector('.ht-pivot-drop-hint')?.textContent).toBe('Drag fields here');
    press(handle, { x: rect(columns).left + 10, y: H * 4 });

    const line = columns.querySelector(':scope > .ht-pivot-drop-line') as HTMLElement;

    expect(columns.getAttribute(STATE)).toBe('target');
    expect(line.classList.contains('ht-pivot-drop-line--horizontal')).toBe(true);
    // Under the header (0 to H), across the column.
    expect([line.style.top, line.style.width]).toEqual([`${H}px`, `${W}px`]);
    pointer(handle, 'pointerup', { x: rect(columns).left + 10, y: H * 4 });
    expect(controller.getConfig()).toMatchObject({ rows: ['region'], columns: ['category'] });
  });

  it('reads a slot by the Y midpoint of the stacked pills, and draws the line between them', () => {
    const { controller } = setup({
      rows: ['region', 'category', 'units'], columns: ['orderDate#years'], values: [SUM_REVENUE],
    });
    const units = label('rows', 'units');

    // Above the middle of Category: the slot between Region and Category.
    press(units, before(label('rows', 'category')));

    const line = zoneEl('rows').querySelector(':scope > .ht-pivot-drop-line') as HTMLElement;

    expect(line.style.top).toBe(`${H * 2}px`);
    pointer(units, 'pointerup', before(label('rows', 'category')));
    expect(controller.getConfig().rows).toEqual(['region', 'units', 'category']);
  });

  it('reads the same slots in a right-to-left grid: the zones stack their pills', () => {
    const { controller, raw } = setup({
      rows: ['region', 'category', 'units'], columns: ['orderDate#years'], values: [SUM_REVENUE],
    });

    jest.spyOn(raw, 'isRtl').mockReturnValue(true);
    drag(label('rows', 'units'), before(label('rows', 'category')));
    expect(controller.getConfig().rows).toEqual(['region', 'units', 'category']);
  });

  it('moves a field from Rows to Columns', () => {
    const { controller } = setup({ rows: ['region', 'category'], columns: ['orderDate#years'], values: [SUM_REVENUE] });

    drag(label('rows', 'category'), before(label('columns', 'orderDate#years')));
    expect(controller.getConfig()).toMatchObject({ rows: ['region'], columns: ['category', 'orderDate#years'] });
  });

  it('moves a field from Columns to Rows', () => {
    const { controller } = setup({
      rows: ['region'], columns: ['orderDate#years', 'orderDate#quarters'], values: [SUM_REVENUE],
    });

    drag(label('columns', 'orderDate#years'), before(label('rows', 'region')));
    expect(controller.getConfig()).toMatchObject({
      rows: ['orderDate#years', 'region'], columns: ['orderDate#quarters'],
    });
    expect(document.activeElement).toBe(label('rows', 'orderDate#years'));
  });

  it('accepts a field with many values in Columns (no column cap)', () => {
    const { controller } = setup({
      rows: ['region', 'orderDate'], columns: ['orderDate#years'], values: [SUM_REVENUE],
    });
    const config = controller.getConfig();

    press(label('rows', 'orderDate'), after(label('columns', 'orderDate#years')));
    expect(zoneEl('columns').getAttribute(STATE)).toBe('target');
    // Cancel, no drop: rendering hundreds of date columns is slow in jsdom.
    escape();
    expect(controller.getConfig()).toEqual(config);
  });

  it('drops the aggregation when a value moves to Rows', () => {
    const { controller } = setup({ rows: ['region'], columns: ['orderDate#years'], values: [SUM_REVENUE, SUM_UNITS] });

    drag(label('values', '1'), after(label('rows', 'region')));
    expect(controller.getConfig()).toMatchObject({ rows: ['region', 'units'], values: [SUM_REVENUE] });
  });

  it('adds the default aggregation when a row field moves to Values, and reorders values', () => {
    const { controller } = setup({ rows: ['region', 'units'], columns: ['orderDate#years'], values: [SUM_REVENUE] });

    drag(label('rows', 'units'), before(label('values', '0')));
    expect(controller.getConfig()).toMatchObject({ rows: ['region'], values: [SUM_UNITS, SUM_REVENUE] });
    expect(document.activeElement).toBe(label('values', '0'));
    expect((announce as jest.Mock).mock.calls.map(call => call[0]))
      .toEqual(['Sum of Units moved to Values, position 1 of 2']);
    pointer(document.body, 'pointerdown', { x: 0, y: 0 });
    pointer(document.body, 'pointerup', { x: 0, y: 0 });
    drag(label('values', '0'), after(label('values', '1')));
    expect(controller.getConfig().values).toEqual([SUM_REVENUE, SUM_UNITS]);
    expect(document.activeElement).toBe(label('values', '1'));
  });

  it('adds a copy when a row field moves to Values next to its own value, and focuses the new chip', () => {
    const { controller } = setup({
      rows: ['region', 'units'],
      columns: ['orderDate#years'],
      values: [SUM_REVENUE, { field: 'region', aggregation: 'count' }],
    });
    const handle = label('rows', 'region');

    press(handle, before(label('values', '0')));
    expect(zoneEl('values').getAttribute(STATE)).toBe('target');
    pointer(handle, 'pointerup', before(label('values', '0')));
    expect(controller.getConfig()).toMatchObject({
      rows: ['units'],
      values: [{ field: 'region', aggregation: 'count' }, SUM_REVENUE, { field: 'region', aggregation: 'count' }],
    });
    expect(document.activeElement).toBe(label('values', '0'));
  });

  it('moves one copy of a repeated value by index, and focuses it where it lands', () => {
    const { controller } = setup({
      rows: ['region'], columns: ['orderDate#years'], values: [SUM_REVENUE, SUM_UNITS, SUM_REVENUE],
    });

    drag(label('values', '2'), before(label('values', '1')));
    expect(controller.getConfig().values).toEqual([SUM_REVENUE, SUM_REVENUE, SUM_UNITS]);
    expect(document.activeElement).toBe(label('values', '1'));
  });

  it('moves, never copies, a row field dropped on Columns', () => {
    const { controller } = setup({ rows: ['region', 'units'], columns: ['orderDate#years'], values: [SUM_REVENUE] });

    drag(label('rows', 'region'), after(label('columns', 'orderDate#years')));
    expect(controller.getConfig()).toMatchObject({ rows: ['units'], columns: ['orderDate#years', 'region'] });
  });

  it('a drop on Filters opens the filter of the field and changes nothing', () => {
    const { controller } = setup({ rows: ['region'], columns: ['orderDate#years'], values: [SUM_REVENUE] });
    const config = controller.getConfig();
    const openFilter = jest.spyOn(controller, 'openFilter').mockImplementation(() => {});
    const handle = label('rows', 'region');
    const group = handle.parentElement as HTMLElement;
    const filters = zoneEl('filters');

    press(handle, { x: rect(filters).left + 10, y: H * 3 });
    expect(filters.getAttribute(STATE)).toBe('target');
    expect(bar().querySelector('.ht-pivot-drop-line')).toBeNull();
    expect(group.closest('[data-zone]')).toBe(zoneEl('rows'));
    pointer(handle, 'pointerup', { x: rect(filters).left + 10, y: H * 3 });
    expect(openFilter).toHaveBeenCalledWith('region', filters);
    expect(controller.getConfig()).toEqual(config);
    expect(filters.hasAttribute(STATE)).toBe(false);
    expect(group.closest('[data-zone]')).toBe(zoneEl('rows'));
  });

  it('Escape cancels: the ghost snaps back and the chip never left its slot', () => {
    const { controller } = setup({ rows: ['region', 'category'], columns: ['orderDate#years'], values: [SUM_REVENUE] });
    const config = controller.getConfig();
    const handle = label('rows', 'region');
    const group = handle.parentElement as HTMLElement;

    jest.useFakeTimers();
    press(handle, after(label('columns', 'orderDate#years')));
    expect(zoneEl('columns').querySelector('.ht-pivot-drop-line')).not.toBeNull();
    escape();
    expect(group.closest('[data-zone]')).toBe(zoneEl('rows'));
    expect(chipTexts(bar(), 'rows')).toEqual(['Region', 'Category']);
    expect(group.hasAttribute('data-ht-pivot-leaving')).toBe(false);
    expect(bar().querySelector(`.ht-pivot-drop-line, [${STATE}]`)).toBeNull();
    expect(bar().hasAttribute('data-ht-pivot-dragging')).toBe(false);
    // The focus stays on the label of the pill, the Tab stop whose ring goes around the whole pill.
    expect(document.activeElement).toBe(handle);
    expect(handle.dataset.focusId).toBe('chip:rows:region');

    const returning = ghost() as HTMLElement;

    expect(returning.hasAttribute('data-ht-pivot-drag-returning')).toBe(true);
    jest.advanceTimersByTime(300);
    expect(returning.isConnected).toBe(false);
    jest.useRealTimers();
    pointer(handle, 'pointerup', after(label('columns', 'orderDate#years')));
    expect(controller.getConfig()).toEqual(config);
  });

  it('a re-render from the controller cancels the drag', () => {
    const { controller } = setup({ rows: ['region', 'category'], columns: ['orderDate#years'], values: [SUM_REVENUE] });
    const handle = label('rows', 'region');

    press(handle, after(label('columns', 'orderDate#years')));
    controller.setConfig({ values: [SUM_UNITS] });
    expect(bar().hasAttribute('data-ht-pivot-dragging')).toBe(false);
    expect(chipTexts(bar(), 'rows')).toEqual(['Region', 'Category']);
    expect(chipTexts(bar(), 'columns')).toEqual(['Years (Order date)']);
    pointer(handle, 'pointerup', after(label('columns', 'orderDate#years')));
    expect(controller.getConfig()).toMatchObject({ rows: ['region', 'category'], columns: ['orderDate#years'] });
  });

  it.each(['rows', 'values'])('a plain click (under the drag threshold) on a %s label opens its menu', (zone) => {
    const { raw } = setup({ rows: ['region', 'category'], columns: ['orderDate#years'], values: [SUM_REVENUE] });
    const handle = label(zone, zone === 'rows' ? 'region' : '0');

    pointer(handle, 'pointerdown', center(handle));
    pointer(handle, 'pointermove', near(handle, 0, 2));
    pointer(handle, 'pointerup', near(handle, 0, 2));
    expect(bar().hasAttribute('data-ht-pivot-pressing')).toBe(false);
    handle.click();
    expect(isMenuOpen(raw)).toBe(true);
  });

  it('the click that ends a Rows drag does not open the Subtotals menu', () => {
    const { raw } = setup({ rows: ['region', 'category'], columns: ['orderDate#years'], values: [SUM_REVENUE] });
    const handle = label('rows', 'region');

    // Out and back: no commit, so the pill (and the target of the click) is still there after the drop.
    press(handle, after(label('columns', 'orderDate#years')));
    pointer(handle, 'pointermove', before(label('rows', 'category')));
    pointer(handle, 'pointerup', before(label('rows', 'category')));
    expect(handle.isConnected).toBe(true);
    handle.click();
    expect(isMenuOpen(raw)).toBe(false);
    handle.click();
    expect(isMenuOpen(raw)).toBe(true);
  });

  it('the click that ends a drag does not open the aggregation list', () => {
    const { raw } = setup({ rows: ['region'], columns: ['orderDate#years'], values: [SUM_REVENUE, SUM_UNITS] });
    const handle = label('values', '0');
    // Out of the bar and back to its own slot: no commit, so the pill is still there after the drop.
    const home = near(handle, 0, -5);

    press(handle, home);
    pointer(handle, 'pointermove', outside(handle));
    pointer(handle, 'pointerup', home);
    expect(handle.isConnected).toBe(true);
    handle.click();
    expect(isMenuOpen(raw)).toBe(false);
    // The swallow is for one click: a later click opens the list.
    handle.click();
    expect(isMenuOpen(raw)).toBe(true);
  });

  it('the remove button never starts a drag', () => {
    const { controller } = setup({ rows: ['region'], columns: ['orderDate#years'], values: [SUM_REVENUE] });
    const remove = bar().querySelector('[data-zone="rows"] .ht-pivot-pill__remove') as HTMLElement;

    press(remove, after(label('columns', 'orderDate#years')));
    expect(bar().hasAttribute('data-ht-pivot-dragging')).toBe(false);
    pointer(remove, 'pointerup', after(label('columns', 'orderDate#years')));
    expect(controller.getConfig()).toMatchObject({ rows: ['region'], columns: ['orderDate#years'] });
  });

  it('outside the bar the ghost shows "will be removed"; a drop there removes the pill', () => {
    const { controller } = setup({ rows: ['region', 'category'], columns: ['orderDate#years'], values: [SUM_REVENUE] });
    const handle = label('rows', 'region');
    const group = handle.parentElement as HTMLElement;
    const year = label('columns', 'orderDate#years');
    const state = () => ghost()?.getAttribute('data-ht-pivot-drag-state');

    press(handle, after(year));
    pointer(handle, 'pointermove', outside(year));
    frame();
    expect(group.closest('[data-zone]')).toBe(zoneEl('rows'));
    expect(state()).toBe('removing');
    expect(bar().querySelector('.ht-pivot-drop-line')).toBeNull();
    // Back over the bar: the state goes away.
    pointer(handle, 'pointermove', after(year));
    frame();
    expect(state()).toBeNull();
    pointer(handle, 'pointermove', { x: 10, y: OUTSIDE_Y });
    frame();
    expect(state()).toBe('removing');
    // Nothing changes before the release.
    expect(controller.getConfig().rows).toEqual(['region', 'category']);
    pointer(handle, 'pointerup', { x: 10, y: OUTSIDE_Y });
    expect(controller.getConfig()).toMatchObject({
      rows: ['category'], columns: ['orderDate#years'], values: [SUM_REVENUE],
    });
    expect(ghost()).toBeNull();
    expect((announce as jest.Mock).mock.calls.map(call => call[0])).toEqual(['Region removed from Rows']);
  });

  it.each([
    ['columns', 'orderDate#years', { rows: ['region'], columns: [], values: [SUM_REVENUE] }],
    ['values', '0', { rows: ['region'], columns: ['orderDate#years'], values: [] }],
  ])('a %s pill dropped outside the bar is removed', (zone, id, expected) => {
    const { controller } = setup({ rows: ['region'], columns: ['orderDate#years'], values: [SUM_REVENUE] });
    const handle = label(zone, id);

    drag(handle, outside(handle));
    expect(controller.getConfig()).toMatchObject(expected);
  });

  it('dropping the last pill outside while the pivot is off removes it and keeps the pivot off', () => {
    const { controller } = setup({ rows: ['region'], columns: [], values: [] }, false);
    const handle = label('rows', 'region');

    drag(handle, outside(handle));
    expect(controller.getConfig()).toMatchObject({ rows: [], columns: [], values: [] });
    expect(controller.isPivotOn()).toBe(false);
  });

  it('Escape outside the bar cancels without removing', () => {
    const { controller } = setup({ rows: ['region'], columns: ['orderDate#years'], values: [SUM_REVENUE] });
    const config = controller.getConfig();
    const handle = label('rows', 'region');

    press(handle, outside(handle));
    escape();
    pointer(handle, 'pointerup', outside(handle));
    expect(controller.getConfig()).toEqual(config);
  });

  it('a drag while the pivot is off turns it on', () => {
    const { controller } = setup({
      rows: ['region', 'category'], columns: ['orderDate#years'], values: [SUM_REVENUE],
    }, false);

    expect(controller.isPivotOn()).toBe(false);
    drag(label('rows', 'category'), after(label('columns', 'orderDate#years')));
    expect(controller.isPivotOn()).toBe(true);
    expect(controller.getConfig()).toMatchObject({ rows: ['region'], columns: ['orderDate#years', 'category'] });
    expect(document.activeElement).toBe(label('columns', 'category'));
  });

  it('a filter chip never starts a drag', () => {
    const { raw, controller } = setup({ rows: ['region'], columns: ['orderDate#years'], values: [SUM_REVENUE] }, false);

    raw.getPlugin('filters').addCondition(raw.propToCol('revenue') as number, 'gt', [1000]);
    raw.getPlugin('filters').filter();

    const chip = bar().querySelector('[data-zone="filters"] .ht-pivot-pill__label') as HTMLElement;

    press(chip, after(label('rows', 'region')));
    expect(bar().hasAttribute('data-ht-pivot-pressing')).toBe(false);
    expect(bar().hasAttribute('data-ht-pivot-dragging')).toBe(false);
    pointer(chip, 'pointerup', after(label('rows', 'region')));
    expect(controller.getConfig().rows).toEqual(['region']);
  });

  it('a drop back in the original slot changes nothing', () => {
    const { controller } = setup({ rows: ['region', 'category'], columns: ['orderDate#years'], values: [SUM_REVENUE] });
    const setConfig = jest.spyOn(controller, 'setConfig');
    const handle = label('rows', 'region');

    press(handle, after(label('columns', 'orderDate#years')));
    pointer(handle, 'pointermove', before(label('rows', 'category')));
    pointer(handle, 'pointerup', before(label('rows', 'category')));
    expect(setConfig).not.toHaveBeenCalled();
    expect(chipTexts(bar(), 'rows')).toEqual(['Region', 'Category']);
    expect((announce as jest.Mock)).not.toHaveBeenCalled();
  });
});

// This test destroys its grid, so it builds its own.
describe('the chip drag of the zone bar', () => {
  it('a destroy in the middle of a drag cleans up', () => {
    mounted = mountToolbar();
    setup({ rows: ['region', 'category'], columns: ['orderDate#years'], values: [SUM_REVENUE] });

    const { raw } = mounted;

    press(label('rows', 'region'), after(label('columns', 'orderDate#years')));
    raw.destroy();
    expect(document.querySelectorAll('.ht-pivot-toolbar')).toHaveLength(0);
    // The portal leaves the document with the grid, and the ghost with it.
    expect(document.querySelector('.ht-pivot-drag-ghost')).toBeNull();
    expect(() => {
      pointer(document, 'pointermove', { x: 0, y: 0 });
      pointer(document, 'pointerup', { x: 0, y: 0 });
      escape();
    }).not.toThrow();
    unmountToolbar(mounted);
  });
});
