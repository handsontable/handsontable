import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), {
  columns: [{
    data: 'name',
    rendererTemplate: '<b>{{value}}</b>',
  }],
});

hot.updateSettings({
  rendererTemplate: '<i>{{value}}</i>',
});
