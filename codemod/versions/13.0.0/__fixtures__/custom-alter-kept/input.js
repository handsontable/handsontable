import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

export function add(row, grid, isRow, args) {
  hot.alter('insert_row', row);
  hot.alter('insert_row', ...args);
  hot.alter(isRow ? 'insert_row' : 'insert_col', 1);
  grid.alter('insert_col');
}
