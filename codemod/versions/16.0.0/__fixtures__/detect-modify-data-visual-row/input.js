import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), {
  modifyData(row, column, valueHolder) {
    valueHolder.value = `${row}`;
  },
});

hot.addHook('modifyData', (row) => {
  console.log(row);
});
