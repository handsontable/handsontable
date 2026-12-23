import Handsontable from 'handsontable';

export function first(hot: Handsontable) {
  // TODO(handsontable-codemod 8.0.0/row-col-offset): Remove this call, because 8.0 removed rowOffset() and colOffset() with no public replacement. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#removals
  return [hot.rowOffset(), hot.colOffset()];
}
