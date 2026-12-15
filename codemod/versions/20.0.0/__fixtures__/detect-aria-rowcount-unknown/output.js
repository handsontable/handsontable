// TODO(handsontable-codemod 20.0.0/aria-rowcount-unknown): Remove this check of aria-rowcount against -1, and get the grid's root element from hot.rootElement. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#aria-rowcount-states-the-number-of-rows
const root = document.querySelector('[aria-rowcount="-1"]');
// TODO(handsontable-codemod 20.0.0/aria-rowcount-unknown): Remove this check of aria-rowcount against -1, and get the grid's root element from hot.rootElement. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#aria-rowcount-states-the-number-of-rows
const grids = document.querySelectorAll(".handsontable[aria-rowcount='-1']");
// TODO(handsontable-codemod 20.0.0/aria-rowcount-unknown): Remove this check of aria-rowcount against -1, and get the grid's root element from hot.rootElement. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#aria-rowcount-states-the-number-of-rows
const unknown = hot.rootElement.getAttribute('aria-rowcount') === '-1';

// TODO(handsontable-codemod 20.0.0/aria-rowcount-unknown): Remove this check of aria-rowcount against -1, and get the grid's root element from hot.rootElement. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#aria-rowcount-states-the-number-of-rows
if (hot.rootElement.ariaRowCount !== '-1') {
  ready();
}
