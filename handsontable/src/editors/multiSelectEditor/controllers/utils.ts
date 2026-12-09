import type { HotInstance } from '../../../core/types';
import { addClass, removeClass, setAttribute } from '../../../helpers/dom/element';
import { A11Y_LABEL } from '../../../helpers/a11y';
import { createIcon, syncIcon } from '../../../themes/engine/icons';
import { setControlDisabled } from '../../../utils/ui/controls/state';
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
 * rule. Kept on the new `<i class="ht-icon ht-icon-search">` as a legacy hook for custom
 * stylesheets (`.ai/BREAKING-CHANGES.md`: a class Handsontable produces stays in the DOM); nothing
 * in the shipped CSS targets it any more.
 */
export const LEGACY_SEARCH_ICON_CLASS = 'ht-multi-select-editor-search-icon';

/**
 * The slot class `syncIcon()` keys the search icon on, so a refresh re-applies the mapping to the
 * existing element instead of appending a second icon to the wrapper.
 */
const SEARCH_ICON_SLOT_CLASS = 'ht-multi-select-editor-search-slot';

/**
 * Creates the search icon element: a real `<i class="ht-icon ht-icon-search">` (`createIcon()`),
 * styled by the generic `.ht-icon-search` rule the theme engine generates for every icon slot, and
 * still carrying the legacy class name.
 */
export function createSearchIcon(
  { hotInstance }: { hotInstance: Pick<HotInstance, 'rootDocument' | 'themeManager'> }
): HTMLElement {
  return createIcon(hotInstance, 'search', { className: `${LEGACY_SEARCH_ICON_CLASS} ${SEARCH_ICON_SLOT_CLASS}` });
}

/**
 * Re-applies the theme's current icon mapping to the search icon inside a dropdown's search-input
 * wrapper. The dropdown is built once per editor and reused, so without this a runtime `icons` remap
 * or theme switch would never reach the slot. A no-op unless the theme's icons revision moved.
 */
export function refreshSearchIcon(
  { hotInstance, wrapper }: {
    hotInstance: Pick<HotInstance, 'rootDocument' | 'themeManager'>;
    wrapper: HTMLElement;
  }
): void {
  syncIcon(hotInstance, wrapper, SEARCH_ICON_SLOT_CLASS, 'search', {
    className: LEGACY_SEARCH_ICON_CLASS,
  });
}

/**
 * Creates the search input element. Its `id` carries the Handsontable instance id, so two grids on
 * one page never share it. Its name and placeholder are translated, so they are written by
 * `applySearchInputTexts()` each time the editor is prepared.
 */
export function createSearchInputElement(
  { root, instanceId }: { root: Document; instanceId: string }
): HTMLInputElement {
  const inputElement = root.createElement('input');

  setAttribute(inputElement, [
    ['type', 'text'],
    ['size', 3],
    ['id', `${instanceId}-${SEARCH_INPUT_CLASS}`],
    // Makes the element recognizable by Handsontable as its own component's element.
    ['data-hot-input', ''],
  ]);
  addClass(inputElement, SEARCH_INPUT_CLASS);

  return inputElement;
}

/**
 * Writes the search input's accessible name and placeholder, in the grid's current language.
 */
export function applySearchInputTexts(
  inputElement: HTMLInputElement,
  { label, placeholder }: { label: string; placeholder: string }
): void {
  setAttribute(inputElement, [
    A11Y_LABEL(label),
    ['placeholder', placeholder],
  ]);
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
  hotInstance: Pick<HotInstance, 'rootDocument' | 'themeManager'>;
}

/**
 * Creates a single dropdown row with a checkbox and label.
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
  hotInstance,
}: CreateListItemElementOptions): HTMLLIElement {
  const itemElement = rootDocument.createElement('li');
  const innerContainer = rootDocument.createElement('div');
  const checkboxElement = rootDocument.createElement('input');
  const labelElement = rootDocument.createElement('label');

  checkboxElement.id = `${instanceId}-${CHECKBOX_ID_PREFIX}${indexWithinList}`;
  checkboxElement.type = 'checkbox';
  checkboxElement.dataset.value = itemValue;
  checkboxElement.dataset.index = String(indexWithinList);
  // Makes the element recognizable by Handsontable as its own component's element.
  checkboxElement.dataset.hotInput = '';

  if (itemKey) {
    checkboxElement.dataset.key = itemKey;
  }

  labelElement.htmlFor = checkboxElement.id;
  labelElement.textContent = itemValue;

  innerContainer.appendChild(checkboxElement);
  // Structurally the same as `checkboxRenderer`'s tick: an `<input>` can hold no
  // children, so the checked-state icon is a sibling instead, inserted right after it and before
  // the label. `_multi-select-editor.scss` drives its visibility with `input:checked + .ht-icon`
  // rather than the `.ht-multi-select-editor-item-selected` class `selectItem()`/`deselectItem()`
  // also toggle - that class is still applied, but only for the row's background highlight now.
  innerContainer.appendChild(createIcon(hotInstance, 'checkbox'));
  innerContainer.appendChild(labelElement);
  itemElement.appendChild(innerContainer);
  // After the row is built, so the row gets its disabled class too.
  setItemCheckboxDisabled(checkboxElement, disabled && !checked, ariaTags);

  return itemElement;
}
