// TODO(handsontable-codemod 20.0.0/focus-catcher-tabindex-selector): Check whether this selector is meant for the tab stop above the rows, and if it is, select... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-grid-root-is-the-tab-stop-above-the-rows
const topStop = document.querySelector('.htFocusCatcher[tabindex="0"]');
// TODO(handsontable-codemod 20.0.0/focus-catcher-tabindex-selector): Check whether this selector is meant for the tab stop above the rows, and if it is, select... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-grid-root-is-the-tab-stop-above-the-rows
const stops = hot.rootElement.querySelectorAll("input.htFocusCatcher[tabindex='0']");
// TODO(handsontable-codemod 20.0.0/focus-catcher-tabindex-selector): Check whether this selector is meant for the tab stop above the rows, and if it is, select... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-grid-root-is-the-tab-stop-above-the-rows
const first = document.querySelector('[tabindex="0"].htFocusCatcher');

// TODO(handsontable-codemod 20.0.0/focus-catcher-tabindex-selector): Check whether this selector is meant for the tab stop above the rows, and if it is, select... See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-grid-root-is-the-tab-stop-above-the-rows
expect(document.querySelectorAll('.htFocusCatcher[tabindex="0"]').length).toBe(2);
