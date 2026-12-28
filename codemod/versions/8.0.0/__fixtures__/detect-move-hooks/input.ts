import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  beforeRowMove(first: any, second: any) {
    save(first, second);
  },
});

hot.addHook('afterRowMove', (first, second) => save(first, second));
hot.addHook('beforeColumnMove', (first, second) => save(first, second));
hot.addHook('afterColumnMove', (first, second) => save(first, second));
