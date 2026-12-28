import Handsontable from 'handsontable';

new Handsontable(el, {
  data: [
    ['=ROUND(A1, 2)', '=CEILING(56.2, 1)', '=CONCATENATE(A1, "; ", B1)'],
    ['ROUND(A1; 2)', 'a = f(b; c)'],
  ],
});
