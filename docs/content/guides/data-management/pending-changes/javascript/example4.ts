import Handsontable from 'handsontable/base';
import { registerAllModules } from 'handsontable/registry';

registerAllModules();

const container = document.querySelector<HTMLElement>('#example4')!;
const removedSelect = document.querySelector<HTMLSelectElement>('#example4-removed')!;
const saveButton = document.querySelector<HTMLButtonElement>('#example4-save')!;
const discardButton = document.querySelector<HTMLButtonElement>('#example4-discard')!;

const hot = new Handsontable(container, {
  // licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/
  data: [
    ['SKU-4821', 'Stainless steel water bottle', 'Harbor Goods', 142],
    ['SKU-0093', 'Wireless mouse', 'Alpine Supply Co.', 67],
    ['SKU-1170', 'Ergonomic office chair', 'Cascade Distributors', 12],
    ['SKU-2208', 'USB-C charging cable', 'Summit Trading', 310],
    ['SKU-3341', 'Aluminum water filter', 'Northgate Wholesale', 0],
  ],
  colHeaders: ['SKU', 'Product', 'Supplier', 'In stock'],
  rowHeaders: true,
  // right-click a cell to insert or remove rows and columns
  contextMenu: true,
  pendingChanges: { removed: 'strike' },
  height: 'auto',
  autoWrapRow: true,
  autoWrapCol: true,
});

const pendingChanges = hot.getPlugin('pendingChanges');

// switch between striking removed rows and columns through and hiding them
removedSelect.addEventListener('change', () => {
  hot.updateSettings({ pendingChanges: { removed: removedSelect.value as 'strike' | 'hide' } });
});

saveButton.addEventListener('click', () => {
  pendingChanges.commit();
});
discardButton.addEventListener('click', () => {
  pendingChanges.discard();
});
