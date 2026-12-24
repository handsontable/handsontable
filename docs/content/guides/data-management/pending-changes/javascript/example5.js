import Handsontable from 'handsontable/base';
import { registerAllModules } from 'handsontable/registry';
import { HyperFormula } from 'hyperformula';

registerAllModules();

const container = document.querySelector('#example5');
const output = document.querySelector('#example5-output');
const currency = { style: 'currency', currency: 'USD', minimumFractionDigits: 2 };

const hot = new Handsontable(container, {
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  data: [
    ['Bolts', 50, 2, '=B1*C1', null],
    ['Nuts', 120, 1.5, '=B2*C2', null],
    ['Washers', 80, 0.25, '=B3*C3', null],
    ['Total', null, null, '=SUM(D1:D3)', null],
  ],
  formulas: { engine: HyperFormula },
  colHeaders: ['Item', 'Qty', 'Unit price', 'Order value', 'Status'],
  columns: [
    {},
    { type: 'numeric' },
    { type: 'numeric', numericFormat: currency },
    { type: 'numeric', numericFormat: currency, readOnly: true },
    {
      readOnly: true,
      // the status follows the quantity of its row
      dependsOn: [1],
      valueGetter(value, row, column, cellMeta) {
        const qty = cellMeta.instance.getDataAtCell(row, 1);

        return typeof qty === 'number' ? (qty > 100 ? 'Bulk' : 'Standard') : null;
      },
    },
  ],
  // show what a pending change does to the cells that follow from it
  pendingChanges: { showImpact: true },
  afterUpdateChanges() {
    const { affected } = hot.getPlugin('pendingChanges').getChanges();

    output.textContent =
      affected.length === 0
        ? 'Nothing is affected.'
        : affected
            .map(
              ({ physicalRow, prop, oldValue, newValue }) =>
                `row ${physicalRow + 1}, column ${prop}: ${oldValue} -> ${newValue}`,
            )
            .join('; ');
  },
  height: 'auto',
  autoWrapRow: true,
  autoWrapCol: true,
});

// pre-fill one pending change, so its impact shows
hot.setDataAtCell(0, 1, 150);

document.querySelector('#example5-save').addEventListener('click', () => {
  hot.getPlugin('pendingChanges').commit();
});
document.querySelector('#example5-discard').addEventListener('click', () => {
  hot.getPlugin('pendingChanges').discard();
});
