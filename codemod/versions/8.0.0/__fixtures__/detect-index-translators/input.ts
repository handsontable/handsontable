import Handsontable from 'handsontable';

export function read(hot: Handsontable, row: number, column: number) {
  const physicalRow = hot.toPhysicalRow(row);
  const physicalColumn = hot.toPhysicalColumn(column);

  return hot.toVisualRow(physicalRow) + hot.toVisualColumn(physicalColumn);
}
