import Handsontable from 'handsontable';

new Handsontable(el, {
  data,
  beforeOnCellMouseDown(event, coords, TD, blockCalculations) {
    blockCalculations.cells = true;
  },
});
