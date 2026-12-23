import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, manualRowMove: true, manualColumnMove: true });
const rows = hot.getPlugin('manualRowMove');

rows.moveRow(0, 3);
rows.moveRows([0, 1], 4);
hot.getPlugin('manualColumnMove').moveColumn(2, 0);
hot.getPlugin('manualColumnMove').moveColumns([2, 3], 0);
