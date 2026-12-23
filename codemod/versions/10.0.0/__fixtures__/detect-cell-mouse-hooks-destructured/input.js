import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data });

hot.addHook('beforeOnCellMouseOver', (event, coords, TD, controller) => {
  const { row, cells } = controller;

  log(row, cells);
});
