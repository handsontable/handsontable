import Handsontable from 'handsontable';

const hot = new Handsontable(el, {
  data,
  afterSelectionEnd: (row, column) => show(row, column),
});

export const last = () => hot.getSelectedLast();
export const ranges = () => hot.getSelectedRange();
