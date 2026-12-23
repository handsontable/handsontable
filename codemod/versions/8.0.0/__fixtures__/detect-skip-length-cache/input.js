import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  skipLengthCache(index) {
    return index;
  },
});

hot.addHook('skipLengthCache', index => index);
