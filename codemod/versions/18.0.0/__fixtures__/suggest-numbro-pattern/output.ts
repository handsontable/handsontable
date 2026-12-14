import Handsontable from 'handsontable';
import type { NumericFormatOptions } from 'handsontable/cellTypes';

// TODO(handsontable-codemod 18.0.0/numbro-pattern): Replace numericFormat.pattern with Intl.NumberFormat options. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#migrate-numeric-format-from-numbrojs-pattern-and-culture-to-intlnumberformat
const percent: NumericFormatOptions = { pattern: '0.0%' };

new Handsontable(document.createElement('div'), {
  columns: [
    // TODO(handsontable-codemod 18.0.0/numbro-pattern): Replace numericFormat.pattern with Intl.NumberFormat options. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#migrate-numeric-format-from-numbrojs-pattern-and-culture-to-intlnumberformat
    { type: 'numeric', numericFormat: { pattern: '0,0.00 $', culture: 'de-DE' } },
    // TODO(handsontable-codemod 18.0.0/numbro-pattern): Replace numericFormat.pattern with Intl.NumberFormat options. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#migrate-numeric-format-from-numbrojs-pattern-and-culture-to-intlnumberformat
    { type: 'numeric', numericFormat: { pattern: '0,0.[00]' } },
    // TODO(handsontable-codemod 18.0.0/numbro-pattern): Replace numericFormat.pattern with Intl.NumberFormat options. See https://handsontable.com/docs/javascript-data-grid/migration-from-17.1-to-18.0#migrate-numeric-format-from-numbrojs-pattern-and-culture-to-intlnumberformat
    { type: 'numeric', numericFormat: { pattern: '0.0a' } },
    { type: 'numeric', numericFormat: percent },
  ],
});
