import Handsontable from 'handsontable';

new Handsontable(document.body, {
  data: [[1]],
  // TODO(handsontable-codemod 19.0.0/col-widths-null): Set colWidths to 50 to keep fixed 50px columns. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#colwidths-null-sizes-columns-like-undefined
  colWidths: null,
  modifyColWidth(width) {
    return width === null ? 80 : width;
  },
});
