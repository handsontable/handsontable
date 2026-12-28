import Handsontable from 'handsontable';

// '=POW(A1, 2)' is POWER now.
new Handsontable(el, {
  data: [
    ['=POWER(A1, 2)', '=SUM(A1:A3)', '=HF.ADD(1, 2)', '=PERCENTILE.INC(A1:A3, 1)'],
    ['POW(A1, 2)', 'ADD (new)', '=IF(E1, 1, 2)', '=MYPOW(2)'],
  ],
});
