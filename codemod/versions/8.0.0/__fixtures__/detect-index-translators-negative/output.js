import Handsontable from 'handsontable';

const map = { toPhysicalRow: row => row };

export class Marker extends Handsontable.plugins.BasePlugin {
  mark(row) {
    return map.toPhysicalRow(row);
  }
}
