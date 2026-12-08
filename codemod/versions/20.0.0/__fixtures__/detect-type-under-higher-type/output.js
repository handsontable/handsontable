import Handsontable from 'handsontable';

const container = document.querySelector('#positions');

const hot = new Handsontable(container, {
  type: 'numeric',
  columns: [
    // TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type
    { data: 'symbol', type: 'text' },
    { data: 'quantity' },
    {
      data: 'currency',
      // TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type
      type: 'dropdown',
      source: ['EUR', 'USD', 'GBP'],
    },
  ],
  cell: [
    // TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type
    { row: 0, col: 2, type: 'text' },
  ],
});

// TODO(handsontable-codemod 20.0.0/type-under-higher-type): Check that this type does not need an option of the type set above it. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-column-or-cell-type-drops-the-options-of-a-higher-level-type
hot.setCellMeta(1, 2, 'type', 'text');
