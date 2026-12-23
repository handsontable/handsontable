import Handsontable from 'handsontable';

// modifyRow was a hook of the old version.
export const hot = new Handsontable(el, { data, modifyRowCount: 1 });

hot.modifyRowOf = 'modifyRow is gone';
