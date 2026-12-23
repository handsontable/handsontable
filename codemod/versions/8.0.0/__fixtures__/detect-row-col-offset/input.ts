import Handsontable from 'handsontable';

export function first(hot: Handsontable) {
  return [hot.rowOffset(), hot.colOffset()];
}
