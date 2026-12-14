import Handsontable from 'handsontable';

// TODO(handsontable-codemod 19.0.0/col-widths-null): Set colWidths to 50 to keep fixed 50px columns. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#colwidths-null-sizes-columns-like-undefined
const settings = { data: [[1]], colWidths: null };
const hot = new Handsontable(document.body, settings);

console.log(hot.getSettings().colWidths);
