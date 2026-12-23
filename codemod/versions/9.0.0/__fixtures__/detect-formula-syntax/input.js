import Handsontable from 'handsontable';

new Handsontable(el, {
  data: [
    ['=ROUND(A1; 2)'],
    ['=IF(A1 > 2; SUM(A1:A3); 0)'],
    ['=CEILING(56.2)'],
  ],
});
