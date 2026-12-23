import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {
  beforeAutofillInsidePopulate: () => ({ value: 1 }),
});

hot.addHook('beforeAutofillInsidePopulate', () => {});
