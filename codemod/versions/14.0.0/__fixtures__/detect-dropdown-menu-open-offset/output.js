import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, { contextMenu: true, dropdownMenu: true });
const menu = hot.getPlugin('dropdownMenu');
const button = document.querySelector('button');
const rect = button.getBoundingClientRect();

// TODO(handsontable-codemod 14.0.0/dropdown-menu-open-offset): Check where this menu opens when it has no room on the right, or in a right-to-left grid. See https://handsontable.com/docs/javascript-data-grid/migration-from-13.1-to-14.0#update-contextmenuopen-and-dropdownmenuopen-calls
menu.open(rect);
// TODO(handsontable-codemod 14.0.0/dropdown-menu-open-offset): Check where this menu opens when it has no room on the right, or in a right-to-left grid. See https://handsontable.com/docs/javascript-data-grid/migration-from-13.1-to-14.0#update-contextmenuopen-and-dropdownmenuopen-calls
menu.open(button.getBoundingClientRect());
// TODO(handsontable-codemod 14.0.0/dropdown-menu-open-offset): Check where this menu opens when it has no room on the right, or in a right-to-left grid. See https://handsontable.com/docs/javascript-data-grid/migration-from-13.1-to-14.0#update-contextmenuopen-and-dropdownmenuopen-calls
menu.open({ top: rect.top, left: rect.left, width: rect.width });
