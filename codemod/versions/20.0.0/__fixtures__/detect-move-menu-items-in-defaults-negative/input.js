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

// The default column menu gets no move items, so it is not reported.
new Handsontable(document.querySelector('#rows'), {
  data: [[1]],
  dropdownMenu: true,
  manualRowMove: true,
});

new Handsontable(document.querySelector('#columns'), {
  data: [[1]],
  dropdownMenu: true,
  manualColumnMove: true,
});

// A move plugin that is off adds no items.
new Handsontable(document.querySelector('#off'), {
  data: [[1]],
  contextMenu: true,
  manualColumnMove: false,
  manualRowMove: null,
});
