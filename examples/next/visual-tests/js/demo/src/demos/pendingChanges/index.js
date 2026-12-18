import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import {
  registerCellType,
  CheckboxCellType,
  DropdownCellType,
  NumericCellType,
} from 'handsontable/cellTypes';
import { getFromURL, getThemeNameFromURL } from '../../utils';
import { TEST_LICENSE_KEY } from '../../test-license-key';

registerPlugin(PendingChanges);
registerCellType(CheckboxCellType);
registerCellType(DropdownCellType);
registerCellType(NumericCellType);

/**
 * The row with an exact height (`rowHeights`), which moves its cells' nodes into `.htCellClip`.
 */
const EXACT_ROW = 4;

const products = [
  { sku: 'A-100', product: 'Ergonomic chair', qty: 12, price: 165, inStock: true, category: 'Office' },
  { sku: 'B-200', product: 'Standing desk', qty: 4, price: 420, inStock: false, category: 'Office' },
  { sku: 'C-300', product: 'Conference table', qty: 2, price: 1234567.89, inStock: true, category: 'Office' },
  { sku: 'D-400', product: 'Bookshelf', qty: 9, price: 129.5, inStock: true, category: 'Home' },
  { sku: 'E-500', product: 'Garden bench', qty: 6, price: 240, inStock: false, category: 'Garden' },
  { sku: 'F-600', product: 'Monitor arm', qty: 30, price: 89.99, inStock: true, category: 'Office' },
  { sku: 'G-700', product: 'Desk lamp', qty: 25, price: 35, inStock: true, category: 'Home' },
];

/**
 * Visual regression demo of the PendingChanges decoration with `showPrevious` on. Every pending value is
 * set from code at load, so the page always opens in the same state:
 * - text cells (row 0 `product`, row 4 `product`): the old value struck through before the new one;
 * - numeric cells (row 1 `qty`, row 4 `price`): the same, formatted the way the column formats it;
 * - the narrow `price` column (row 2): a long old value (`$1,234,567.89`) truncated with an ellipsis, so
 *   the new value stays visible;
 * - row 4 has an exact height (`rowHeights`): its cells' nodes move into `.htCellClip`, which clips
 *   whatever does not fit the row;
 * - a checkbox (row 3) and a dropdown (row 5) cell: the background and the bar only, no old value
 *   (`showPrevious` covers text-like renderers only).
 */
export function init() {
  if (getFromURL('structure', '0') === '1') {
    initStructure();

    return;
  }

  if (getFromURL('impact', '0') === '1') {
    initImpact();

    return;
  }

  const root = document.getElementById('root');
  const example = document.createElement('div');

  root.appendChild(example);

  const hot = new Handsontable(example, {
    data: products.map(product => ({ ...product })),
    columns: [
      { data: 'sku' },
      { data: 'product' },
      { data: 'qty', type: 'numeric' },
      {
        data: 'price',
        type: 'numeric',
        numericFormat: { style: 'currency', currency: 'USD', minimumFractionDigits: 2 },
      },
      { data: 'inStock', type: 'checkbox', className: 'htCenter' },
      { data: 'category', type: 'dropdown', source: ['Office', 'Home', 'Garden'] },
    ],
    colHeaders: ['SKU', 'Product', 'Qty', 'Price', 'In stock', 'Category'],
    colWidths: [80, 220, 80, 110, 80, 110],
    rowHeaders: true,
    rowHeights: row => (row === EXACT_ROW ? 40 : undefined),
    height: 'auto',
    themeName: getThemeNameFromURL(),
    pendingChanges: { showPrevious: true },
    licenseKey: TEST_LICENSE_KEY,
  });

  // `autoStart` (on by default) opened a session at init, so these edits stay pending. `numeric` and
  // `dropdown` cells validate asynchronously: the spec waits for the cells' class, not for this call.
  hot.setDataAtRowProp([
    [0, 'product', 'Ergonomic armchair'],
    [1, 'qty', 15],
    [2, 'price', 99],
    [3, 'inStock', false],
    [EXACT_ROW, 'product', 'Teak garden bench'],
    [EXACT_ROW, 'price', 260],
    [5, 'category', 'Home'],
  ]);

  window.hot = hot;
}

/**
 * Visual regression demo of the rows and columns of a PendingChanges session (`?structure=1`), with
 * `removed: 'strike'`. Array rows and no `columns` option, so a column can be inserted too. Every change is
 * made from code at load, so the page always opens in the same state:
 * - row 1 is inserted and holds a typed value: the pending background on every cell and on its header, and
 *   the bar at the inline start of the header;
 * - column 2 is inserted: the same background down the column, and the bar along the top of its header;
 * - row 4 (`Bookshelf`) is marked for removal: its text struck through in the removed color, the line
 *   through every cell, the empty one of the new column included;
 * - row 6 (`Monitor arm`) has a pending edit of its own, a changed cell beside the new and the marked rows.
 */
function initStructure() {
  const root = document.getElementById('root');
  const example = document.createElement('div');

  root.appendChild(example);

  const hot = new Handsontable(example, {
    data: products.map(({ sku, product, qty, category }) => [sku, product, qty, category]),
    colHeaders: true,
    colWidths: [80, 220, 110, 80, 110],
    rowHeaders: true,
    height: 'auto',
    themeName: getThemeNameFromURL(),
    pendingChanges: { removed: 'strike' },
    licenseKey: TEST_LICENSE_KEY,
  });

  // `autoStart` (on by default) opened a session at init, so the inserts are flagged, the removal is a mark
  // and the values are pending. No column has a validator, so every change is in place when `init()` returns.
  hot.alter('insert_row_below', 0, 1);
  hot.setDataAtCell([
    [1, 0, 'H-800'],
    [1, 1, 'Filing cabinet'],
  ]);
  hot.alter('insert_col_end', 1, 1);
  hot.alter('remove_row', 4, 1);
  hot.setDataAtCell(6, 1, 'Dual monitor arm');

  window.hot = hot;
}

/**
 * Visual regression demo of the impact of pending changes (`?impact=1`, `showImpact: true`). Array rows of
 * orders: `Order value` (a currency format) and `Status` are computed by a `valueGetter` and declare the columns
 * they follow (`dependsOn`); `Status` turns `Bulk` above 100 pieces. The formula path draws the same
 * decoration, and the visual demo app carries no formula engine. Every change is made from code at load, so the
 * page always opens in the same state:
 * - row 0: the quantity rises (50 to 150), so its order value shows `↑ $200.00` and its status shows
 *   `Standard` crossed out before `Bulk`;
 * - row 1: the price falls ($1.50 to $1.00), so its order value shows `↓ $60.00`;
 * - row 2 is left alone.
 */
function initImpact() {
  const root = document.getElementById('root');
  const example = document.createElement('div');
  const currency = { style: 'currency', currency: 'USD', minimumFractionDigits: 2 };

  root.appendChild(example);

  const hot = new Handsontable(example, {
    data: [
      ['Bolts', 50, 2, null, null],
      ['Nuts', 120, 1.5, null, null],
      ['Washers', 80, 0.25, null, null],
    ],
    colHeaders: ['Item', 'Qty', 'Unit price', 'Order value', 'Status'],
    columns: [
      {},
      { type: 'numeric' },
      { type: 'numeric', numericFormat: currency },
      {
        type: 'numeric',
        numericFormat: currency,
        readOnly: true,
        dependsOn: [1, 2],
        valueGetter(value, row) {
          return this.getDataAtCell(row, 1) * this.getDataAtCell(row, 2);
        },
      },
      {
        readOnly: true,
        dependsOn: [1],
        valueGetter(value, row) {
          return this.getDataAtCell(row, 1) > 100 ? 'Bulk' : 'Standard';
        },
      },
    ],
    colWidths: [100, 80, 100, 180, 160],
    rowHeaders: true,
    height: 'auto',
    themeName: getThemeNameFromURL(),
    pendingChanges: { showImpact: true },
    licenseKey: TEST_LICENSE_KEY,
  });

  // `autoStart` (on by default) opened a session at init, so these edits stay pending. The `numeric` cells
  // validate asynchronously: the spec waits for the cells' class, not for this call.
  hot.setDataAtCell([
    [0, 1, 150],
    [1, 2, 1],
  ]);

  window.hot = hot;
}
