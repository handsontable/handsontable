/**
 * Readers for the menus, the Filters panel and the editor lists in the Jasmine suite.
 *
 * Today these surfaces are nested Handsontable grids. A spec that reads them through these helpers,
 * instead of querying `.ht_master .htCore td` itself, keeps working when they are rebuilt as semantic
 * DOM. A reader that finds no open surface returns `null`, so a negative assertion cannot pass when the
 * surface never opened; a reader of one item returns `undefined` when the open menu has no such item. The Playwright suite has the same readers as page objects
 * (`tests/fixtures/pages/MenuPage.ts`, `FilterPanelPage.ts`, `ComboboxPage.ts`).
 */

/**
 * The path from a menu container to its own item cells. It is written out to the cell, so the cells
 * of a grid nested in an item (the Filters value list in the column menu) never match.
 */
const OWN_ITEM_CELLS = ':scope > .ht_master > .wtHolder > .wtHider > .wtSpreader > table.htCore > tbody > tr > td';

/**
 * The check mark and the mixed mark a checkable item draws before its label.
 */
const LEADING_MARK = /^[✓–]/;

/**
 * Finds the open top-level menu of one kind.
 *
 * @param {string} menuClass The menu container class, `htContextMenu` or `htDropdownMenu`.
 * @returns {HTMLElement|undefined}
 */
function openTopLevelMenu(menuClass) {
  return Array.from(document.querySelectorAll(`.${menuClass}:not([class*="${menuClass}Sub_"])`))
    .find(container => container.querySelector(OWN_ITEM_CELLS) !== null && container.checkVisibility());
}

/**
 * The menu a reader uses when none is given: the open context menu, else the open dropdown menu.
 *
 * @returns {HTMLElement|undefined}
 */
function defaultMenuRoot() {
  return openTopLevelMenu('htContextMenu') ?? openTopLevelMenu('htDropdownMenu');
}

/**
 * The visible label of one menu item cell, without the check mark and the submenu arrow.
 *
 * @param {HTMLElement} cell The item cell.
 * @returns {string}
 */
function itemLabel(cell) {
  const isCustom = cell.classList.contains('htCustomMenuRenderer');
  const wrapper = (isCustom ? cell : (cell.querySelector('.htItemWrapper') ?? cell)).cloneNode(true);

  wrapper.querySelectorAll('span.selected, span.htMixed, .htSubmenuIcon').forEach(mark => mark.remove());

  return wrapper.textContent.replace(LEADING_MARK, '').trim();
}

/**
 * The cells of a menu's own items the user can see: separators, rows hidden with a zero height, and
 * the Filters panel rows of the column menu are left out.
 *
 * @param {HTMLElement} menuRoot The menu container.
 * @returns {HTMLElement[]}
 */
function visibleItemCells(menuRoot) {
  if (!menuRoot) {
    return [];
  }

  return Array.from(menuRoot.querySelectorAll(OWN_ITEM_CELLS))
    .filter(cell => !cell.classList.contains('htSeparator'))
    .filter(cell => !Array.from(cell.classList).some(name => name.startsWith('htFiltersMenu')))
    .filter(cell => cell.getBoundingClientRect().height > 0);
}

/**
 * The container class of each menu kind a reader takes.
 */
const MENU_CLASS = {
  context: 'htContextMenu',
  dropdown: 'htDropdownMenu',
};

/**
 * Returns the open submenu container of the item with this label.
 *
 * @param {string} label The label of the item that opens the submenu.
 * @param {'context'|'dropdown'} [kind] Which menu: the context menu or the column (dropdown) menu.
 * @returns {HTMLElement|null}
 */
export function getSubMenuRoot(label, kind = 'context') {
  const menuClass = MENU_CLASS[kind];

  if (!menuClass) {
    throw new Error(`Unknown menu kind ${JSON.stringify(kind)}: use 'context' or 'dropdown'.`);
  }

  const container = document.querySelector(`.${menuClass}Sub_${label.replace(/[^A-Za-z0-9]/g, '_')}`);

  return container?.checkVisibility() ? container : null;
}

/**
 * Returns the labels of a menu's visible items, top to bottom.
 *
 * @param {HTMLElement|null} [menuRoot] The menu container. Defaults to the open context menu, else the
 *   open dropdown menu. Pass `getSubMenuRoot()` to read a submenu.
 * @returns {string[]|null} The labels, or `null` when there is no menu to read.
 */
export function getMenuItemLabels(menuRoot = defaultMenuRoot()) {
  if (!menuRoot) {
    return null;
  }

  return visibleItemCells(menuRoot)
    .map(itemLabel)
    .filter(label => label.length > 0);
}

/**
 * Returns the element of the menu item with this label.
 *
 * @param {string} label The item's visible label.
 * @param {HTMLElement|null} [menuRoot] The menu container. Defaults as in `getMenuItemLabels()`.
 * @returns {HTMLElement|null|undefined} The item, `undefined` when the menu has no such item, or `null`
 *   when there is no menu to read.
 */
export function getMenuItemByLabel(label, menuRoot = defaultMenuRoot()) {
  if (!menuRoot) {
    return null;
  }

  return visibleItemCells(menuRoot).find(cell => itemLabel(cell) === label);
}

/**
 * Returns what a menu item says about itself.
 *
 * @param {string} label The item's visible label.
 * @param {HTMLElement|null} [menuRoot] The menu container. Defaults as in `getMenuItemLabels()`.
 * @returns {{ role: string|null, disabled: boolean, checked: boolean|'mixed'|null, ariaLabel: string|null }|null|undefined}
 *   The state, `undefined` when the menu has no such item, or `null` when there is no menu to read.
 */
export function getMenuItemState(label, menuRoot = defaultMenuRoot()) {
  if (!menuRoot) {
    return null;
  }

  const cell = getMenuItemByLabel(label, menuRoot);

  if (!cell) {
    return undefined;
  }

  const ariaChecked = cell.getAttribute('aria-checked');
  let checked = null;

  if (ariaChecked === 'mixed' || cell.querySelector('span.htMixed')) {
    checked = 'mixed';
  } else if (ariaChecked === 'true' || cell.querySelector('span.selected')) {
    checked = true;
  } else if (ariaChecked === 'false') {
    checked = false;
  }

  return {
    role: cell.getAttribute('role'),
    disabled: cell.getAttribute('aria-disabled') === 'true' || cell.classList.contains('htDisabled'),
    checked,
    ariaLabel: cell.getAttribute('aria-label'),
  };
}

/**
 * Returns the labels of the drawn rows of the open Filters value list. The list is virtualized, so a
 * long list has values this does not return.
 *
 * @returns {string[]|null} The labels, or `null` when the Filters panel is not open.
 */
export function getFilterValueLabels() {
  const panel = openTopLevelMenu('htDropdownMenu');

  if (!panel) {
    return null;
  }

  return Array.from(panel.querySelectorAll('.htUIMultipleSelect .ht-filters-value-list > li label'))
    .map(label => label.textContent.trim());
}

/**
 * Returns the labels of an open condition list of the Filters panel.
 *
 * @param {1|2} n Which condition select: the first, or the second one under the operator.
 * @returns {string[]|null} The labels, or `null` when that list is not open.
 */
export function getFilterConditionLabels(n) {
  // The popup opened last is moved to the end of its container, so the DOM order of the popups is not the
  // order of the selects: the list is found through the n-th select's button, whose id names it.
  const button = document.querySelectorAll('.htFiltersMenuCondition .htUISelect button')[n - 1];
  const list = button ? document.getElementById(`${button.id}-list`) : null;
  const menu = list ? list.closest('.htFiltersConditionsMenu') : null;

  if (!menu?.checkVisibility()) {
    return null;
  }

  // The list is a listbox of the shared UI layer: its options are `li` elements.
  return Array.from(menu.querySelectorAll('.ht-listbox > li'), option => option.textContent.trim());
}

/**
 * Finds the list of the open `autocomplete`, `dropdown` or `handsontable` editor.
 *
 * @returns {HTMLElement|null}
 */
function openComboboxList() {
  return document.querySelector('.handsontableInputHolder:not(.ht_editor_hidden) .handsontableEditor');
}

/**
 * The label of one editor list option: its cells joined with a tab.
 *
 * @param {HTMLElement} row The option row.
 * @returns {string}
 */
function optionLabel(row) {
  return Array.from(row.querySelectorAll('td')).map(cell => cell.textContent.trim()).join('\t');
}

/**
 * Returns the labels of the drawn options of the open `autocomplete`, `dropdown` or `handsontable`
 * editor list. An option with several columns reads as its cells joined with a tab.
 *
 * @returns {string[]|null} The labels, or `null` when no editor list is open.
 */
export function getComboboxOptionLabels() {
  const list = openComboboxList();

  if (!list) {
    return null;
  }

  return Array.from(list.querySelectorAll('.ht_master .htCore tbody tr')).map(optionLabel);
}

/**
 * Returns the label of the highlighted option of the open editor list. An option with several columns
 * reads as its cells joined with a tab, as in `getComboboxOptionLabels()`.
 *
 * @returns {string|null} The label, or `null` when no list is open or no option is highlighted.
 */
export function getComboboxHighlightedOption() {
  const highlighted = openComboboxList()?.querySelector('.ht_master .htCore tbody td.current');

  return highlighted ? optionLabel(highlighted.parentElement) : null;
}
