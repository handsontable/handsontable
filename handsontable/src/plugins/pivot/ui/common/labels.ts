import * as C from '../../../../i18n/constants';
import { valueLabel, valueLabels } from '../../engine';
import type { Aggregation, DateUnit, FieldDescriptor, FieldKind, ShowAs, ValueSpec } from '../../engine';
import type { Zone } from './actions';

/**
 * Returns the phrase of a dictionary key in the grid's current language.
 */
export type Translate = (phraseKey: string, variables?: Record<string, unknown>) => string;

const ZONE_KEYS: Record<Zone, string> = {
  filters: C.PIVOT_ZONE_FILTERS,
  rows: C.PIVOT_ZONE_ROWS,
  columns: C.PIVOT_ZONE_COLUMNS,
  values: C.PIVOT_ZONE_VALUES,
};

const ADD_FIELD_KEYS: Record<Zone, string> = {
  filters: C.PIVOT_ADD_FIELD_FILTERS,
  rows: C.PIVOT_ADD_FIELD_ROWS,
  columns: C.PIVOT_ADD_FIELD_COLUMNS,
  values: C.PIVOT_ADD_FIELD_VALUES,
};

const AGGREGATION_KEYS: Record<Aggregation, string> = {
  sum: C.PIVOT_AGGREGATION_SUM,
  count: C.PIVOT_AGGREGATION_COUNT,
  distinctCount: C.PIVOT_AGGREGATION_DISTINCT_COUNT,
  avg: C.PIVOT_AGGREGATION_AVG,
  median: C.PIVOT_AGGREGATION_MEDIAN,
  min: C.PIVOT_AGGREGATION_MIN,
  max: C.PIVOT_AGGREGATION_MAX,
  product: C.PIVOT_AGGREGATION_PRODUCT,
  countNumbers: C.PIVOT_AGGREGATION_COUNT_NUMBERS,
  stdDev: C.PIVOT_AGGREGATION_STD_DEV,
  stdDevP: C.PIVOT_AGGREGATION_STD_DEV_P,
  var: C.PIVOT_AGGREGATION_VAR,
  varP: C.PIVOT_AGGREGATION_VAR_P,
};

/**
 * The aggregations a date field names differently (the engine's `aggregationLabel` has the same three).
 */
const DATE_AGGREGATION_KEYS: Partial<Record<Aggregation, string>> = {
  max: C.PIVOT_AGGREGATION_DATE_MAX,
  min: C.PIVOT_AGGREGATION_DATE_MIN,
  distinctCount: C.PIVOT_AGGREGATION_DATE_DISTINCT_COUNT,
};

const SHOW_AS_KEYS: Record<ShowAs['type'], string> = {
  percentOfGrandTotal: C.PIVOT_SHOW_AS_PERCENT_OF_GRAND_TOTAL,
  percentOfColumnTotal: C.PIVOT_SHOW_AS_PERCENT_OF_COLUMN_TOTAL,
  percentOfRowTotal: C.PIVOT_SHOW_AS_PERCENT_OF_ROW_TOTAL,
  percentOfParentRowTotal: C.PIVOT_SHOW_AS_PERCENT_OF_PARENT_ROW_TOTAL,
  percentOfParentColumnTotal: C.PIVOT_SHOW_AS_PERCENT_OF_PARENT_COLUMN_TOTAL,
  percentOfParentTotal: C.PIVOT_SHOW_AS_PERCENT_OF_PARENT_TOTAL,
  percentOf: C.PIVOT_SHOW_AS_PERCENT_OF,
  differenceFrom: C.PIVOT_SHOW_AS_DIFFERENCE_FROM,
  percentDifferenceFrom: C.PIVOT_SHOW_AS_PERCENT_DIFFERENCE_FROM,
  runningTotalIn: C.PIVOT_SHOW_AS_RUNNING_TOTAL_IN,
  percentRunningTotalIn: C.PIVOT_SHOW_AS_PERCENT_RUNNING_TOTAL_IN,
  rankAscending: C.PIVOT_SHOW_AS_RANK_ASCENDING,
  rankDescending: C.PIVOT_SHOW_AS_RANK_DESCENDING,
};

const DATE_UNIT_KEYS: Record<DateUnit, string> = {
  years: C.PIVOT_DATE_UNIT_YEARS,
  quarters: C.PIVOT_DATE_UNIT_QUARTERS,
  months: C.PIVOT_DATE_UNIT_MONTHS,
  days: C.PIVOT_DATE_UNIT_DAYS,
};

/**
 * The plain strings of the pivot fields UI: the label key and the dictionary key it reads.
 */
const TEXT_KEYS = {
  pivot: C.PIVOT_LABEL,
  /**
   * The field pane's header title in the start state.
   */
  pivotTable: C.PIVOT_LABEL,
  /**
   * The accessible name of the field pane.
   */
  pivotFields: C.PIVOT_FIELDS_PANEL,
  reset: C.PIVOT_RESET,
  remove: C.PIVOT_REMOVE,
  /**
   * A pill menu's "Move" submenu and its items that reorder the pill within its zone (`moveItems`).
   */
  move: C.PIVOT_MOVE,
  moveUp: C.PIVOT_MOVE_UP,
  moveDown: C.PIVOT_MOVE_DOWN,
  moveToBeginning: C.PIVOT_MOVE_TO_BEGINNING,
  moveToEnd: C.PIVOT_MOVE_TO_END,
  clearAllFilters: C.PIVOT_CLEAR_ALL_FILTERS,
  /**
   * The hint in an empty zone (toolbar, field list).
   */
  dropHint: C.PIVOT_DROP_HINT,
  /**
   * The submenu of the aggregations past the main seven (Product, Count Numbers, StdDev, …).
   */
  more: C.PIVOT_MORE,
  /**
   * The accessible name of the More button that opens the global pivot options (`moreItems`).
   */
  moreOptions: C.PIVOT_MORE_OPTIONS,
  /**
   * The names of the field pane's collapse button, by state.
   */
  expandPanel: C.PIVOT_EXPAND_PANEL,
  collapsePanel: C.PIVOT_COLLAPSE_PANEL,
  /**
   * The start prompt: its heading (the group's name), help text, and buttons.
   */
  startHeading: C.PIVOT_START_HEADING,
  startHelp: C.PIVOT_START_HELP,
  guideMe: C.PIVOT_START_GUIDE_ME,
  startFromScratch: C.PIVOT_START_FROM_SCRATCH,
  showValuesAs: C.PIVOT_SHOW_VALUES_AS,
  /**
   * The "Show values as" choice that shows the aggregated value itself.
   */
  noCalculation: C.PIVOT_SHOW_AS_NONE,
  previous: C.PIVOT_SHOW_AS_PREVIOUS,
  next: C.PIVOT_SHOW_AS_NEXT,
  /**
   * The More menu: where totals show (`moreItems`).
   */
  grandTotalRow: C.PIVOT_GRAND_TOTAL_ROW,
  grandTotalColumn: C.PIVOT_GRAND_TOTAL_COLUMN,
  subtotals: C.PIVOT_SUBTOTALS,
  off: C.PIVOT_TOTALS_OFF,
  top: C.PIVOT_TOTALS_TOP,
  bottom: C.PIVOT_TOTALS_BOTTOM,
  left: C.PIVOT_TOTALS_LEFT,
  right: C.PIVOT_TOTALS_RIGHT,
  topOfGroup: C.PIVOT_TOTALS_TOP_OF_GROUP,
  bottomOfGroup: C.PIVOT_TOTALS_BOTTOM_OF_GROUP,
  includeFiltered: C.PIVOT_TOTALS_INCLUDE_FILTERED,
  /**
   * A field's "Subtotals" submenu (`subtotalItems`): Automatic follows the global setting.
   */
  automatic: C.PIVOT_SUBTOTALS_AUTOMATIC,
  none: C.PIVOT_SUBTOTALS_NONE,
  /**
   * A date field's grouping (`groupByItems`): the heading and Ungroup.
   */
  groupBy: C.PIVOT_GROUP_BY,
  ungroup: C.PIVOT_UNGROUP,
  /**
   * The swap button's name and tooltip, and its tooltip while disabled (see `swapAxesBlock`).
   */
  swapAxes: C.PIVOT_SWAP_AXES,
  nothingToSwap: C.PIVOT_NOTHING_TO_SWAP,
  /**
   * The value filter popup: the Select all box, the search box, and its buttons.
   */
  selectAll: C.PIVOT_SELECT_ALL,
  search: C.PIVOT_SEARCH,
  ok: C.PIVOT_OK,
  cancel: C.PIVOT_CANCEL,
  close: C.PIVOT_CLOSE,
  /**
   * The context menu entry that shows the pivot view.
   */
  createPivotTable: C.PIVOT_CREATE_PIVOT_TABLE,
  /**
   * The buttons of the drill-through dialog.
   */
  save: C.PIVOT_SAVE,
  addRow: C.PIVOT_ADD_ROW,
} as const;

/**
 * The strings of the field list's view (the `VIEW_LABELS` of the proof of concept).
 */
const VIEW_KEYS = {
  /**
   * The placeholder of the field search box.
   */
  search: C.PIVOT_SEARCH_FIELDS_PLACEHOLDER,
  /**
   * The accessible name of the field search box.
   */
  searchName: C.PIVOT_SEARCH_FIELDS,
  /**
   * The accessible name of the list of fields.
   */
  fields: C.PIVOT_FIELDS,
  noMatch: C.PIVOT_NO_FIELDS_MATCH,
  /**
   * The tooltip of the funnel mark of a field that has a filter.
   */
  filtered: C.PIVOT_FILTERED,
} as const;

type TextLabels<K extends string> = { readonly [P in K]: string };

/**
 * The messages for screen readers (a polite live region) after a change that moves no focus.
 */
export interface PivotAnnouncements {
  /**
   * A field was added to a zone.
   */
  added(fieldLabel: string, zone: Zone): string;
  /**
   * A field was removed from a zone.
   */
  removed(fieldLabel: string, zone: Zone): string;
  /**
   * A field was removed from every zone.
   */
  removedField(fieldLabel: string): string;
  /**
   * A field was moved within a zone or to another zone; `position` counts from 1, of `count` fields.
   */
  moved(fieldLabel: string, zone: Zone, position: number, count: number): string;
  /**
   * Rows and Columns were swapped.
   */
  swapped(): string;
  /**
   * The layout was reset.
   */
  reset(): string;
  /**
   * The filter of one field was cleared.
   */
  filterCleared(fieldLabel: string): string;
  /**
   * Every filter was cleared.
   */
  filtersCleared(): string;
  /**
   * The drill-through dialog wrote its changes to the source data.
   */
  sourceSaved(): string;
  /**
   * The Pivot switch showed the pivot view.
   */
  viewShown(): string;
  /**
   * The Pivot switch showed the source rows.
   */
  sourceShown(): string;
}

/**
 * Every user-visible string of the pivot fields UI. Plain strings are read from the dictionary on
 * each access, so a language change shows on the next render.
 */
export interface PivotLabels extends TextLabels<keyof typeof TEXT_KEYS> {
  /**
   * The strings of the field list's view.
   */
  readonly view: TextLabels<keyof typeof VIEW_KEYS>;
  /**
   * The messages for screen readers.
   */
  readonly announce: PivotAnnouncements;
  /**
   * The name of a zone: "Filters", "Rows", "Columns", "Values".
   */
  zone(zone: Zone): string;
  /**
   * The menu item that adds a field to a zone: "Add to Rows".
   */
  addTo(zone: Zone): string;
  /**
   * The menu item that moves a pill to another zone: "Move to Rows".
   */
  moveTo(zone: Zone): string;
  /**
   * The accessible name of a zone's add button: "Add rows field".
   */
  addFieldButton(zone: Zone): string;
  /**
   * The accessible name of a pill's remove button: "Remove Sum of Revenue".
   */
  removePill(pillText: string): string;
  /**
   * The menu item that opens a field's filter: "Filter Region…".
   */
  filterField(fieldLabel: string): string;
  /**
   * The accessible name of the value filter popup: "Filter Region".
   */
  filterOf(fieldLabel: string): string;
  /**
   * The accessible name of the value filter's search box: "Search: Region".
   */
  searchIn(fieldLabel: string): string;
  /**
   * The menu name of an aggregation on a field of `kind`: "Latest", "Earliest", "Number of days" for
   * a date; Excel's names otherwise (also without a kind).
   */
  aggregation(aggregation: Aggregation, kind?: FieldKind): string;
  /**
   * The name of a "Show values as" type.
   */
  showAs(type: ShowAs['type']): string;
  /**
   * A "Show values as" type that needs a base field while Rows and Columns are empty.
   */
  needsBaseField(label: string): string;
  /**
   * The disabled last row of a cut base item list: "… 23 more".
   */
  moreValues(count: number): string;
  /**
   * The row count of the drill-through dialog.
   */
  sourceRows(count: number): string;
  /**
   * The disabled "Subtotals" item of the innermost row or column field, which has no groups.
   */
  onlyOuterFields(label: string): string;
  /**
   * The name of a date unit: "Years", "Quarters", "Months", "Days".
   */
  dateUnit(unit: DateUnit): string;
  /**
   * The type badge of a field kind: ABC, 123, or DATE.
   */
  kindBadge(kind: FieldKind): string;
}

/**
 * Defines one getter per key of `keys` on `target`, each reading its phrase on access.
 *
 * @param {object} target The object that gets the getters.
 * @param {object} keys The label keys with their dictionary keys.
 * @param {Function} translate Returns the phrase of a dictionary key.
 * @returns {object}
 */
function defineTexts<K extends string>(
  target: object, keys: Readonly<Record<K, string>>, translate: Translate,
): TextLabels<K> {
  (Object.keys(keys) as K[]).forEach((name) => {
    Object.defineProperty(target, name, { enumerable: true, get: () => translate(keys[name]) });
  });

  return target as TextLabels<K>;
}

/**
 * Builds the announcements over `translate`.
 *
 * @param {Function} translate Returns the phrase of a dictionary key.
 * @returns {PivotAnnouncements}
 */
function createAnnouncements(translate: Translate): PivotAnnouncements {
  const zoneName = (zone: Zone) => translate(ZONE_KEYS[zone]);

  return {
    added: (field, zone) => translate(C.PIVOT_ANNOUNCE_FIELD_ADDED, { field, zone: zoneName(zone) }),
    removed: (field, zone) => translate(C.PIVOT_ANNOUNCE_FIELD_REMOVED, { field, zone: zoneName(zone) }),
    removedField: field => translate(C.PIVOT_ANNOUNCE_FIELD_REMOVED_ALL, { field }),
    moved: (field, zone, position, count) => translate(
      C.PIVOT_ANNOUNCE_FIELD_MOVED, { field, zone: zoneName(zone), position, count }
    ),
    swapped: () => translate(C.PIVOT_ANNOUNCE_AXES_SWAPPED),
    reset: () => translate(C.PIVOT_ANNOUNCE_LAYOUT_RESET),
    filterCleared: field => translate(C.PIVOT_ANNOUNCE_FILTER_CLEARED, { field }),
    filtersCleared: () => translate(C.PIVOT_ANNOUNCE_FILTERS_CLEARED),
    sourceSaved: () => translate(C.PIVOT_ANNOUNCE_SOURCE_SAVED),
    viewShown: () => translate(C.PIVOT_ANNOUNCE_VIEW_SHOWN),
    sourceShown: () => translate(C.PIVOT_ANNOUNCE_SOURCE_SHOWN),
  };
}

/**
 * Builds the labels of the pivot fields UI over `translate` (for a grid:
 * `key => hot.getTranslatedPhrase(key)`). The wording follows Excel. Nothing is cached: every string
 * is read from the dictionary when it is used.
 *
 * @param {Function} translate Returns the phrase of a dictionary key in the current language.
 * @returns {PivotLabels}
 */
export function createLabels(translate: Translate): PivotLabels {
  const zone = (name: Zone) => translate(ZONE_KEYS[name]);
  const functions: Omit<PivotLabels, keyof typeof TEXT_KEYS> = {
    view: defineTexts({}, VIEW_KEYS, translate),
    announce: createAnnouncements(translate),
    zone,
    addTo: name => translate(C.PIVOT_ADD_TO, { zone: zone(name) }),
    moveTo: name => translate(C.PIVOT_MOVE_TO, { zone: zone(name) }),
    addFieldButton: name => translate(ADD_FIELD_KEYS[name]),
    removePill: name => translate(C.PIVOT_REMOVE_PILL, { name }),
    filterField: field => translate(C.PIVOT_FILTER_FIELD, { field }),
    filterOf: field => translate(C.PIVOT_FILTER_OF, { field }),
    searchIn: field => translate(C.PIVOT_SEARCH_IN, { field }),
    aggregation: (aggregation, kind) => translate(
      (kind === 'date' ? DATE_AGGREGATION_KEYS[aggregation] : undefined) ?? AGGREGATION_KEYS[aggregation]
    ),
    showAs: type => translate(SHOW_AS_KEYS[type]),
    needsBaseField: name => translate(C.PIVOT_SHOW_AS_NEEDS_BASE_FIELD, { name }),
    moreValues: count => translate(C.PIVOT_SHOW_AS_MORE_VALUES, { count }),
    sourceRows: count => translate(C.PIVOT_SOURCE_ROWS, { count }),
    onlyOuterFields: name => translate(C.PIVOT_SUBTOTALS_ONLY_OUTER_FIELDS, { name }),
    dateUnit: unit => translate(DATE_UNIT_KEYS[unit]),
    kindBadge: (kind) => {
      if (kind === 'date') {
        return translate(C.PIVOT_KIND_DATE);
      }

      return kind === 'number' ? '123' : 'ABC';
    },
  };

  return defineTexts(functions, TEXT_KEYS, translate) as PivotLabels;
}

/**
 * Returns a field's label, falling back to its key.
 *
 * @param {string} key The field's key.
 * @param {FieldDescriptor[]} fields The pivot's fields.
 * @returns {string}
 */
export function fieldLabel(key: string, fields: FieldDescriptor[]): string {
  return fields.find(f => f.key === key)?.label ?? key;
}

/**
 * Returns a value chip's text, for example "Sum of Revenue". It does not number copies: for the
 * chips of a whole Values zone use `valueChipLabels`. The text is the engine's value label, the same
 * as the pivot's column header.
 *
 * @param {ValueSpec} value The value.
 * @param {FieldDescriptor[]} fields The pivot's fields.
 * @returns {string}
 */
export function valueChipLabel(value: ValueSpec, fields: FieldDescriptor[]): string {
  return valueLabel(value, fields);
}

/**
 * Returns the chip text of every value, copies of the same value numbered as in the column headers:
 * "Sum of Revenue", "Sum of Revenue 2".
 *
 * @param {ValueSpec[]} values The values of the config.
 * @param {FieldDescriptor[]} fields The pivot's fields.
 * @returns {string[]}
 */
export function valueChipLabels(values: readonly ValueSpec[], fields: FieldDescriptor[]): string[] {
  return valueLabels(values, fields);
}

/**
 * Returns a filter chip's text, for example "Region: 2 of 5".
 *
 * @param {{ field: string, summary: string }} filter The filtered field and the summary of its filter.
 * @param {FieldDescriptor[]} fields The pivot's fields.
 * @returns {string}
 */
export function filterChipLabel(filter: { field: string; summary: string }, fields: FieldDescriptor[]): string {
  return `${fieldLabel(filter.field, fields)}: ${filter.summary}`;
}
