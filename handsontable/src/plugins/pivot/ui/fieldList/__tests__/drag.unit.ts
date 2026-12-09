import EventManager from '../../../../../eventManager';
import type { PivotConfig } from '../../../engine';
import { mountPivot } from '../../../__tests__/helpers/mount';
import type { MountedPivot } from '../../../__tests__/helpers/mount';
import { createTestPivotContext } from '../../common/__tests__/testContext';
import { closePivotMenu, destroyPivotMenu, isPivotMenuOpened } from '../../common/menu';
import type { PivotUiContext } from '../../context';
import { placeRect } from '../../drag/__tests__/helpers/dragEnv';
import { FieldListEditor } from '../fieldListEditor';
import type { FieldListOptions } from '../fieldListEditor';

const SUM_REVENUE = { field: 'revenue', aggregation: 'sum' } as const;
const SUM_UNITS = { field: 'units', aggregation: 'sum' } as const;
const STATE = 'data-ht-pivot-drop-state';

let mounted: MountedPivot;
let host: HTMLElement;
let ctx: PivotUiContext;
let eventManager: EventManager;
let root: HTMLElement;
let editor: FieldListEditor;
let onChange: jest.Mock;
let frames: FrameRequestCallback[] = [];

/**
 * Runs the animation frames requested so far.
 */
function frame(): void {
  const run = frames;

  frames = [];
  run.forEach(callback => callback(0));
}

/**
 * Dispatches a pointer event. jsdom has no `elementFromPoint`, so the drag reads the event target as
 * the element under the pointer.
 *
 * @param {EventTarget} target The element under the pointer.
 * @param {string} type The event type.
 * @param {number} x The client x.
 * @param {number} y The client y.
 */
function pointer(target: EventTarget, type: string, x: number, y: number): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });

  Object.defineProperty(event, 'pointerId', { value: 1 });
  target.dispatchEvent(event);
}

/**
 * Presses `handle` and moves the pointer over `over`.
 *
 * @param {HTMLElement} handle The pressed element.
 * @param {Element} over The element under the pointer after the move.
 */
function press(handle: HTMLElement, over: Element): void {
  pointer(handle, 'pointerdown', 0, 0);
  pointer(over, 'pointermove', 60, 60);
  frame();
}

/**
 * Drags `handle` and drops it over `over`.
 *
 * @param {HTMLElement} handle The pressed element.
 * @param {Element} over The element under the pointer at the release.
 */
function drag(handle: HTMLElement, over: Element): void {
  press(handle, over);
  pointer(over, 'pointerup', 60, 60);
  frame();
}

/**
 * Mounts a controlled editor that re-renders with every config it reports.
 *
 * @param {object} partial The config keys to start from.
 * @param {object} [options] Options merged over the defaults.
 */
function mountEditor(partial: Partial<PivotConfig>, options: Partial<FieldListOptions> = {}): void {
  mounted.controller.setConfig({ rows: [], columns: [], values: [], dateGroups: {}, ...partial });
  onChange = jest.fn((next: PivotConfig) => editor.update({ config: next }));
  root = document.createElement('div');
  host.appendChild(root);
  editor = new FieldListEditor(ctx, root, {
    fields: mounted.controller.getFields(),
    config: mounted.controller.getConfig(),
    onChange,
    onFilter: jest.fn(),
    ...options,
  });
}

const row = (field: string) => root.querySelector(`.ht-pivot-field-list__field[data-field="${field}"]`) as HTMLElement;
const zone = (name: string) => root.querySelector(`[data-zone="${name}"]`) as HTMLElement;
const pill = (name: string, key: string) => zone(name).querySelector(`[data-key="${key}"]`) as HTMLElement;
// A ghost that snaps back stays until its animation ends.
const ghost = () => mounted.raw.rootPortalElement
  .querySelector('.ht-pivot-field-list__ghost:not([data-ht-pivot-drag-returning])') as HTMLElement | null;
const lastConfig = (): PivotConfig => onChange.mock.calls[onChange.mock.calls.length - 1][0];
const anyGhost = () => mounted.raw.rootPortalElement.querySelector('.ht-pivot-field-list__ghost') as HTMLElement | null;
const pills = (name: string) => Array.from(zone(name).querySelectorAll<HTMLElement>('[data-chip]'));
const line = (name: string) => zone(name).querySelector<HTMLElement>('.ht-pivot-drop-line');
const search = () => root.querySelector('.ht-pivot-field-list__search') as HTMLElement;
const list = () => root.querySelector('.ht-pivot-field-list__fields') as HTMLElement;
const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
const chipTexts = (name: string) => Array.from(zone(name).querySelectorAll('.ht-pivot-pill__text'))
  .map(el => el.textContent);

/**
 * Presses `handle` and moves the pointer to a point over `over`. The drag has begun.
 *
 * @param {HTMLElement} handle The pressed element.
 * @param {Element} over The element under the pointer after the move.
 * @param {number} [x] The client x of the move.
 * @param {number} [y] The client y of the move.
 */
function begin(handle: HTMLElement, over: Element, x = 20, y = 0): void {
  pointer(handle, 'pointerdown', 0, 0);
  pointer(over, 'pointermove', x, y);
  frame();
}

/**
 * Moves the pointer to a point over `over` and runs the frame that handles the move.
 *
 * @param {Element} over The element under the pointer.
 * @param {number} x The client x.
 * @param {number} [y] The client y.
 */
function moveTo(over: Element, x: number, y = 0): void {
  pointer(over, 'pointermove', x, y);
  frame();
}

/**
 * Lays the pills of a zone out on one line, 100 wide and 20 high each: jsdom has no layout.
 *
 * @param {string} name The zone.
 * @param {number} [top] The top edge of the line.
 */
function layOut(name: string, top = 0): void {
  pills(name).forEach((el, index) => placeRect(el, index * 100, top, 100, 20));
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

beforeEach(() => {
  frames = [];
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
  pointer(document.body, 'pointerdown', 0, 0);
  pointer(document.body, 'pointerup', 0, 0);
  closePivotMenu(ctx);
  editor.destroy();
  root.remove();
  // A ghost that snapped back stays for its slide.
  mounted.raw.rootPortalElement.querySelectorAll('.ht-pivot-drag-ghost').forEach(el => el.remove());
  jest.restoreAllMocks();
});

afterAll(() => {
  destroyPivotMenu(ctx);
  eventManager.destroy();
  mounted.raw.destroy();
  host.remove();
});

describe('FieldListEditor: drag and drop', () => {
  it('drags a field from the list into Rows, after its pills, and leaves no feedback behind', () => {
    mountEditor({ rows: ['region'] });
    drag(row('country'), zone('rows'));

    expect(lastConfig().rows).toEqual(['region', 'country']);
    expect(anyGhost()).toBeNull();
    expect(root.querySelector(`[${STATE}], .ht-pivot-drop-line`)).toBeNull();
  });

  it('drags a field from the list into Columns', () => {
    mountEditor({ rows: ['region'] });
    drag(row('category'), zone('columns'));

    expect(lastConfig().columns).toEqual(['category']);
    expect(lastConfig().rows).toEqual(['region']);
    expect(ghost()).toBeNull();
  });

  it('a drag that starts on a grip moves the pill', () => {
    mountEditor({ rows: ['region', 'country'] });
    drag(zone('rows').querySelector('.ht-pivot-pill__grip') as HTMLElement, zone('columns'));

    expect(lastConfig()).toMatchObject({ rows: ['country'], columns: ['region'] });
  });

  it('drops a copy of a value that already exists into Values, numbered in its pill', () => {
    mountEditor({ values: [SUM_REVENUE] });
    begin(row('revenue'), zone('values'));

    expect(zone('values').getAttribute(STATE)).toBe('target');

    pointer(zone('values'), 'pointerup', 20, 0);

    expect(lastConfig().values).toEqual([SUM_REVENUE, SUM_REVENUE]);
    expect(chipTexts('values')).toEqual(['Sum of Revenue', 'Sum of Revenue 2']);
  });

  it('moves, never copies, a list field dropped on Rows or Columns while it is in Rows', () => {
    mountEditor({ rows: ['region', 'country'] });
    drag(row('region'), zone('rows'));

    expect(onChange.mock.calls.every(([next]) => next.rows.filter((key: string) => key === 'region').length === 1))
      .toBe(true);

    drag(row('country'), zone('columns'));

    expect(lastConfig()).toMatchObject({ rows: ['region'], columns: ['country'] });
  });

  it('drops at the slot under the pointer, between pills', () => {
    mountEditor({ rows: ['region', 'country'] });
    layOut('rows');
    begin(row('category'), zone('rows'), 120, 10);

    expect(zone('rows').getAttribute(STATE)).toBe('target');
    // The line sits between the pills (x 100), out of the flow: the pills keep their places.
    expect(line('rows')!.style.left).toBe('100px');
    expect(pills('rows').map(el => el.dataset.key)).toEqual(['region', 'country']);

    pointer(zone('rows'), 'pointerup', 120, 10);

    expect(lastConfig().rows).toEqual(['region', 'category', 'country']);
  });

  it('drops by the nearest pill line: over the zone header, right of the pills, is the end', () => {
    mountEditor({ rows: ['region', 'country'] });
    // The pills sit on a line below the zone label (y 30–50); the pointer is on the label's line.
    layOut('rows', 30);
    placeRect(zone('rows'), 0, 0, 300, 60);
    begin(row('category'), zone('rows'), 250, 10);

    expect(line('rows')!.style.left).toBe('200px');

    pointer(zone('rows'), 'pointerup', 250, 10);

    expect(lastConfig().rows).toEqual(['region', 'country', 'category']);
  });

  it('handles a burst of pointer moves once per frame and moves the line only when the slot changes', () => {
    mountEditor({ rows: ['region', 'country'] });

    const reads = jest.fn();

    pills('rows').forEach((el, index) => {
      el.getBoundingClientRect = () => {
        reads();

        return {
          x: index * 100,
          y: 0,
          left: index * 100,
          top: 0,
          width: 100,
          height: 20,
          right: (index + 1) * 100,
          bottom: 20,
          toJSON: () => ({}),
        };
      };
    });
    begin(row('category'), zone('rows'), 110, 10);
    reads.mockClear();
    pointer(zone('rows'), 'pointermove', 112, 10);
    pointer(zone('rows'), 'pointermove', 115, 10);
    pointer(zone('rows'), 'pointermove', 120, 10);

    expect(reads).not.toHaveBeenCalled();
    expect(frames.length).toBe(1);

    frame();

    expect(reads).toHaveBeenCalled();

    const shown = line('rows');
    const observer = new MutationObserver(() => {});

    observer.observe(zone('rows'), { childList: true, subtree: true, attributes: true });
    moveTo(zone('rows'), 125, 10);

    expect(observer.takeRecords().length).toBe(0);
    expect(line('rows') === shown).toBe(true);
    expect(ghost()!.style.transform).toContain('125px');

    // A release flushes the move that still waits for its frame.
    pointer(zone('rows'), 'pointermove', 220, 10);
    pointer(zone('rows'), 'pointerup', 220, 10);
    observer.disconnect();

    expect(lastConfig().rows).toEqual(['region', 'country', 'category']);
  });

  it('reorders within Rows: the line stays before Region on every move and the pills never move', () => {
    mountEditor({ rows: ['region', 'country'] });
    layOut('rows');

    const [region, country] = pills('rows');

    pointer(country, 'pointerdown', 120, 10);
    moveTo(zone('rows'), 40, 10);

    expect(line('rows')!.style.left).toBe('0px');

    moveTo(zone('rows'), 38, 10);

    expect(line('rows')!.style.left).toBe('0px');
    expect(pills('rows')[0] === region && pills('rows')[1] === country).toBe(true);

    pointer(zone('rows'), 'pointerup', 36, 10);

    expect(lastConfig().rows).toEqual(['country', 'region']);
  });

  it('shows the ghost, marks the root, lights the accepting zones, and marks the hovered one', () => {
    mountEditor({ rows: ['region'] });
    press(row('category'), zone('columns'));

    expect(ghost()!.textContent).toBe('Category');
    expect(root.hasAttribute('data-ht-pivot-dragging')).toBe(true);
    expect(zone('rows').hasAttribute(STATE)).toBe(true);
    expect(zone('columns').getAttribute(STATE)).not.toBe(zone('rows').getAttribute(STATE));

    pointer(zone('columns'), 'pointerup', 60, 60);

    expect(root.hasAttribute('data-ht-pivot-dragging')).toBe(false);
    expect(zone('rows').hasAttribute(STATE)).toBe(false);
  });

  it('drags a pill from Rows into Columns: a move, not a copy', () => {
    mountEditor({ rows: ['region'], columns: ['category'] });
    drag(pill('rows', 'region').querySelector('.ht-pivot-pill__label') as HTMLElement, zone('columns'));

    expect(lastConfig()).toMatchObject({ rows: [], columns: ['category', 'region'] });
    expect(chipTexts('columns')).toEqual(['Category', 'Region']);
  });

  it('a drag does not also click the pill', () => {
    mountEditor({ values: [SUM_REVENUE] });

    const label = pill('values', '0').querySelector('.ht-pivot-pill__label') as HTMLElement;

    // Dropped back in its own zone: nothing changes, and the trailing click is swallowed.
    drag(label, zone('values'));
    label.click();

    expect(onChange).not.toHaveBeenCalled();
    expect(isPivotMenuOpened(ctx)).toBe(false);
  });

  it('a zone pill dropped outside every zone is removed; the ghost shows "will be removed" while outside', () => {
    mountEditor({ rows: ['region', 'country'], columns: ['category'] });
    begin(pill('rows', 'region'), list());

    expect(ghost()!.getAttribute('data-ht-pivot-drag-state')).toBe('removing');

    moveTo(zone('columns'), 25);

    expect(ghost()!.hasAttribute('data-ht-pivot-drag-state')).toBe(false);

    moveTo(list(), 30);

    expect(onChange).not.toHaveBeenCalled();

    pointer(list(), 'pointerup', 30, 0);

    expect(lastConfig()).toMatchObject({ rows: ['country'], columns: ['category'] });
  });

  it('a pill over the gap between two zones is not removed', () => {
    mountEditor({ rows: ['region', 'country'] });
    begin(pill('rows', 'region'), root.querySelector('.ht-pivot-field-list__zones') as HTMLElement);

    expect(ghost()!.hasAttribute('data-ht-pivot-drag-state')).toBe(false);

    pointer(root.querySelector('.ht-pivot-field-list__zones') as HTMLElement, 'pointerup', 20, 0);

    expect(onChange).not.toHaveBeenCalled();
  });

  it('a value pill dropped outside every zone is removed', () => {
    mountEditor({ values: [SUM_REVENUE, SUM_UNITS] });
    drag(pill('values', '0'), search());

    expect(lastConfig().values).toEqual([SUM_UNITS]);
  });

  it('a field dragged from the list and dropped outside every zone changes nothing', () => {
    mountEditor({ rows: ['region'] });
    begin(row('region'), list());

    expect(ghost()!.getAttribute('data-ht-pivot-drag-state')).not.toBe('removing');

    pointer(list(), 'pointerup', 20, 0);

    expect(onChange).not.toHaveBeenCalled();
  });

  it('a pill dropped on Filters opens the filter and stays', () => {
    const onFilter = jest.fn();

    mountEditor({ rows: ['region'] }, { onFilter });
    drag(pill('rows', 'region'), zone('filters'));

    expect(onFilter).toHaveBeenCalledWith('region', zone('filters'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('accepts any field in Columns, however many values it has', () => {
    mountEditor({ columns: ['category'] });
    begin(row('orderDate'), zone('columns'));

    expect(zone('columns').getAttribute(STATE)).toBe('target');

    pointer(zone('columns'), 'pointerup', 20, 0);

    expect(lastConfig().columns).toContain('orderDate');
  });

  it('dropping a field on Filters opens the filter and leaves the config alone', () => {
    const onFilter = jest.fn();

    mountEditor({ rows: ['region'] }, { onFilter });
    drag(row('category'), zone('filters'));

    expect(onFilter).toHaveBeenCalledWith('category', zone('filters'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('a press on the remove button starts no drag', () => {
    mountEditor({ rows: ['region'] });
    press(pill('rows', 'region').querySelector('[data-action="remove"]') as HTMLElement, zone('columns'));

    expect(ghost()).toBeNull();

    pointer(zone('columns'), 'pointerup', 60, 60);

    expect(onChange).not.toHaveBeenCalled();
  });

  it('Escape cancels a drag: the ghost snaps back to the field row, then goes', () => {
    mountEditor({});
    begin(row('country'), zone('rows'));

    expect(ghost()).not.toBeNull();

    escape();

    expect(root.querySelector(`[${STATE}], .ht-pivot-drop-line`)).toBeNull();
    expect(anyGhost()!.hasAttribute('data-ht-pivot-drag-returning')).toBe(true);

    anyGhost()!.dispatchEvent(new Event('transitionend'));

    expect(anyGhost()).toBeNull();

    pointer(zone('rows'), 'pointerup', 20, 0);
    frame();

    expect(onChange).not.toHaveBeenCalled();
  });

  it('a re-render cancels a drag', () => {
    mountEditor({ rows: ['region'] });
    press(row('category'), zone('columns'));
    editor.update({ filters: [] });

    expect(ghost()).toBeNull();
    expect(root.hasAttribute('data-ht-pivot-dragging')).toBe(false);
  });

  it('restoreFocus() after a drop on Filters focuses the new filter pill, and leaves focus that was not lost', () => {
    mountEditor({});
    drag(row('category'), zone('filters'));
    editor.update({ filters: [{ field: 'category', summary: '2 of 4' }] });
    (document.activeElement as HTMLElement | null)?.blur();
    editor.restoreFocus();

    expect((document.activeElement as HTMLElement).dataset.focusId).toBe('chip:filters:category');

    search().focus();
    editor.restoreFocus();

    expect(document.activeElement === search()).toBe(true);
  });
});

describe('FieldListEditor: drag feedback', () => {
  it('lights every accepting zone at drag start and dims the source', () => {
    mountEditor({ rows: ['region', 'country'], values: [SUM_REVENUE] });

    const source = pill('rows', 'region');

    begin(source, search());

    expect(['filters', 'columns', 'rows', 'values'].map(name => zone(name).getAttribute(STATE)))
      .toEqual(['available', 'available', 'available', 'available']);
    expect(source.hasAttribute('data-ht-pivot-leaving')).toBe(true);

    escape();

    expect(source.hasAttribute('data-ht-pivot-leaving')).toBe(false);
  });

  it('dims a field row dragged from the list', () => {
    mountEditor({});
    begin(row('country'), zone('rows'));

    expect(row('country').hasAttribute('data-ht-pivot-leaving')).toBe(true);

    pointer(zone('rows'), 'pointerup', 20, 0);
  });

  it('a Rows pill is leaving while its field from the list is over Columns', () => {
    mountEditor({ rows: ['region', 'country'] });

    const country = pill('rows', 'country');

    begin(row('country'), zone('columns'));

    expect(country.hasAttribute('data-ht-pivot-leaving')).toBe(true);
    expect(line('columns')).not.toBeNull();

    moveTo(search(), 25);

    expect(country.hasAttribute('data-ht-pivot-leaving')).toBe(false);

    escape();
  });

  it('a new field outside every accepting zone shows "no drop here"', () => {
    mountEditor({});
    begin(row('country'), search());

    expect(ghost()!.getAttribute('data-ht-pivot-drag-state')).toBe('no-drop');
    expect(root.hasAttribute('data-ht-pivot-drag-no-drop')).toBe(true);

    moveTo(zone('rows'), 25);

    expect(ghost()!.hasAttribute('data-ht-pivot-drag-state')).toBe(false);

    escape();

    expect(root.hasAttribute('data-ht-pivot-drag-no-drop')).toBe(false);
  });

  it('a slot that changes nothing shows no line, and a drop there snaps back', () => {
    mountEditor({ rows: ['region', 'country'] });

    const source = pill('rows', 'region');

    begin(source, source);

    expect(root.querySelector('.ht-pivot-drop-line')).toBeNull();

    pointer(source, 'pointerup', 20, 0);

    expect(onChange).not.toHaveBeenCalled();
    expect(anyGhost()!.hasAttribute('data-ht-pivot-drag-returning')).toBe(true);
  });

  it('Escape on a pill drag leaves focus on the label of the pill', () => {
    mountEditor({ rows: ['region', 'country'] });
    (document.activeElement as HTMLElement | null)?.blur();
    begin(pill('rows', 'region'), zone('columns'));
    escape();

    expect((document.activeElement as HTMLElement).dataset.focusId).toBe('chip:rows:region');
    expect(document.activeElement!.classList.contains('ht-pivot-pill__label')).toBe(true);

    pointer(zone('columns'), 'pointerup', 20, 0);
  });

  it('a field row over the zone that already holds it is blocked: no line, "no drop here", the drop snaps back',
    () => {
      mountEditor({ rows: ['region', 'country'] });
      begin(row('region'), zone('rows'));

      expect(zone('rows').getAttribute(STATE)).toBe('blocked');
      expect(line('rows')).toBeNull();
      expect(ghost()!.getAttribute('data-ht-pivot-drag-state')).toBe('no-drop');

      // Columns still takes it (a move, the pill of Rows leaving); Values takes a copy.
      moveTo(zone('columns'), 25);

      expect(zone('columns').getAttribute(STATE)).toBe('target');
      expect(zone('rows').hasAttribute(STATE)).toBe(false);
      expect(ghost()!.hasAttribute('data-ht-pivot-drag-state')).toBe(false);

      moveTo(zone('rows'), 20);
      pointer(zone('rows'), 'pointerup', 20, 0);

      expect(onChange).not.toHaveBeenCalled();
      expect(anyGhost()!.hasAttribute('data-ht-pivot-drag-returning')).toBe(true);
    });

  it('a field row over Filters is blocked when that field already has a filter', () => {
    const onFilter = jest.fn();

    mountEditor({}, { onFilter, filters: [{ field: 'region', summary: 'Europe' }] });
    begin(row('region'), zone('filters'));

    expect(zone('filters').getAttribute(STATE)).toBe('blocked');

    pointer(zone('filters'), 'pointerup', 20, 0);

    expect(onFilter).not.toHaveBeenCalled();

    // Ends the wait for a click after the drag.
    pointer(document.body, 'pointerdown', 0, 0);
    pointer(document.body, 'pointerup', 0, 0);
    begin(row('country'), zone('filters'));

    expect(zone('filters').getAttribute(STATE)).toBe('target');

    escape();
  });

  it('a drop flashes the dropped pill', () => {
    mountEditor({ rows: ['region'] });
    drag(row('country'), zone('rows'));

    const dropped = pills('rows')[1];

    expect(dropped.textContent).toContain('Country');
    expect(dropped.hasAttribute('data-ht-pivot-dropped')).toBe(true);
    expect(anyGhost()).toBeNull();
  });
});
