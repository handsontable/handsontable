import { DragFeedback, flashPill, pillAt } from '../dragFeedback';
import { mountDragEnv, placeRect, stubReducedMotion } from './helpers/dragEnv';
import type { MountedDragEnv } from './helpers/dragEnv';

let stage: HTMLElement;

/**
 * Builds a host with three zones (Rows with two pills, Values empty, Filters empty) and a source pill
 * in Rows.
 *
 * @returns {object}
 */
function build() {
  const host = document.createElement('div');
  const zones: Record<string, HTMLElement> = {};

  ['rows', 'values', 'filters'].forEach((name) => {
    const zoneElement = document.createElement('div');

    zoneElement.dataset.zone = name;

    if (name !== 'filters') {
      const list = document.createElement('span');

      list.className = 'list';
      zoneElement.appendChild(list);
    }

    zones[name] = zoneElement;
    host.appendChild(zoneElement);
  });

  ['a', 'b'].forEach((id) => {
    const pill = document.createElement('span');

    pill.dataset.chip = '';
    pill.id = id;
    zones.rows.firstElementChild?.appendChild(pill);
  });
  stage.appendChild(host);

  const zone = (name: string) => zones[name];
  const source = host.querySelector('#a') as HTMLElement;
  const other = host.querySelector('#b') as HTMLElement;

  return { host, zone, source, other };
}

/**
 * Reads the insertion line of a zone.
 *
 * @param {HTMLElement} zoneElement The zone.
 * @returns {HTMLElement}
 */
function lineOf(zoneElement: HTMLElement): HTMLElement {
  return zoneElement.querySelector('.ht-pivot-drop-line') as HTMLElement;
}

beforeEach(() => {
  stage = document.createElement('div');
  document.body.appendChild(stage);
  stubReducedMotion(false);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  // @ts-expect-error jsdom has no matchMedia; remove the stub.
  delete window.matchMedia;
  stage.remove();
});

describe('DragFeedback', () => {
  let env: MountedDragEnv;

  beforeAll(() => {
    env = mountDragEnv();
  });

  afterAll(() => {
    env.destroy();
  });

  it('should create an aria-hidden ghost with the label and a grip in the themed portal of the grid', () => {
    const { source } = build();
    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [], className: 'host__ghost' });

    expect(feedback.ghost.parentElement).toBe(env.hot.rootPortalElement);
    expect(feedback.ghost.getAttribute('aria-hidden')).toBe('true');
    expect(feedback.ghost.classList).toContain('ht-pivot-pill');
    expect(feedback.ghost.classList).toContain('ht-pivot-drag-ghost');
    expect(feedback.ghost.classList).toContain('host__ghost');
    expect(feedback.ghost.textContent).toBe('Region');
    expect(feedback.ghost.querySelector('.ht-pivot-pill__text')?.textContent).toBe('Region');
    expect(feedback.ghost.firstElementChild?.className).toContain('grip');
    feedback.move(10, 20);
    expect(feedback.ghost.style.transform).toBe('translate(10px, 20px)');
    feedback.end(false);
    expect(feedback.ghost.isConnected).toBe(false);
  });

  it('should keep the ghost inside the viewport', () => {
    const { source } = build();
    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [] });

    placeRect(feedback.ghost, 0, 0, 100, 20);
    feedback.move(window.innerWidth - 10, window.innerHeight - 5);
    expect(feedback.ghost.style.transform)
      .toBe(`translate(${window.innerWidth - 100}px, ${window.innerHeight - 20}px)`);
    feedback.move(5, 5);
    expect(feedback.ghost.style.transform).toBe('translate(5px, 5px)');
    feedback.end(false);
  });

  it('should light every available zone, mark the hovered one as target or blocked, and clear on end', () => {
    const { source, zone } = build();
    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [zone('rows'), zone('filters')] });
    const stateOf = (name: string) => zone(name).getAttribute('data-ht-pivot-drop-state');

    expect(stateOf('rows')).toBe('available');
    expect(stateOf('filters')).toBe('available');
    expect(stateOf('values')).toBeNull();

    feedback.hover(zone('rows'), true);
    expect(stateOf('rows')).toBe('target');
    feedback.hover(zone('values'), false);
    // A zone the pointer left goes back to its state of the whole drag.
    expect(stateOf('rows')).toBe('available');
    expect(stateOf('values')).toBe('blocked');
    feedback.hover(null, false);
    expect(stateOf('values')).toBeNull();

    feedback.hover(zone('values'), false);
    feedback.hover(zone('rows'), true);
    feedback.end(false);
    expect(stage.querySelectorAll('[data-ht-pivot-drop-state]')).toHaveLength(0);
  });

  it('should mark the source and the given pills as leaving, and clear them', () => {
    const { source, other } = build();
    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [] });

    expect(source.hasAttribute('data-ht-pivot-leaving')).toBe(true);
    feedback.setLeaving([other]);
    expect(other.hasAttribute('data-ht-pivot-leaving')).toBe(true);
    feedback.setLeaving([]);
    expect(other.hasAttribute('data-ht-pivot-leaving')).toBe(false);
    expect(source.hasAttribute('data-ht-pivot-leaving')).toBe(true);
    feedback.setLeaving([other]);
    feedback.end(false);
    expect(source.hasAttribute('data-ht-pivot-leaving')).toBe(false);
    expect(other.hasAttribute('data-ht-pivot-leaving')).toBe(false);
  });

  it('should not mark a source that is not leaving', () => {
    const { source } = build();
    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [], leaveSource: false });

    expect(source.hasAttribute('data-ht-pivot-leaving')).toBe(false);
    feedback.end(false);
  });

  it('should draw the insertion line between two pills, after the last one, and remove it on clear', () => {
    const { source, other, zone } = build();
    const rows = zone('rows');
    const [a, b] = [source, other];
    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [rows] });

    placeRect(rows, 10, 100, 300, 50);
    placeRect(a, 20, 110, 80, 30);
    placeRect(b, 108, 110, 80, 30);
    feedback.showLine(rows, [a, b], 1);

    const line = lineOf(rows);

    expect(line.getAttribute('aria-hidden')).toBe('true');
    expect(line.parentElement).toBe(rows);
    // Halfway between the pills (100 and 108), in the zone's own coordinates.
    expect([line.style.left, line.style.top, line.style.height]).toEqual(['94px', '10px', '30px']);
    // Out of the flow: the pills keep their places.
    expect(Array.from(rows.querySelector('.list')?.children ?? [])).toEqual([a, b]);
    feedback.showLine(rows, [a, b], 2);
    expect(rows.querySelectorAll('.ht-pivot-drop-line')).toHaveLength(1);
    expect(line.style.left).toBe('178px');
    feedback.showLine(rows, [a, b], 0);
    expect(line.style.left).toBe('10px');
    feedback.showLine(null);
    expect(stage.querySelector('.ht-pivot-drop-line')).toBeNull();
    feedback.showLine(rows, [a, b], 0);
    expect(lineOf(rows)).not.toBeNull();
    feedback.end(false);
    expect(stage.querySelector('.ht-pivot-drop-line')).toBeNull();
  });

  it('should draw the line of an empty zone at the start of the hint and keep the hint visible', () => {
    const { source, zone } = build();
    const values = zone('values');
    const hint = document.createElement('span');

    hint.className = 'ht-pivot-drop-hint';
    hint.dataset.dropEnd = '';
    values.querySelector('.list')?.appendChild(hint);
    placeRect(values, 0, 200, 300, 50);
    placeRect(hint, 12, 210, 90, 30);

    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [zone('rows'), values] });

    feedback.showLine(values, [], 0);

    const line = lineOf(values);

    expect([line.style.left, line.style.top, line.style.height]).toEqual(['12px', '10px', '30px']);
    // The hint stays, in the flow and visible; the line marks the slot next to it.
    expect(hint.className).toBe('ht-pivot-drop-hint');
    expect(hint.style.cssText).toBe('');
    feedback.end(true);
    expect(hint.className).toBe('ht-pivot-drop-hint');
  });

  it('should draw a horizontal line in a stacked zone (`data-zone-direction="column"`): between pills, ' +
     'after the last, and under the header when empty', () => {
    const { source, other, zone } = build();
    const rows = zone('rows');
    const values = zone('values');
    const [a, b] = [source, other];
    const header = document.createElement('div');
    const add = document.createElement('button');

    rows.dataset.zoneDirection = 'column';
    values.dataset.zoneDirection = 'column';
    add.dataset.dropEnd = '';
    header.appendChild(add);
    values.prepend(header);
    placeRect(rows, 10, 100, 200, 120);
    placeRect(a, 14, 130, 180, 30);
    placeRect(b, 14, 166, 180, 30);
    placeRect(values, 300, 100, 200, 120);
    placeRect(header, 304, 104, 180, 24);

    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [rows, values] });

    feedback.showLine(rows, [a, b], 1);

    const line = lineOf(rows);

    expect(line.classList.contains('ht-pivot-drop-line--horizontal')).toBe(true);
    // Halfway between the pills (160 and 166), across the pill's width, in the zone's coordinates.
    expect([line.style.left, line.style.top, line.style.width, line.style.height])
      .toEqual(['4px', '63px', '180px', '']);
    feedback.showLine(rows, [a, b], 2);
    expect(line.style.top).toBe('96px');
    feedback.showLine(values, [], 0);

    const empty = lineOf(values);

    // Under the header that holds the [data-drop-end] element.
    expect([empty.style.left, empty.style.top, empty.style.width]).toEqual(['4px', '28px', '180px']);
    expect(empty.classList.contains('ht-pivot-drop-line--horizontal')).toBe(true);
    feedback.end(false);
  });

  it('should keep the line of a row zone vertical after a stacked zone showed one', () => {
    const { source, other, zone } = build();
    const rows = zone('rows');
    const values = zone('values');
    const [a, b] = [source, other];

    values.dataset.zoneDirection = 'column';
    placeRect(values, 0, 0, 100, 100);
    placeRect(rows, 10, 100, 300, 50);
    placeRect(a, 20, 110, 80, 30);
    placeRect(b, 108, 110, 80, 30);

    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [rows, values] });

    feedback.showLine(values, [], 0);
    feedback.showLine(rows, [a, b], 1);

    const line = lineOf(rows);

    expect(line.classList.contains('ht-pivot-drop-line--horizontal')).toBe(false);
    expect([line.style.left, line.style.top, line.style.width, line.style.height])
      .toEqual(['94px', '10px', '', '30px']);
    feedback.end(false);
  });

  it('should show the removing and no-drop states on the ghost; no-drop also on the cursor root', () => {
    const { source, host } = build();
    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [], cursorRoot: host });
    const stateOf = () => feedback.ghost.getAttribute('data-ht-pivot-drag-state');

    feedback.setState('removing');
    expect(stateOf()).toBe('removing');
    // The grip turns into the remove icon.
    expect(feedback.ghost.firstElementChild?.className).not.toContain('grip');
    expect(feedback.ghost.textContent).toBe('Region');
    feedback.setState('no-drop');
    expect(stateOf()).toBe('no-drop');
    expect(feedback.ghost.firstElementChild?.className).toContain('grip');
    expect(host.hasAttribute('data-ht-pivot-drag-no-drop')).toBe(true);
    feedback.setState('none');
    expect(stateOf()).toBeNull();
    expect(host.hasAttribute('data-ht-pivot-drag-no-drop')).toBe(false);
    feedback.setState('no-drop');
    feedback.end(false);
    expect(host.hasAttribute('data-ht-pivot-drag-no-drop')).toBe(false);
  });

  it('should snap the ghost back to the source, then remove it', () => {
    jest.useFakeTimers();

    const { source } = build();
    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [] });

    placeRect(source, 40, 60, 80, 30);
    feedback.setState('removing');
    feedback.end(true);
    expect(feedback.ghost.isConnected).toBe(true);
    expect(feedback.ghost.hasAttribute('data-ht-pivot-drag-returning')).toBe(true);
    expect(feedback.ghost.hasAttribute('data-ht-pivot-drag-state')).toBe(false);
    expect(feedback.ghost.style.transform).toBe('translate(40px, 60px)');
    expect(source.hasAttribute('data-ht-pivot-leaving')).toBe(false);
    jest.advanceTimersByTime(250);
    expect(feedback.ghost.isConnected).toBe(false);
  });

  it('should remove the snapped-back ghost and its listener on transitionend', () => {
    const { source } = build();
    const before = env.countListeners();
    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [] });

    feedback.end(true);
    expect(env.countListeners()).toBe(before + 1);
    feedback.ghost.dispatchEvent(new Event('transitionend'));
    expect(feedback.ghost.isConnected).toBe(false);
    expect(env.countListeners()).toBe(before);
  });

  it('should remove the ghost at once under reduced motion, or when the source is gone', () => {
    const { source } = build();

    stubReducedMotion(true);

    const reduced = new DragFeedback(env, { source, label: 'Region', zones: [] });

    reduced.end(true);
    expect(reduced.ghost.isConnected).toBe(false);

    stubReducedMotion(false);

    const detached = new DragFeedback(env, { source, label: 'Region', zones: [] });

    source.remove();
    detached.end(true);
    expect(detached.ghost.isConnected).toBe(false);
  });

  it('should make end idempotent', () => {
    const { source } = build();
    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [] });

    feedback.end(false);
    expect(() => feedback.end(true)).not.toThrow();
  });

  describe('flashPill and pillAt', () => {
    it('should find a config pill by zone and index', () => {
      const { host } = build();

      expect(pillAt(host, 'rows', 1)?.id).toBe('b');
      expect(pillAt(host, 'values', 0)).toBeNull();
    });

    it('should flash the pill for 600 ms', () => {
      jest.useFakeTimers();

      const { host } = build();
      const pill = pillAt(host, 'rows', 0) as HTMLElement;

      flashPill(env, pill);
      expect(pill.hasAttribute('data-ht-pivot-dropped')).toBe(true);
      jest.advanceTimersByTime(599);
      expect(pill.hasAttribute('data-ht-pivot-dropped')).toBe(true);
      jest.advanceTimersByTime(1);
      expect(pill.hasAttribute('data-ht-pivot-dropped')).toBe(false);
      expect(() => flashPill(env, null)).not.toThrow();
    });

    it('should keep a pill that flashes again marked for the full time of the second flash', () => {
      jest.useFakeTimers();

      const { host } = build();
      const pill = pillAt(host, 'rows', 0) as HTMLElement;

      flashPill(env, pill);
      jest.advanceTimersByTime(400);
      flashPill(env, pill);
      jest.advanceTimersByTime(400);
      expect(pill.hasAttribute('data-ht-pivot-dropped')).toBe(true);
      jest.advanceTimersByTime(200);
      expect(pill.hasAttribute('data-ht-pivot-dropped')).toBe(false);
    });
  });
});

describe('DragFeedback in an RTL layout', () => {
  let env: MountedDragEnv;

  beforeAll(() => {
    env = mountDragEnv({ layoutDirection: 'rtl' });
  });

  afterAll(() => {
    env.destroy();
  });

  it('should draw the insertion line on the right of the pill at the slot', () => {
    const { source, other, zone } = build();
    const rows = zone('rows');
    // The pills run right to left: a is the first one, on the right.
    const [a, b] = [source, other];
    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [rows] });

    expect(env.hot.isRtl()).toBe(true);
    placeRect(rows, 10, 100, 300, 50);
    placeRect(a, 220, 110, 80, 30);
    placeRect(b, 132, 110, 80, 30);

    feedback.showLine(rows, [a, b], 0);

    const line = lineOf(rows);

    // Before the first pill: at its right edge (300), in the zone's own coordinates.
    expect([line.style.left, line.style.top, line.style.height]).toEqual(['290px', '10px', '30px']);
    feedback.showLine(rows, [a, b], 1);
    // Halfway between the pills (212 and 220).
    expect(line.style.left).toBe('206px');
    feedback.showLine(rows, [a, b], 2);
    // After the last pill: at its left edge (132).
    expect(line.style.left).toBe('122px');
    feedback.end(false);
  });

  it('should draw the line of an empty zone at the right edge of the hint', () => {
    const { source, zone } = build();
    const values = zone('values');
    const hint = document.createElement('span');

    hint.className = 'ht-pivot-drop-hint';
    values.querySelector('.list')?.appendChild(hint);
    placeRect(values, 0, 200, 300, 50);
    placeRect(hint, 198, 210, 90, 30);

    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [values] });

    feedback.showLine(values, [], 0);
    expect(lineOf(values).style.left).toBe('288px');
    feedback.end(false);
  });

  it('should keep the horizontal line of a stacked zone on the pill', () => {
    const { source, other, zone } = build();
    const rows = zone('rows');
    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [rows] });

    rows.dataset.zoneDirection = 'column';
    placeRect(rows, 10, 100, 200, 120);
    placeRect(source, 14, 130, 180, 30);
    placeRect(other, 14, 166, 180, 30);
    feedback.showLine(rows, [source, other], 1);

    const line = lineOf(rows);

    expect([line.style.left, line.style.top, line.style.width]).toEqual(['4px', '63px', '180px']);
    feedback.end(false);
  });

  it('should put the ghost on the left of the pointer, inside the viewport', () => {
    const { source } = build();
    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [] });

    placeRect(feedback.ghost, 0, 0, 100, 20);
    feedback.move(300, 50);
    expect(feedback.ghost.style.transform).toBe('translate(200px, 50px)');
    feedback.move(40, 50);
    expect(feedback.ghost.style.transform).toBe('translate(0px, 50px)');
    feedback.end(false);
  });

  it('should snap the ghost back onto the right edge of the source', () => {
    const { source } = build();
    const feedback = new DragFeedback(env, { source, label: 'Region', zones: [] });

    placeRect(feedback.ghost, 0, 0, 100, 20);
    placeRect(source, 200, 60, 150, 30);
    feedback.end(true);
    // The source ends at 350; the ghost is 100 wide.
    expect(feedback.ghost.style.transform).toBe('translate(250px, 60px)');
    feedback.ghost.dispatchEvent(new Event('transitionend'));
    expect(feedback.ghost.isConnected).toBe(false);
  });
});
