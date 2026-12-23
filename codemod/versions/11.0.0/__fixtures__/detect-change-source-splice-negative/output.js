import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {});

hot.spliceRow(1, 0, 1);
log('spliceRow');
