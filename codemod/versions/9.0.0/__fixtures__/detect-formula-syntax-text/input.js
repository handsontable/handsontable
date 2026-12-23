import Handsontable from 'handsontable';

new Handsontable(el, {
  data: [
    ['=IF(A1="x";1;2)'],
    ['=CONCATENATE("a";"b")'],
    ['=CEILING(SUM(A1:A2))'],
    ['=CEILING(MAX(SUM(A1:A2), 3))'],
  ],
});
