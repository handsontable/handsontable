import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), {
  columns: [{
    data: 'name',
    // TODO(handsontable-codemod 15.0.0/renderer-template): Replace this option with a custom renderer.
    rendererTemplate: '<b>{{value}}</b>',
  }],
});

hot.updateSettings({
  // TODO(handsontable-codemod 15.0.0/renderer-template): Replace this option with a custom renderer.
  rendererTemplate: '<i>{{value}}</i>',
});
