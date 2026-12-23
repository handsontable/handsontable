import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  hiddenRow(index) {
    return index;
  },
  hiddenColumn: index => index,
});

hot.addHook('hiddenColumn', index => index);
