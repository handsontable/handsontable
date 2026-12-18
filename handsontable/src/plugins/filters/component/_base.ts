import type { HotInstance } from '../../../core/types';
import { arrayEach } from '../../../helpers/array';
import { throwWithCause } from '../../../helpers/errors';
import { mixin } from '../../../helpers/object';
import localHooks from '../../../mixins/localHooks';

/**
 * @private
 * @class BaseComponent
 */
export class BaseComponent {
  /**
   * The Handsontable instance.
   *
   * @type {Core}
   */
  declare hot: HotInstance | null;
  /**
   * The component uniq id.
   *
   * @type {string}
   */
  id;
  /**
   * List of registered component UI elements.
   *
   * @type {Array}
   */
  elements: unknown[] = [];
  /**
   * Flag which determines if element is hidden.
   *
   * @type {boolean}
   */
  hidden = false;
  /**
   * The element the component is drawn in while the column menu shows the Filters panel.
   *
   * @type {HTMLElement|null}
   */
  panelElement: HTMLElement | null = null;
  /**
   * The node that keeps the component's place in the panel while the component is hidden.
   *
   * @type {Comment|null}
   */
  #panelPlace: Comment | null = null;
  /**
   * The component states id.
   *
   * @type {string}
   */
  stateId = '';
  /**
   * Index map which stores component states for each column.
   *
   * @type {LinkedPhysicalIndexToValueMap|null}
   */
  state;
  /**
   * Predicate supplied by the owning plugin, re-evaluated on every read of `isHiddenInMenu()`.
   *
   * It answers questions the `hidden` flag cannot, because they depend on state that changes
   * between menu openings rather than on a `hide()`/`show()` call - which column the menu was
   * opened on, or whether a data provider filters server-side.
   *
   * @type {function(): boolean | undefined}
   */
  #hiddenWhen: (() => boolean) | undefined;

  /**
   * Initializes the filter component with a Handsontable instance, assigns the component ID, and optionally registers a column index map for stateful components.
   */
  constructor(hotInstance: HotInstance, { id, stateless = true, hiddenWhen }: {
    id: string; stateless?: boolean; hiddenWhen?: (() => boolean);
  }) {
    this.hot = hotInstance;
    this.id = id;
    this.stateId = `Filters.component.${this.id}`;
    this.#hiddenWhen = hiddenWhen;
    this.state = stateless
      ? null : this.hot.columnIndexMapper.createAndRegisterIndexMap(this.stateId, 'linkedPhysicalIndexToValue');
  }

  /**
   * Gets the list of elements from which the component is built.
   *
   * @returns {BaseUI[]}
   */
  getElements() {
    return this.elements;
  }

  /**
   * Reset elements to its initial state.
   */
  reset() {
    arrayEach(this.elements, ui => (ui as { reset: () => void }).reset());
  }

  /**
   * Hide component.
   */
  hide() {
    this.hidden = true;
  }

  /**
   * Show component.
   */
  show() {
    this.hidden = false;
  }

  /**
   * Check if component is hidden.
   *
   * Answers the `hide()`/`show()` flag ONLY. `hiddenWhen` is deliberately not folded in: this is
   * also what `Filters.restoreComponents()` tests, and a component that merely does not render for
   * the open column must still restore its state, or the state map keeps whatever it held when the
   * menu was last confirmed.
   *
   * @returns {boolean}
   */
  isHidden() {
    return this.hot === null || this.hidden;
  }

  /**
   * Check if the component's menu item should render for the column the menu was opened on.
   *
   * Separate from `isHidden()` because the two questions have different answers and different
   * consumers: this one is re-evaluated per menu opening and is read only by the menu item
   * descriptor, so hiding an item never changes what the component stores.
   *
   * @returns {boolean}
   */
  isHiddenInMenu() {
    if (this.isHidden()) {
      return true;
    }

    return typeof this.#hiddenWhen === 'function' && this.#hiddenWhen();
  }

  /**
   * Restores the component state from the given physical column index. The method
   * internally calls the `setState` method. The state then is individually processed
   * by each component.
   *
   * @param {number} physicalColumn The physical column index.
   */
  restoreState(physicalColumn: number) {
    if (this.state) {
      this.setState(this.state.getValueAtIndex(physicalColumn));
    }
  }

  /**
   * The custom logic for component state restoring.
   */
  setState(_value?: unknown) {
    throwWithCause('The state setting logic is not implemented');
  }

  /**
   * Saves the component state to the given physical column index. The method
   * internally calls the `getState` method, which returns the current state of
   * the component.
   *
   * @param {number} physicalColumn The physical column index.
   */
  saveState(physicalColumn: number) {
    if (this.state) {
      this.state.setValueAtIndex(physicalColumn, this.getState());
    }
  }

  /**
   * The custom logic for component state gathering (for stateful components).
   */
  getState(): Record<string, unknown> | string {
    throwWithCause('The state gathering logic is not implemented');

    return {};
  }

  /**
   * Draws the component into a new element at the end of the Filters panel. The element lives until the column
   * menu closes.
   *
   * @param {HTMLElement} panel The panel's element.
   */
  mount(panel: HTMLElement) {
    const element = panel.ownerDocument.createElement('div');
    const placeholder = panel.ownerDocument.createComment('');

    this.renderInto(element);
    panel.appendChild(element);
    panel.appendChild(placeholder);
    this.panelElement = element;
    this.#panelPlace = placeholder;
  }

  /**
   * Takes the component out of the Filters panel.
   */
  unmount() {
    this.panelElement?.remove();
    this.#panelPlace?.remove();
    this.panelElement = null;
    this.#panelPlace = null;
  }

  /**
   * Shows or hides the component in the Filters panel it is drawn in. A hidden component is taken out of the
   * document, as a hidden row of the menu was until 20.0, so a query for the parts of the panel finds the shown
   * ones only. A comment node keeps its place.
   *
   * @param {boolean} isShown `false` to hide it.
   */
  setShownInPanel(isShown: boolean) {
    const element = this.panelElement;
    const place = this.#panelPlace;

    if (!element || !place?.parentNode) {
      return;
    }

    if (isShown && element.parentNode !== place.parentNode) {
      place.parentNode.insertBefore(element, place);

    } else if (!isShown) {
      element.remove();
    }
  }

  /**
   * Draws the component into its element of the Filters panel.
   *
   * @param {HTMLElement} _element The component's element.
   */
  renderInto(_element: HTMLElement) {
    throwWithCause('The rendering logic is not implemented');
  }

  /**
   * Destroy element.
   */
  destroy() {
    this.hot?.columnIndexMapper.unregisterMap(this.stateId);
    this.clearLocalHooks();
    arrayEach(this.elements, ui => (ui as { destroy: () => void }).destroy());
    this.unmount();
    this.state = null;
    this.elements.length = 0;
    this.hot = null;
  }
}

export interface BaseComponent {
  addLocalHook(key: string, callback: Function): this;
  removeLocalHook(key: string, callback: Function): this;
  runLocalHooks(key: string, ...args: unknown[]): void;
  clearLocalHooks(): this;
}

mixin(BaseComponent, localHooks);
