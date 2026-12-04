import Handsontable from 'handsontable';
import 'handsontable/languages/sr-Latn-RS.js';
import 'handsontable/languages/sr-Latn-RS.mjs';
import 'handsontable/languages/sr-Latn-RS';
import serbianI18n from 'handsontable/i18n/languages/sr-Latn-RS.js';
import serbianMjs from 'handsontable/i18n/languages/sr-Latn-RS.mjs';
import "handsontable/dist/languages/sr-Latn-RS.min.js";
import 'handsontable/dist/languages/sr-Latn-RS.js';

new Handsontable(document.querySelector('#grid'), { data: [[1]] });

// Other files that share a prefix stay.
import 'handsontable/languages/sr-SPA.js';
import 'handsontable/languages/pl-PL.js';
import './languages/sr-SP';
