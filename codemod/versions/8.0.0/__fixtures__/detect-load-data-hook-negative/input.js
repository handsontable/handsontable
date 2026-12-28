import Handsontable from 'handsontable';

// afterLoadData has other parameters now.
new Handsontable(el, { data, beforeLoadData: () => {} });
