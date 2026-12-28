import Handsontable from 'handsontable';

// hiddenRow was a hook of the old version.
export const hot = new Handsontable(el, { data, hiddenRowCount: 1 });

hot.hiddenRowOf = 'hiddenRow is gone';
