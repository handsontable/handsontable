import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, { contextMenu: true, dropdownMenu: true });
const menu = hot.getPlugin('contextMenu');
const position = { pageX: 10, pageY: 20 };

// TODO(handsontable-codemod 14.0.0/menu-open-position): Pass { top, left } to open(), because 14.0 no longer reads pageX and pageY from a position object. See https://handsontable.com/docs/javascript-data-grid/migration-from-13.1-to-14.0#update-contextmenuopen-and-dropdownmenuopen-calls
menu.open({ pageX: 200, pageY: 300 });
// TODO(handsontable-codemod 14.0.0/menu-open-position): Pass { top, left } to open(), because 14.0 no longer reads pageX and pageY from a position object. See https://handsontable.com/docs/javascript-data-grid/migration-from-13.1-to-14.0#update-contextmenuopen-and-dropdownmenuopen-calls
menu.open(position);
// TODO(handsontable-codemod 14.0.0/menu-open-position): Pass { top, left } to open(), because 14.0 no longer reads pageX and pageY from a position object. See https://handsontable.com/docs/javascript-data-grid/migration-from-13.1-to-14.0#update-contextmenuopen-and-dropdownmenuopen-calls
hot.getPlugin('dropdownMenu').open({ pageX: 200, pageY: 300 });
