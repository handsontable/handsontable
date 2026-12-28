import Handsontable from 'handsontable';

// beforeAutofill has other parameters now.
new Handsontable(el, { data, afterChange: () => {} });
