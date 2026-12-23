import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {
  // TODO(handsontable-codemod 13.0.0/before-autofill-inside-populate): Remove the beforeAutofillInsidePopulate hook, because 13.0 never calls it. See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#stop-using-the-beforeautofillinsidepopulate-hook
  beforeAutofillInsidePopulate: () => ({ value: 1 }),
});

// TODO(handsontable-codemod 13.0.0/before-autofill-inside-populate): Remove the beforeAutofillInsidePopulate hook, because 13.0 never calls it. See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#stop-using-the-beforeautofillinsidepopulate-hook
hot.addHook('beforeAutofillInsidePopulate', () => {});
