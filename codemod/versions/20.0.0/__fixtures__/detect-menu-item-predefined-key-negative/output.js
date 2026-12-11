import Handsontable from 'handsontable';

const columns = [{ key: 'alignment', title: 'A column description, not a menu item' }];

new Handsontable(document.querySelector('#grid'), {
  data: [[1]],
  columns,
  contextMenu: ['row_above', { key: 'my_item', name: 'Mine', callback() {} }],
});
