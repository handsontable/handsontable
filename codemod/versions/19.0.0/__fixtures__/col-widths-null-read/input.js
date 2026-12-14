import Handsontable from 'handsontable';

const settings = { data: [[1]], colWidths: null };
const hot = new Handsontable(document.body, settings);

console.log(hot.getSettings().colWidths);
