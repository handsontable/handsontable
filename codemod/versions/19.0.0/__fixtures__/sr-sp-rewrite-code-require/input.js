const Handsontable = require('handsontable');
require('handsontable/languages/sr-SP');
const serbian = require('handsontable/i18n/languages/sr-SP.js');

async function load() {
  await import('handsontable/languages/sr-SP.mjs');
}

new Handsontable(document.body, { data: [[1]], language: 'sr-SP' });
