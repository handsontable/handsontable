import Handsontable from 'handsontable/base';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const container = document.querySelector<HTMLElement>('#example1')!;
const saveButton = document.querySelector<HTMLButtonElement>('#example1-save')!;
const discardButton = document.querySelector<HTMLButtonElement>('#example1-discard')!;
const output = document.querySelector<HTMLOutputElement>('#example1-output')!;
const count = document.querySelector<HTMLSpanElement>('#example1-count')!;

const hot = new Handsontable(container, {
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  data: [
    ['SKU-4821', 'Stainless steel water bottle', 'Harbor Goods', 142, 18.5],
    ['SKU-0093', 'Wireless mouse', 'Alpine Supply Co.', 67, 24.99],
    ['SKU-1170', 'Ergonomic office chair', 'Cascade Distributors', 12, 289],
    ['SKU-2208', 'USB-C charging cable', 'Summit Trading', 310, 9.75],
    ['SKU-3341', 'Aluminum water filter', 'Northgate Wholesale', 0, 42],
  ],
  colHeaders: ['SKU', 'Product', 'Supplier', 'In stock', 'Unit price'],
  columns: [
    { readOnly: true },
    {},
    {},
    { type: 'numeric' },
    { type: 'numeric', numericFormat: { style: 'currency', currency: 'USD', minimumFractionDigits: 2 } },
  ],
  pendingChanges: true,
  height: 'auto',
  autoWrapRow: true,
  autoWrapCol: true,
  // Fires once per edit, undo, save, or discard that changes what is pending.
  afterUpdateChanges({ hasChanges, total }) {
    saveButton.disabled = !hasChanges;
    discardButton.disabled = !hasChanges;
    count.textContent = total === 1 ? '1 unsaved change' : `${total} unsaved changes`;
  },
  afterCommitChanges(changes) {
    output.textContent = `Saved ${changes.cells.length} changed cell(s).`;
  },
  afterDiscardChanges() {
    output.textContent = 'Changes discarded.';
  },
});

const pendingChanges = hot.getPlugin('pendingChanges');

saveButton.addEventListener('click', () => {
  pendingChanges.commitAsync();
});
discardButton.addEventListener('click', () => {
  pendingChanges.discard();
});
