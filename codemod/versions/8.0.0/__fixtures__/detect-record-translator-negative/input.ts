import Handsontable from 'handsontable';

// RecordTranslator is gone, and so is this.t.toPhysicalRow().
export class Marker extends Handsontable.plugins.BasePlugin {
  mark(row: number) {
    return this.hot.toPhysicalRow(row) + this.t.total;
  }
}

export type Old = Handsontable.plugins.RecordTranslator;
