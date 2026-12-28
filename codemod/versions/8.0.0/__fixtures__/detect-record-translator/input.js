import Handsontable from 'handsontable';

export class Marker extends Handsontable.plugins.BasePlugin {
  mark(row, column) {
    return [
      this.t.toPhysicalRow(row),
      this.t.toVisualColumn(column),
    ];
  }
}

export const translator = new RecordTranslator(hot);
