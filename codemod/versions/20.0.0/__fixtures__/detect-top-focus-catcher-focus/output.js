// TODO(handsontable-codemod 20.0.0/top-focus-catcher-focus): Call selectCell() to select a cell, and do not focus the top focus catcher. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-grid-root-is-the-tab-stop-above-the-rows
document.querySelector('.htFocusCatcher').focus();
// TODO(handsontable-codemod 20.0.0/top-focus-catcher-focus): Call selectCell() to select a cell, and do not focus the top focus catcher. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-grid-root-is-the-tab-stop-above-the-rows
hot.rootElement.querySelector(".htFocusCatcher")?.focus({ preventScroll: true });
