import Handsontable from 'handsontable';
import 'handsontable/dist/handsontable.full.min.css';

require('handsontable/dist/handsontable.css');

new Handsontable(document.getElementById('grid'), { data: [[1]] });
