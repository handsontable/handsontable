import Handsontable from 'handsontable';

new Handsontable(document.querySelector('#grid'), {
  data: [[1]],
  contextMenu: ['row_above', 'row_below'],
  dropdownMenu: ['col_left', 'col_right'],
  manualColumnMove: true,
  manualRowMove: true,
});

// A grid with the default menus and no move plugin, beside a grid with a move plugin and listed menus.
new Handsontable(document.querySelector('#menus'), {
  data: [[1]],
  contextMenu: true,
  dropdownMenu: true,
});

new Handsontable(document.querySelector('#moves'), {
  data: [[1]],
  contextMenu: ['undo', 'redo'],
  manualColumnMove: true,
});

// The column menu gets no row items.
new Handsontable(document.querySelector('#rows'), {
  data: [[1]],
  dropdownMenu: true,
  manualRowMove: true,
});
