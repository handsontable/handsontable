import Handsontable from 'handsontable';

// skipLengthCache was a hook of the old version.
export const hot = new Handsontable(el, { data, skipLengthCacheCount: 1 });

hot.skipLengthCacheOf = 'skipLengthCache is gone';
