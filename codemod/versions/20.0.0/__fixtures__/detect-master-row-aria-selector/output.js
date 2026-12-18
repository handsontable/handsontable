// TODO(handsontable-codemod 20.0.0/master-row-aria-selector): Check whether this selector can reach a frozen top or bottom row, and if it can, select the row... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#each-grid-row-and-each-cell-is-exposed-to-screen-readers-once
const row = hot.rootElement.querySelector('.ht_master tr[aria-rowindex="3"]');
// TODO(handsontable-codemod 20.0.0/master-row-aria-selector): Check whether this selector can reach a frozen top or bottom row, and if it can, select the row... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#each-grid-row-and-each-cell-is-exposed-to-screen-readers-once
const rows = hot.rootElement.querySelectorAll('.ht_master tbody tr[role="row"]');
// TODO(handsontable-codemod 20.0.0/master-row-aria-selector): Check whether this selector can reach a frozen top or bottom row, and if it can, select the row... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#each-grid-row-and-each-cell-is-exposed-to-screen-readers-once
const copies = hot.rootElement.querySelectorAll('.ht_clone_inline_start tr[role="row"]');
// TODO(handsontable-codemod 20.0.0/master-row-aria-selector): Check whether this selector can reach a frozen top or bottom row, and if it can, select the row... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#each-grid-row-and-each-cell-is-exposed-to-screen-readers-once
const indexed = hot.rootElement.querySelectorAll('.htCore tr[aria-rowindex]');
