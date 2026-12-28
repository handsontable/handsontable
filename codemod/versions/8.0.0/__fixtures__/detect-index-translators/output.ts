import Handsontable from 'handsontable';

export function read(hot: Handsontable, row: number, column: number) {
  // TODO(handsontable-codemod 8.0.0/index-translators): Check whether this index can be outside the data. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#indexes-that-exceed-the-data-length
  const physicalRow = hot.toPhysicalRow(row);
  // TODO(handsontable-codemod 8.0.0/index-translators): Check whether this index can be outside the data. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#indexes-that-exceed-the-data-length
  const physicalColumn = hot.toPhysicalColumn(column);

  // TODO(handsontable-codemod 8.0.0/index-translators): Check whether this index can be outside the data. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#indexes-that-exceed-the-data-length
  return hot.toVisualRow(physicalRow) + hot.toVisualColumn(physicalColumn);
}
