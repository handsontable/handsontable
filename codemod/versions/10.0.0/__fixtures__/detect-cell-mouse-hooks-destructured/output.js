import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data });

// TODO(handsontable-codemod 10.0.0/cell-mouse-hooks): Rename cells to cell on the last argument of this hook. See https://handsontable.com/docs/javascript-data-grid/migration-from-9.0-to-10.0#adapt-to-the-handsontable-hooks-changes
hot.addHook('beforeOnCellMouseOver', (event, coords, TD, controller) => {
  const { row, cells } = controller;

  log(row, cells);
});
