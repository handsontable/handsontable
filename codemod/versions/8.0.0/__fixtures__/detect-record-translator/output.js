import Handsontable from 'handsontable';

export class Marker extends Handsontable.plugins.BasePlugin {
  mark(row, column) {
    return [
      // TODO(handsontable-codemod 8.0.0/record-translator): Call the translation methods on the grid, because 8.0 removed RecordTranslator and the t... See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#recordtranslator-in-plugins
      this.t.toPhysicalRow(row),
      // TODO(handsontable-codemod 8.0.0/record-translator): Call the translation methods on the grid, because 8.0 removed RecordTranslator and the t... See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#recordtranslator-in-plugins
      this.t.toVisualColumn(column),
    ];
  }
}

// TODO(handsontable-codemod 8.0.0/record-translator): Call the translation methods on the grid, because 8.0 removed RecordTranslator and the t... See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#recordtranslator-in-plugins
export const translator = new RecordTranslator(hot);
