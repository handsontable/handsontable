import Handsontable from 'handsontable';

new Handsontable(document.querySelector('#grid'), {
  data: [[1]],
  contextMenu: [
    // TODO(handsontable-codemod 20.0.0/menu-item-predefined-key): Check this menu item, whose key is the key of a predefined item or of an item a plugin adds. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-menu-item-object-with-a-predefined-key-keeps-that-items-action
    { key: 'alignment', name: 'Align to grid', callback() {} },
    { key: 'align_to_grid', name: 'Align to grid', callback() {} },
    'row_above',
  ],
  // TODO(handsontable-codemod 20.0.0/menu-item-predefined-key): Check this menu item, whose key is the key of a predefined item or of an item a plugin adds. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#a-menu-item-object-with-a-predefined-key-keeps-that-items-action
  dropdownMenu: [{ key: 'rename_header', name: 'Rename' }],
});
