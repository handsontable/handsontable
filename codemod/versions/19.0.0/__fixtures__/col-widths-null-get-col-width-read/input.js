import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, { data: [[1]], colWidths: null });

if (hot.getColWidth(0) === null) {
  console.log('no width');
}
