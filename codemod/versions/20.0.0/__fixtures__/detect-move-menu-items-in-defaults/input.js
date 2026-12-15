import Handsontable from 'handsontable';

new Handsontable(document.querySelector('#rows'), {
  data: [[1]],
  contextMenu: true,
  manualRowMove: true,
});

new Handsontable(document.querySelector('#columns'), {
  data: [[1]],
  contextMenu: true,
  manualColumnMove: [1, 0],
});

new Handsontable(document.querySelector('#both'), {
  data: [[1]],
  contextMenu: true,
  manualColumnMove: true,
});
