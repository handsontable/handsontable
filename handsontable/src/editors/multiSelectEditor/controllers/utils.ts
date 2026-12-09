import type { HotInstance } from '../../../core/types';
import type EventManager from '../../../eventManager';
import { addClass, removeClass } from '../../../helpers/dom/element';
import { syncIcon } from '../../../themes/engine/icons';
import { createCheckbox } from '../../../utils/ui/controls/checkbox';
import { setControlDisabled } from '../../../utils/ui/controls/state';
import { createSearchInput } from '../../../utils/ui/controls/textInput';
import type { TextInputHandle } from '../../../utils/ui/controls/types';
import { getCheckboxElement } from '../utils/utils';

const classPrefix = 'ht-multi-select-editor';
const SEARCH_INPUT_WRAPPER_CLASS = `${classPrefix}-search-input-wrapper`;
const SEARCH_INPUT_CLASS = `${classPrefix}-search-input`;
const SEPARATOR_CLASS = `${classPrefix}-separator`;
const NO_RESULTS_CLASS = `${classPrefix}-no-results`;
const CHECKBOX_ID_PREFIX = `${classPrefix}-item-`;

export const SELECTED_ITEM_CLASS = `${classPrefix}-item-selected`;
export const DISABLED_ITEM_CLASS = `${classPrefix}-item-disabled`;

/**
 * Applies visual selection state and checks the checkbox.
 *
 * @param {HTMLLIElement} itemElement Dropdown row element.
 */
export function selectItem(itemElement: HTMLLIElement): void {
  const checkbox = getCheckboxElement(itemElement);

  addClass(itemElement, SELECTED_ITEM_CLASS);

  if (checkbox && !checkbox.checked) {
    checkbox.checked = true;
  }
}

/**
 * Clears selection classes and unchecks the checkbox.
 *
 * @param {HTMLLIElement} itemElement Dropdown row element.
 */
export function deselectItem(itemElement: HTMLLIElement): void {
  const checkbox = getCheckboxElement(itemElement);

  removeClass(itemElement, SELECTED_ITEM_CLASS);

  if (checkbox && checkbox.checked) {
    checkbox.checked = false;
  }
}

/**
 * Creates the wrapper div for the search input.
 */
export function createSearchInputWrapper({ root }: { root: Document }): HTMLDivElement {
  const wrapperElement = root.createElement('div');

  wrapperElement.className = SEARCH_INPUT_WRAPPER_CLASS;

  return wrapperElement;
}

/**
 * The class the search icon carried before icons became elements, when it was a `<div>` painted by an `iconsMap`
 * rule. Kept on the icon the shared search field draws, as a legacy hook for custom stylesheets
 * (`.ai/BREAKING-CHANGES.md`: a class Handsontable produces stays in the DOM). The editor's own
 * stylesheet positions the icon by it.
 */
export const LEGACY_SEARCH_ICON_CLASS = 'ht-multi-select-editor-search-icon';

/**
 * The slot class `syncIcon()` keys the search icon on, so a refresh re-applies the mapping to the
 * existing element instead of appending a second icon to the field.
 */
const SEARCH_ICON_SLOT_CLASS = 'ht-multi-select-editor-search-slot';

/**
 * The classes the search icon keeps besides its slot class. `syncIcon()` rewrites the icon's classes
 * when the theme's mapping moves, so every class it must keep is passed back to it.
 */
const SEARCH_ICON_CLASSES = `ht-field__icon ${LEGACY_SEARCH_ICON_CLASS}`;

/**
 * Creates the search field: the shared layer's search input (`createSearchInput()`), named by a
 * hidden label, with the theme's search icon inside its box. The input keeps its legacy class and
 * an `id` that carries the Handsontable instance id, so two grids on one page never share it. Its
 * name and placeholder are translated, so they are written by `applySearchInputTexts()` each time
 * the editor is prepared.
 */
export function createSearchField({ hotInstance, instanceId, eventManager }: {
  hotInstance: Pick<HotInstance, 'rootDocument' | 'themeManager' | 'getSettings'>;
  instanceId: string;
  eventManager: EventManager;
}): TextInputHandle {
  const handle = createSearchInput({
    rootDocument: hotInstance.rootDocument,
    eventManager,
    // Truthy, as core reads the setting, so a later state write (disabled, invalid) follows the grid.
    ariaTags: Boolean(hotInstance.getSettings().ariaTags),
    iconHost: hotInstance,
    id: `${instanceId}-${SEARCH_INPUT_CLASS}`,
    label: '',
    hideLabel: true,
    className: SEARCH_INPUT_CLASS,
  });
  const icon = handle.controlBox.querySelector<HTMLElement>('.ht-field__icon');

  icon?.classList.add(LEGACY_SEARCH_ICON_CLASS, SEARCH_ICON_SLOT_CLASS);
  handle.control.size = 3;
  // Makes the element recognizable by Handsontable as its own component's element.
  handle.control.setAttribute('data-hot-input', '');

  return handle;
}

/**
 * Re-applies the theme's current icon mapping to the search icon inside the search field's control
 * box. The dropdown is built once per editor and reused, so without this a runtime `icons` remap or
 * theme switch would never reach the slot. A no-op unless the theme's icons revision moved.
 */
export function refreshSearchIcon(
  { hotInstance, controlBox }: {
    hotInstance: Pick<HotInstance, 'rootDocument' | 'themeManager'>;
    controlBox: HTMLElement;
  }
): void {
  syncIcon(hotInstance, controlBox, SEARCH_ICON_SLOT_CLASS, 'search', {
    className: SEARCH_ICON_CLASSES,
  });
}

/**
 * Writes the search field's name (its hidden label) and placeholder, in the grid's current language.
 * The name is the label's text, so it holds with `ariaTags: false` too. An unchanged name is not
 * written again: VoiceOver reads a focused field again on any change to its name, even to the same text.
 */
export function applySearchInputTexts(
  field: Pick<TextInputHandle, 'label' | 'control'>,
  { label, placeholder }: { label: string; placeholder: string }
): void {
  if (field.label.textContent !== label) {
    field.label.textContent = label;
  }

  field.control.placeholder = placeholder;
}

/**
 * Creates the separator line element.
 */
export function createSeparatorElement({ root }: { root: Document }): HTMLElement {
  const separatorElement = root.createElement('div');

  separatorElement.className = SEPARATOR_CLASS;

  return separatorElement;
}

/**
 * Creates the hidden element that says a search matched no option. It is a sibling of the list, never
 * an item in it: the focus helpers index the list's children, so an item would become the first
 * option for ArrowDown. It carries no live region role, because the editor announces the same text
 * through the shared announcer, and a second live region would read it twice.
 */
export function createNoResultsElement({ root }: { root: Document }): HTMLDivElement {
  const element = root.createElement('div');

  element.className = NO_RESULTS_CLASS;
  element.hidden = true;

  return element;
}

/**
 * Creates the list element that holds dropdown items.
 */
export function createListElement({ root }: { root: Document }): HTMLUListElement {
  return root.createElement('ul');
}

/**
 * Gets the width of the dropdown.
 */
export function getDropdownWidth({ dropdownListElement }: { dropdownListElement: HTMLUListElement }): number {
  return dropdownListElement.offsetWidth;
}

/**
 * Deselects all items in the dropdown.
 */
export function deselectAllItems({ dropdownListElement }: { dropdownListElement: HTMLUListElement }): void {
  dropdownListElement.querySelectorAll<HTMLLIElement>(`.${SELECTED_ITEM_CLASS}`).forEach(
    itemElement => deselectItem(itemElement)
  );
}

/**
 * Defocuses the item at the given index.
 */
export function defocusItem({
  dropdownListElement,
  index,
}: { dropdownListElement: HTMLUListElement; index: number }): void {
  const itemElement = dropdownListElement.children[index] as HTMLLIElement | undefined;

  if (itemElement) {
    const checkbox = getCheckboxElement(itemElement);

    if (checkbox) {
      checkbox.blur();
    }
  }
}

/**
 * Focuses the item at the given index.
 */
export function focusItemAt({
  dropdownListElement,
  index,
}: { dropdownListElement: HTMLUListElement; index: number }): void {
  const itemElement = dropdownListElement.children[index] as HTMLLIElement | undefined;

  if (itemElement) {
    const checkbox = getCheckboxElement(itemElement);

    if (checkbox) {
      checkbox.focus();
    }
  }
}

/**
 * Sets whether an option's checkbox is blocked by the `maxSelections` limit. A blocked checkbox stays
 * focusable, so the arrow keys still reach it and a screen reader says it is unavailable: the state goes
 * into `data-ht-disabled`, and `aria-disabled` mirrors it while `ariaTags` is on. The legacy
 * `data-disabled` attribute is still written, as a hook for custom stylesheets.
 *
 * @param {HTMLInputElement} checkbox The option's checkbox.
 * @param {boolean} disabled The new state.
 * @param {boolean} ariaTags Whether ARIA states may be written.
 */
export function setItemCheckboxDisabled(checkbox: HTMLInputElement, disabled: boolean, ariaTags: boolean): void {
  checkbox.dataset.disabled = disabled ? 'true' : 'false';
  setControlDisabled(checkbox, disabled, { ariaTags, keepFocusable: true });

  // The row's own class drives its cursor and hover look, because core styles cannot use `:has()`.
  const itemElement = checkbox.closest('li');

  if (itemElement) {
    itemElement.classList.toggle(DISABLED_ITEM_CLASS, disabled);
  }
}

/**
 * Disables the unchecked checkboxes in the dropdown.
 */
export function disableUncheckedCheckboxes({
  dropdownListElement,
  ariaTags,
}: { dropdownListElement: HTMLUListElement; ariaTags: boolean }): void {
  dropdownListElement.querySelectorAll<HTMLInputElement>('input[type="checkbox"]:not(:checked)').forEach((checkbox) => {
    setItemCheckboxDisabled(checkbox, true, ariaTags);
  });
}

/**
 * Enables all checkboxes in the dropdown.
 */
export function enableAllCheckboxes({
  dropdownListElement,
  ariaTags,
}: { dropdownListElement: HTMLUListElement; ariaTags: boolean }): void {
  dropdownListElement.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((checkbox) => {
    setItemCheckboxDisabled(checkbox, false, ariaTags);
  });
}

export interface CreateListItemElementOptions {
  rootDocument: Document;
  instanceId: string;
  itemKey?: string;
  itemValue: string;
  indexWithinList: number;
  checked?: boolean;
  disabled?: boolean;
  ariaTags?: boolean;
  eventManager: EventManager;
  hotInstance: Pick<HotInstance, 'rootDocument' | 'themeManager'>;
}

/**
 * Creates a single dropdown row: an `li` holding the shared layer's checkbox
 * (`label.ht-checkbox > input + icon + span`), named by the option's text. The list stays a plain list
 * of native checkboxes: a `listbox` cannot hold a checkbox. The checkbox keeps its focus when the
 * `maxSelections` limit blocks it, so the arrow keys still reach it.
 *
 * Returns the row and `releaseCheckbox`, which removes the listeners the checkbox registered. Call it
 * when the row leaves the list.
 */
export function createListItemElement({
  rootDocument,
  instanceId,
  itemKey,
  itemValue,
  indexWithinList,
  checked = false,
  disabled = false,
  ariaTags = true,
  eventManager,
  hotInstance,
}: CreateListItemElementOptions): { itemElement: HTMLLIElement; releaseCheckbox: () => void } {
  const itemElement = rootDocument.createElement('li');
  const checkbox = createCheckbox({
    rootDocument,
    eventManager,
    ariaTags,
    iconHost: hotInstance,
    label: itemValue,
    keepFocusable: true,
  });
  const checkboxElement = checkbox.control;

  checkboxElement.id = `${instanceId}-${CHECKBOX_ID_PREFIX}${indexWithinList}`;
  checkboxElement.dataset.value = itemValue;
  checkboxElement.dataset.index = String(indexWithinList);
  // Makes the element recognizable by Handsontable as its own component's element.
  checkboxElement.dataset.hotInput = '';

  if (itemKey) {
    checkboxElement.dataset.key = itemKey;
  }

  itemElement.appendChild(checkbox.element);
  // After the row is built, so the row gets its disabled class too.
  setItemCheckboxDisabled(checkboxElement, disabled && !checked, ariaTags);

  return { itemElement, releaseCheckbox: checkbox.destroy };
}
