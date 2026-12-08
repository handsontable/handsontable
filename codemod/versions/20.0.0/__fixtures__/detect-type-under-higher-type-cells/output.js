import Handsontable from 'handsontable';

const container = document.querySelector('#trades');

// A cells function under a grid type.
new Handsontable(container, {
  type: 'date',
  cells(row, col) {
    // TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type
    return col === 0 ? { type: 'text' } : {};
  },
});

// A cell under a column type, in a grid with no type: only the cell counts.
new Handsontable(container, {
  columns: [{ data: 'currency', type: 'dropdown', source: ['EUR', 'USD'] }],
  // TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type
  cell: [{ row: 0, col: 0, type: 'text' }],
});

// Columns from a name the tool does not follow: any grid type of the file counts.
// TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type
const columns = [{ data: 'symbol', type: 'text' }];

new Handsontable(container, { type: 'numeric', columns });
