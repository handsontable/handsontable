import type { AxisZone, ChipRef, ConfigZone, FieldSource, Zone } from '../common/actions';
import { DragFeedback, pillAt } from '../drag/dragFeedback';
import type { GhostState } from '../drag/dragFeedback';
import { computeDropSlot } from '../drag/dropSlot';
import { restingRect } from '../drag/flip';
import { createPointerDrag } from '../drag/gesture';
import type { DragEnvironment, PointerDrag } from '../drag/gesture';

/**
 * The class of the field list's ghost (its DOM contract).
 */
export const GHOST_CLASS = 'ht-pivot-field-list__ghost';

/**
 * The attribute the field list's root carries during a drag (a `grabbing` cursor).
 */
export const DRAGGING_ATTRIBUTE = 'data-ht-pivot-dragging';

const ZONES_SELECTOR = '.ht-pivot-field-list__zones';

/**
 * What the field list's drag needs from the editor.
 */
export interface DragHandlers {
  /**
   * Returns what a press on `el` would drag, or `null` when it starts no drag.
   */
  sourceOf(el: Element): { source: FieldSource; label: string } | null;
  /**
   * `false` shows the zone as not droppable and ignores a drop there.
   */
  accepts(source: FieldSource, zone: Zone): boolean;
  /**
   * What a drop at `index` in a config zone would do: `null` when it changes nothing (no line, the
   * drop snaps back), else the axis pills it takes out of another zone (shown as leaving).
   */
  preview(source: FieldSource, zone: ConfigZone, index: number): { zone: AxisZone; index: number }[] | null;
  /**
   * Applies a drop at `index` in `zone`.
   */
  drop(source: FieldSource, zone: Zone, index: number, zoneEl: HTMLElement): void;
  /**
   * A zone pill dropped outside every zone (and outside the zones' area): remove it.
   */
  remove(source: ChipRef): void;
}

/**
 * The latest pointer move.
 */
interface Move {
  x: number;
  y: number;
  target: Element | null;
}

/**
 * What one drag carries.
 */
interface Subject {
  source: FieldSource;
  label: string;
  /**
   * The dragged field row or zone pill.
   */
  el: HTMLElement;
}

/**
 * Where the pointer is, read before any write of a move.
 */
interface Target {
  zoneEl: HTMLElement | null;
  accepted: boolean;
  index: number;
  /**
   * The pills a drop would take away, or `null` when the drop changes nothing or has no slot.
   */
  leaving: { zone: AxisZone; index: number }[] | null;
  removing: boolean;
}

/**
 * Returns the insertion slot among the zone's chips (the dragged one included): the shared
 * `computeDropSlot` rule (the wrapped chip line nearest to the pointer, then the midpoint on X), so a
 * pointer over the zone label, past the chips, drops at the end, not at the start. Rects are read
 * where the chips rest (`restingRect`); the insertion line is out of the flow, so it never moves them.
 *
 * @param {HTMLElement} zoneEl The zone under the pointer.
 * @param {number} x The pointer's X, in viewport coordinates.
 * @param {number} y The pointer's Y, in viewport coordinates.
 * @param {boolean} rtl Whether the layout is right-to-left.
 * @returns {number}
 */
function slotAt(zoneEl: HTMLElement, x: number, y: number, rtl: boolean): number {
  const chips = [...zoneEl.querySelectorAll<HTMLElement>('[data-chip]')].map(restingRect);
  // The pointer is over the zone (a hit test found it), so the zone always contains it here.
  const rect = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };

  return computeDropSlot([{ zone: 0, rect, chips, rtl }], x, y, null)?.index ?? chips.length;
}

/**
 * Drag and drop of the field list on top of the shared `createPointerDrag` gesture (threshold, one
 * pointer, capture, cancel set, one move per animation frame, post-drag click guard), with the shared
 * `DragFeedback` visuals: ghost, insertion line, zone states, leaving, snap back. A drop target is an
 * element with `data-zone`; its chips are `[data-chip]` elements, used to find the insertion slot. A
 * zone pill dragged away from the zones shows "will be removed" on the ghost, and a drop there removes
 * it; a field row there shows "no drop here". Each move reads layout first, then writes.
 */
export class FieldListDrag {
  /**
   * The grid and the plugin's event manager.
   */
  readonly #env: DragEnvironment;
  /**
   * The field list's root.
   */
  readonly #root: HTMLElement;
  /**
   * The editor's callbacks.
   */
  readonly #handlers: DragHandlers;
  /**
   * The shared gesture.
   */
  readonly #gesture: PointerDrag;
  /**
   * What is dragged, or `null`.
   */
  #subject: Subject | null = null;
  /**
   * The visuals of the drag in progress, or `null`.
   */
  #feedback: DragFeedback | null = null;
  /**
   * The zone under the pointer, or `null`.
   */
  #zoneEl: HTMLElement | null = null;
  /**
   * The slot under the pointer.
   */
  #index = 0;
  /**
   * `true` when a drop at the current slot changes the config (a line shows).
   */
  #changes = false;
  /**
   * Whether each zone accepts the drag, asked once per drag.
   */
  readonly #accepted = new Map<Zone, boolean>();
  /**
   * `true` while a zone pill is outside every zone: the ghost shows "will be removed", a drop removes it.
   */
  #removing = false;

  /**
   * @param {DragEnvironment} env The grid and the plugin's event manager (a `PivotUiContext` fits).
   * @param {HTMLElement} root The field list's root.
   * @param {DragHandlers} handlers The editor's callbacks.
   */
  constructor(env: DragEnvironment, root: HTMLElement, handlers: DragHandlers) {
    this.#env = env;
    this.#root = root;
    this.#handlers = handlers;
    this.#gesture = createPointerDrag<Subject>(env, root, {
      start: (target) => {
        const found = handlers.sourceOf(target);
        const el = target.closest<HTMLElement>('[data-drag]');

        return found && el ? { ...found, el } : null;
      },
      begin: subject => this.#begin(subject),
      move: (_, event) => this.#onMove({ x: event.clientX, y: event.clientY, target: event.target as Element | null }),
      drop: subject => this.#drop(subject),
      cancel: () => this.#clear(true),
    });
  }

  /**
   * Cancels a drag in progress and removes every listener.
   */
  destroy(): void {
    this.#gesture.destroy();
    this.#clear(false);
  }

  /**
   * Cancels a drag in progress without dropping.
   */
  cancel(): void {
    this.#gesture.cancel();
    this.#clear(true);
  }

  /**
   * Starts the visuals of a drag.
   *
   * @param {Subject} subject What is dragged.
   */
  #begin(subject: Subject): void {
    this.#subject = subject;
    this.#root.setAttribute(DRAGGING_ATTRIBUTE, '');

    const zones = [...this.#root.querySelectorAll<HTMLElement>('[data-zone]')].filter(el => this.#accepts(el));

    this.#feedback = new DragFeedback(this.#env, {
      source: subject.el,
      label: subject.label,
      zones,
      cursorRoot: this.#root,
      className: GHOST_CLASS,
    });
  }

  /**
   * Reads where the pointer is: the zone, whether it accepts the drag, the slot, and what a drop
   * there would do.
   *
   * @param {Subject} subject What is dragged.
   * @param {Move} move The pointer move.
   * @returns {Target}
   */
  #targetOf(subject: Subject, move: Move): Target {
    const hit = this.#elementAt(move);
    const zoneEl = this.#zoneAt(hit);
    const accepted = zoneEl ? this.#accepts(zoneEl) : false;
    const zone = zoneEl?.dataset.zone as Zone | undefined;
    const slotted = zoneEl !== null && accepted && zone !== 'filters';
    const index = slotted ? slotAt(zoneEl, move.x, move.y, this.#env.hot.isRtl()) : 0;

    return {
      zoneEl,
      accepted,
      index,
      leaving: slotted ? this.#handlers.preview(subject.source, zone as ConfigZone, index) : null,
      // Between two zones (their gaps) is not outside: only away from the zones' area removes.
      removing: subject.source.zone !== 'list' && !zoneEl && !hit?.closest(ZONES_SELECTOR),
    };
  }

  /**
   * Handles the latest pointer move: every layout read (hit test, chip rects) before any write.
   *
   * @param {Move} move The pointer move.
   */
  #onMove(move: Move): void {
    const subject = this.#subject;
    const feedback = this.#feedback;

    if (!subject || !feedback) {
      return;
    }

    const { zoneEl, accepted, index, leaving, removing } = this.#targetOf(subject, move);
    let state: GhostState = 'none';

    if (removing) {
      state = 'removing';
    } else if (subject.source.zone === 'list' && !accepted) {
      state = 'no-drop';
    }

    feedback.move(move.x, move.y);
    feedback.hover(zoneEl, accepted);
    feedback.setState(state);
    feedback.setLeaving((leaving ?? [])
      .map(pill => pillAt(this.#root, pill.zone, pill.index))
      .filter((el): el is HTMLElement => el !== null));

    if (zoneEl && leaving) {
      feedback.showLine(zoneEl, [...zoneEl.querySelectorAll<HTMLElement>('[data-chip]')], index);
    } else {
      feedback.showLine(null);
    }

    this.#zoneEl = zoneEl;
    this.#index = index;
    this.#changes = leaving !== null;
    this.#removing = removing;
  }

  /**
   * Ends the drag with a drop: removes the pill, places the field, or snaps back.
   *
   * @param {Subject} subject What is dragged.
   */
  #drop(subject: Subject): void {
    const zoneEl = this.#zoneEl;
    const index = this.#index;
    const accepted = zoneEl ? this.#accepts(zoneEl) : false;
    const removing = this.#removing;
    const zone = zoneEl?.dataset.zone as Zone | undefined;
    const lands = zoneEl !== null && accepted && (zone === 'filters' || this.#changes);

    this.#clear(!removing && !lands);

    if (removing && subject.source.zone !== 'list') {
      this.#handlers.remove(subject.source);
    } else if (lands) {
      this.#handlers.drop(subject.source, zone as Zone, index, zoneEl);
    }
  }

  /**
   * Ends the drag's visuals (the ghost snaps back to the source with `snapBack`) and resets its state.
   *
   * @param {boolean} snapBack Whether the ghost returns to the source.
   */
  #clear(snapBack: boolean): void {
    this.#feedback?.end(snapBack);

    // The press focused the pill's label; a snap back keeps focus there on purpose, as a keyboard
    // user expects after Escape (the ring wraps the whole pill).
    if (snapBack && this.#subject) {
      this.#subject.el.querySelector<HTMLElement>('[data-focus-id^="chip:"]')?.focus({ preventScroll: true });
    }

    this.#feedback = null;
    this.#subject = null;
    this.#zoneEl = null;
    this.#index = 0;
    this.#changes = false;
    this.#removing = false;
    this.#accepted.clear();
    this.#root.removeAttribute(DRAGGING_ATTRIBUTE);
  }

  /**
   * Returns the element under the pointer.
   *
   * @param {Move} move The pointer move.
   * @returns {Element|null}
   */
  #elementAt(move: Move): Element | null {
    const { rootDocument } = this.#env.hot;
    // Touch pointers are implicitly captured by the start element, so the event target does not follow
    // the finger. jsdom has no `elementFromPoint`; there the target is the element under the pointer.
    const hit = typeof rootDocument.elementFromPoint === 'function'
      ? rootDocument.elementFromPoint(move.x, move.y) : null;

    return hit ?? move.target;
  }

  /**
   * Returns the zone of the field list that holds `el`, or `null`.
   *
   * @param {Element|null} el The element under the pointer.
   * @returns {HTMLElement|null}
   */
  #zoneAt(el: Element | null): HTMLElement | null {
    const zoneEl = el?.closest<HTMLElement>('[data-zone]') ?? null;

    return zoneEl && this.#root.contains(zoneEl) ? zoneEl : null;
  }

  /**
   * Tells whether a zone accepts the drag in progress.
   *
   * @param {HTMLElement} zoneEl The zone.
   * @returns {boolean}
   */
  #accepts(zoneEl: HTMLElement): boolean {
    const zone = zoneEl.dataset.zone as Zone;
    const subject = this.#subject;

    if (!subject) {
      return false;
    }

    if (!this.#accepted.has(zone)) {
      this.#accepted.set(zone, this.#handlers.accepts(subject.source, zone));
    }

    return this.#accepted.get(zone) as boolean;
  }
}
