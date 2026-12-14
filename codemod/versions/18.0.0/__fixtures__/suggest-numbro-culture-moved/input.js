import Handsontable from 'handsontable';

new Handsontable(document.createElement('div'), {
  columns: [
    {
      type: 'numeric',
      numericFormat: {
        pattern: '0,0.00 $',
        culture: 'de-DE',
      },
    },
    {
      numericFormat: {
        pattern: '$0,0',
        culture: 'ja-JP',
      },
    },
  ],
});
