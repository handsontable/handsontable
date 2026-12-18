import Handsontable from 'handsontable';

const hot = new Handsontable(document.querySelector('#grid'), { contextMenu: true });
const menu = hot.getPlugin('contextMenu').menu;

// The menu's own methods, and longer names, are not the removed member.
const index = menu.getSelectedIndex();
const item = menu.getItemElement(index);
const hotMenuItems = menu.hotMenuItems;
