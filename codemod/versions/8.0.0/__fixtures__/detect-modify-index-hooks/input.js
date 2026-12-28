import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  modifyRow(index) {
    return index;
  },
  unmodifyRow: index => index,
});

hot.addHook('modifyCol', index => index);
