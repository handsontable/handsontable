import Handsontable from 'handsontable';

new Handsontable(document.getElementById('grid'), {
  modifySourceData(row) {
    console.log(row);
  },
  modifyRowData(row) {
    return row;
  },
});
