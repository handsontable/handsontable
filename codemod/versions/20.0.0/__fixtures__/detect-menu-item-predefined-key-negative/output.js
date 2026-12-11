import Handsontable from 'handsontable';

const columns = [{ key: 'alignment', title: 'A column description, not a menu item' }];

// A list kept in a variable is outside the rule, which reads the lists written inline.
const items = [{ key: 'row_above', name: 'Add above' }];

new Handsontable(document.querySelector('#grid'), {
  data: [[1]],
  columns,
  contextMenu: ['row_above', { key: 'my_item', name: 'Mine', callback() {} }],
  dropdownMenu: items,
});
