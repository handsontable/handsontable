import Handsontable from 'handsontable';

new Handsontable(document.querySelector('#rows'), {
  data: [[1]],
  contextMenu: true,
  manualRowMove: true,
});

new Handsontable(document.querySelector('#columns'), {
  data: [[1]],
  dropdownMenu: true,
  manualColumnMove: [1, 0],
});
