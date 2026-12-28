import Handsontable from 'handsontable';

const hot = new Handsontable(el, {
  data,
  // TODO(handsontable-codemod 8.0.0/selection-negative-indexes): Check that this code accepts a row or column index of -1. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#selection-range-can-have-negative-indexes
  afterSelectionEnd: (row, column) => show(row, column),
});

// TODO(handsontable-codemod 8.0.0/selection-negative-indexes): Check that this code accepts a row or column index of -1. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#selection-range-can-have-negative-indexes
export const last = () => hot.getSelectedLast();
// TODO(handsontable-codemod 8.0.0/selection-negative-indexes): Check that this code accepts a row or column index of -1. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#selection-range-can-have-negative-indexes
export const ranges = () => hot.getSelectedRange();
