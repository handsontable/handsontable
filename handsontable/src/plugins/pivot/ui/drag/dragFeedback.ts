import type EventManager from '../../../../eventManager';
import type { HotInstance } from '../../../../core/types';
import { createIcon } from '../../../../themes/engine/icons';
import type { DragEnvironment } from './gesture';
import { prefersReducedMotion } from './flip';

/**
 * The ghost's state: a plain drag, a zone pill that a drop would remove, or a new field with nowhere to go.
 */
export type GhostState = 'none' | 'removing' | 'no-drop';

/**
 * Options of `DragFeedback`.
 */
export interface DragFeedbackOptions {
  /**
   * What is dragged: a zone pill or a field row. The ghost snaps back to it, and it is dimmed
   * (`data-ht-pivot-leaving`) unless `leaveSource` is `false`.
   */
  source: HTMLElement;
  /**
   * The ghost's text.
   */
  label: string;
  /**
   * Every zone that accepts the drag (Filters included when it does): a faint outline for the whole drag.
   */
  zones: HTMLElement[];
  /**
   * `false` keeps the source unmarked. Default `true`.
   */
  leaveSource?: boolean;
  /**
   * Gets `data-ht-pivot-drag-no-drop` (a `not-allowed` cursor) while the ghost shows "no drop here".
   */
  cursorRoot?: HTMLElement;
  /**
   * The host's own class on the ghost (its DOM contract).
   */
  className?: string;
}

/**
 * The classes of the ghost. `ht-pivot-pill` and `ht-pivot-pill__text` are the pill's own (`ui/common/pill.ts`).
 */
const GHOST_CLASSES = ['ht-pivot-pill', 'ht-pivot-drag-ghost'];
const GHOST_TEXT_CLASS = 'ht-pivot-pill__text';
const LINE_CLASS = 'ht-pivot-drop-line';
const HORIZONTAL_LINE_CLASS = 'ht-pivot-drop-line--horizontal';
const HINT_SELECTOR = '.ht-pivot-drop-hint';

/**
 * On the ghost: `removing` or `no-drop`; absent in a plain drag.
 */
const STATE_ATTRIBUTE = 'data-ht-pivot-drag-state';
/**
 * On the ghost while it slides back to the source.
 */
const RETURNING_ATTRIBUTE = 'data-ht-pivot-drag-returning';
/**
 * On the dragged source and on every pill the drop would take out of another zone.
 */
const LEAVING_ATTRIBUTE = 'data-ht-pivot-leaving';
/**
 * On a pill a drop just placed, for the length of its flash.
 */
const DROPPED_ATTRIBUTE = 'data-ht-pivot-dropped';
/**
 * On a zone: `available`, `target` or `blocked`.
 */
const ZONE_STATE_ATTRIBUTE = 'data-ht-pivot-drop-state';
/**
 * On the cursor root while the ghost shows "no drop here".
 */
const CURSOR_NO_DROP_ATTRIBUTE = 'data-ht-pivot-drag-no-drop';

/**
 * The flash after a drop, as long as its CSS animation.
 */
const FLASH_MS = 600;

/**
 * Fallback removal of a returning ghost when no `transitionend` arrives (150 ms slide).
 */
const RETURN_FALLBACK_MS = 200;

/**
 * The running flash of each pill, so a pill that flashes again keeps its mark for the full time. Keyed by
 * the pill and dropped with it, so it holds nothing of a grid.
 */
const flashes = new WeakMap<HTMLElement, object>();

/**
 * Where an insertion line goes, in viewport coordinates. A vertical line has a height, a horizontal one
 * a width.
 */
interface LinePlace {
  x: number;
  top: number;
  width?: number;
  height?: number;
}

/**
 * Every visual of one drag, the same in every pivot UI: a ghost pill in the grid's portal that follows
 * the pointer, an insertion line at the target slot (out of the flow: nothing moves), the zone states
 * (available, target, blocked), the leaving state on the source and on pills the drop would take away,
 * and the snap back on cancel. DOM only: the host keeps the gesture, the hit testing, and the drop
 * rules, and tells this what to show.
 */
export class DragFeedback {
  /**
   * The ghost pill (`aria-hidden`, `position: fixed`).
   */
  readonly ghost: HTMLElement;
  /**
   * The source grid.
   */
  readonly #hot: HotInstance;
  /**
   * The plugin's event manager.
   */
  readonly #eventManager: EventManager;
  /**
   * What is dragged.
   */
  readonly #source: HTMLElement;
  /**
   * The zones that accept the drag.
   */
  readonly #zones: HTMLElement[];
  /**
   * The element that shows the `not-allowed` cursor, or `null`.
   */
  readonly #cursorRoot: HTMLElement | null;
  /**
   * The zone under the pointer, or `null`.
   */
  #hovered: HTMLElement | null = null;
  /**
   * The pills marked as leaving, the source excluded.
   */
  #leaving: HTMLElement[] = [];
  /**
   * The insertion line, or `null` while none shows.
   */
  #line: HTMLElement | null = null;
  /**
   * Where the insertion line shows, or `null`.
   */
  #lineAt: { zone: HTMLElement; index: number } | null = null;
  /**
   * The state the ghost shows.
   */
  #state: GhostState = 'none';
  /**
   * `true` once `end()` ran.
   */
  #ended = false;
  /**
   * The ghost's size and pointer offset, read at the first move.
   */
  #size: { width: number; height: number; offset: number } | null = null;

  /**
   * @param {DragEnvironment} env The grid and the plugin's event manager (a `PivotUiContext` fits).
   * @param {DragFeedbackOptions} options What is dragged and where it can go.
   */
  constructor(env: DragEnvironment, options: DragFeedbackOptions) {
    const { hot } = env;
    const { source } = options;
    const text = hot.rootDocument.createElement('span');

    this.#hot = hot;
    this.#eventManager = env.eventManager;
    this.#source = source;
    this.#zones = options.zones;
    this.#cursorRoot = options.cursorRoot ?? null;

    this.ghost = hot.rootDocument.createElement('div');
    this.ghost.classList.add(...GHOST_CLASSES);

    if (options.className) {
      this.ghost.classList.add(options.className);
    }

    this.ghost.setAttribute('aria-hidden', 'true');
    text.className = GHOST_TEXT_CLASS;
    text.textContent = options.label;
    this.ghost.append(createIcon(hot, 'grip'), text);
    // The portal carries the grid's theme classes, so the ghost needs none of its own.
    hot.rootPortalElement.appendChild(this.ghost);

    if (options.leaveSource !== false) {
      source.setAttribute(LEAVING_ATTRIBUTE, '');
    }

    this.#zones.forEach(zone => zone.setAttribute(ZONE_STATE_ATTRIBUTE, 'available'));
  }

  /**
   * Moves the ghost next to the pointer (`--ht-sizing-size-2` below it, and after it in the inline
   * direction: to the right, or to the left in an RTL layout), kept inside the viewport, so it stays
   * visible over a panel at the window's edge. A transform; its size and the offset are read once.
   *
   * @param {number} x The pointer's X, in viewport coordinates.
   * @param {number} y The pointer's Y, in viewport coordinates.
   */
  move(x: number, y: number): void {
    const rootWindow = this.#hot.rootWindow;
    const { width, height, offset } = this.#readSize();
    const wanted = this.#hot.isRtl() ? x - offset - width : x + offset;
    const left = width > 0 ? Math.max(0, Math.min(wanted, rootWindow.innerWidth - width)) : wanted;
    const top = height > 0 ? Math.max(0, Math.min(y + offset, rootWindow.innerHeight - height)) : y + offset;

    this.ghost.style.transform = `translate(${left}px, ${top}px)`;
  }

  /**
   * Shows "will be removed" (the grip turns into the remove icon), "no drop here" (with a `not-allowed`
   * cursor on the cursor root), or neither.
   *
   * @param {string} state The state to show.
   */
  setState(state: GhostState): void {
    if (state === 'none') {
      this.ghost.removeAttribute(STATE_ATTRIBUTE);
    } else {
      this.ghost.setAttribute(STATE_ATTRIBUTE, state);
    }

    if ((state === 'removing') !== (this.#state === 'removing')) {
      this.ghost.firstElementChild?.replaceWith(createIcon(this.#hot, state === 'removing' ? 'chipClose' : 'grip'));
    }

    this.#state = state;
    this.#cursorRoot?.toggleAttribute(CURSOR_NO_DROP_ATTRIBUTE, state === 'no-drop');
  }

  /**
   * Marks the zone under the pointer: `target` when it takes the drop, `blocked` when not; `null` clears it.
   *
   * @param {HTMLElement|null} zone The zone under the pointer.
   * @param {boolean} accepted Whether the zone takes the drop.
   */
  hover(zone: HTMLElement | null, accepted: boolean): void {
    if (this.#hovered && this.#hovered !== zone) {
      this.#restoreZone(this.#hovered);
    }

    const state = accepted ? 'target' : 'blocked';

    this.#hovered = zone;

    // A repeat writes nothing: a move over the same zone must not touch the DOM.
    if (zone && zone.getAttribute(ZONE_STATE_ATTRIBUTE) !== state) {
      zone.setAttribute(ZONE_STATE_ATTRIBUTE, state);
    }
  }

  /**
   * Shows the insertion line in `zone` at slot `index` among `chips` (the zone's pills, in DOM order):
   * between the pill before and the pill at the slot, after the last pill, or, in an empty zone, at the
   * start of its hint (`.ht-pivot-drop-hint`, which stays visible), else of its `[data-drop-end]`
   * element. In a stacked zone (`data-zone-direction="column"`, the toolbar) the line is horizontal
   * (`ht-pivot-drop-line--horizontal`): between the pills, after the last, or in an empty zone under the
   * zone child that holds `[data-drop-end]` (its header). The line is out of the flow (absolute in the
   * zone), so nothing moves. A `null` zone removes it. A repeat of the same zone and slot does nothing.
   *
   * @param {HTMLElement|null} zone The zone the drop would land in.
   * @param {HTMLElement[]} [chips] The zone's pills, in DOM order.
   * @param {number} [index] The slot among the pills.
   */
  showLine(zone: HTMLElement | null, chips: HTMLElement[] = [], index = 0): void {
    if (!zone) {
      this.#line?.remove();
      this.#line = null;
      this.#lineAt = null;

      return;
    }

    if (this.#lineAt?.zone === zone && this.#lineAt.index === index) {
      return;
    }

    // Reads first: where the line goes, in the zone's padding box.
    const box = zone.getBoundingClientRect();
    const stacked = zone.dataset.zoneDirection === 'column';
    const place = stacked ? stackedLinePlace(zone, chips, index) : linePlace(zone, chips, index, this.#hot.isRtl());
    const line = this.#line ?? this.#createLine();

    line.classList.toggle(HORIZONTAL_LINE_CLASS, stacked);
    // Physical on purpose, in LTR and RTL: the place comes from client rects.
    line.style.left = `${place.x - box.left - zone.clientLeft}px`;
    line.style.top = `${place.top - box.top - zone.clientTop}px`;
    line.style.width = place.width === undefined ? '' : `${place.width}px`;
    line.style.height = place.height === undefined ? '' : `${place.height}px`;

    if (line.parentElement !== zone) {
      zone.appendChild(line);
    }

    this.#line = line;
    this.#lineAt = { zone, index };
  }

  /**
   * Marks the pills a drop at the current slot would take out of another zone (Rows ↔ Columns) as
   * leaving, and clears the ones marked before. The source keeps its own leaving state.
   *
   * @param {HTMLElement[]} pills The pills the drop would take away.
   */
  setLeaving(pills: HTMLElement[]): void {
    this.#leaving
      .filter(el => !pills.includes(el) && el !== this.#source)
      .forEach(el => el.removeAttribute(LEAVING_ATTRIBUTE));
    pills.filter(el => !el.hasAttribute(LEAVING_ATTRIBUTE)).forEach(el => el.setAttribute(LEAVING_ATTRIBUTE, ''));
    this.#leaving = pills;
  }

  /**
   * Ends the drag: clears every zone, line, and leaving state. With `snapBack` (cancel, a drop that
   * changes nothing) the ghost slides back to the source (150 ms) and then goes; at once under
   * reduced motion or when the source is gone. Safe to call twice.
   *
   * @param {boolean} snapBack Whether the ghost slides back to the source.
   */
  end(snapBack: boolean): void {
    if (this.#ended) {
      return;
    }

    this.#ended = true;
    this.#zones.forEach(zone => zone.removeAttribute(ZONE_STATE_ATTRIBUTE));
    this.#hovered?.removeAttribute(ZONE_STATE_ATTRIBUTE);
    this.#hovered = null;
    this.setLeaving([]);
    this.#source.removeAttribute(LEAVING_ATTRIBUTE);
    this.showLine(null);
    this.#cursorRoot?.removeAttribute(CURSOR_NO_DROP_ATTRIBUTE);

    if (!snapBack || !this.#source.isConnected || prefersReducedMotion(this.#hot.rootWindow)) {
      this.ghost.remove();

      return;
    }

    this.#snapBack();
  }

  /**
   * Slides the ghost back onto the source, then removes it. In an RTL layout the two share their right
   * edge, in an LTR one their left edge.
   */
  #snapBack(): void {
    const ghost = this.ghost;
    const rect = this.#source.getBoundingClientRect();
    const left = this.#hot.isRtl() ? rect.right - this.#readSize().width : rect.left;
    let isDone = false;
    const done = (): void => {
      if (!isDone) {
        isDone = true;
        removeListener();
        ghost.remove();
      }
    };
    const removeListener = this.#eventManager.addEventListener(ghost, 'transitionend', done);

    this.#hot._registerTimeout(done, RETURN_FALLBACK_MS);
    this.setState('none');
    ghost.setAttribute(RETURNING_ATTRIBUTE, '');
    // Flush the current position into a frame, so the transform below transitions from it.
    ghost.getBoundingClientRect();
    ghost.style.transform = `translate(${left}px, ${rect.top}px)`;
  }

  /**
   * Reads the ghost's size and its offset from the pointer once.
   *
   * @returns {{width: number, height: number, offset: number}}
   */
  #readSize(): { width: number; height: number; offset: number } {
    if (!this.#size) {
      const rect = this.ghost.getBoundingClientRect();
      const offset = parseFloat(
        this.#hot.rootWindow.getComputedStyle(this.ghost).getPropertyValue('--ht-sizing-size-2')
      ) || 0;

      this.#size = { width: rect.width, height: rect.height, offset };
    }

    return this.#size;
  }

  /**
   * Puts a zone that the pointer left back to its state of the whole drag.
   *
   * @param {HTMLElement} zone The zone.
   */
  #restoreZone(zone: HTMLElement): void {
    if (this.#zones.includes(zone)) {
      zone.setAttribute(ZONE_STATE_ATTRIBUTE, 'available');
    } else {
      zone.removeAttribute(ZONE_STATE_ATTRIBUTE);
    }
  }

  /**
   * Builds the insertion line.
   *
   * @returns {HTMLElement}
   */
  #createLine(): HTMLElement {
    const line = this.#hot.rootDocument.createElement('span');

    line.className = LINE_CLASS;
    line.setAttribute('aria-hidden', 'true');

    return line;
  }
}

/**
 * Reads half of a flex gap of the element's container: the line sits in the middle of the space between
 * items.
 *
 * @param {Element} el An item of the container.
 * @param {string} property The gap to read: `columnGap` or `rowGap`.
 * @returns {number}
 */
function halfGap(el: Element, property: 'columnGap' | 'rowGap'): number {
  const parent = el.parentElement;
  const view = el.ownerDocument.defaultView;

  return parent && view ? (parseFloat(view.getComputedStyle(parent)[property]) || 0) / 2 : 0;
}

/**
 * Returns where the insertion line for slot `index` among `chips` goes, in viewport coordinates: midway
 * between the pill before and the pill at the slot when they share a line, else just before the pill at
 * the slot or just after the last pill; in an empty zone at the start of its hint, else of its
 * `[data-drop-end]` element (or the zone's own box). "Before" is the left side of a pill, and the right
 * side in an RTL layout, where the pills run right to left.
 *
 * @param {HTMLElement} zone The zone.
 * @param {HTMLElement[]} chips The zone's pills, in DOM order.
 * @param {number} index The slot among the pills.
 * @param {boolean} rtl Whether the layout runs right to left.
 * @returns {LinePlace}
 */
function linePlace(zone: HTMLElement, chips: HTMLElement[], index: number, rtl: boolean): LinePlace {
  const at = chips[index];
  const prev = chips[index - 1];
  // The edge a pill starts at and the edge it ends at, and which way "before" points on the X axis.
  const start = rtl ? 'right' : 'left';
  const end = rtl ? 'left' : 'right';
  const back = rtl ? 1 : -1;

  if (at) {
    const r = at.getBoundingClientRect();
    const p = prev?.getBoundingClientRect();
    const sameLine = p !== undefined && Math.abs(p.top - r.top) < r.height / 2;

    return {
      x: sameLine ? (p[end] + r[start]) / 2 : r[start] + (back * halfGap(at, 'columnGap')),
      top: r.top,
      height: r.height,
    };
  }

  if (prev) {
    const p = prev.getBoundingClientRect();

    return { x: p[end] - (back * halfGap(prev, 'columnGap')), top: p.top, height: p.height };
  }

  // Empty zone: the line sits at the start of the hint the user reads (in the toolbar it follows the
  // add button); the only slot is the same either way.
  const marker = zone.querySelector<HTMLElement>(HINT_SELECTOR) ?? zone.querySelector<HTMLElement>('[data-drop-end]');
  const r = (marker ?? zone).getBoundingClientRect();

  return { x: r[start] + (marker ? back * halfGap(marker, 'columnGap') : 0), top: r.top, height: r.height };
}

/**
 * Returns where the horizontal insertion line for slot `index` goes in a stacked zone, in viewport
 * coordinates: midway between the pill before and the pill at the slot, above the first pill, or
 * below the last; in an empty zone under the zone child holding `[data-drop-end]` (its header), else
 * at the top of the zone.
 *
 * @param {HTMLElement} zone The zone.
 * @param {HTMLElement[]} chips The zone's pills, in DOM order.
 * @param {number} index The slot among the pills.
 * @returns {LinePlace}
 */
function stackedLinePlace(zone: HTMLElement, chips: HTMLElement[], index: number): LinePlace {
  const at = chips[index];
  const prev = chips[index - 1];

  if (at) {
    const r = at.getBoundingClientRect();
    const p = prev?.getBoundingClientRect();

    return { x: r.left, top: p ? (p.bottom + r.top) / 2 : r.top - halfGap(at, 'rowGap'), width: r.width };
  }

  if (prev) {
    const p = prev.getBoundingClientRect();

    return { x: p.left, top: p.bottom + halfGap(prev, 'rowGap'), width: p.width };
  }

  let header = zone.querySelector<HTMLElement>('[data-drop-end]');

  while (header && header.parentElement !== zone) {
    header = header.parentElement;
  }

  const r = (header ?? zone).getBoundingClientRect();

  return { x: r.left, top: header ? r.bottom : r.top, width: r.width };
}

/**
 * Returns the config pill at `index` in `zone` under `root` (`[data-zone] [data-chip]`, in config order),
 * or `null`.
 *
 * @param {ParentNode} root The element the zones live under.
 * @param {string} zone The zone's name, as in its `data-zone`.
 * @param {number} index The pill's index in the zone.
 * @returns {HTMLElement|null}
 */
export function pillAt(root: ParentNode, zone: string, index: number): HTMLElement | null {
  return root.querySelectorAll<HTMLElement>(`[data-zone="${zone}"] [data-chip]`)[index] ?? null;
}

/**
 * Flashes a pill that a drop just placed: an accent outline that fades out over 600 ms (static under
 * reduced motion). `null` does nothing.
 *
 * @param {DragEnvironment} env The grid and the plugin's event manager.
 * @param {HTMLElement|null} pill The pill.
 */
export function flashPill(env: DragEnvironment, pill: HTMLElement | null): void {
  if (!pill) {
    return;
  }

  const flash = {};

  pill.removeAttribute(DROPPED_ATTRIBUTE);
  // A reflow restarts the animation when the same pill flashes again.
  pill.getBoundingClientRect();
  pill.setAttribute(DROPPED_ATTRIBUTE, '');
  flashes.set(pill, flash);
  env.hot._registerTimeout(() => {
    if (flashes.get(pill) === flash) {
      pill.removeAttribute(DROPPED_ATTRIBUTE);
      flashes.delete(pill);
    }
  }, FLASH_MS);
}
