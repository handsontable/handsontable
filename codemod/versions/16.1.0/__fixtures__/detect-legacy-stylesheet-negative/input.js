import 'handsontable/styles/handsontable.min.css';
import 'handsontable/styles/ht-theme-classic.min.css';
import Handsontable from 'handsontable';

new Handsontable(document.getElementById('grid'), { themeName: 'ht-theme-classic' });
