import Handsontable from 'handsontable';

// beforeRender has other parameters now.
new Handsontable(el, { data, afterViewRender: () => {} });
