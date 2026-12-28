import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  afterColumnResize(first: any, second: any) {
    save(first, second);
  },
});

hot.addHook('beforeColumnResize', (first, second) => save(first, second));
hot.addHook('beforeRowResize', (first, second) => save(first, second));
hot.addHook('afterRowResize', (first, second) => save(first, second));
