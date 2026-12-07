import Handsontable from 'handsontable';

const widths = [];

new Handsontable(document.querySelector('#a'), { data: [[1]], colWidths: widths.length ? null : 100 });
new Handsontable(document.querySelector('#b'), { data: [[1]], columns: [{ colWidths: null }] });

const shared = { data: [[1]], colWidths: null };

new Handsontable(document.querySelector('#c'), shared);
console.log(shared);

const layout = { colWidths: null };
