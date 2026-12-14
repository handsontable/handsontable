import Handsontable from 'handsontable';
import 'handsontable/styles/handsontable.min.css';
import 'handsontable/styles/ht-theme-classic.min.css';
import 'handsontable/dist/handsontable.full.min.js';

// The old docs loaded handsontable/dist/handsontable.full.min.css here.
const note = 'See https://example.com/docs/handsontable/dist/handsontable.full.min.css.html for details';

new Handsontable(document.getElementById('grid'), { data: [[note]], theme: 'ht-theme-classic' });
