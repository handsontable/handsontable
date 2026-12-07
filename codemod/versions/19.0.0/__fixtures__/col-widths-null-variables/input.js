import Handsontable from 'handsontable';

const widthLater = null;
const mixed = Math.random() > 0.5 ? null : 100;
const colWidths = JSON.parse(localStorage.getItem('w')) ?? null;
const fixed = 100;
const sizes = [10, 20];

export function make(widths) {
  return new Handsontable(document.body, { data: [[1]], colWidths: widths });
}

new Handsontable(document.querySelector('#a'), { data: [[1]], colWidths: widthLater });
new Handsontable(document.querySelector('#b'), { data: [[1]], colWidths: mixed });
new Handsontable(document.querySelector('#c'), { data: [[1]], colWidths });
new Handsontable(document.querySelector('#d'), { data: [[1]], colWidths: fixed });
new Handsontable(document.querySelector('#e'), { data: [[1]], colWidths: sizes });
new Handsontable(document.querySelector('#f'), { data: [[1]], colWidths: undefined });
