import type { AxisZone, ChipRef, ConfigZone, Zone } from '../common/actions';
import { DragFeedback, pillAt } from '../drag/dragFeedback';
import { computeDropSlot } from '../drag/dropSlot';
import type { DropSlot, SlotZone } from '../drag/dropSlot';
import { restingRect } from '../drag/flip';
import { createPointerDrag } from '../drag/gesture';
import type { DragEnvironment, PointerDrag } from '../drag/gesture';

/**
 * What the chip drag needs from the bar.
 */
export interface ChipDragHandlers {
  /**
   * Tells whether a zone takes the chip. A zone that does not is not lit at drag start.
   */
  accepts(source: ChipRef, zone: ConfigZone): boolean;
  /**
   * What a drop at `index` (a `dropInto` slot: counted in the zone's current list) would do: `null`
   * when it changes nothing (no line, the drop snaps back), else the axis pills it takes out of
   * another zone (shown as leaving).
   */
  preview(source: ChipRef, zone: ConfigZone, index: number): { zone: AxisZone; index: number }[] | null;
  /**
   * Commits a drop. `index` is a `dropInto` slot: counted in the zone's current list.
   */
  commit(source: ChipRef, zone: ConfigZone, index: number): void;
  /**
   * A drop on the Filters zone: opens the filter of the chip's field at `anchor`.
   */
  filter(source: ChipRef, anchor: HTMLElement): void;
  /**
   * A drop outside the bar: removes the chip.
   */
  remove(source: ChipRef): void;
}

/**
 * The chip a gesture drags.
 */
interface Subject {
  /**
   * The pill.
   */
  group: HTMLElement;
  /**
   * What the pill stands for.
   */
  source: ChipRef;
  /**
   * The chip's slot among its zone's chips at the start (the dragged one left out, as the slots of
   * `computeDropSlot`).
   */
  originSlot: DropSlot<ConfigZone>;
}

/**
 * On the bar from a press on a chip to its release: the cursor is `grabbing`.
 */
export const PRESSING_ATTRIBUTE = 'data-ht-pivot-pressing';
/**
 * On the bar while a chip is dragged.
 */
export const DRAGGING_ATTRIBUTE = 'data-ht-pivot-dragging';

const GHOST_CLASS = 'ht-pivot-toolbar__ghost';
const PILL_TEXT_SELECTOR = '.ht-pivot-pill__text';

/**
 * Parses a `data-chip` value (`zone:key`). Value chips are keyed by index.
 *
 * @param {string} value The attribute value.
 * @returns {ChipRef|null}
 */
function chipRef(value: string): ChipRef | null {
  const at = value.indexOf(':');
  const zone = value.slice(0, at);
  const key = value.slice(at + 1);

  if (zone === 'values') {
    return { zone, index: Number(key) };
  }

  return zone === 'rows' || zone === 'columns' ? { zone, field: key } : null;
}

/**
 * Maps a `computeDropSlot` index (the dragged chip left out) to a `dropInto` slot in the chip's own zone.
 *
 * @param {Subject} subject The dragged chip.
 * @param {DropSlot} slot The slot under the pointer.
 * @returns {number}
 */
function configIndex(subject: Subject, slot: DropSlot<ConfigZone>): number {
  return slot.zone === subject.source.zone && slot.index >= subject.originSlot.index ? slot.index + 1 : slot.index;
}

/**
 * Tells whether a point is outside a rectangle.
 *
 * @param {DOMRect} rect The rectangle.
 * @param {number} x The client X.
 * @param {number} y The client Y.
 * @returns {boolean}
 */
function isOutside(rect: DOMRect, x: number, y: number): boolean {
  return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom;
}

/**
 * Drags Rows, Columns, and Values chips within and between those zones, with the shared drag feedback
 * (`DragFeedback`): a ghost follows the pointer, an insertion line marks the target slot (nothing
 * moves), every accepting zone gets a faint outline, and the source pill stays in place, dimmed. A
 * release commits one config change through `handlers.commit`. Outside the bar the ghost shows "will be
 * removed" and a release removes the chip (`handlers.remove`); a cancel and a drop that changes nothing
 * snap the ghost back. The gesture (threshold, capture, cancel set, the click after a drag) is
 * `createPointerDrag`'s; a chip is a `[data-chip]` pill in a `[data-zone]`, dragged by its
 * `[data-drag-handle]` label. A zone marked `data-zone-direction="column"` stacks its chips: slots go
 * by their Y midpoint.
 */
export class ChipDrag {
  /**
   * The grid and the plugin's event manager.
   */
  #env: DragEnvironment;
  /**
   * The bar.
   */
  #root: HTMLElement;
  /**
   * What the bar does with a drop.
   */
  #handlers: ChipDragHandlers;
  /**
   * The pointer gesture on the bar.
   */
  #gesture: PointerDrag;
  /**
   * The dragged chip, from the first move past the threshold.
   */
  #subject: Subject | null = null;
  /**
   * The visuals of the drag in progress.
   */
  #feedback: DragFeedback | null = null;
  /**
   * The slot under the pointer at the last move (any zone, accepted or not), for hysteresis.
   */
  #seen: DropSlot<Zone> | null = null;
  /**
   * The accepted slot a drop commits to, when it changes the config.
   */
  #target: DropSlot<ConfigZone> | null = null;
  /**
   * The answers of `handlers.accepts` for the drag in progress.
   */
  #accepted = new Map<ConfigZone, boolean>();
  /**
   * `true` while the pointer is outside the bar: the ghost shows "will be removed", and a drop removes
   * the chip.
   */
  #removing = false;
  /**
   * Remove the release listeners of a press.
   */
  #pressListeners: (() => void)[] = [];

  /**
   * @param {DragEnvironment} env The grid and the plugin's event manager (a `PivotUiContext` fits).
   * @param {HTMLElement} root The bar.
   * @param {ChipDragHandlers} handlers What the bar does with a drop.
   */
  constructor(env: DragEnvironment, root: HTMLElement, handlers: ChipDragHandlers) {
    this.#env = env;
    this.#root = root;
    this.#handlers = handlers;
    this.#gesture = createPointerDrag<Subject>(env, root, {
      start: target => this.#start(target),
      begin: (subject, event) => this.#begin(subject, event),
      move: (_subject, event) => this.#update(event.clientX, event.clientY),
      drop: (subject, event) => this.#drop(subject, event),
      cancel: () => this.#end(true),
    });
  }

  /**
   * `true` while a chip is dragged.
   *
   * @returns {boolean}
   */
  get dragging(): boolean {
    return this.#subject !== null;
  }

  /**
   * Cancels a drag in progress: the ghost snaps back to the chip.
   */
  cancel(): void {
    if (this.#gesture.dragging) {
      this.#gesture.cancel();
    } else if (this.#subject) {
      this.#end(true);
    }
  }

  /**
   * Cancels a drag in progress and removes every listener.
   */
  destroy(): void {
    this.cancel();
    this.#gesture.destroy();
    this.#unpress();
  }

  /**
   * Returns the drag subject of a press: the chip whose label was pressed, or `null`.
   *
   * @param {Element} target The element the press landed on.
   * @returns {Subject|null}
   */
  #start(target: Element): Subject | null {
    const handle = target.closest<HTMLElement>('[data-drag-handle]');
    const group = handle ? handle.closest<HTMLElement>('[data-chip]') : null;
    const zoneEl = group ? group.closest<HTMLElement>('[data-zone]') : null;
    const source = group ? chipRef(group.dataset.chip ?? '') : null;

    if (!group || !zoneEl || !source || !this.#root.contains(group)) {
      return null;
    }

    this.#press();

    return { group, source, originSlot: { zone: source.zone, index: this.#chips(zoneEl).indexOf(group) } };
  }

  /**
   * The drag begins: the ghost shows, and the zones that take the chip light up.
   *
   * @param {Subject} subject The dragged chip.
   * @param {PointerEvent} event The move that passed the threshold.
   */
  #begin(subject: Subject, event: PointerEvent): void {
    const zones = this.#zoneEls().filter((el) => {
      const zone = el.dataset.zone as Zone;

      return zone === 'filters' || this.#accepts(subject.source, zone);
    });
    const text = subject.group.querySelector(PILL_TEXT_SELECTOR);

    this.#subject = subject;
    this.#seen = null;
    this.#target = null;
    this.#removing = false;
    this.#root.setAttribute(DRAGGING_ATTRIBUTE, '');
    this.#feedback = new DragFeedback(this.#env, {
      source: subject.group,
      label: text ? text.textContent ?? '' : '',
      zones,
      className: GHOST_CLASS,
    });
    this.#update(event.clientX, event.clientY);
  }

  /**
   * Reads the geometry of every zone for `computeDropSlot`.
   *
   * @param {HTMLElement[]} zoneEls The zones.
   * @param {Subject} subject The dragged chip.
   * @returns {SlotZone[]}
   */
  #geometry(zoneEls: HTMLElement[], subject: Subject): SlotZone<Zone>[] {
    const rtl = this.#env.hot.isRtl();

    return zoneEls.map(el => ({
      zone: el.dataset.zone as Zone,
      rect: restingRect(el),
      chips: el.dataset.zone === 'filters' ? [] : this.#others(el, subject).map(restingRect),
      // The zones of the bar stack their pills: slots by the Y midpoint.
      direction: el.dataset.zoneDirection === 'column' ? 'column' : 'row',
      rtl,
    }));
  }

  /**
   * Handles a pointer position: outside the bar the ghost shows "will be removed"; inside, finds the
   * slot under it, shows the insertion line there when the zone takes the chip and the drop changes
   * something, and marks a zone that rejects it as blocked. Every read (rects) comes before the writes.
   *
   * @param {number} x The client X.
   * @param {number} y The client Y.
   */
  #update(x: number, y: number): void {
    const subject = this.#subject;
    const feedback = this.#feedback;

    if (!subject || !feedback) {
      return;
    }

    const outside = isOutside(this.#root.getBoundingClientRect(), x, y);
    const zoneEls = this.#zoneEls();
    const hit = outside ? null : computeDropSlot(this.#geometry(zoneEls, subject), x, y, this.#seen);
    const zoneEl = hit ? zoneEls.find(el => el.dataset.zone === hit.zone) ?? null : null;
    const slot = this.#acceptedSlot(subject, hit);
    const leaving = slot ? this.#handlers.preview(subject.source, slot.zone, configIndex(subject, slot)) : null;

    this.#seen = hit;
    this.#removing = outside;
    this.#target = leaving ? slot : null;
    feedback.move(x, y);
    feedback.setState(outside ? 'removing' : 'none');
    feedback.hover(zoneEl, hit !== null && (hit.zone === 'filters' || slot !== null));
    feedback.setLeaving(
      (leaving ?? []).map(pill => pillAt(this.#root, pill.zone, pill.index)).filter(el => el !== null)
    );

    if (slot && leaving && zoneEl) {
      feedback.showLine(zoneEl, this.#others(zoneEl, subject), slot.index);
    } else {
      feedback.showLine(null);
    }
  }

  /**
   * Returns the slot under the pointer when its zone is a config zone that takes the chip.
   *
   * @param {Subject} subject The dragged chip.
   * @param {DropSlot|null} hit The slot under the pointer.
   * @returns {DropSlot|null}
   */
  #acceptedSlot(subject: Subject, hit: DropSlot<Zone> | null): DropSlot<ConfigZone> | null {
    if (!hit || hit.zone === 'filters' || !this.#accepts(subject.source, hit.zone)) {
      return null;
    }

    return { zone: hit.zone, index: hit.index };
  }

  /**
   * The release: removes the chip (outside the bar), opens its filter (over Filters), or commits the
   * drop.
   *
   * @param {Subject} subject The dragged chip.
   * @param {PointerEvent} event The release event.
   */
  #drop(subject: Subject, event: PointerEvent): void {
    // The last move may still wait for its frame; the release decides the slot.
    this.#update(event.clientX, event.clientY);

    const target = this.#target;
    const removing = this.#removing;
    const filtersEl = this.#seen?.zone === 'filters'
      ? this.#zoneEls().find(el => el.dataset.zone === 'filters') ?? null
      : null;
    const lands = removing || filtersEl !== null || target !== null;

    this.#end(!lands);

    if (removing) {
      this.#handlers.remove(subject.source);
    } else if (filtersEl) {
      this.#handlers.filter(subject.source, filtersEl);
    } else if (target) {
      this.#handlers.commit(subject.source, target.zone, configIndex(subject, target));
    }
  }

  /**
   * Ends the visuals of the drag (the ghost snaps back with `snapBack`) and resets its state. The bar
   * re-renders after a commit.
   *
   * @param {boolean} snapBack Whether the ghost slides back to the chip.
   */
  #end(snapBack: boolean): void {
    this.#feedback?.end(snapBack);

    // The press focused the pill's label; a snap back keeps the focus there on purpose, as a keyboard
    // user expects after Escape (the ring goes around the whole pill).
    if (snapBack && this.#subject) {
      this.#subject.group.querySelector<HTMLElement>('[data-focus-id^="chip:"]')?.focus({ preventScroll: true });
    }

    this.#feedback = null;
    this.#root.removeAttribute(DRAGGING_ATTRIBUTE);
    this.#unpress();
    this.#subject = null;
    this.#seen = null;
    this.#target = null;
    this.#removing = false;
    this.#accepted.clear();
  }

  /**
   * Tells whether a zone takes the chip, asking the bar once per drag and zone.
   *
   * @param {ChipRef} source The dragged chip.
   * @param {ConfigZone} zone The zone.
   * @returns {boolean}
   */
  #accepts(source: ChipRef, zone: ConfigZone): boolean {
    let accepted = this.#accepted.get(zone);

    if (accepted === undefined) {
      accepted = this.#handlers.accepts(source, zone);
      this.#accepted.set(zone, accepted);
    }

    return accepted;
  }

  /**
   * Marks the bar as pressed until the pointer is released anywhere.
   */
  #press(): void {
    const { eventManager, hot } = this.#env;

    this.#unpress();
    this.#root.setAttribute(PRESSING_ATTRIBUTE, '');
    this.#pressListeners = [
      eventManager.addEventListener(hot.rootDocument, 'pointerup', this.#unpress, true),
      eventManager.addEventListener(hot.rootDocument, 'pointercancel', this.#unpress, true),
    ];
  }

  /**
   * Ends the pressed state of the bar.
   */
  #unpress = (): void => {
    this.#root.removeAttribute(PRESSING_ATTRIBUTE);
    this.#pressListeners.splice(0).forEach(remove => remove());
  };

  /**
   * Returns the zones of the bar.
   *
   * @returns {HTMLElement[]}
   */
  #zoneEls(): HTMLElement[] {
    return Array.from(this.#root.querySelectorAll<HTMLElement>('[data-zone]'));
  }

  /**
   * Returns the draggable chips of a zone.
   *
   * @param {Element} zoneEl The zone.
   * @returns {HTMLElement[]}
   */
  #chips(zoneEl: Element): HTMLElement[] {
    return Array.from(zoneEl.querySelectorAll<HTMLElement>('[data-chip]'));
  }

  /**
   * Returns the chips of a zone without the dragged one: the slots of `computeDropSlot`.
   *
   * @param {Element} zoneEl The zone.
   * @param {Subject} subject The dragged chip.
   * @returns {HTMLElement[]}
   */
  #others(zoneEl: Element, subject: Subject): HTMLElement[] {
    return this.#chips(zoneEl).filter(chip => chip !== subject.group);
  }
}
