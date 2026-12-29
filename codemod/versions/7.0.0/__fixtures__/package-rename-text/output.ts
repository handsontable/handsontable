/// <reference types="handsontable-pro" />
import Handsontable from 'handsontable';

// TODO(handsontable-codemod 7.0.0/package-rename): Replace handsontable-pro with handsontable in this string by hand, when it names the package. See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#handsontable-pro-is-merged-into-handsontable
const tag = '<script src="https://cdn.jsdelivr.net/npm/handsontable-pro@6.2.3/dist/handsontable.full.min.js"></script>';
// TODO(handsontable-codemod 7.0.0/package-rename): Replace handsontable-pro with handsontable in this string by hand, when it names the package. See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#handsontable-pro-is-merged-into-handsontable
const styles = ['@import "~handsontable-pro/dist/handsontable.full.css";'];
// TODO(handsontable-codemod 7.0.0/package-rename): Replace handsontable-pro with handsontable in this string by hand, when it names the package. See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#handsontable-pro-is-merged-into-handsontable
const excluded = /node_modules\/handsontable-pro/;
