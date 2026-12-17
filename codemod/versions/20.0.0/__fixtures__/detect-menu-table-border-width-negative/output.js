import Handsontable from 'handsontable';

const hot = new Handsontable(document.querySelector('#grid'), { contextMenu: true });
const menu = hot.getPlugin('contextMenu').menu;

// A longer name is not the removed member.
const wide = menu.tableBorderWidthPx;
const other = menu.getSelectedIndex();
