import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), {
  // TODO(handsontable-codemod 16.0.0/modify-data-visual-row): Check how this hook uses its row argument.
  modifyData(row, column, valueHolder) {
    valueHolder.value = `${row}`;
  },
});

// TODO(handsontable-codemod 16.0.0/modify-data-visual-row): Check how this hook uses its row argument.
hot.addHook('modifyData', (row) => {
  console.log(row);
});
