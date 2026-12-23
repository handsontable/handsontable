import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});
const LAST = 9;

hot.alter('insert_row_above', 10);
hot.alter('insert_col_start', LAST, 1);
hot.alter('insert_row_above', hot.countRows());
button.onclick = (row) => {
  hot?.alter('insert_row_above', row + 1);
  hot.alter('insert_col_start', row ?? 0);
};
