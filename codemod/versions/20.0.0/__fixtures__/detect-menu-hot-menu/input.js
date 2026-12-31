import Handsontable from 'handsontable';

const hot = new Handsontable(document.querySelector('#grid'), { contextMenu: true });
const menu = hot.getPlugin('contextMenu').menu;

const [row] = menu.hotMenu.getSelectedLast();
const grid = menu['hotMenu'];
const { hotMenu } = menu;
