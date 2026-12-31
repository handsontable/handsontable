import Handsontable from 'handsontable';

const hot = new Handsontable(document.querySelector('#grid'), { contextMenu: true });
const menu = hot.getPlugin('contextMenu').menu;

const width = menu.tableBorderWidth;
const same = menu['tableBorderWidth'];
const { tableBorderWidth } = menu;
