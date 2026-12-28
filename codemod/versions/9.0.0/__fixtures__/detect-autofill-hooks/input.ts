import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  beforeAutofill(first: any, second: any) {
    save(first, second);
  },
});

hot.addHook('afterAutofill', (first, second) => save(first, second));
