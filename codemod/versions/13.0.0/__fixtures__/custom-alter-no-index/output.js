import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

hot.alter('insert_row_below');
hot.alter("insert_col_end");
hot.alter('insert_row_below', null, 5);
hot.alter('insert_col_end', undefined, 2, 'my-source');
