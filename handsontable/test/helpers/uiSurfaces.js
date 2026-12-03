/**
 * Readers for the menus, the Filters panel and the editor lists in the Jasmine suite.
 *
 * Today these surfaces are nested Handsontable grids. A spec that reads them through these helpers,
 * instead of querying `.ht_master .htCore td` itself, keeps working when they are rebuilt as semantic
 * DOM: only this file changes. The Playwright suite has the same readers as page objects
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
  const wrapper = (cell.querySelector('.htItemWrapper') ?? cell).cloneNode(true);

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
 * Returns the labels of a menu's visible items, top to bottom.
 *
 * @param {HTMLElement} [menuRoot] The menu container. Defaults to the open context menu, else the open
 *   dropdown menu. Pass a submenu container (`.htContextMenuSub_<name>`) to read a submenu.
 * @returns {string[]}
 */
export function getMenuItemLabels(menuRoot = defaultMenuRoot()) {
  return visibleItemCells(menuRoot)
    .map(itemLabel)
    .filter(label => label.length > 0);
}

/**
 * Returns the element of the menu item with this label.
 *
 * @param {string} label The item's visible label.
 * @param {HTMLElement} [menuRoot] The menu container. Defaults as in `getMenuItemLabels()`.
 * @returns {HTMLElement|undefined}
 */
export function getMenuItemByLabel(label, menuRoot = defaultMenuRoot()) {
  return visibleItemCells(menuRoot).find(cell => itemLabel(cell) === label);
}

/**
 * Returns what a menu item says about itself.
 *
 * @param {string} label The item's visible label.
 * @param {HTMLElement} [menuRoot] The menu container. Defaults as in `getMenuItemLabels()`.
 * @returns {{ role: string|null, disabled: boolean, checked: boolean|'mixed'|null, ariaLabel: string|null }|undefined}
 */
export function getMenuItemState(label, menuRoot = defaultMenuRoot()) {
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
 * @returns {string[]}
 */
export function getFilterValueLabels() {
  const panel = openTopLevelMenu('htDropdownMenu');

  if (!panel) {
    return [];
  }

  return Array.from(panel.querySelectorAll('.htUIMultipleSelect .ht_master .htCore tbody label'))
    .map(label => label.textContent.trim());
}

/**
 * Returns the labels of an open condition list of the Filters panel.
 *
 * @param {1|2} n Which condition select: the first, or the second one under the operator.
 * @returns {string[]}
 */
export function getFilterConditionLabels(n) {
  const menus = Array.from(document.querySelectorAll('.htFiltersConditionsMenu'));

  return getMenuItemLabels(menus[n - 1]);
}

/**
 * Returns the labels of the drawn options of the open `autocomplete`, `dropdown` or `handsontable`
 * editor list. An option with several columns reads as its cells joined with a tab.
 *
 * @returns {string[]}
 */
export function getComboboxOptionLabels() {
  const list = document.querySelector('.handsontableInputHolder:not(.ht_editor_hidden) .handsontableEditor');

  if (!list) {
    return [];
  }

  return Array.from(list.querySelectorAll('.ht_master .htCore tbody tr'))
    .map(row => Array.from(row.querySelectorAll('td')).map(cell => cell.textContent.trim()).join('\t'));
}

/**
 * Returns the label of the highlighted option of the open editor list, or `null`.
 *
 * @returns {string|null}
 */
export function getComboboxHighlightedOption() {
  const list = document.querySelector('.handsontableInputHolder:not(.ht_editor_hidden) .handsontableEditor');
  const highlighted = list?.querySelector('.ht_master .htCore tbody td.current');

  return highlighted ? highlighted.textContent.trim() : null;
}
