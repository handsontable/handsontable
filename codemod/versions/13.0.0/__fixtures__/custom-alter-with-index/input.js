import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});
const LAST = 9;

hot.alter('insert_row', 10);
hot.alter('insert_col', LAST, 1);
hot.alter('insert_row', hot.countRows());
button.onclick = (row) => {
  hot?.alter('insert_row', row + 1);
  hot.alter('insert_col', row ?? 0);
};
