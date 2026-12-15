import {
  LEGACY_SEARCH_CLASS,
  LEGACY_SELECT_ALL_CLASS,
  LEGACY_SELECT_NONE_CLASS,
  LEGACY_SELECTION_CLASS,
  LEGACY_VALUE_FILTER_CLASS,
  PANEL_SEARCH_CLASS,
  PANEL_SELECT_ALL_CLASS,
  PANEL_SELECT_NONE_CLASS,
  PANEL_SELECTION_CLASS,
  PANEL_VALUE_FILTER_CLASS,
} from '../classNames';
import type { HotInstance } from '../../../core/types';
import { addClass, eventTargetEl } from '../../../helpers/dom/element';
import { clone, extend } from '../../../helpers/object';
import { isKey } from '../../../helpers/unicode';
import * as C from '../../../i18n/constants';
import { stopImmediatePropagation } from '../../../helpers/dom/event';
import { localeLowerCase } from '../../../helpers/string';
import { announce } from '../../../utils/a11yAnnouncer';
import { createUiContext } from '../../../utils/ui/context';
import type { BaseUIOptions } from './_base';
import { BaseUI } from './_base';
import { InputUI } from './input';
import { ButtonUI } from './button';
import { createValueList } from './valueList';
import type { ValueList, ValueListItem } from './valueList';
import { createArrayAssertion } from '../utils';

/**
 * The height of the list's visible part, in pixels. The stylesheet sets the same height on the list.
 */
const LIST_HEIGHT = 110;

type SelectItem = ValueListItem;

/**
 * @private
 * @class MultipleSelectUI
 */
export class MultipleSelectUI extends BaseUI {
  /**
   * Returns the default configuration options for the multiple select UI component.
   */
  static get DEFAULTS(): BaseUIOptions {
    return clone({
      className: `${PANEL_VALUE_FILTER_CLASS} ${LEGACY_VALUE_FILTER_CLASS}`,
      value: [],
    }) as BaseUIOptions;
  }

  /**
   * List of available select options.
   *
   * @type {Array}
   */
  #items: SelectItem[] = [];
  /**
   * The list of checkboxes that shows the values.
   */
  #list: ValueList | null = null;
  /**
   * The values the list shows: all of them, or the ones the search term matches.
   */
  #listedItems: SelectItem[] = [];
  /**
   * Lowercased form of every item's value, aligned by index with `#items`. Built lazily on the
   * first search keystroke and reused for subsequent ones — the lowercase form of an item never
   * changes between keystrokes. Invalidated when the items or the locale change.
   */
  #lowerCaseItemValues: string[] | null = null;
  /**
   * Current locale string used for sorting and comparing filter values.
   */
  #locale: string = '';
  /**
   * Input component for searching within the list of selectable filter values.
   */
  #searchInput: InputUI | null = null;
  /**
   * Link component for selecting all available filter values at once.
   */
  #selectAllUI: ButtonUI | null = null;
  /**
   * Link component for clearing all selected filter values at once.
   */
  #clearAllUI: ButtonUI | null = null;
  /**
   * Selected values missing from the item list, cached against `#items`. Rebuilt on the first read
   * after the list or the selection changes — `getState()` asks for it four times per confirmation,
   * and on a column with many distinct values the Set build dominates that call.
   */
  #unlistedValue: unknown[] | null = null;
  /**
   * Whether the user emptied the box with "Select none". An empty list cannot say on its own whether the
   * column filters nothing or excludes everything, so the answer is recorded when it is given.
   */
  #cleared = false;
  /**
   * Initializes the multiple select UI component, creates child input and link components, and registers event hooks.
   */
  constructor(hotInstance: HotInstance, options: Record<string, unknown>) {
    super(hotInstance, extend(
      MultipleSelectUI.DEFAULTS as Record<string, unknown>, options
    ) as Record<string, unknown>);

    this.#searchInput = new InputUI(hotInstance, {
      label: C.FILTERS_DIVS_FILTER_BY_VALUE,
      placeholder: C.FILTERS_BUTTONS_PLACEHOLDER_SEARCH,
      search: true,
      className: `${PANEL_SEARCH_CLASS} ${LEGACY_SEARCH_CLASS}`,
      labelledBy: this.options.searchLabelledBy,
    });
    // Link buttons of the shared UI layer: text actions under the search field.
    this.#selectAllUI = new ButtonUI(hotInstance, {
      label: C.FILTERS_BUTTONS_SELECT_ALL,
      variant: 'link',
      className: `${PANEL_SELECT_ALL_CLASS} ${LEGACY_SELECT_ALL_CLASS}`,
    });
    this.#clearAllUI = new ButtonUI(hotInstance, {
      label: C.FILTERS_BUTTONS_CLEAR,
      variant: 'link',
      className: `${PANEL_SELECT_NONE_CLASS} ${LEGACY_SELECT_NONE_CLASS}`,
    });

    this.registerHooks();
  }

  /**
   * Gets the values the list shows now: all of them, or the ones the search term matches.
   *
   * @returns {Array}
   */
  getListedItems() {
    return [...this.#listedItems];
  }

  /**
   * Gets the list element, or `null` before the component is built.
   *
   * @returns {HTMLUListElement|null}
   */
  getListElement() {
    return this.#list?.element ?? null;
  }

  /**
   * Register all necessary hooks.
   */
  registerHooks() {
    this.#searchInput?.addLocalHook('keydown', (event: KeyboardEvent) => this.#onInputKeyDown(event));
    this.#searchInput?.addLocalHook('input', (event: Event) => this.#onInput(event));
    this.#selectAllUI?.addLocalHook('click', (event: Event) => this.#onSelectAllClick(event));
    this.#clearAllUI?.addLocalHook('click', (event: Event) => this.#onClearAllClick(event));
  }

  /**
   * Set available options.
   *
   * @param {Array} items Array of objects with `checked` and `label` property.
   */
  setItems(items: Record<string, unknown>[]) {
    this.#items = items as SelectItem[];
    this.#lowerCaseItemValues = null;
    this.#unlistedValue = null;
    this.#cleared = false;
    this.#showItems(this.#items);
  }

  /**
   * Set element value. Recorded whole, so the values the item list cannot show are not lost.
   *
   * @param {*} value The selected values.
   */
  setValue(value: unknown) {
    this.#unlistedValue = null;
    this.#cleared = false;
    super.setValue(value);
  }

  /**
   * Record whether an empty selection is the user's own doing.
   *
   * An empty box with an empty list reads the same whether the column filters nothing or excludes
   * everything, and only the caller knows which. `setItems()` and `setValue()` reset the answer to
   * "filters nothing", so this runs after them - see `ValueComponent.setState()`, the one place
   * that can tell the two apart.
   *
   * @param {boolean} cleared `true` when the empty selection means "exclude everything".
   */
  setCleared(cleared: boolean) {
    this.#cleared = cleared;
  }

  /**
   * Set a locale for the component.
   *
   * @param {string} locale Locale used for filter actions performed on data, ie. `en-US`.
   */
  setLocale(locale: string) {
    if (this.#locale !== locale) {
      this.#lowerCaseItemValues = null;
    }
    this.#locale = locale;
  }

  /**
   * Gets the lowercased form of every item's value, building the cache on first access.
   *
   * @returns {string[]} Array aligned by index with the items list.
   */
  #getLowerCaseItemValues(): string[] {
    if (this.#lowerCaseItemValues === null) {
      this.#lowerCaseItemValues = this.#items
        .map(item => localeLowerCase(`${item.value}`, this.getLocale()));
    }

    return this.#lowerCaseItemValues;
  }

  /**
   * Get a locale for the component.
   *
   * @returns {string}
   */
  getLocale() {
    return this.#locale;
  }

  /**
   * Get all available options.
   *
   * @returns {Array}
   */
  getItems() {
    return [...this.#items];
  }

  /**
   * Get element value.
   *
   * The list only ever holds the values present in the rows that pass the other columns' filters,
   * so a selected value whose rows are currently filtered out has no checkbox to read. Those values
   * are carried through untouched instead of being dropped - otherwise confirming the menu would
   * silently shrink the column's condition to whatever happens to be on screen.
   *
   * @returns {Array} Array of selected values.
   */
  getValue() {
    return itemsToValue(this.#items).concat(this.#getUnlistedValue());
  }

  /**
   * The selected values that the current list cannot show, and that the user therefore cannot
   * toggle. Reading them from the restored selection keeps them stable while the user works with
   * the checkboxes, because only listed values can ever be checked or unchecked.
   *
   * @returns {Array} Selected values missing from the item list.
   */
  #getUnlistedValue(): unknown[] {
    if (this.#unlistedValue !== null) {
      return this.#unlistedValue;
    }

    const value = (this.options as Record<string, unknown>).value as unknown[] | undefined;

    if (!Array.isArray(value) || value.length === 0) {
      this.#unlistedValue = [];

      return this.#unlistedValue;
    }

    const isListed = createArrayAssertion(this.#items.map(item => item.value));

    this.#unlistedValue = value.filter(item => !isListed(item));

    return this.#unlistedValue;
  }

  /**
   * Gets the instance of the search input element.
   *
   * @returns {InputUI}
   */
  getSearchInputElement() {
    return this.#searchInput;
  }

  /**
   * Gets the instance of the "select all" link element.
   *
   * @returns {ButtonUI}
   */
  getSelectAllElement() {
    return this.#selectAllUI;
  }

  /**
   * Gets the instance of the "clear" link element.
   *
   * @returns {ButtonUI}
   */
  getClearAllElement() {
    return this.#clearAllUI;
  }

  /**
   * Check if all values listed in element are selected.
   *
   * @returns {boolean}
   */
  isSelectedAllValues() {
    // Two conditions, not one count. Every listed value has to be ticked AND nothing may be
    // selected outside the list. Ticking everything on screen does NOT mean the column filters
    // nothing - the values the list cannot show are still excluding rows, and answering `true`
    // here makes `getState()` report "no condition", which deletes them.
    // Comparing `#items.length` against the whole selection would not do: a list holding one
    // unticked value plus one selected unlisted value has matching counts and different sets.
    // An empty list with an empty selection answers `true`, which is what lets a column with
    // nothing to filter by report "no condition" - unless the box was emptied on purpose, which
    // means the opposite and is recorded rather than guessed. That only holds while the selection
    // is still empty: tick something and the ordinary comparison takes over again, so re-selecting
    // everything releases the column instead of leaving a condition that filters nothing.
    const selectedValues = this.getValue();

    if (this.#cleared && selectedValues.length === 0) {
      return false;
    }

    return this.#items.length === itemsToValue(this.#items).length && this.#getUnlistedValue().length === 0;
  }

  /**
   * Build DOM structure.
   */
  build() {
    if (!this.hot || !this._element || !this.eventManager) {
      return;
    }

    const hot = this.hot;
    const rootElement = this._element;

    // The base class's build is not run: with nothing to wrap it would add an empty `div` and listeners no one reads.
    rootElement.dataset.hotInput = 'true';
    addClass(rootElement, String(this.options.className ?? ''));

    const selectionControl = new BaseUI(hot, {
      className: `${PANEL_SELECTION_CLASS} ${LEGACY_SELECTION_CLASS}`,
      children: [this.#selectAllUI, this.#clearAllUI].filter((x): x is ButtonUI => x !== null),
    });

    const searchEl = this.#searchInput?.element;
    const selectionEl = selectionControl.element;

    if (searchEl) {
      // The field narrows the list below it. The role is on the wrapper: the input keeps its own.
      if (hot.getSettings().ariaTags) {
        searchEl.setAttribute('role', 'search');
      }

      rootElement.appendChild(searchEl);
    }
    if (selectionEl) {
      rootElement.appendChild(selectionEl);
    }

    this.#list?.destroy();
    this.#list = createValueList({
      ...createUiContext(hot, this.eventManager),
      getItems: () => this.#listedItems,
      viewportHeight: LIST_HEIGHT,
      onFocus: () => this.runLocalHooks('focus', this),
      // The list is entered with ArrowDown from the search input, so ArrowUp on the first value is the
      // way back.
      onLeaveUp: () => {
        this.#list?.clearActive();
        this.#searchInput?.focus();
      },
      onEscape: event => this.runLocalHooks('keydown', event, this),
      // The column menu moves the focus on Tab, from the value the keyboard is on to the control after the list.
      // The current value stays until the focus has moved (the list's `focusin` listener drops it then): dropped
      // here, it redraws a list scrolled away from that value, the value's element leaves the document, and the
      // menu finds the focus on the body.
      onTab: (event) => {
        this.runLocalHooks('keydown', event, this);
      },
    });
    rootElement.appendChild(this.#list.element);
    this.#list.render();
  }

  /**
   * Focus element.
   */
  focus() {
    if (this.isBuilt() && this.#list) {
      this.#list.focusItem(Math.max(this.#list.getActive(), 0));
    }
  }

  /**
   * Drops the list's current value, so a reopened menu shows no focus ring on the value the user left
   * focused earlier. The checked values are untouched. Tabbing out of the list already does this; the
   * menu closing is the other way the list stops being focused.
   */
  deselect() {
    this.#list?.clearActive();
  }

  /**
   * Reset DOM structure.
   */
  reset() {
    this.#searchInput?.reset();
    this.#selectAllUI?.reset();
    this.#clearAllUI?.reset();
  }

  /**
   * Update DOM structure.
   */
  update() {
    if (!this.isBuilt() || !this.#list || this.#list.element.offsetHeight === 0) {
      return;
    }

    this.#showItems(valueToItems(this.#items, (this.options as Record<string, unknown>).value as unknown[]));

    super.update();
  }

  /**
   * Destroy instance.
   */
  destroy() {
    this.#list?.destroy();
    this.#searchInput?.destroy();
    this.#clearAllUI?.destroy();
    this.#selectAllUI?.destroy();

    this.#searchInput = null;
    this.#clearAllUI = null;
    this.#selectAllUI = null;
    this.#list = null;
    this.#items.length = 0;
    this.#listedItems = [];
    this.#lowerCaseItemValues = null;
    super.destroy();
  }

  /**
   * Shows a set of values in the list, from its top.
   *
   * @param {Array} items The values to list.
   */
  #showItems(items: SelectItem[]) {
    const isOtherList = items.length !== this.#listedItems.length ||
      items.some((item, index) => item !== this.#listedItems[index]);

    this.#listedItems = items;

    if (!this.#list) {
      return;
    }

    if (isOtherList) {
      // Other values: the value the keyboard was on is gone, and the list starts from its top.
      this.#list.clearActive();
      this.#list.element.scrollTop = 0;
    }

    this.#list.render();
  }

  /**
   * 'input' event listener for input element.
   *
   * @param {Event} event DOM event.
   */
  #onInput(event: Event) {
    const trimmed = eventTargetEl<HTMLInputElement>(event)!.value.trim();
    const value = localeLowerCase(trimmed, this.getLocale());
    const lowerCaseValues = this.#getLowerCaseItemValues();
    const matches = (item: SelectItem, index: number) => lowerCaseValues[index].includes(value);

    if ((this.options as Record<string, unknown>).searchMode === 'apply') {
      // The search term now owns the selection outright, so the values the list cannot show are no
      // longer part of it. Leaving them in would confirm a wider set than the box displays.
      (this.options as Record<string, unknown>).value = [];
      this.#unlistedValue = null;
      this.#cleared = false;

      this.#items.forEach((item, index) => {
        item.checked = matches(item, index);
      });
      this.#showItems(this.#items.filter(item => item.checked));

    } else {
      this.#showItems(value === '' ? this.#items : this.#items.filter((item, index) => matches(item, index)));
    }

    // The list changes without a focus move, so say how many values the search left.
    announce(String(this.hot?.getTranslatedPhrase(C.FILTERS_ANNOUNCEMENT_VALUES_SHOWN, {
      shown: this.#listedItems.length,
      total: this.#items.length,
    }) ?? ''), 'polite');
  }

  /**
   * 'keydown' event listener for input element.
   *
   * @param {Event} event DOM event.
   */
  #onInputKeyDown(event: KeyboardEvent) {
    this.runLocalHooks('keydown', event, this);

    if (isKey(event.keyCode, 'ARROW_DOWN')) {
      event.preventDefault();
      stopImmediatePropagation(event);
      this.#list?.focusItem(0);
    }
  }

  /**
   * Returns the values "Select all" and "Select none" act on. With `searchMode: 'apply'` they act on
   * every value, also on the ones the search hides, as they did while the search hid rows of one list;
   * otherwise on the values the list shows.
   *
   * @returns {Array}
   */
  #getItemsOfSelectionLinks(): SelectItem[] {
    return (this.options as Record<string, unknown>).searchMode === 'apply' ? this.#items : this.#listedItems;
  }

  /**
   * On click listener for "Select all" link.
   *
   * @param {DOMEvent} event The mouse event object.
   */
  #onSelectAllClick(event: Event) {
    event.preventDefault();

    if (!this.#list) {
      return;
    }

    // "Select all" means the column stops filtering, so the selected values the list cannot show
    // have to go as well. Leaving them behind keeps `isSelectedAllValues()` false, and the column
    // would still export a condition and still read as filtered with every box ticked.
    (this.options as Record<string, unknown>).value = [];
    this.#unlistedValue = null;
    this.#cleared = false;

    this.#getItemsOfSelectionLinks().forEach((item) => {
      item.checked = true;
    });
    this.#list.render();
  }

  /**
   * On click listener for "Select none" link.
   *
   * @param {DOMEvent} event The mouse event object.
   */
  #onClearAllClick(event: Event) {
    event.preventDefault();

    if (!this.#list) {
      return;
    }

    // Drop the selected values the list cannot show as well. Without this they would survive into
    // `getValue()` and the filter would keep matching rows the emptied box no longer accounts for.
    // Note this still unchecks only the values the list holds, so with an active search term the
    // values it filtered out keep their state - long-standing behavior, unchanged here.
    (this.options as Record<string, unknown>).value = [];
    this.#unlistedValue = null;
    // An empty list plus an empty selection is ambiguous - it reads the same whether the column
    // filters nothing or excludes everything. Record that the user asked for the second one.
    this.#cleared = true;

    this.#getItemsOfSelectionLinks().forEach((item) => {
      item.checked = false;
    });
    this.#list.render();
  }
}

export default MultipleSelectUI;

/**
 * Pick up object items based on selected values.
 *
 * @param {Array} availableItems Base collection to compare values.
 * @param {Array} selectedValue Flat array with selected values.
 * @returns {Array}
 */
function valueToItems(availableItems: SelectItem[], selectedValue: unknown[]) {
  const arrayAssertion = createArrayAssertion(selectedValue);

  return availableItems.map((item) => {
    item.checked = arrayAssertion(item.value);

    return item;
  });
}

/**
 * Convert all checked items into flat array.
 *
 * @param {Array} availableItems Base collection.
 * @returns {Array}
 */
function itemsToValue(availableItems: SelectItem[]) {
  const items: unknown[] = [];

  availableItems.forEach((item) => {
    if (item.checked) {
      items.push(item.value);
    }
  });

  return items;
}
