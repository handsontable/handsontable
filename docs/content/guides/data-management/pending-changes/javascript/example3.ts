import Handsontable from 'handsontable/base';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const container = document.querySelector<HTMLElement>('#example3')!;
const saveButton = document.querySelector<HTMLButtonElement>('#example3-save')!;
const output = document.querySelector<HTMLOutputElement>('#example3-output')!;

// a unit price must be a number greater than 0
const positivePrice = (value: unknown, callback: (valid: boolean) => void) => {
  callback(typeof value === 'number' && value > 0);
};

const hot = new Handsontable(container, {
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  data: [
    ['SKU-4821', 'Stainless steel water bottle', 142, 18.5],
    ['SKU-0093', 'Wireless mouse', 67, 24.99],
    ['SKU-1170', 'Ergonomic office chair', 12, 289],
    ['SKU-2208', 'USB-C charging cable', 310, 9.75],
  ],
  colHeaders: ['SKU', 'Product', 'In stock', 'Unit price'],
  columns: [
    { readOnly: true },
    {},
    { type: 'numeric' },
    { type: 'numeric', validator: positivePrice },
  ],
  // `blockCommitOnInvalid` is `true` by default: an invalid pending cell blocks the commit
  pendingChanges: true,
  height: 'auto',
  autoWrapRow: true,
  autoWrapCol: true,
});

const pendingChanges = hot.getPlugin('pendingChanges');

saveButton.addEventListener('click', async() => {
  // `commitAsync()` waits for the validators, then commits
  const saved = await pendingChanges.commitAsync();

  if (saved) {
    output.textContent = 'Saved.';
  } else if (pendingChanges.getChanges().cells.some(cell => !cell.valid)) {
    output.textContent = 'Fix the invalid cells first.';
  } else {
    output.textContent = 'Nothing to save.';
  }
});
