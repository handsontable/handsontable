import Handsontable from 'handsontable';

new Handsontable(document.getElementById('grid'), {
  manualColumnResize: true,
  afterColumnResize(size, column) {
    localStorage.setItem(`persisted-${column}`, size);
  },
});
