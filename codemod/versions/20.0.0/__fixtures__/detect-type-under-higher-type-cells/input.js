import Handsontable from 'handsontable';

const container = document.querySelector('#trades');

// A cells function under a grid type.
new Handsontable(container, {
  type: 'date',
  cells(row, col) {
    return col === 0 ? { type: 'text' } : {};
  },
});

// A cell under a column type, in a grid with no type: only the cell counts.
new Handsontable(container, {
  columns: [{ data: 'currency', type: 'dropdown', source: ['EUR', 'USD'] }],
  cell: [{ row: 0, col: 0, type: 'text' }],
});

// Columns from a name the tool does not follow: any grid type of the file counts.
const columns = [{ data: 'symbol', type: 'text' }];

new Handsontable(container, { type: 'numeric', columns });
