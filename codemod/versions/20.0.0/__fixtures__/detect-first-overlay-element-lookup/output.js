// TODO(handsontable-codemod 20.0.0/first-overlay-element-lookup): Check whether this lookup is meant for the main table, and if it is, start the selector at... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-top-overlays-stand-before-the-main-table-in-the-dom
const holder = hot.rootElement.querySelector('.wtHolder');
// TODO(handsontable-codemod 20.0.0/first-overlay-element-lookup): Check whether this lookup is meant for the main table, and if it is, start the selector at... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-top-overlays-stand-before-the-main-table-in-the-dom
const table = container.querySelector(".htCore");

holder.addEventListener('scroll', () => {});

// TODO(handsontable-codemod 20.0.0/first-overlay-element-lookup): Check whether this lookup is meant for the main table, and if it is, start the selector at... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-top-overlays-stand-before-the-main-table-in-the-dom
const scoped = document.querySelector('.handsontable .wtHolder');
// TODO(handsontable-codemod 20.0.0/first-overlay-element-lookup): Check whether this lookup is meant for the main table, and if it is, start the selector at... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-top-overlays-stand-before-the-main-table-in-the-dom
const $holder = $(container).find('.wtHolder');
// TODO(handsontable-codemod 20.0.0/first-overlay-element-lookup): Check whether this lookup is meant for the main table, and if it is, start the selector at... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-top-overlays-stand-before-the-main-table-in-the-dom
const core = page.locator('.htCore').first();
// TODO(handsontable-codemod 20.0.0/first-overlay-element-lookup): Check whether this lookup is meant for the main table, and if it is, start the selector at... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-top-overlays-stand-before-the-main-table-in-the-dom
const head = hot.rootElement.querySelector('.handsontable thead');
// TODO(handsontable-codemod 20.0.0/first-overlay-element-lookup): Check whether this lookup is meant for the main table, and if it is, start the selector at... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-top-overlays-stand-before-the-main-table-in-the-dom
const first = hot.rootElement.querySelectorAll('.wtHolder')[0];
