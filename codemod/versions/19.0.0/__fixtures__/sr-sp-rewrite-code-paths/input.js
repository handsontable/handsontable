import Handsontable from 'handsontable';
import 'handsontable/languages/sr-SP.js';
import 'handsontable/languages/sr-SP.mjs';
import 'handsontable/languages/sr-SP';
import serbianI18n from 'handsontable/i18n/languages/sr-SP.js';
import serbianMjs from 'handsontable/i18n/languages/sr-SP.mjs';
import "handsontable/dist/languages/sr-SP.min.js";
import 'handsontable/dist/languages/sr-SP.js';

new Handsontable(document.querySelector('#grid'), { data: [[1]] });

// Other files that share a prefix stay.
import 'handsontable/languages/sr-SPA.js';
import 'handsontable/languages/pl-PL.js';
import './languages/sr-SP';
