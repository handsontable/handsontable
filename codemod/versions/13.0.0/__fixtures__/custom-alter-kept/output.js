import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

export function add(row, grid, isRow, args) {
  // TODO(handsontable-codemod 13.0.0/alter-insert-actions): Replace the 'insert_row' or 'insert_col' action, which 13.0 removed. See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#replace-insert_row-and-insert_col-in-your-alter-calls
  hot.alter('insert_row', row);
  // TODO(handsontable-codemod 13.0.0/alter-insert-actions): Replace the 'insert_row' or 'insert_col' action, which 13.0 removed. See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#replace-insert_row-and-insert_col-in-your-alter-calls
  hot.alter('insert_row', ...args);
  // TODO(handsontable-codemod 13.0.0/alter-insert-actions): Replace the 'insert_row' or 'insert_col' action, which 13.0 removed. See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#replace-insert_row-and-insert_col-in-your-alter-calls
  hot.alter(isRow ? 'insert_row' : 'insert_col', 1);
  // TODO(handsontable-codemod 13.0.0/alter-insert-actions): Replace the 'insert_row' or 'insert_col' action, which 13.0 removed. See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#replace-insert_row-and-insert_col-in-your-alter-calls
  grid.alter('insert_col');
}
