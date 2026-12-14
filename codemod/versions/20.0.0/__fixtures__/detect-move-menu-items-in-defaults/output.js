import Handsontable from 'handsontable';

new Handsontable(document.querySelector('#rows'), {
  data: [[1]],
  // TODO(handsontable-codemod 20.0.0/move-menu-items-in-defaults): Check the default menu of this grid. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#moving-columns-and-rows-adds-menu-items-and-a-keyboard-shortcut
  contextMenu: true,
  manualRowMove: true,
});

new Handsontable(document.querySelector('#columns'), {
  data: [[1]],
  // TODO(handsontable-codemod 20.0.0/move-menu-items-in-defaults): Check the default menu of this grid. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#moving-columns-and-rows-adds-menu-items-and-a-keyboard-shortcut
  dropdownMenu: true,
  manualColumnMove: [1, 0],
});
