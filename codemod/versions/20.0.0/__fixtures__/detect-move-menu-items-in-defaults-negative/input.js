import Handsontable from 'handsontable';

new Handsontable(document.querySelector('#grid'), {
  data: [[1]],
  contextMenu: ['row_above', 'row_below'],
  dropdownMenu: ['col_left', 'col_right'],
  manualColumnMove: true,
  manualRowMove: true,
});
