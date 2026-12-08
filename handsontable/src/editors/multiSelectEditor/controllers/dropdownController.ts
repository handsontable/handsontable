import type { HotInstance } from '../../../core/types';
import { eventTargetEl } from '../../../helpers/dom/element';
import { mixin } from '../../../helpers/object';
import localHooks from '../../../mixins/localHooks';
import { getCheckboxElement, includesValue } from '../utils/utils';
import EventManager from '../../../eventManager';
import { InputController } from './inputController';
import type { TextInputHandle } from '../../../utils/ui/controls/types';
import { isControlDisabled } from '../../../utils/ui/controls/state';
import { opensAboveCell } from '../../../utils/ui/popup/placement/editorList';
import {
  computeFlippedListBottom,
  countMultiSelectListRows,
} from '../../../utils/ui/popup/placement/multiSelectList';
import {
  selectItem,
  deselectItem,
  createSearchInputWrapper,
  createSearchField,
  refreshSearchIcon,
  applySearchInputTexts,
  createSeparatorElement,
  createListElement,
  createNoResultsElement,
  getDropdownWidth,
  deselectAllItems,
  defocusItem,
  focusItemAt,
  disableUncheckedCheckboxes,
  enableAllCheckboxes,
  createListItemElement,
} from './utils';

export type DropdownEntry = { key?: string; value?: string } | string;

interface DropdownControllerCache {
  visibleRowsNumberSetting: number | null;
  entriesCount: number;
  flippedVertically: boolean;
  currentlySelectedItemIndex: number;
  checkboxChangeListeners: Map<HTMLInputElement, {
    change: () => void;
    click: (event: Event) => void;
    checkboxClick: (event: Event) => void;
  }>;
  areCheckboxesDisabled: boolean;
  ariaTags: boolean;
  sourceSortFunction: ((entries: DropdownEntry[]) => DropdownEntry[]) | null;
  actualRenderedItemsCount?: number;
}

/**
 * Renders and manages the dropdown list used by the `MultiSelectEditor`.
 * Responsible for rendering checkbox rows and emitting hooks when values change.
 *
 * @private
 * @class DropdownController
 */
export class DropdownController {
  /**
   * The Handsontable instance GUID used to scope checkbox IDs within the dropdown.
   */
  #instanceId: string | null = null;
  /**
   * The Handsontable instance, used to render icon elements (search, checkbox tick).
   */
  #hotInstance: Pick<HotInstance, 'rootDocument' | 'themeManager'>;
  /**
   * The host div element that contains the search wrapper, separator, and list.
   */
  #containerElement: HTMLDivElement | null = null;
  /**
   * The `<ul>` element that holds the individual checkbox list items.
   */
  #dropdownListElement: HTMLUListElement | null = null;
  /**
   * The text shown under the search input when a search matches no entry. Hidden otherwise.
   */
  #noResultsElement: HTMLDivElement | null = null;
  /**
   * The text of each item the list shows, in the order shown: after the sort function, as each item's
   * label reads.
   */
  #itemTexts: string[] = [];
  /**
   * The search field (the shared layer's search input) used for filtering dropdown entries.
   */
  #searchField: TextInputHandle | null = null;
  /**
   * The horizontal rule element separating the search input from the item list.
   */
  #separatorElement: HTMLElement | null = null;
  /**
   * The wrapper div that groups the search icon and search input.
   */
  #searchInputWrapper: HTMLDivElement | null = null;
  /**
   * The controller managing the search input element and its filter events.
   */
  #inputController: InputController | null = null;
  /**
   * The root document derived from the container element's owner document.
   */
  #rootDocument: Document | null = null;
  /**
   * The event manager used to register and remove DOM event listeners on checkbox items.
   */
  #eventManager = new EventManager(this);
  /**
   * Runtime cache storing settings, state flags, and event listener references.
   */
  #cache: DropdownControllerCache = {
    visibleRowsNumberSetting: null,
    entriesCount: 0,
    flippedVertically: false,
    currentlySelectedItemIndex: 0,
    checkboxChangeListeners: new Map(),
    areCheckboxesDisabled: false,
    ariaTags: true,
    sourceSortFunction: null,
  };

  /**
   * Internal storage map for local hook callbacks mixed in at runtime.
   */
  declare _localHooks: Record<string, Function[]>;
  /**
   * Registers a local hook callback for the given key on this controller.
   */
  declare addLocalHook: (key: string, callback: Function) => this;
  /**
   * Removes a specific local hook callback for the given key.
   */
  declare removeLocalHook: (key: string, callback: Function) => this;
  /**
   * Runs all local hook callbacks registered under the given key, passing any extra arguments.
   */
  declare runLocalHooks: (key: string, ...args: unknown[]) => void;
  /**
   * Removes all local hook callbacks registered on this controller.
   */
  declare clearLocalHooks: () => this;

  /**
   * Creates a dropdown renderer attached to the provided container.
   *
   * @param {HTMLDivElement} containerElement Host element created by the editor.
   * @param {string} instanceId Handsontable instance id.
   * @param {HotInstance} hotInstance The Handsontable instance, used to render icon elements.
   */
  constructor(
    containerElement: HTMLDivElement,
    instanceId: string,
    hotInstance: Pick<HotInstance, 'rootDocument' | 'themeManager'>
  ) {
    this.#containerElement = containerElement;
    this.#rootDocument = this.#containerElement.ownerDocument;
    this.#instanceId = instanceId;
    this.#hotInstance = hotInstance;

    this.init();
  }

  /**
   * Builds required DOM elements and inserts them into the container.
   */
  init(): void {
    if (!this.#rootDocument || !this.#containerElement || this.#instanceId === null) {
      return;
    }
    this.#dropdownListElement = createListElement({ root: this.#rootDocument });
    this.#searchField = createSearchField({
      hotInstance: this.#hotInstance,
      instanceId: this.#instanceId,
      eventManager: this.#eventManager,
    });

    this.#searchInputWrapper = createSearchInputWrapper({ root: this.#rootDocument });
    this.#separatorElement = createSeparatorElement({ root: this.#rootDocument });
    this.#noResultsElement = createNoResultsElement({ root: this.#rootDocument });

    this.#searchInputWrapper.appendChild(this.#searchField.element);
    this.#containerElement.appendChild(this.#searchInputWrapper);
    this.#containerElement.appendChild(this.#separatorElement);
    this.#containerElement.appendChild(this.#dropdownListElement);
    this.#containerElement.appendChild(this.#noResultsElement);

    this.#inputController = new InputController({
      input: this.#searchField.control,
      eventManager: this.#eventManager,
    });
  }

  /**
   * Writes the search input's accessible name and placeholder. The dropdown is built once in
   * `init()` and reused for the life of the editor, so the editor calls this from `prepare()` with
   * the phrases of the grid's current language.
   *
   * @param {object} texts The translated texts.
   * @param {string} texts.label The search input's accessible name.
   * @param {string} texts.placeholder The search input's placeholder.
   */
  setSearchInputTexts(texts: { label: string; placeholder: string }): void {
    if (this.#searchField) {
      applySearchInputTexts(this.#searchField, texts);
    }
  }

  /**
   * Writes the text shown when a search matches no entry. Like the search input's texts, the editor
   * writes it from `prepare()`, in the grid's current language.
   *
   * @param {string} text The translated text.
   */
  setNoResultsText(text: string): void {
    if (this.#noResultsElement) {
      this.#noResultsElement.textContent = text;
    }
  }

  /**
   * Shows or hides the text that says a search matched no entry. `fillDropdown()` hides it, so it
   * shows only after the editor asked for it for the list it just filled.
   *
   * @param {boolean} visible Whether to show the text.
   */
  setNoResultsVisibility(visible: boolean): void {
    if (this.#noResultsElement) {
      this.#noResultsElement.hidden = !visible;
    }
  }

  /**
   * Tells whether the text that says a search matched no entry is shown.
   *
   * @returns {boolean}
   */
  isNoResultsVisible(): boolean {
    return this.#noResultsElement?.hidden === false;
  }

  /**
   * Returns a copy of the text of each item the list shows, in the order shown. A copy, so a caller can
   * keep it across the next fill and compare.
   *
   * @returns {string[]}
   */
  getItemTexts(): string[] {
    return this.#itemTexts.slice();
  }

  /**
   * Re-applies the theme's current icon mapping to the search icon. The dropdown is built once in
   * `init()` and reused for the life of the editor, so this is what lets a runtime `icons` remap or
   * theme switch reach it; the editor calls it from `prepare()`. A no-op unless the theme's icons
   * revision moved.
   */
  refreshIcons(): void {
    if (this.#searchField) {
      refreshSearchIcon({ hotInstance: this.#hotInstance, controlBox: this.#searchField.controlBox });
    }
  }

  /**
   * Stores the maximum number of visible rows used when constraining the dropdown's rendered height.
   */
  setVisibleRowsNumberSetting(visibleRowsNumber: number): void {
    this.#cache.visibleRowsNumberSetting = visibleRowsNumber;
  }

  /**
   * Stores a comparator function applied to the source entries before rendering; pass null to remove sorting.
   */
  setSourceSortFunction(sourceSortFunction: ((entries: DropdownEntry[]) => DropdownEntry[]) | null): void {
    this.#cache.sourceSortFunction = sourceSortFunction ?? null;
  }

  /**
   * Shows or hides the search input and separator elements and toggles the input controller's listener.
   */
  setSearchInputVisibility(searchInput = true): void {
    if (!this.#searchInputWrapper || !this.#separatorElement || !this.#inputController) {
      return;
    }
    this.#searchInputWrapper.style.display = searchInput ? '' : 'none';
    this.#separatorElement.style.display = searchInput ? '' : 'none';
    this.#inputController.toggle(searchInput);
  }

  /**
   * Populates the dropdown with provided entries and marks selected ones.
   *
   * @param {string[]|object[]} entries Collection of primitive values or `[value, label]` tuples.
   * @param {Array<*>} [checkedValues=[]] Values that should be rendered as checked.
   */
  fillDropdown(entries: DropdownEntry[], checkedValues: unknown[] = []): void {
    this.removeAllDropdownItems();
    this.setNoResultsVisibility(false);
    this.#cache.currentlySelectedItemIndex = 0;

    if (!Array.isArray(checkedValues)) {
      checkedValues = [];
    }

    let sortedEntries: DropdownEntry[] = entries;

    if (this.#cache.sourceSortFunction) {
      sortedEntries = this.#cache.sourceSortFunction(entries.slice());
    }

    if (!this.#rootDocument || !this.#dropdownListElement || this.#instanceId === null) {
      return;
    }

    this.#itemTexts = sortedEntries.map((elem, indexWithinList) => {
      const itemValue = typeof elem === 'object' && elem !== null && 'value' in elem
        ? (elem as { value?: string }).value
        : elem;
      const itemText = String(itemValue ?? elem);

      this.#addDropdownItem({
        rootDocument: this.#rootDocument!,
        itemKey: typeof elem === 'object' && elem !== null && 'key' in elem ? elem.key : undefined,
        itemValue: itemText,
        indexWithinList,
        checked: includesValue(checkedValues as unknown[], elem),
        disabled: this.#cache.areCheckboxesDisabled,
        ariaTags: this.#cache.ariaTags,
      });

      return itemText;
    });

    this.#cache.entriesCount = sortedEntries.length;

    this.runLocalHooks('afterDropdownFill');
  }

  /**
   * Controls dropdown height based on entry count and configured visible rows.
   *
   * @param {object} availableSpace Available space object.
   * @param {boolean} noFlip If true, the current vertical flip is kept as it is.
   */
  updateDimensions(
    availableSpace: { spaceAbove: number; spaceBelow: number; cellHeight: number }, noFlip = false): void {
    const entryHeight = this.#getEntryHeight();
    const chromeHeight = this.#getContainerChromeHeight();
    const requiresFlippingVertically = this.#requiresFlippingVertically(availableSpace, chromeHeight);
    // The side the list is drawn on: the stored one when the flip is kept, so the room it is capped to is
    // the room on that side.
    const flipped = noFlip ? this.#cache.flippedVertically : requiresFlippingVertically;
    const availableHeight = flipped ? availableSpace.spaceAbove : availableSpace.spaceBelow;

    // Decided both ways: a scroll that follows the cell calls this again, and a flip that could
    // only be set would keep the list above a cell that has room below it again. `prepare()`
    // resets the flag before every open, so the first call of an edit is unaffected.
    if (!noFlip) {
      this.#cache.flippedVertically = requiresFlippingVertically;
    }

    this.#cache.actualRenderedItemsCount = countMultiSelectListRows({
      availableHeight,
      entryHeight,
      chromeHeight,
      searchHeight: this.#getSearchInputWrapperHeight(),
      entriesCount: this.#cache.entriesCount,
      visibleRows: this.#cache.visibleRowsNumberSetting,
      naturalHeight: this.getHeight(true),
    });

    if (!this.#containerElement) {
      return;
    }

    if (this.#cache.actualRenderedItemsCount && this.#cache.entriesCount > this.#cache.actualRenderedItemsCount) {
      this.#containerElement.style.height = `${this.getHeight()}px`;
    } else {
      this.#containerElement.style.height = '';
    }

    this.#toggleVerticalFlip(availableSpace);

    this.#containerElement.scrollTop = 0;
  }

  /**
   * Returns the pixel width of the dropdown list element, or 0 if the list is not yet mounted.
   */
  getDropdownWidth(): number {
    return this.#dropdownListElement
      ? getDropdownWidth({ dropdownListElement: this.#dropdownListElement })
      : 0;
  }

  /**
   * Unchecks all checkboxes in the dropdown list.
   */
  deselectAllItems(): void {
    if (this.#dropdownListElement) {
      deselectAllItems({ dropdownListElement: this.#dropdownListElement });
    }
  }

  /**
   * Focuses the first item in the dropdown list if at least one entry exists.
   */
  focusFirstItem(): void {
    if (this.#cache.entriesCount > 0) {
      this.#focusItem(0);
    }
  }

  /**
   * Focuses the dropdown item at the given absolute index.
   */
  focusItem(index: number): void {
    this.#focusItem(index);
  }

  /**
   * Moves focus to the previous item, or to the search input when already at the first item.
   */
  focusPreviousItem(): void {
    if (!this.#dropdownListElement) {
      return;
    }
    if (this.#cache.currentlySelectedItemIndex === 0) {
      this.focusSearchInput();

      return;
    }
    defocusItem({
      dropdownListElement: this.#dropdownListElement,
      index: this.#cache.currentlySelectedItemIndex,
    });
    this.#focusItem(this.#cache.currentlySelectedItemIndex - 1);
  }

  /**
   * Moves focus to the next item in the list, stopping at the last entry.
   */
  focusNextItem(): void {
    if (!this.#dropdownListElement) {
      return;
    }
    if (this.#cache.currentlySelectedItemIndex === this.#cache.entriesCount - 1) {
      return;
    }
    defocusItem({
      dropdownListElement: this.#dropdownListElement,
      index: this.#cache.currentlySelectedItemIndex,
    });
    this.#focusItem(this.#cache.currentlySelectedItemIndex + 1);
  }

  /**
   * Transfers DOM focus to the search input element.
   */
  focusSearchInput(): void {
    if (this.#searchField) {
      this.#searchField.focus();
    }
  }

  /**
   * Clears all dropdown items, resets internal cache state, clears the search input value, and resets container styles.
   */
  reset(): void {
    this.removeAllDropdownItems();
    this.setNoResultsVisibility(false);
    this.#resetCache();

    if (this.#searchField) {
      this.#searchField.setValue('');
    }

    if (this.#containerElement) {
      this.#containerElement.style.position = '';
      this.#containerElement.style.top = '';
      this.#containerElement.style.bottom = '';
      this.#containerElement.style.height = '';
      this.#containerElement.scrollTop = 0;
    }
  }

  /**
   * Returns true when the dropdown is currently rendered above the edited cell instead of below.
   */
  isFlippedVertically(): boolean {
    return this.#cache.flippedVertically;
  }

  /**
   * Returns the pixel width of the dropdown box, including padding and border.
   *
   * @returns {number}
   */
  getOuterWidth(): number {
    return this.#containerElement ? this.#containerElement.offsetWidth : 0;
  }

  /**
   * Calculates the total pixel height of the dropdown: the item list, the search input wrapper, and the
   * "no results" text while it is shown, so a search that matches nothing still flips the dropdown above
   * a cell with too little room below it. The text measures 0 while hidden, and while the whole container
   * is hidden, so the decision that counts is the one made after the container is shown.
   */
  getHeight(maxRowsCalculation = false, outerWidth = false): number {
    if (!this.#rootDocument || !this.#containerElement) {
      return 0;
    }
    const computedStyle = this.#rootDocument.defaultView!.getComputedStyle(this.#containerElement);

    return (
      this.#getListHeight(maxRowsCalculation) +
      this.#getSearchInputWrapperHeight() +
      (this.#noResultsElement?.offsetHeight ?? 0) +
      (outerWidth === true ? 2 * parseInt(computedStyle.getPropertyValue('--ht-menu-vertical-padding'), 10) : 0)
    );
  }

  /**
   * Returns the InputController instance that manages the search input, or null if not yet initialized.
   */
  getInputController(): InputController | null {
    return this.#inputController;
  }

  /**
   * Removes all list items from the dropdown, unregisters their event listeners, and clears the checkbox listener cache.
   */
  removeAllDropdownItems(): void {
    if (!this.#dropdownListElement) {
      return;
    }
    Array.from(this.#dropdownListElement.children).forEach(itemElement =>
      this.#unregisterEvents(itemElement as HTMLLIElement)
    );
    this.#cache.checkboxChangeListeners.clear();
    this.#itemTexts = [];
    // `replaceChildren()`, not `empty()`: this list holds one `li` per distinct value, so a
    // multi-select over a few hundred of them sits well past the ~30-child crossover where
    // removing children one at a time starts losing. It is not a Trusted Types sink either.
    this.#dropdownListElement.replaceChildren();
  }

  /**
   * Sets whether the blocked checkboxes may carry `aria-disabled` (the grid's `ariaTags` setting). The
   * blocked state itself is kept in `data-ht-disabled` either way.
   *
   * @param {boolean} ariaTags Whether ARIA states may be written.
   */
  setAriaTags(ariaTags: boolean): void {
    this.#cache.ariaTags = ariaTags;
  }

  /**
   * Disables all unchecked checkboxes in the dropdown and sets the internal disabled flag.
   */
  disableCheckboxes(): void {
    this.#cache.areCheckboxesDisabled = true;

    if (this.#dropdownListElement) {
      disableUncheckedCheckboxes({ dropdownListElement: this.#dropdownListElement, ariaTags: this.#cache.ariaTags });
    }
  }

  /**
   * Re-enables all checkboxes in the dropdown and clears the internal disabled flag.
   */
  enableCheckboxes(): void {
    this.#cache.areCheckboxesDisabled = false;

    if (this.#dropdownListElement) {
      enableAllCheckboxes({ dropdownListElement: this.#dropdownListElement, ariaTags: this.#cache.ariaTags });
    }
  }

  /**
   * Updates the focused item index cache and applies the focus highlight to the item at the given position.
   */
  #focusItem(index: number): void {
    this.#cache.currentlySelectedItemIndex = index;

    if (this.#dropdownListElement) {
      focusItemAt({ dropdownListElement: this.#dropdownListElement, index });
    }
  }

  /**
   * Returns true when the dropdown is taller than the space below the cell and there is more space above.
   */
  #requiresFlippingVertically(
    availableSpace: { spaceAbove: number; spaceBelow: number; cellHeight: number },
    chromeHeight: number
  ): boolean {
    const { spaceAbove, spaceBelow, cellHeight } = availableSpace;

    return opensAboveCell(this.getHeight(true) + chromeHeight, spaceAbove, spaceBelow, cellHeight);
  }

  /**
   * Applies or removes the absolute positioning that renders the dropdown above the edited cell.
   *
   * Anchored by its bottom edge, so the list ends flush with the top of the editor container, which is 1 px
   * above the cell, whatever height the list renders at. That container sits at the cell's bottom and has no
   * height of its own. For the first row under the column headers and the first `fixedRowsBottom` row,
   * `getEditedCellRect()` adds 1 px to the container's top, so the list ends flush with the cell's top there.
   */
  #toggleVerticalFlip(availableSpace: { cellHeight: number }): void {
    if (!this.#containerElement) {
      return;
    }
    const { cellHeight } = availableSpace;
    const flipNeeded = this.#cache.flippedVertically;

    if (flipNeeded) {
      this.#containerElement.style.position = 'absolute';
      this.#containerElement.style.top = 'auto';
      this.#containerElement.style.bottom = `${computeFlippedListBottom(cellHeight)}px`;
    } else {
      this.#containerElement.style.position = '';
      this.#containerElement.style.top = '';
      this.#containerElement.style.bottom = '';
    }
  }

  /**
   * Calculates the pixel height of a single dropdown row using CSS custom properties from the container's computed style.
   */
  #getEntryHeight(): number {
    if (!this.#rootDocument || !this.#containerElement) {
      return 0;
    }
    const computedStyle = this.#rootDocument.defaultView!.getComputedStyle(this.#containerElement);

    return (
      (2 * parseInt(computedStyle.getPropertyValue('--ht-menu-item-vertical-padding'), 10)) +
      parseInt(computedStyle.getPropertyValue('--ht-line-height'), 10)
    );
  }

  /**
   * Returns the vertical space the container's padding and border, and the list's padding and margin, take
   * around the rows.
   *
   * The container is `content-box`, so `getHeight()` and the inline `height` it receives describe the
   * content only, and the rows are counted without the list's own padding. The room the list needs on
   * screen is that height plus this value, which depends on the theme (or on a custom stylesheet), so it
   * is read from the computed style.
   */
  #getContainerChromeHeight(): number {
    if (!this.#rootDocument || !this.#containerElement) {
      return 0;
    }
    const { defaultView } = this.#rootDocument;
    const sum = (element: Element, properties: string[]) => {
      const style = defaultView!.getComputedStyle(element);

      return properties.reduce((total, property) => total + (parseFloat(style.getPropertyValue(property)) || 0), 0);
    };
    let height = sum(this.#containerElement, [
      'padding-top', 'padding-bottom', 'border-top-width', 'border-bottom-width',
    ]);

    if (this.#dropdownListElement) {
      height += sum(this.#dropdownListElement, ['padding-top', 'padding-bottom', 'margin-top', 'margin-bottom']);
    }

    return height;
  }

  /**
   * Returns the pixel height occupied by the list items. With `maxRowsCalculation`, it is the height of the
   * most rows the list can show, which is the entry count capped to `visibleRows`, as the list is a scrollable
   * container that never grows past that. Without it, it is the height of the rows rendered now.
   */
  #getListHeight(maxRowsCalculation: boolean): number {
    const { entriesCount, visibleRowsNumberSetting } = this.#cache;
    // A `visibleRows` of 0 or less leaves the list unsized (see `updateDimensions()`), so it shows every entry.
    const maxRenderedItems = visibleRowsNumberSetting && visibleRowsNumberSetting > 0
      ? Math.min(entriesCount, visibleRowsNumberSetting)
      : entriesCount;
    const actualRenderedItems = maxRowsCalculation
      ? maxRenderedItems
      : this.#cache.actualRenderedItemsCount ?? entriesCount;
    const entryHeight = this.#getEntryHeight();

    return actualRenderedItems * entryHeight;
  }

  /**
   * Returns the combined pixel height of the search input wrapper and separator, or 0 when the input is hidden.
   */
  #getSearchInputWrapperHeight(): number {
    if (!this.#inputController?.enabled || !this.#searchInputWrapper ||
        !this.#separatorElement || !this.#rootDocument || !this.#containerElement) {
      return 0;
    }
    const computedStyle = this.#rootDocument.defaultView!.getComputedStyle(this.#containerElement);
    const searchInputWrapperHeight = this.#searchInputWrapper.offsetHeight;
    const separatorHeight =
      this.#separatorElement.offsetHeight +
      (2 * parseInt(computedStyle.getPropertyValue('--ht-menu-vertical-padding'), 10));

    return searchInputWrapperHeight + separatorHeight;
  }

  /**
   * Creates a list item element for the given entry, marks it as selected if needed, registers events, and appends it to the list.
   */
  #addDropdownItem({
    rootDocument,
    itemKey,
    itemValue,
    indexWithinList,
    checked = false,
    disabled = false,
    ariaTags = true,
  }: {
    rootDocument: Document;
    itemKey?: string;
    itemValue: string;
    indexWithinList: number;
    checked?: boolean;
    disabled?: boolean;
    ariaTags?: boolean;
  }): void {
    if (!this.#dropdownListElement || this.#instanceId === null) {
      return;
    }
    const itemElement = createListItemElement({
      rootDocument,
      instanceId: this.#instanceId,
      itemKey,
      itemValue,
      indexWithinList,
      checked,
      disabled,
      ariaTags,
      eventManager: this.#eventManager,
      hotInstance: this.#hotInstance,
    });

    if (checked) {
      selectItem(itemElement);
    }

    this.#registerEvents(itemElement);
    this.#dropdownListElement.appendChild(itemElement);
  }

  /**
   * Attaches change and click event listeners to the checkbox inside the given list item and stores them for later removal.
   */
  #registerEvents(itemElement: HTMLLIElement): void {
    const checkbox = getCheckboxElement(itemElement);

    if (!checkbox || !this.#dropdownListElement) {
      return;
    }

    const checkboxChangeListener = () => {
      if (isControlDisabled(checkbox) && checkbox.checked) {
        checkbox.checked = false;

        return;
      }
      if (checkbox.checked) {
        selectItem(itemElement);
        this.runLocalHooks('afterDropdownItemChecked', checkbox.dataset.key, checkbox.dataset.value);
      } else {
        deselectItem(itemElement);
        this.runLocalHooks('afterDropdownItemUnchecked', checkbox.dataset.key, checkbox.dataset.value);
      }
    };

    const itemClickListener = (event: Event): void => {
      const target = eventTargetEl(event)!;

      // A press inside the checkbox's `label` (its box, its icon, or its text) already reaches the
      // input through the label, so toggling here as well would undo it.
      if (
        target === checkbox ||
        isControlDisabled(checkbox) ||
        checkbox.closest('label')?.contains(target)
      ) {
        return;
      }
      checkbox.checked = !checkbox.checked;
      checkbox.dispatchEvent(new Event('change'));
    };

    // A blocked checkbox stays focusable, so the browser still toggles it on a click, a click on its label, and
    // Space. Cancelling that click reverts the toggle before any `change` is fired.
    const checkboxClickListener = (event: Event): void => {
      if (isControlDisabled(checkbox)) {
        event.preventDefault();
      }
    };

    this.#cache.checkboxChangeListeners.set(checkbox, {
      change: checkboxChangeListener,
      click: itemClickListener,
      checkboxClick: checkboxClickListener,
    });
    this.#eventManager.addEventListener(checkbox, 'change', checkboxChangeListener);
    this.#eventManager.addEventListener(checkbox, 'click', checkboxClickListener);
    this.#eventManager.addEventListener(itemElement, 'click', itemClickListener);
  }

  /**
   * Removes the change and click listeners previously registered on the checkbox inside the given list item.
   */
  #unregisterEvents(itemElement: HTMLLIElement): void {
    const checkbox = getCheckboxElement(itemElement);

    if (!checkbox) {
      return;
    }
    const checkboxListeners = this.#cache.checkboxChangeListeners.get(checkbox);

    if (checkboxListeners) {
      this.#eventManager.removeEventListener(checkbox, 'change', checkboxListeners.change);
      this.#eventManager.removeEventListener(checkbox, 'click', checkboxListeners.checkboxClick);
      this.#eventManager.removeEventListener(itemElement, 'click', checkboxListeners.click);
      this.#cache.checkboxChangeListeners.delete(checkbox);
    }
  }

  /**
   * Resets all cached state values to their initial defaults, clearing listeners and counters.
   */
  #resetCache(): void {
    this.#cache.visibleRowsNumberSetting = null;
    this.#cache.entriesCount = 0;
    this.#cache.flippedVertically = false;
    this.#cache.currentlySelectedItemIndex = 0;
    this.#cache.checkboxChangeListeners.clear();
    this.#cache.areCheckboxesDisabled = false;
    this.#cache.sourceSortFunction = null;
  }
}

mixin(DropdownController, localHooks);
