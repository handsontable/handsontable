import Handsontable from 'handsontable';

// beforeRowMove has other parameters now.
new Handsontable(el, { data, afterCreateRow: () => {} });
