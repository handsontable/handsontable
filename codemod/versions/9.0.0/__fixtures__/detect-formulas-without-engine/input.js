import Handsontable from 'handsontable';

new Handsontable(first, {
  data,
  formulas: true,
});

new Handsontable(second, {
  data,
  formulas: { variables: { RATE: 3 } },
});
