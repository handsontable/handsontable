import Handsontable from 'handsontable';

const hot = new Handsontable(document.querySelector('#grid'), { contextMenu: true });
const menu = hot.getPlugin('contextMenu').menu;

// TODO(handsontable-codemod 20.0.0/menu-hot-menu): Replace this read of hotMenu. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#menus-are-lists-and-hotmenu-is-removed
const [row] = menu.hotMenu.getSelectedLast();
// TODO(handsontable-codemod 20.0.0/menu-hot-menu): Replace this read of hotMenu. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#menus-are-lists-and-hotmenu-is-removed
const grid = menu['hotMenu'];
// TODO(handsontable-codemod 20.0.0/menu-hot-menu): Replace this read of hotMenu. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#menus-are-lists-and-hotmenu-is-removed
const { hotMenu } = menu;
