// TODO(handsontable-codemod 16.1.0/legacy-stylesheet): Replace this legacy stylesheet with handsontable/styles/handsontable.min.css and... See https://handsontable.com/docs/javascript-data-grid/migration-from-16.0-to-16.1#migrate-from-legacy-styles-to-classic-theme
import 'handsontable/dist/handsontable.full.min.css';
// TODO(handsontable-codemod 16.1.0/legacy-stylesheet): Replace this legacy stylesheet with handsontable/styles/handsontable.min.css and... See https://handsontable.com/docs/javascript-data-grid/migration-from-16.0-to-16.1#migrate-from-legacy-styles-to-classic-theme
import 'handsontable/dist/handsontable.css';
import Handsontable from 'handsontable';

new Handsontable(document.getElementById('grid'), {});
