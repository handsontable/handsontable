import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data, manualRowMove: true, manualColumnMove: true });
const rows = hot.getPlugin('manualRowMove');

// TODO(handsontable-codemod 8.0.0/move-methods): Check the target index of this call. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#manualrowmove-and-manualcolumnmove-changes
rows.moveRow(0, 3);
// TODO(handsontable-codemod 8.0.0/move-methods): Check the target index of this call. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#manualrowmove-and-manualcolumnmove-changes
rows.moveRows([0, 1], 4);
// TODO(handsontable-codemod 8.0.0/move-methods): Check the target index of this call. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#manualrowmove-and-manualcolumnmove-changes
hot.getPlugin('manualColumnMove').moveColumn(2, 0);
// TODO(handsontable-codemod 8.0.0/move-methods): Check the target index of this call. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#manualrowmove-and-manualcolumnmove-changes
hot.getPlugin('manualColumnMove').moveColumns([2, 3], 0);
