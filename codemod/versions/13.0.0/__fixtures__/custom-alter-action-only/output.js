import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

hot.alter('insert_row_above', 2, 1, 'insert_row');
hot.alter('insert_row_above', 1, 1, 'insert_row');
hot.alter('remove_row', 1, 1, 'insert_col');
