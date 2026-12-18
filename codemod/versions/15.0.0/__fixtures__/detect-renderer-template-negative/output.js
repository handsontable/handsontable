import Handsontable from 'handsontable';

// rendererTemplate was removed
new Handsontable(document.getElementById('grid'), {
  columns: [{ data: 'name', renderer: 'html', rendererTemplateName: 'bold' }],
});
