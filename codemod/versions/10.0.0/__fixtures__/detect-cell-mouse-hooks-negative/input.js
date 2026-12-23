import Handsontable from 'handsontable';

new Handsontable(el, {
  data,
  cells: () => ({ readOnly: true }),
  beforeOnCellMouseDown(event, coords, TD, controller) {
    controller.row = true;
    controller.cell = TD.parentNode.cells[0] === TD;
  },
});

const cells = () => ({});

new Handsontable(other, { data, cells });
