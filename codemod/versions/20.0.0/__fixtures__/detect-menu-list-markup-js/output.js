import Handsontable from 'handsontable';

// TODO(handsontable-codemod 20.0.0/menu-list-markup): Update this selector for the new markup of the menus. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#menus-are-lists-and-hotmenu-is-removed
const items = document.querySelectorAll('.htContextMenu .htCore td');
// TODO(handsontable-codemod 20.0.0/menu-list-markup): Update this selector for the new markup of the menus. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#menus-are-lists-and-hotmenu-is-removed
const disabled = document.querySelectorAll('.htDropdownMenu tbody td.htDisabled');
// TODO(handsontable-codemod 20.0.0/menu-list-markup): Update this selector for the new markup of the menus. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#menus-are-lists-and-hotmenu-is-removed
const submenu = document.querySelector('.htContextMenuSub_Alignment td');

// The new markup, and a cell of the grid, still match.
const current = document.querySelector('.htContextMenu .ht-menu__list > li.current');
const cell = document.querySelector('.handsontable td.current');
