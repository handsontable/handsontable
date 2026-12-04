const Handsontable = require('handsontable');
require('handsontable/languages/sr-Latn-RS');
const serbian = require('handsontable/i18n/languages/sr-Latn-RS.js');

async function load() {
  await import('handsontable/languages/sr-Latn-RS.mjs');
}

new Handsontable(document.body, { data: [[1]], language: 'sr-Latn-RS' });
