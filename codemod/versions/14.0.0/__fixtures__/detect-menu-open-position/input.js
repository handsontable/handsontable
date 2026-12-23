import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, { contextMenu: true, dropdownMenu: true });
const menu = hot.getPlugin('contextMenu');
const position = { pageX: 10, pageY: 20 };

menu.open({ pageX: 200, pageY: 300 });
menu.open(position);
hot.getPlugin('dropdownMenu').open({ pageX: 200, pageY: 300 });
