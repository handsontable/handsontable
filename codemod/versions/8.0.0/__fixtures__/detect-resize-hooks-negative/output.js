import Handsontable from 'handsontable';

// afterColumnResize has other parameters now.
new Handsontable(el, { data, modifyColWidth: () => {} });
