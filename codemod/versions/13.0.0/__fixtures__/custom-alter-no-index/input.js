import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

hot.alter('insert_row');
hot.alter("insert_col");
hot.alter('insert_row', null, 5);
hot.alter('insert_col', undefined, 2, 'my-source');
