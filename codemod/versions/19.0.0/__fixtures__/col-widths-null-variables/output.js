import Handsontable from 'handsontable';

const widthLater = null;
const mixed = Math.random() > 0.5 ? null : 100;
const colWidths = JSON.parse(localStorage.getItem('w')) ?? null;
const fixed = 100;
const sizes = [10, 20];

export function make(widths) {
  // TODO(handsontable-codemod 19.0.0/col-widths-null): Check what this colWidths value holds, because the tool could not follow it to a number, an... See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#colwidths-null-sizes-columns-like-undefined
  return new Handsontable(document.body, { data: [[1]], colWidths: widths });
}

// TODO(handsontable-codemod 19.0.0/col-widths-null): Set colWidths to 50 to keep fixed 50px columns. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#colwidths-null-sizes-columns-like-undefined
new Handsontable(document.querySelector('#a'), { data: [[1]], colWidths: widthLater });
// TODO(handsontable-codemod 19.0.0/col-widths-null): Set colWidths to 50 to keep fixed 50px columns. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#colwidths-null-sizes-columns-like-undefined
new Handsontable(document.querySelector('#b'), { data: [[1]], colWidths: mixed });
// TODO(handsontable-codemod 19.0.0/col-widths-null): Set colWidths to 50 to keep fixed 50px columns. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#colwidths-null-sizes-columns-like-undefined
new Handsontable(document.querySelector('#c'), { data: [[1]], colWidths });
new Handsontable(document.querySelector('#d'), { data: [[1]], colWidths: fixed });
new Handsontable(document.querySelector('#e'), { data: [[1]], colWidths: sizes });
new Handsontable(document.querySelector('#f'), { data: [[1]], colWidths: undefined });
