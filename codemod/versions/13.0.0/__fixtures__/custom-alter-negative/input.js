import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});
const table = { alter() {} };

hot.alter('insert_row_above', 10);
hot.alter('insert_col_end');
hot.alter('remove_row', 1);
table.alter('insert_row', 10);
log('insert_row');
