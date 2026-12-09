import type { FieldDescriptor, PivotConfig } from './engine';

export type {
  Aggregation, BaseItem, ColumnKey, DateUnit, FieldDescriptor, FieldGroup, FieldKind, FieldSubtotals, LabelKey,
  PivotConfig, PivotTotals, RowSort, ShowAs, SortOrder, ValueSpec,
} from './engine';
export type { ColumnKeyDescription, ColumnKeyKind, FieldItem, HeaderRole, PathStep, PivotPreview } from './engine';
export type {
  FieldFilter, OpenFilterOptions, PivotCommand, PivotCommandRunOptions, PivotEvents,
} from './controller/controller';
export type { CellSource } from './controller/cellSource';
export type { SourceChanges, SourceEdit } from './controller/sourceChanges';
export type { SourceColumn } from './controller/source';
export type { PivotDestination } from './ui/contextMenu';
export type { PivotDescriptor, ShowPivotOptions } from './pivot';

/**
 * The layout seeded once on load when the declared layout is empty.
 */
export type PivotDefaults = Partial<Pick<PivotConfig, 'rows' | 'columns' | 'values' | 'dateGroups'>>;

/**
 * Which fields UI the plugin shows.
 */
export type PivotFieldsUi = 'sidebar' | 'toolbar';

/**
 * The keys the plugin reads from the `pivot` object. `settingsSchema` lists them as the only keys
 * `validateSettings()` accepts there, so a key the plugin starts to read belongs here and in
 * `DEFAULT_SETTINGS`.
 */
export interface PivotSettings {
  /**
   * The fields grouped in rows, outermost first.
   */
  rows?: PivotConfig['rows'];
  /**
   * The fields grouped in columns, outermost first.
   */
  columns?: PivotConfig['columns'];
  /**
   * The summarized values.
   */
  values?: PivotConfig['values'];
  /**
   * The table sort; `null` sorts the rows by label, A to Z.
   */
  sort?: PivotConfig['sort'];
  /**
   * Where totals show.
   */
  totals?: PivotConfig['totals'];
  /**
   * Date grouping: date field key to units, coarse to fine.
   */
  dateGroups?: PivotConfig['dateGroups'];
  /**
   * The layout seeded once on load when the declared layout is empty; `false` seeds nothing. When
   * left out, the plugin guesses a layout from the data.
   */
  defaults?: PivotDefaults | false;
  /**
   * The source fields. When left out, they come from the `columns` option.
   */
  fields?: FieldDescriptor[];
  /**
   * Whether the pivot view is shown from the start.
   */
  enabled?: boolean;
  /**
   * The fields UI: the field pane beside the grid, or the zone bar above it.
   */
  fieldsUi?: PivotFieldsUi;
  /**
   * Whether an empty layout offers the guided wizard.
   */
  wizard?: boolean;
  /**
   * Whether the headers of the pivot view open a menu.
   */
  headerMenu?: boolean;
  /**
   * Whether a cell of the pivot view opens its source rows for editing.
   */
  drillThrough?: boolean;
}
