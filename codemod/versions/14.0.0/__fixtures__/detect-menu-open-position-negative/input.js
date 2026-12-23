import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, { contextMenu: true, dropdownMenu: true });
const menu = hot.getPlugin('contextMenu');
const popup = createPopup();

menu.open({ top: 300, left: 200 });
document.body.addEventListener('contextmenu', event => menu.open(event));
popup.open({ pageX: 200, pageY: 300 });
hot.getPlugin('comments').open({ pageX: 200, pageY: 300 });
window.open('/print');
