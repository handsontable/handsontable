import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), { data: [[1, 2]] });

// TODO(handsontable-codemod 17.0.0/persistent-state): Replace the PersistentState plugin with your own storage.
hot.getPlugin('PersistentState').saveValue('columnWidths', [50]);
hot.getPlugin('persistentStateStore');
