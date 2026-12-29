import Handsontable from 'handsontable-pro';

jest.mock('handsontable-pro', () => ({}));
module.exports = { alias: { 'handsontable-pro': './vendor/grid' } };
const vendor = `./vendor/handsontable-pro/${name}.js`;
const cdn = 'https://cdn.jsdelivr.net/npm/handsontable-pro@6.2.3/dist/handsontable.full.min.js';
