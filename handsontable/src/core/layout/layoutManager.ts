import { throwWithCause } from '../../helpers/errors';
import { DomSlot } from './domSlot';
import {
  LAYOUT_SLOTS,
  SLOT_ITEM_CLASS,
  GRID_REPLACEMENT_CLASS,
  GRID_REPLACEMENT_ACTIVE_CLASS,
  GRID_REPLACED_CLASS,
  getSlotFilledClassName,
  type LayoutSlotName,
  type LayoutSide,
} from './constants';

/**
 * Mirrors the slot's fill state onto its parent (the root wrapper) as a `ht-slot-<name>-filled`
 * class. "Filled" is derived from the DOM — at least one direct `.ht-slot-element` child — not
 * from the registration registry, because foreign nodes (the license notification) carry the
 * slot-item class without registering. The class replaces the former
 * `.ht-root-wrapper:has(> .ht-slot-<name> > .ht-slot-element)` selectors, whose `:has()` made
 * every grid DOM mutation trigger a style invalidation scaled to the whole host page.
 *
 * @param {LayoutSlotName} name The slot name.
 * @param {HTMLElement} slotElement The slot container element.
 * @returns {void}
 */
export function refreshSlotFilledState(name: LayoutSlotName, slotElement: HTMLElement): void {
  const wrapper = slotElement.parentElement;

  if (!wrapper) {
    return;
  }

  const isFilled = slotElement.querySelector(`:scope > .${SLOT_ITEM_CLASS}`) !== null;

  wrapper.classList.toggle(getSlotFilledClassName(name), isFilled);
}

/**
 * User-facing layout configuration: an ordered list of element keys per user-orderable slot. The
 * shape derives from {@link LayoutSide}, so introducing a new slot extends it automatically.
 *
 * The overlays layer is intentionally absent: it renders like the grid (a fixed internal element),
 * not a slot users reorder at runtime.
 */
export type LayoutConfig = { [K in LayoutSide]?: string[] };

/**
 * Options accepted by {@link LayoutManager#register}.
 */
export interface LayoutRegisterOptions {
  side: LayoutSide;
  weight?: number;
}

/**
 * Owns one {@link DomSlot} per orderable wrapper slot and applies the `layout` setting to them.
 */
export class LayoutManager {
  /**
   * The slots keyed by their name.
   *
   * @type {Map<LayoutSlotName, DomSlot>}
   */
  #slots: Map<LayoutSlotName, DomSlot>;

  /**
   * The grid area element (`.ht-grid`), or `null` when the manager was built without one.
   *
   * @type {HTMLElement | null}
   */
  #gridElement: HTMLElement | null;

  /**
   * The elements registered as replacements of the grid area, keyed by their registration key.
   *
   * @type {Map<string, HTMLElement>}
   */
  #gridReplacements: Map<string, HTMLElement> = new Map();

  /**
   * The key of the grid replacement that is shown, or `null` while the grid itself is shown.
   *
   * @type {string | null}
   */
  #activeGridReplacement: string | null = null;

  /**
   * Called after a grid replacement is shown or hidden.
   *
   * @type {Function}
   */
  #onGridReplacementChange: () => void;

  /**
   * @param {Record<LayoutSlotName, HTMLElement>} elements The slot container elements, keyed by slot name.
   * @param {object} [options] Manager options.
   * @param {Function} [options.onSlotContentChange] Called with the slot name after an element is
   * registered into or unregistered from that slot, or after the slot is cleared (on destroy).
   * @param {HTMLElement} [options.gridElement] The grid area element (`.ht-grid`). Needed only for the
   * grid replacement methods.
   * @param {Function} [options.onGridReplacementChange] Called after a grid replacement is shown or
   * hidden, so the owner can lay out what followed the table (the top and bottom slots).
   */
  constructor(
    elements: Record<LayoutSlotName, HTMLElement>,
    { onSlotContentChange = () => {}, gridElement = null, onGridReplacementChange = () => {} }: {
      onSlotContentChange?: (name: LayoutSlotName) => void;
      gridElement?: HTMLElement | null;
      onGridReplacementChange?: () => void;
    } = {},
  ) {
    this.#gridElement = gridElement;
    this.#onGridReplacementChange = onGridReplacementChange;
    this.#slots = new Map(
      (Object.keys(elements) as LayoutSlotName[]).map(name => [
        name,
        new DomSlot(elements[name], {
          itemClass: SLOT_ITEM_CLASS,
          onContentChange: () => {
            refreshSlotFilledState(name, elements[name]);
            onSlotContentChange(name);
          },
        }),
      ])
    );
  }

  /**
   * Returns the slot registered under the given name.
   *
   * @param {LayoutSlotName} name The slot name.
   * @returns {DomSlot} The slot.
   */
  getSlot(name: LayoutSlotName): DomSlot {
    const slot = this.#slots.get(name);

    if (!slot) {
      throwWithCause(`Unknown layout slot "${name}".`);
    }

    return slot as DomSlot;
  }

  /**
   * Registers an element into a slot, owning both its DOM placement and its ordering. The element
   * is appended to the slot container in resolved order, so a contributor does not place it in the
   * DOM itself. Re-registering under the same key replaces the previous element.
   *
   * Each contributor owns its weight (lower comes first); pick weights with gaps (multiples of 100)
   * to leave room between contributors.
   *
   * @param {string} key The registration key (also used to remove and to order via the `layout` setting).
   * @param {HTMLElement} element The element to place.
   * @param {LayoutRegisterOptions} options The target slot and ordering weight.
   * @returns {void}
   */
  register(key: string, element: HTMLElement, { side, weight = 0 }: LayoutRegisterOptions): void {
    this.getSlot(side).add(key, element, weight);
  }

  /**
   * Unregisters a key from a slot and detaches its element from the DOM.
   *
   * @param {string} key The registration key.
   * @param {LayoutSide} side The slot the key was registered into.
   * @returns {void}
   */
  unregister(key: string, side: LayoutSide): void {
    this.getSlot(side).remove(key);
  }

  /**
   * Applies the per-slot key order from a layout configuration.
   *
   * @param {LayoutConfig} [config={}] The layout configuration.
   * @returns {void}
   */
  applyConfig(config: LayoutConfig = {}): void {
    Object.values(LAYOUT_SLOTS).forEach(side => this.getSlot(side).setOrder(config?.[side] ?? []));
  }

  /**
   * Registers an element that can take the place of the grid (the table area) while the root wrapper
   * and every slot stay where they are. The element is appended to the grid area and stays hidden
   * until {@link LayoutManager#showGridReplacement} shows it. Re-registering under the same key
   * replaces the previous element.
   *
   * A replacement is not a slot: it takes no room of its own, it is not orderable through the
   * `layout` setting, and at most one is shown at a time.
   *
   * @param {string} key The registration key.
   * @param {HTMLElement} element The element to place in the grid area.
   * @returns {void}
   */
  registerGridReplacement(key: string, element: HTMLElement): void {
    const gridElement = this.#getGridElement();

    if (this.#gridReplacements.has(key)) {
      this.unregisterGridReplacement(key);
    }

    element.classList.add(GRID_REPLACEMENT_CLASS);
    gridElement.appendChild(element);
    this.#gridReplacements.set(key, element);
  }

  /**
   * Unregisters a grid replacement and detaches its element. The grid is shown again when the
   * replacement was the one shown. An unknown key is ignored, so a teardown that runs after
   * {@link LayoutManager#destroy} stays safe.
   *
   * @param {string} key The registration key.
   * @returns {void}
   */
  unregisterGridReplacement(key: string): void {
    const element = this.#gridReplacements.get(key);

    if (!element) {
      return;
    }

    this.hideGridReplacement(key);
    element.classList.remove(GRID_REPLACEMENT_CLASS);
    element.remove();
    this.#gridReplacements.delete(key);
  }

  /**
   * Shows a registered grid replacement in place of the grid. A replacement shown before is hidden.
   *
   * @param {string} key The registration key.
   * @returns {void}
   */
  showGridReplacement(key: string): void {
    const element = this.#gridReplacements.get(key);

    if (!element) {
      throwWithCause(`Unknown grid replacement "${key}".`);
    }

    if (this.#activeGridReplacement !== null && this.#activeGridReplacement !== key) {
      this.hideGridReplacement(this.#activeGridReplacement);
    }

    (element as HTMLElement).classList.add(GRID_REPLACEMENT_ACTIVE_CLASS);
    this.#getGridElement().classList.add(GRID_REPLACED_CLASS);
    this.#activeGridReplacement = key;
    this.#onGridReplacementChange();
  }

  /**
   * Hides a grid replacement and shows the grid again. Does nothing when that replacement is not the
   * one shown.
   *
   * @param {string} key The registration key.
   * @returns {void}
   */
  hideGridReplacement(key: string): void {
    if (this.#activeGridReplacement !== key) {
      return;
    }

    this.#gridReplacements.get(key)?.classList.remove(GRID_REPLACEMENT_ACTIVE_CLASS);
    this.#gridElement?.classList.remove(GRID_REPLACED_CLASS);
    this.#activeGridReplacement = null;
    this.#onGridReplacementChange();
  }

  /**
   * Returns the key of the grid replacement that is shown, or `null` while the grid itself is shown.
   *
   * @returns {string | null}
   */
  getActiveGridReplacement(): string | null {
    return this.#activeGridReplacement;
  }

  /**
   * Clears all slot contents and removes every grid replacement. The slot map is kept so late
   * `getSlot` calls during teardown (for example a plugin's `disablePlugin` running after the manager
   * is destroyed) stay safe.
   *
   * @returns {void}
   */
  destroy(): void {
    this.#slots.forEach(slot => slot.clear());
    Array.from(this.#gridReplacements.keys()).forEach(key => this.unregisterGridReplacement(key));
  }

  /**
   * Returns the grid area element, or throws when the manager was built without one.
   *
   * @returns {HTMLElement}
   */
  #getGridElement(): HTMLElement {
    if (!this.#gridElement) {
      throwWithCause('The layout manager has no grid area element, so the grid cannot be replaced.');
    }

    return this.#gridElement as HTMLElement;
  }
}
