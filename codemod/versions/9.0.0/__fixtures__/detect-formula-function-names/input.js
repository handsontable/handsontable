import Handsontable from 'handsontable';

new Handsontable(el, {
  data: [
    ['=POW(A1, 2)'],
    ['=SUM(A1:A3) + ADD(A1, 2)'],
    ['=rank.eq(A1, A1:A3)'],
    ['=E() * 2'],
  ],
});
