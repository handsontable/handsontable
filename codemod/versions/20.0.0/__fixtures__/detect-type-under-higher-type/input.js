import Handsontable from 'handsontable';

const container = document.querySelector('#positions');

const hot = new Handsontable(container, {
  type: 'numeric',
  columns: [
    { data: 'symbol', type: 'text' },
    { data: 'quantity' },
    {
      data: 'currency',
      type: 'dropdown',
      source: ['EUR', 'USD', 'GBP'],
    },
  ],
  cell: [
    { row: 0, col: 2, type: 'text' },
  ],
});

hot.setCellMeta(1, 2, 'type', 'text');
