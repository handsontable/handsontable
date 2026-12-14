import Handsontable from 'handsontable';

new Handsontable(document.body, {
  data: [[1]],
  colWidths: null,
  modifyColWidth(width) {
    return width === null ? 80 : width;
  },
});
