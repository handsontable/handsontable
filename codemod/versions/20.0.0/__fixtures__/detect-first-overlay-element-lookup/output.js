// TODO(handsontable-codemod 20.0.0/first-overlay-element-lookup): Check whether this lookup is meant for the main table, and if it is, start the selector at... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-top-overlays-stand-before-the-main-table-in-the-dom
const holder = hot.rootElement.querySelector('.wtHolder');
// TODO(handsontable-codemod 20.0.0/first-overlay-element-lookup): Check whether this lookup is meant for the main table, and if it is, start the selector at... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-top-overlays-stand-before-the-main-table-in-the-dom
const table = container.querySelector(".htCore");

holder.addEventListener('scroll', () => {});
