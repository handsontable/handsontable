import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, { contextMenu: true, dropdownMenu: true });
const menu = hot.getPlugin('dropdownMenu');
const button = document.querySelector('button');
const rect = button.getBoundingClientRect();

menu.open(rect);
menu.open(button.getBoundingClientRect());
menu.open({ top: rect.top, left: rect.left, width: rect.width });
