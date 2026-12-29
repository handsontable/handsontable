import Handsontable from 'handsontable';

// TODO(handsontable-codemod 7.0.0/package-rename): Replace handsontable-pro with handsontable in this string by hand, when it names the package. See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#handsontable-pro-is-merged-into-handsontable
jest.mock('handsontable-pro', () => ({}));
// TODO(handsontable-codemod 7.0.0/package-rename): Replace handsontable-pro with handsontable in this string by hand, when it names the package. See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#handsontable-pro-is-merged-into-handsontable
module.exports = { alias: { 'handsontable-pro': './vendor/grid' } };
// TODO(handsontable-codemod 7.0.0/package-rename): Replace handsontable-pro with handsontable in this string by hand, when it names the package. See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#handsontable-pro-is-merged-into-handsontable
const vendor = `./vendor/handsontable-pro/${name}.js`;
// TODO(handsontable-codemod 7.0.0/package-rename): Replace handsontable-pro with handsontable in this string by hand, when it names the package. See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#handsontable-pro-is-merged-into-handsontable
const cdn = 'https://cdn.jsdelivr.net/npm/handsontable-pro@6.2.3/dist/handsontable.full.min.js';
