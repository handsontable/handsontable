import Handsontable from 'handsontable';
import { HotTable } from '@handsontable/react';

export const Grid = ({ cells, data }) => (
  <HotTable data={data} cells={cells} beforeOnCellMouseDown={event => event.preventDefault()} />
);

export function build(settings, { rows, cells }) {
  settings.cells = (row, column) => cells(row, column);

  return new Handsontable(el, {
    cells,
    data: rows,
    beforeOnCellMouseDown(event, coords, TD) {
      const list = TD.parentNode.cells;

      log(list, settings.cells);
    },
  });
}
