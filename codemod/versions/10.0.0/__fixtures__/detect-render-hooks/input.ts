import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  beforeRender(first: any, second: any) {
    save(first, second);
  },
});

hot.addHook('afterRender', (first, second) => save(first, second));
