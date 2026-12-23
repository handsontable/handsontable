import Handsontable from 'handsontable';

// beforeAutofillInsidePopulate is gone.
export const hot = new Handsontable(document.body, {
  beforeAutofill: data => data,
});
