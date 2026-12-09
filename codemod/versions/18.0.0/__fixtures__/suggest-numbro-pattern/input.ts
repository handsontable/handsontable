import Handsontable from 'handsontable';
import type { NumericFormatOptions } from 'handsontable/cellTypes';

const percent: NumericFormatOptions = { pattern: '0.0%' };

new Handsontable(document.createElement('div'), {
  columns: [
    { type: 'numeric', numericFormat: { pattern: '0,0.00 $', culture: 'de-DE' } },
    { type: 'numeric', numericFormat: { pattern: '0,0.[00]' } },
    { type: 'numeric', numericFormat: { pattern: '0.0a' } },
    { type: 'numeric', numericFormat: percent },
  ],
});
