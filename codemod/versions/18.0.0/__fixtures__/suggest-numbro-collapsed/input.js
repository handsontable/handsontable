import Handsontable from 'handsontable';

new Handsontable(document.createElement('div'), {
  columns: [
    { type: 'numeric', numericFormat: { pattern: '0,0' } },
    { type: 'numeric', numericFormat: { pattern: '0.0a' } },
    { type: 'numeric', numericFormat: { pattern: '0.00' } },
    { type: 'numeric', numericFormat: { pattern: '0o' } },
    { type: 'numeric', numericFormat: { pattern: '$0,0.00' } },
    { type: 'numeric', numericFormat: { pattern: '0%' } },
  ],
});
