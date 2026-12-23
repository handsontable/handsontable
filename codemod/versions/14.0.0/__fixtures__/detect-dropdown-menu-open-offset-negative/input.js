import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, { contextMenu: true, dropdownMenu: true });
const menu = hot.getPlugin('dropdownMenu');
const button = document.querySelector('button');
const rect = button.getBoundingClientRect();

menu.open({ top: rect.top, left: rect.left });
menu.open({ top: rect.top, left: rect.left }, { left: rect.width });
menu.open(rect, { left: rect.width });
hot.getPlugin('contextMenu').open({ top: 1, left: 2, width: 3 });
button.addEventListener('click', event => menu.open(event));
