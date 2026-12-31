import Handsontable from 'handsontable/base';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const container = document.querySelector<HTMLElement>('#example2')!;
const showButton = document.querySelector<HTMLButtonElement>('#example2-show')!;
const output = document.querySelector<HTMLOutputElement>('#example2-output')!;
const headers = ['SKU', 'Product', 'Supplier', 'In stock', 'Unit price'];

const hot = new Handsontable(container, {
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  data: [
    ['SKU-4821', 'Stainless steel water bottle', 'Harbor Goods', 142, 18.5],
    ['SKU-0093', 'Wireless mouse', 'Alpine Supply Co.', 67, 24.99],
    ['SKU-1170', 'Ergonomic office chair', 'Cascade Distributors', 12, 289],
    ['SKU-2208', 'USB-C charging cable', 'Summit Trading', 310, 9.75],
    ['SKU-3341', 'Aluminum water filter', 'Northgate Wholesale', 0, 42],
  ],
  colHeaders: headers,
  columns: [{ readOnly: true }, {}, {}, { type: 'numeric' }, { type: 'numeric' }],
  // show the saved value, crossed out, before the new one
  pendingChanges: { showPrevious: true },
  height: 'auto',
  autoWrapRow: true,
  autoWrapCol: true,
});

const pendingChanges = hot.getPlugin('pendingChanges');

// pre-fill two pending changes, so there is something to read
hot.setDataAtCell([[1, 2, 'Summit Trading'], [2, 1, 'Mesh office chair']]);

showButton.addEventListener('click', () => {
  const { cells } = pendingChanges.getChanges();

  if (cells.length === 0) {
    output.textContent = 'Nothing is pending.';

    return;
  }

  // `physicalRow` is a physical index: `getSourceDataAtCell()` takes physical indexes too
  output.textContent = cells
    .map(({ physicalRow, prop, oldValue, newValue }) => {
      const sku = hot.getSourceDataAtCell(physicalRow, 0);

      return `${sku}, ${headers[prop as number]}: ${oldValue} -> ${newValue}`;
    })
    .join('; ');
});
