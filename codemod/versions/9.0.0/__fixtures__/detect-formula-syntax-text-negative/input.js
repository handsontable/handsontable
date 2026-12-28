import Handsontable from 'handsontable';

new Handsontable(el, {
  data: [
    ['=SUM({1,2;3,4})', '==== done (ok); next', '=CEILING(SUM(A1:A2), 1)', '=IF(A1="a;b", "c;d", 1)'],
  ],
});
