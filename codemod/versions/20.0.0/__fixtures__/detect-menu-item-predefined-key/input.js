import Handsontable from 'handsontable';

new Handsontable(document.querySelector('#grid'), {
  data: [[1]],
  contextMenu: [
    { key: 'alignment', name: 'Align to grid', callback() {} },
    { key: 'align_to_grid', name: 'Align to grid', callback() {} },
    'row_above',
  ],
  dropdownMenu: [{ key: 'rename_header', name: 'Rename' }],
});
