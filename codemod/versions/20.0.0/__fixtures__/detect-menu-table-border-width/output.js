import Handsontable from 'handsontable';

const hot = new Handsontable(document.querySelector('#grid'), { contextMenu: true });
const menu = hot.getPlugin('contextMenu').menu;

// TODO(handsontable-codemod 20.0.0/menu-table-border-width): Replace this read of tableBorderWidth. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#menus-are-lists-and-hotmenu-is-removed
const width = menu.tableBorderWidth;
// TODO(handsontable-codemod 20.0.0/menu-table-border-width): Replace this read of tableBorderWidth. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#menus-are-lists-and-hotmenu-is-removed
const same = menu['tableBorderWidth'];
// TODO(handsontable-codemod 20.0.0/menu-table-border-width): Replace this read of tableBorderWidth. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#menus-are-lists-and-hotmenu-is-removed
const { tableBorderWidth } = menu;
