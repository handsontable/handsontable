import Handsontable from 'handsontable';

// TODO(handsontable-codemod 8.0.0/ns-gantt-chart): Remove the type together with the Gantt Chart feature, which 8.0 removed. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#removals
export type Bars = Handsontable.ganttChart.DataObject;
// TODO(handsontable-codemod 8.0.0/ns-gantt-chart): Remove the type together with the Gantt Chart feature, which 8.0 removed. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#removals
export type Gantt = Handsontable.plugins.GanttChart;
// TODO(handsontable-codemod 8.0.0/ns-index-mappers): Remove the type.
export type Mapper = Handsontable.plugins.MoveRowsMapper;
// TODO(handsontable-codemod 8.0.0/ns-index-mappers): Remove the type.
export type Translator = Handsontable.plugins.RecordTranslator;
// TODO(handsontable-codemod 8.0.0/ns-default-settings): Use Handsontable.GridSettings, because 8.0 made DefaultSettings a plain object with no type of...
export type Defaults = Handsontable.DefaultSettings;
