import Handsontable from 'handsontable';
// TODO(handsontable-codemod 17.0.0/legacy-stylesheet): Replace this legacy stylesheet with a theme. See https://handsontable.com/docs/javascript-data-grid/migration-from-16.2-to-17.0#remove-legacy-styles
import 'handsontable/dist/handsontable.full.min.css';

// TODO(handsontable-codemod 17.0.0/legacy-stylesheet): Replace this legacy stylesheet with a theme. See https://handsontable.com/docs/javascript-data-grid/migration-from-16.2-to-17.0#remove-legacy-styles
require('handsontable/dist/handsontable.css');

new Handsontable(document.getElementById('grid'), { data: [[1]] });
