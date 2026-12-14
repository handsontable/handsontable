import Handsontable from 'handsontable';
import { HotTable, HotColumn } from '@handsontable/react-wrapper';

// A column that sets no width falls back to colWidths.
export const grid = new Handsontable(document.body, {
  data: [[1, 2, 3]],
  // TODO(handsontable-codemod 19.0.0/col-widths-null): Set colWidths to 50 to keep fixed 50px columns. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#colwidths-null-sizes-columns-like-undefined
  columns: [{ width: null }, { width: 80 }, { data: 2 }],
});

// The width of the grid is another option, and `null` there is not this change.
export const sized = new Handsontable(document.body, { data: [[1]], width: null, height: null });

export const Component = () => (
  <HotTable data={[[1, 2]]} width={null}>
    {/* TODO(handsontable-codemod 19.0.0/col-widths-null): Set colWidths to 50 to keep fixed 50px columns. See https://handsontable.com/docs/javascript-data-grid/migration-from-18.1-to-19.0#colwidths-null-sizes-columns-like-undefined */}
    <HotColumn width={null} />
    <HotColumn width={120} />
  </HotTable>
);
