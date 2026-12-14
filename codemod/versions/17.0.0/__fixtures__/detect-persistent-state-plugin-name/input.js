import Handsontable from 'handsontable';

const hot = new Handsontable(document.getElementById('grid'), { data: [[1, 2]] });

hot.getPlugin('PersistentState').saveValue('columnWidths', [50]);
hot.getPlugin('persistentStateStore');
