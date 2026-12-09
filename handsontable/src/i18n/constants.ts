/**
 * Constants for parts of translation.
 */

export const COMMON_NAMESPACE = 'Common:';

export const OK = `${COMMON_NAMESPACE}ok`;
export const CANCEL = `${COMMON_NAMESPACE}cancel`;

export const CONTEXT_MENU_ITEMS_NAMESPACE = 'ContextMenu:items';

const CM_ALIAS = CONTEXT_MENU_ITEMS_NAMESPACE;

export const CONTEXTMENU_LABEL = 'ContextMenu:label';
export const DROPDOWNMENU_LABEL = 'DropdownMenu:label';

export const CONTEXTMENU_ITEMS_NO_ITEMS = `${CM_ALIAS}.noItems`;
export const CONTEXTMENU_ITEMS_ROW_ABOVE = `${CM_ALIAS}.insertRowAbove`;
export const CONTEXTMENU_ITEMS_ROW_BELOW = `${CM_ALIAS}.insertRowBelow`;
export const CONTEXTMENU_ITEMS_INSERT_LEFT = `${CM_ALIAS}.insertColumnOnTheLeft`;
export const CONTEXTMENU_ITEMS_INSERT_RIGHT = `${CM_ALIAS}.insertColumnOnTheRight`;
export const CONTEXTMENU_ITEMS_REMOVE_ROW = `${CM_ALIAS}.removeRow`;
export const CONTEXTMENU_ITEMS_REMOVE_COLUMN = `${CM_ALIAS}.removeColumn`;
export const CONTEXTMENU_ITEMS_UNDO = `${CM_ALIAS}.undo`;
export const CONTEXTMENU_ITEMS_REDO = `${CM_ALIAS}.redo`;
export const CONTEXTMENU_ITEMS_READ_ONLY = `${CM_ALIAS}.readOnly`;
export const CONTEXTMENU_ITEMS_CLEAR_COLUMN = `${CM_ALIAS}.clearColumn`;

export const CONTEXTMENU_ITEMS_COPY = `${CM_ALIAS}.copy`;
export const CONTEXTMENU_ITEMS_COPY_WITH_COLUMN_HEADERS = `${CM_ALIAS}.copyWithHeaders`;
export const CONTEXTMENU_ITEMS_COPY_WITH_COLUMN_GROUP_HEADERS = `${CM_ALIAS}.copyWithGroupHeaders`;
export const CONTEXTMENU_ITEMS_COPY_COLUMN_HEADERS_ONLY = `${CM_ALIAS}.copyHeadersOnly`;
export const CONTEXTMENU_ITEMS_CUT = `${CM_ALIAS}.cut`;

export const CONTEXTMENU_ITEMS_EXPORT = `${CM_ALIAS}.export`;
export const CONTEXTMENU_ITEMS_EXPORT_FILE_CSV = `${CM_ALIAS}.exportFileCsv`;
export const CONTEXTMENU_ITEMS_EXPORT_FILE_XLSX = `${CM_ALIAS}.exportFileXlsx`;

export const CONTEXTMENU_ITEMS_FREEZE_COLUMN = `${CM_ALIAS}.freezeColumn`;
export const CONTEXTMENU_ITEMS_UNFREEZE_COLUMN = `${CM_ALIAS}.unfreezeColumn`;

export const CONTEXTMENU_ITEMS_RENAME_HEADER = `${CM_ALIAS}.renameHeader`;

export const CONTEXTMENU_ITEMS_MERGE_CELLS = `${CM_ALIAS}.mergeCells`;
export const CONTEXTMENU_ITEMS_UNMERGE_CELLS = `${CM_ALIAS}.unmergeCells`;

export const CONTEXTMENU_ITEMS_ADD_COMMENT = `${CM_ALIAS}.addComment`;
export const CONTEXTMENU_ITEMS_EDIT_COMMENT = `${CM_ALIAS}.editComment`;
export const CONTEXTMENU_ITEMS_REMOVE_COMMENT = `${CM_ALIAS}.removeComment`;
export const CONTEXTMENU_ITEMS_READ_ONLY_COMMENT = `${CM_ALIAS}.readOnlyComment`;

export const CONTEXTMENU_ITEMS_ALIGNMENT = `${CM_ALIAS}.align`;
export const CONTEXTMENU_ITEMS_ALIGNMENT_LEFT = `${CM_ALIAS}.align.left`;
export const CONTEXTMENU_ITEMS_ALIGNMENT_CENTER = `${CM_ALIAS}.align.center`;
export const CONTEXTMENU_ITEMS_ALIGNMENT_RIGHT = `${CM_ALIAS}.align.right`;
export const CONTEXTMENU_ITEMS_ALIGNMENT_JUSTIFY = `${CM_ALIAS}.align.justify`;
export const CONTEXTMENU_ITEMS_ALIGNMENT_TOP = `${CM_ALIAS}.align.top`;
export const CONTEXTMENU_ITEMS_ALIGNMENT_MIDDLE = `${CM_ALIAS}.align.middle`;
export const CONTEXTMENU_ITEMS_ALIGNMENT_BOTTOM = `${CM_ALIAS}.align.bottom`;

export const CONTEXTMENU_ITEMS_BORDERS = `${CM_ALIAS}.borders`;
export const CONTEXTMENU_ITEMS_BORDERS_TOP = `${CM_ALIAS}.borders.top`;
export const CONTEXTMENU_ITEMS_BORDERS_RIGHT = `${CM_ALIAS}.borders.right`;
export const CONTEXTMENU_ITEMS_BORDERS_BOTTOM = `${CM_ALIAS}.borders.bottom`;
export const CONTEXTMENU_ITEMS_BORDERS_LEFT = `${CM_ALIAS}.borders.left`;
export const CONTEXTMENU_ITEMS_REMOVE_BORDERS = `${CM_ALIAS}.borders.remove`;

export const CONTEXTMENU_ITEMS_NESTED_ROWS_INSERT_CHILD = `${CM_ALIAS}.nestedHeaders.insertChildRow`; // eslint-disable-line max-len
export const CONTEXTMENU_ITEMS_NESTED_ROWS_DETACH_CHILD = `${CM_ALIAS}.nestedHeaders.detachFromParent`; // eslint-disable-line max-len

export const CONTEXTMENU_ITEMS_HIDE_COLUMN = `${CM_ALIAS}.hideColumn`;
export const CONTEXTMENU_ITEMS_SHOW_COLUMN = `${CM_ALIAS}.showColumn`;

export const CONTEXTMENU_ITEMS_HIDE_ROW = `${CM_ALIAS}.hideRow`;
export const CONTEXTMENU_ITEMS_SHOW_ROW = `${CM_ALIAS}.showRow`;

export const FILTERS_NAMESPACE = 'Filters:';
export const FILTERS_CONDITIONS_NAMESPACE = `${FILTERS_NAMESPACE}conditions`;
export const FILTERS_CONDITIONS_NONE = `${FILTERS_CONDITIONS_NAMESPACE}.none`;
export const FILTERS_CONDITIONS_EMPTY = `${FILTERS_CONDITIONS_NAMESPACE}.isEmpty`;
export const FILTERS_CONDITIONS_NOT_EMPTY = `${FILTERS_CONDITIONS_NAMESPACE}.isNotEmpty`;
export const FILTERS_CONDITIONS_CHECKED = `${FILTERS_CONDITIONS_NAMESPACE}.isChecked`;
export const FILTERS_CONDITIONS_UNCHECKED = `${FILTERS_CONDITIONS_NAMESPACE}.isUnchecked`;
export const FILTERS_CONDITIONS_EQUAL = `${FILTERS_CONDITIONS_NAMESPACE}.isEqualTo`;
export const FILTERS_CONDITIONS_NOT_EQUAL = `${FILTERS_CONDITIONS_NAMESPACE}.isNotEqualTo`;
export const FILTERS_CONDITIONS_BEGINS_WITH = `${FILTERS_CONDITIONS_NAMESPACE}.beginsWith`;
export const FILTERS_CONDITIONS_ENDS_WITH = `${FILTERS_CONDITIONS_NAMESPACE}.endsWith`;
export const FILTERS_CONDITIONS_CONTAINS = `${FILTERS_CONDITIONS_NAMESPACE}.contains`;
export const FILTERS_CONDITIONS_NOT_CONTAIN = `${FILTERS_CONDITIONS_NAMESPACE}.doesNotContain`;
export const FILTERS_CONDITIONS_BY_VALUE = `${FILTERS_CONDITIONS_NAMESPACE}.byValue`;
export const FILTERS_CONDITIONS_GREATER_THAN = `${FILTERS_CONDITIONS_NAMESPACE}.greaterThan`;
export const FILTERS_CONDITIONS_GREATER_THAN_OR_EQUAL = `${FILTERS_CONDITIONS_NAMESPACE}.greaterThanOrEqualTo`;
export const FILTERS_CONDITIONS_LESS_THAN = `${FILTERS_CONDITIONS_NAMESPACE}.lessThan`;
export const FILTERS_CONDITIONS_LESS_THAN_OR_EQUAL = `${FILTERS_CONDITIONS_NAMESPACE}.lessThanOrEqualTo`;
export const FILTERS_CONDITIONS_BETWEEN = `${FILTERS_CONDITIONS_NAMESPACE}.isBetween`;
export const FILTERS_CONDITIONS_NOT_BETWEEN = `${FILTERS_CONDITIONS_NAMESPACE}.isNotBetween`;
export const FILTERS_CONDITIONS_AFTER = `${FILTERS_CONDITIONS_NAMESPACE}.after`;
export const FILTERS_CONDITIONS_AFTER_OR_EQUAL = `${FILTERS_CONDITIONS_NAMESPACE}.afterOrEqual`;
export const FILTERS_CONDITIONS_BEFORE = `${FILTERS_CONDITIONS_NAMESPACE}.before`;
export const FILTERS_CONDITIONS_BEFORE_OR_EQUAL = `${FILTERS_CONDITIONS_NAMESPACE}.beforeOrEqual`;
export const FILTERS_CONDITIONS_TODAY = `${FILTERS_CONDITIONS_NAMESPACE}.today`;
export const FILTERS_CONDITIONS_TOMORROW = `${FILTERS_CONDITIONS_NAMESPACE}.tomorrow`;
export const FILTERS_CONDITIONS_YESTERDAY = `${FILTERS_CONDITIONS_NAMESPACE}.yesterday`;

export const FILTERS_DIVS_FILTER_BY_CONDITION = `${FILTERS_NAMESPACE}labels.filterByCondition`;
export const FILTERS_DIVS_FILTER_BY_VALUE = `${FILTERS_NAMESPACE}labels.filterByValue`;

export const FILTERS_LABELS_CONJUNCTION = `${FILTERS_NAMESPACE}labels.conjunction`;
export const FILTERS_LABELS_DISJUNCTION = `${FILTERS_NAMESPACE}labels.disjunction`;

export const FILTERS_VALUES_BLANK_CELLS = `${FILTERS_NAMESPACE}values.blankCells`;

export const FILTERS_BUTTONS_SELECT_ALL = `${FILTERS_NAMESPACE}buttons.selectAll`;
export const FILTERS_BUTTONS_CLEAR = `${FILTERS_NAMESPACE}buttons.clear`;
export const FILTERS_BUTTONS_OK = `${FILTERS_NAMESPACE}buttons.ok`;
export const FILTERS_BUTTONS_CANCEL = `${FILTERS_NAMESPACE}buttons.cancel`;

export const FILTERS_BUTTONS_PLACEHOLDER_SEARCH = `${FILTERS_NAMESPACE}buttons.placeholder.search`;
export const FILTERS_BUTTONS_PLACEHOLDER_VALUE = `${FILTERS_NAMESPACE}buttons.placeholder.value`;
export const FILTERS_BUTTONS_PLACEHOLDER_SECOND_VALUE = `${FILTERS_NAMESPACE}buttons.placeholder.secondValue`;

export const FILTERS_ANNOUNCEMENT_VALUES_SHOWN = `${FILTERS_NAMESPACE}announcement.valuesShown`;

export const PAGINATION_NAMESPACE = 'Pagination:';
export const PAGINATION_SECTION = `${PAGINATION_NAMESPACE}section.pagination`;
export const PAGINATION_PAGE_SIZE_AUTO = `${PAGINATION_NAMESPACE}.pageSize.auto`;
export const PAGINATION_PAGE_SIZE_SECTION = `${PAGINATION_NAMESPACE}section.pageSize`;
export const PAGINATION_COUNTER_SECTION = `${PAGINATION_NAMESPACE}section.counter`;
export const PAGINATION_NAV_SECTION = `${PAGINATION_NAMESPACE}section.navigation`;
export const PAGINATION_FIRST_PAGE = `${PAGINATION_NAMESPACE}firstPage`;
export const PAGINATION_PREV_PAGE = `${PAGINATION_NAMESPACE}prevPage`;
export const PAGINATION_NEXT_PAGE = `${PAGINATION_NAMESPACE}nextPage`;
export const PAGINATION_LAST_PAGE = `${PAGINATION_NAMESPACE}lastPage`;

export const SHEETS_BAR_NAMESPACE = 'SheetsBar:';
export const SHEETS_BAR_SECTION = `${SHEETS_BAR_NAMESPACE}section.sheetsBar`;
export const SHEETS_BAR_ADD_SHEET = `${SHEETS_BAR_NAMESPACE}addSheet`;
export const SHEETS_BAR_ALL_SHEETS = `${SHEETS_BAR_NAMESPACE}allSheets`;
export const SHEETS_BAR_SHEET_MENU = `${SHEETS_BAR_NAMESPACE}sheetMenu`;
export const SHEETS_BAR_RENAME_SHEET = `${SHEETS_BAR_NAMESPACE}renameSheet`;
export const SHEETS_BAR_ITEMS_DELETE = `${SHEETS_BAR_NAMESPACE}items.delete`;
export const SHEETS_BAR_ITEMS_DUPLICATE = `${SHEETS_BAR_NAMESPACE}items.duplicate`;
export const SHEETS_BAR_ITEMS_RENAME = `${SHEETS_BAR_NAMESPACE}items.rename`;
export const SHEETS_BAR_ITEMS_MOVE_RIGHT = `${SHEETS_BAR_NAMESPACE}items.moveRight`;
export const SHEETS_BAR_ITEMS_MOVE_LEFT = `${SHEETS_BAR_NAMESPACE}items.moveLeft`;
export const SHEETS_BAR_PAGE_PREV = `${SHEETS_BAR_NAMESPACE}pagePrev`;
export const SHEETS_BAR_PAGE_NEXT = `${SHEETS_BAR_NAMESPACE}pageNext`;
export const SHEETS_BAR_SHEET_CHANGED = `${SHEETS_BAR_NAMESPACE}announcement.sheetChanged`;
export const SHEETS_BAR_RENAME_REJECTED = `${SHEETS_BAR_NAMESPACE}announcement.renameRejected`;
export const SHEETS_BAR_RENAME_NOT_CHANGED = `${SHEETS_BAR_NAMESPACE}announcement.renameNotChanged`;
export const SHEETS_BAR_SHEET_DUPLICATED = `${SHEETS_BAR_NAMESPACE}announcement.sheetDuplicated`;
export const SHEETS_BAR_SHEET_MOVED = `${SHEETS_BAR_NAMESPACE}announcement.sheetMoved`;
export const SHEETS_BAR_DEFAULT_SHEET_NAME = `${SHEETS_BAR_NAMESPACE}defaultSheetName`;

export const CHECKBOX_RENDERER_NAMESPACE = 'CheckboxRenderer:';
export const CHECKBOX_CHECKED = `${CHECKBOX_RENDERER_NAMESPACE}checked`;
export const CHECKBOX_UNCHECKED = `${CHECKBOX_RENDERER_NAMESPACE}unchecked`;
export const CHECKBOX_HEADER_CHECK_ALL = `${CHECKBOX_RENDERER_NAMESPACE}headerCheckAll`;

export const DIALOG_NAMESPACE = 'Dialog:';
export const DIALOG_LABEL = `${DIALOG_NAMESPACE}labels.dialog`;
export const DIALOG_ALERT_TITLE = `${DIALOG_NAMESPACE}titles.alert`;
export const DIALOG_CONFIRM_TITLE = `${DIALOG_NAMESPACE}titles.confirm`;

export const LOADING_NAMESPACE = 'Loading:';
export const LOADING_TITLE = `${LOADING_NAMESPACE}title`;

export const NOTIFICATION_NAMESPACE = 'Notification:';
export const NOTIFICATION_BUTTONS_CLOSE = `${NOTIFICATION_NAMESPACE}buttons.close`;

export const EXPORT_FILE_NAMESPACE = 'ExportFile:';
export const EXPORT_FILE_DIALOG_TITLE = `${EXPORT_FILE_NAMESPACE}dialog.title`;

export const EMPTY_DATA_STATE_NAMESPACE = 'EmptyDataState:';
export const EMPTY_DATA_STATE_TITLE = `${EMPTY_DATA_STATE_NAMESPACE}title`;
export const EMPTY_DATA_STATE_DESCRIPTION = `${EMPTY_DATA_STATE_NAMESPACE}description`;
export const EMPTY_DATA_STATE_TITLE_FILTERS = `${EMPTY_DATA_STATE_NAMESPACE}title.filters`;
export const EMPTY_DATA_STATE_DESCRIPTION_FILTERS = `${EMPTY_DATA_STATE_NAMESPACE}description.filters`;
export const EMPTY_DATA_STATE_BUTTONS_FILTERS_RESET = `${EMPTY_DATA_STATE_NAMESPACE}buttons.filters.reset`;
export const EMPTY_DATA_STATE_TITLE_LOADING = `${EMPTY_DATA_STATE_NAMESPACE}title.loading`;
export const EMPTY_DATA_STATE_DESCRIPTION_LOADING = `${EMPTY_DATA_STATE_NAMESPACE}description.loading`;
export const EMPTY_DATA_STATE_LOADED = `${EMPTY_DATA_STATE_NAMESPACE}loaded`;

export const DATA_PROVIDER_NAMESPACE = 'DataProvider:';
export const DATA_PROVIDER_ERRORS_FETCH = `${DATA_PROVIDER_NAMESPACE}errors.fetch`;
export const DATA_PROVIDER_ERRORS_CREATE = `${DATA_PROVIDER_NAMESPACE}errors.create`;
export const DATA_PROVIDER_ERRORS_UPDATE = `${DATA_PROVIDER_NAMESPACE}errors.update`;
export const DATA_PROVIDER_ERRORS_REMOVE = `${DATA_PROVIDER_NAMESPACE}errors.remove`;
export const DATA_PROVIDER_ERRORS_REQUEST_FAILED = `${DATA_PROVIDER_NAMESPACE}errors.requestFailed`;
export const DATA_PROVIDER_BUTTONS_REFETCH = `${DATA_PROVIDER_NAMESPACE}buttons.refetch`;

export const PIVOT_NAMESPACE = 'Pivot:';
export const PIVOT_EMPTY_LAYOUT = `${PIVOT_NAMESPACE}empty.layout`;
export const PIVOT_EMPTY_FILTERS = `${PIVOT_NAMESPACE}empty.filters`;
export const PIVOT_GRAND_TOTAL = `${PIVOT_NAMESPACE}grandTotal`;
export const PIVOT_LABEL = `${PIVOT_NAMESPACE}labels.pivot`;
export const PIVOT_FIELDS_PANEL = `${PIVOT_NAMESPACE}labels.fieldsPanel`;
export const PIVOT_FIELDS = `${PIVOT_NAMESPACE}labels.fields`;
export const PIVOT_ZONE_FILTERS = `${PIVOT_NAMESPACE}zones.filters`;
export const PIVOT_ZONE_ROWS = `${PIVOT_NAMESPACE}zones.rows`;
export const PIVOT_ZONE_COLUMNS = `${PIVOT_NAMESPACE}zones.columns`;
export const PIVOT_ZONE_VALUES = `${PIVOT_NAMESPACE}zones.values`;
export const PIVOT_DROP_HINT = `${PIVOT_NAMESPACE}zones.dropHint`;
export const PIVOT_ADD_TO = `${PIVOT_NAMESPACE}items.addTo`;
export const PIVOT_MOVE = `${PIVOT_NAMESPACE}items.move`;
export const PIVOT_MOVE_UP = `${PIVOT_NAMESPACE}items.moveUp`;
export const PIVOT_MOVE_DOWN = `${PIVOT_NAMESPACE}items.moveDown`;
export const PIVOT_MOVE_TO_BEGINNING = `${PIVOT_NAMESPACE}items.moveToBeginning`;
export const PIVOT_MOVE_TO_END = `${PIVOT_NAMESPACE}items.moveToEnd`;
export const PIVOT_MOVE_TO = `${PIVOT_NAMESPACE}items.moveTo`;
export const PIVOT_ADD_FIELD_FILTERS = `${PIVOT_NAMESPACE}buttons.addField.filters`;
export const PIVOT_ADD_FIELD_ROWS = `${PIVOT_NAMESPACE}buttons.addField.rows`;
export const PIVOT_ADD_FIELD_COLUMNS = `${PIVOT_NAMESPACE}buttons.addField.columns`;
export const PIVOT_ADD_FIELD_VALUES = `${PIVOT_NAMESPACE}buttons.addField.values`;
export const PIVOT_RESET = `${PIVOT_NAMESPACE}buttons.reset`;
export const PIVOT_REMOVE = `${PIVOT_NAMESPACE}items.remove`;
export const PIVOT_REMOVE_PILL = `${PIVOT_NAMESPACE}buttons.removePill`;
export const PIVOT_FILTER_FIELD = `${PIVOT_NAMESPACE}items.filterField`;
export const PIVOT_FILTER_OF = `${PIVOT_NAMESPACE}filter.title`;
export const PIVOT_FILTERED = `${PIVOT_NAMESPACE}labels.filtered`;
export const PIVOT_CLEAR_ALL_FILTERS = `${PIVOT_NAMESPACE}items.clearAllFilters`;
export const PIVOT_SELECT_ALL = `${PIVOT_NAMESPACE}filter.selectAll`;
export const PIVOT_SEARCH = `${PIVOT_NAMESPACE}filter.search`;
export const PIVOT_SEARCH_IN = `${PIVOT_NAMESPACE}filter.searchIn`;
export const PIVOT_SEARCH_FIELDS = `${PIVOT_NAMESPACE}fieldList.search`;
export const PIVOT_SEARCH_FIELDS_PLACEHOLDER = `${PIVOT_NAMESPACE}fieldList.searchPlaceholder`;
export const PIVOT_NO_FIELDS_MATCH = `${PIVOT_NAMESPACE}fieldList.noMatch`;
export const PIVOT_KIND_DATE = `${PIVOT_NAMESPACE}fieldList.kindDate`;
export const PIVOT_OK = `${PIVOT_NAMESPACE}buttons.ok`;
export const PIVOT_CANCEL = `${PIVOT_NAMESPACE}buttons.cancel`;
export const PIVOT_CLOSE = `${PIVOT_NAMESPACE}buttons.close`;
export const PIVOT_MORE = `${PIVOT_NAMESPACE}items.more`;
export const PIVOT_MORE_OPTIONS = `${PIVOT_NAMESPACE}buttons.moreOptions`;
export const PIVOT_EXPAND_PANEL = `${PIVOT_NAMESPACE}buttons.expandPanel`;
export const PIVOT_COLLAPSE_PANEL = `${PIVOT_NAMESPACE}buttons.collapsePanel`;
export const PIVOT_SWAP_AXES = `${PIVOT_NAMESPACE}buttons.swapAxes`;
export const PIVOT_NOTHING_TO_SWAP = `${PIVOT_NAMESPACE}buttons.nothingToSwap`;
export const PIVOT_START_HEADING = `${PIVOT_NAMESPACE}start.heading`;
export const PIVOT_START_HELP = `${PIVOT_NAMESPACE}start.help`;
export const PIVOT_START_GUIDE_ME = `${PIVOT_NAMESPACE}start.guideMe`;
export const PIVOT_START_FROM_SCRATCH = `${PIVOT_NAMESPACE}start.fromScratch`;
export const PIVOT_AGGREGATION_SUM = `${PIVOT_NAMESPACE}aggregations.sum`;
export const PIVOT_AGGREGATION_COUNT = `${PIVOT_NAMESPACE}aggregations.count`;
export const PIVOT_AGGREGATION_DISTINCT_COUNT = `${PIVOT_NAMESPACE}aggregations.distinctCount`;
export const PIVOT_AGGREGATION_AVG = `${PIVOT_NAMESPACE}aggregations.avg`;
export const PIVOT_AGGREGATION_MEDIAN = `${PIVOT_NAMESPACE}aggregations.median`;
export const PIVOT_AGGREGATION_MIN = `${PIVOT_NAMESPACE}aggregations.min`;
export const PIVOT_AGGREGATION_MAX = `${PIVOT_NAMESPACE}aggregations.max`;
export const PIVOT_AGGREGATION_PRODUCT = `${PIVOT_NAMESPACE}aggregations.product`;
export const PIVOT_AGGREGATION_COUNT_NUMBERS = `${PIVOT_NAMESPACE}aggregations.countNumbers`;
export const PIVOT_AGGREGATION_STD_DEV = `${PIVOT_NAMESPACE}aggregations.stdDev`;
export const PIVOT_AGGREGATION_STD_DEV_P = `${PIVOT_NAMESPACE}aggregations.stdDevP`;
export const PIVOT_AGGREGATION_VAR = `${PIVOT_NAMESPACE}aggregations.var`;
export const PIVOT_AGGREGATION_VAR_P = `${PIVOT_NAMESPACE}aggregations.varP`;
export const PIVOT_AGGREGATION_DATE_MAX = `${PIVOT_NAMESPACE}aggregations.date.max`;
export const PIVOT_AGGREGATION_DATE_MIN = `${PIVOT_NAMESPACE}aggregations.date.min`;
export const PIVOT_AGGREGATION_DATE_DISTINCT_COUNT = `${PIVOT_NAMESPACE}aggregations.date.distinctCount`;
export const PIVOT_SHOW_VALUES_AS = `${PIVOT_NAMESPACE}showAs.title`;
export const PIVOT_SHOW_AS_NONE = `${PIVOT_NAMESPACE}showAs.none`;
export const PIVOT_SHOW_AS_PERCENT_OF_GRAND_TOTAL = `${PIVOT_NAMESPACE}showAs.percentOfGrandTotal`;
export const PIVOT_SHOW_AS_PERCENT_OF_COLUMN_TOTAL = `${PIVOT_NAMESPACE}showAs.percentOfColumnTotal`;
export const PIVOT_SHOW_AS_PERCENT_OF_ROW_TOTAL = `${PIVOT_NAMESPACE}showAs.percentOfRowTotal`;
export const PIVOT_SHOW_AS_PERCENT_OF_PARENT_ROW_TOTAL = `${PIVOT_NAMESPACE}showAs.percentOfParentRowTotal`;
export const PIVOT_SHOW_AS_PERCENT_OF_PARENT_COLUMN_TOTAL = `${PIVOT_NAMESPACE}showAs.percentOfParentColumnTotal`;
export const PIVOT_SHOW_AS_PERCENT_OF_PARENT_TOTAL = `${PIVOT_NAMESPACE}showAs.percentOfParentTotal`;
export const PIVOT_SHOW_AS_PERCENT_OF = `${PIVOT_NAMESPACE}showAs.percentOf`;
export const PIVOT_SHOW_AS_DIFFERENCE_FROM = `${PIVOT_NAMESPACE}showAs.differenceFrom`;
export const PIVOT_SHOW_AS_PERCENT_DIFFERENCE_FROM = `${PIVOT_NAMESPACE}showAs.percentDifferenceFrom`;
export const PIVOT_SHOW_AS_RUNNING_TOTAL_IN = `${PIVOT_NAMESPACE}showAs.runningTotalIn`;
export const PIVOT_SHOW_AS_PERCENT_RUNNING_TOTAL_IN = `${PIVOT_NAMESPACE}showAs.percentRunningTotalIn`;
export const PIVOT_SHOW_AS_RANK_ASCENDING = `${PIVOT_NAMESPACE}showAs.rankAscending`;
export const PIVOT_SHOW_AS_RANK_DESCENDING = `${PIVOT_NAMESPACE}showAs.rankDescending`;
export const PIVOT_SHOW_AS_PREVIOUS = `${PIVOT_NAMESPACE}showAs.previous`;
export const PIVOT_SHOW_AS_NEXT = `${PIVOT_NAMESPACE}showAs.next`;
export const PIVOT_SHOW_AS_NEEDS_BASE_FIELD = `${PIVOT_NAMESPACE}showAs.needsBaseField`;
export const PIVOT_SHOW_AS_MORE_VALUES = `${PIVOT_NAMESPACE}showAs.moreValues`;
export const PIVOT_GRAND_TOTAL_ROW = `${PIVOT_NAMESPACE}totals.grandTotalRow`;
export const PIVOT_GRAND_TOTAL_COLUMN = `${PIVOT_NAMESPACE}totals.grandTotalColumn`;
export const PIVOT_SUBTOTALS = `${PIVOT_NAMESPACE}totals.subtotals`;
export const PIVOT_TOTALS_OFF = `${PIVOT_NAMESPACE}totals.off`;
export const PIVOT_TOTALS_TOP = `${PIVOT_NAMESPACE}totals.top`;
export const PIVOT_TOTALS_BOTTOM = `${PIVOT_NAMESPACE}totals.bottom`;
export const PIVOT_TOTALS_LEFT = `${PIVOT_NAMESPACE}totals.left`;
export const PIVOT_TOTALS_RIGHT = `${PIVOT_NAMESPACE}totals.right`;
export const PIVOT_TOTALS_TOP_OF_GROUP = `${PIVOT_NAMESPACE}totals.topOfGroup`;
export const PIVOT_TOTALS_BOTTOM_OF_GROUP = `${PIVOT_NAMESPACE}totals.bottomOfGroup`;
export const PIVOT_TOTALS_INCLUDE_FILTERED = `${PIVOT_NAMESPACE}totals.includeFiltered`;
export const PIVOT_SUBTOTALS_AUTOMATIC = `${PIVOT_NAMESPACE}totals.automatic`;
export const PIVOT_SUBTOTALS_NONE = `${PIVOT_NAMESPACE}totals.none`;
export const PIVOT_SUBTOTALS_ONLY_OUTER_FIELDS = `${PIVOT_NAMESPACE}totals.onlyOuterFields`;
export const PIVOT_GROUP_BY = `${PIVOT_NAMESPACE}dateGroups.groupBy`;
export const PIVOT_DATE_UNIT_YEARS = `${PIVOT_NAMESPACE}dateGroups.years`;
export const PIVOT_DATE_UNIT_QUARTERS = `${PIVOT_NAMESPACE}dateGroups.quarters`;
export const PIVOT_DATE_UNIT_MONTHS = `${PIVOT_NAMESPACE}dateGroups.months`;
export const PIVOT_DATE_UNIT_DAYS = `${PIVOT_NAMESPACE}dateGroups.days`;
export const PIVOT_UNGROUP = `${PIVOT_NAMESPACE}dateGroups.ungroup`;
export const PIVOT_ANNOUNCE_FIELD_ADDED = `${PIVOT_NAMESPACE}announcement.fieldAdded`;
export const PIVOT_ANNOUNCE_FIELD_REMOVED = `${PIVOT_NAMESPACE}announcement.fieldRemoved`;
export const PIVOT_ANNOUNCE_FIELD_REMOVED_ALL = `${PIVOT_NAMESPACE}announcement.fieldRemovedAll`;
export const PIVOT_ANNOUNCE_FIELD_MOVED = `${PIVOT_NAMESPACE}announcement.fieldMoved`;
export const PIVOT_ANNOUNCE_AXES_SWAPPED = `${PIVOT_NAMESPACE}announcement.axesSwapped`;
export const PIVOT_ANNOUNCE_LAYOUT_RESET = `${PIVOT_NAMESPACE}announcement.layoutReset`;
export const PIVOT_ANNOUNCE_FILTER_CLEARED = `${PIVOT_NAMESPACE}announcement.filterCleared`;
export const PIVOT_ANNOUNCE_FILTERS_CLEARED = `${PIVOT_NAMESPACE}announcement.filtersCleared`;
export const PIVOT_CREATE_PIVOT_TABLE = `${PIVOT_NAMESPACE}items.createPivotTable`;
export const PIVOT_SAVE = `${PIVOT_NAMESPACE}buttons.save`;
export const PIVOT_ADD_ROW = `${PIVOT_NAMESPACE}buttons.addRow`;
export const PIVOT_SOURCE_ROWS = `${PIVOT_NAMESPACE}drillThrough.sourceRows`;
export const PIVOT_ANNOUNCE_SOURCE_SAVED = `${PIVOT_NAMESPACE}announcement.sourceSaved`;
export const PIVOT_CREATE_IN_THIS_SHEET = `${PIVOT_NAMESPACE}items.createInThisSheet`;
export const PIVOT_CREATE_IN_NEW_SHEET = `${PIVOT_NAMESPACE}items.createInNewSheet`;
export const PIVOT_SHEET_NAME = `${PIVOT_NAMESPACE}sheetName`;
export const PIVOT_EMPTY_SOURCE_REMOVED = `${PIVOT_NAMESPACE}empty.sourceRemoved`;
export const PIVOT_ANNOUNCE_CREATED_IN_SHEET = `${PIVOT_NAMESPACE}announcement.createdInSheet`;
export const PIVOT_ANNOUNCE_VIEW_SHOWN = `${PIVOT_NAMESPACE}announcement.viewShown`;
export const PIVOT_ANNOUNCE_SOURCE_SHOWN = `${PIVOT_NAMESPACE}announcement.sourceShown`;
export const PIVOT_WIZARD_WELCOME_INTRO = `${PIVOT_NAMESPACE}wizard.welcomeIntro`;
export const PIVOT_WIZARD_WELCOME_STEPS = `${PIVOT_NAMESPACE}wizard.welcomeSteps`;
export const PIVOT_WIZARD_START = `${PIVOT_NAMESPACE}wizard.start`;
export const PIVOT_WIZARD_NEXT = `${PIVOT_NAMESPACE}wizard.next`;
export const PIVOT_WIZARD_BACK = `${PIVOT_NAMESPACE}wizard.back`;
export const PIVOT_WIZARD_FINISH = `${PIVOT_NAMESPACE}wizard.finish`;
export const PIVOT_WIZARD_SUGGESTED = `${PIVOT_NAMESPACE}wizard.suggested`;
export const PIVOT_WIZARD_MORE_FIELDS = `${PIVOT_NAMESPACE}wizard.moreFields`;
export const PIVOT_WIZARD_MORE_FIELDS_OF = `${PIVOT_NAMESPACE}wizard.moreFieldsOf`;
export const PIVOT_WIZARD_SPLIT_FURTHER = `${PIVOT_NAMESPACE}wizard.splitFurther`;
export const PIVOT_WIZARD_ADD_NUMBER = `${PIVOT_NAMESPACE}wizard.addNumber`;
export const PIVOT_WIZARD_ANOTHER_NUMBER = `${PIVOT_NAMESPACE}wizard.anotherNumber`;
export const PIVOT_WIZARD_ADD_FILTER = `${PIVOT_NAMESPACE}wizard.addFilter`;
export const PIVOT_WIZARD_HOW = `${PIVOT_NAMESPACE}wizard.how`;
export const PIVOT_WIZARD_SHOW_IT = `${PIVOT_NAMESPACE}wizard.showIt`;
export const PIVOT_WIZARD_ORDERS = `${PIVOT_NAMESPACE}wizard.orders`;
export const PIVOT_WIZARD_ORDERS_HINT = `${PIVOT_NAMESPACE}wizard.ordersHint`;
export const PIVOT_WIZARD_SEARCH_VALUES = `${PIVOT_NAMESPACE}wizard.searchValues`;
export const PIVOT_WIZARD_SEARCH_VALUES_IN = `${PIVOT_NAMESPACE}wizard.searchValuesIn`;
export const PIVOT_WIZARD_SKETCH = `${PIVOT_NAMESPACE}wizard.sketch`;
export const PIVOT_WIZARD_PREVIEW = `${PIVOT_NAMESPACE}wizard.preview`;
export const PIVOT_WIZARD_SKETCH_HINT = `${PIVOT_NAMESPACE}wizard.sketchHint`;
export const PIVOT_WIZARD_SWAP_SIDES = `${PIVOT_NAMESPACE}wizard.swapSides`;
export const PIVOT_WIZARD_PREVIEW_HINT = `${PIVOT_NAMESPACE}wizard.previewHint`;
export const PIVOT_WIZARD_NEED_NUMBER = `${PIVOT_NAMESPACE}wizard.needNumber`;
export const PIVOT_WIZARD_PREVIEW_NEEDS_NUMBER = `${PIVOT_NAMESPACE}wizard.previewNeedsNumber`;
export const PIVOT_WIZARD_TOTAL = `${PIVOT_NAMESPACE}wizard.total`;
export const PIVOT_WIZARD_DONE = `${PIVOT_NAMESPACE}wizard.done`;
export const PIVOT_WIZARD_THEN_BY = `${PIVOT_NAMESPACE}wizard.thenBy`;
export const PIVOT_WIZARD_THEN_BY_FIELD = `${PIVOT_NAMESPACE}wizard.thenByField`;
export const PIVOT_WIZARD_SHOW_DATES_BY = `${PIVOT_NAMESPACE}wizard.showDatesBy`;
export const PIVOT_WIZARD_DATE_UNIT_YEAR = `${PIVOT_NAMESPACE}wizard.dateUnits.year`;
export const PIVOT_WIZARD_DATE_UNIT_QUARTER = `${PIVOT_NAMESPACE}wizard.dateUnits.quarter`;
export const PIVOT_WIZARD_DATE_UNIT_MONTH = `${PIVOT_NAMESPACE}wizard.dateUnits.month`;
export const PIVOT_WIZARD_DATE_UNIT_DAY = `${PIVOT_NAMESPACE}wizard.dateUnits.day`;
export const PIVOT_WIZARD_NARROW_DOWN = `${PIVOT_NAMESPACE}wizard.narrowDown`;
export const PIVOT_WIZARD_NARROW_DOWN_TERM = `${PIVOT_NAMESPACE}wizard.narrowDownTerm`;
export const PIVOT_WIZARD_NARROW_DOWN_INTRO = `${PIVOT_NAMESPACE}wizard.narrowDownIntro`;
export const PIVOT_WIZARD_CONDITION = `${PIVOT_NAMESPACE}wizard.condition`;
export const PIVOT_WIZARD_TOTALS = `${PIVOT_NAMESPACE}wizard.totals`;
export const PIVOT_WIZARD_TOTAL_ROW = `${PIVOT_NAMESPACE}wizard.totalRow`;
export const PIVOT_WIZARD_TOTAL_COLUMN = `${PIVOT_NAMESPACE}wizard.totalColumn`;
export const PIVOT_WIZARD_TOTAL_GROUPS = `${PIVOT_NAMESPACE}wizard.totalGroups`;
export const PIVOT_WIZARD_STEP_ROWS = `${PIVOT_NAMESPACE}wizard.steps.rows`;
export const PIVOT_WIZARD_STEP_ROWS_QUESTION = `${PIVOT_NAMESPACE}wizard.steps.rowsQuestion`;
export const PIVOT_WIZARD_STEP_COLUMNS = `${PIVOT_NAMESPACE}wizard.steps.columns`;
export const PIVOT_WIZARD_STEP_COLUMNS_QUESTION = `${PIVOT_NAMESPACE}wizard.steps.columnsQuestion`;
export const PIVOT_WIZARD_STEP_VALUES = `${PIVOT_NAMESPACE}wizard.steps.values`;
export const PIVOT_WIZARD_STEP_VALUES_QUESTION = `${PIVOT_NAMESPACE}wizard.steps.valuesQuestion`;
export const PIVOT_WIZARD_STEP_CUSTOMIZE = `${PIVOT_NAMESPACE}wizard.steps.customize`;
export const PIVOT_WIZARD_STEP_PROGRESS = `${PIVOT_NAMESPACE}wizard.steps.progress`;
export const PIVOT_WIZARD_STEP_OPTIONAL = `${PIVOT_NAMESPACE}wizard.steps.optional`;
export const PIVOT_WIZARD_STEP_DONE = `${PIVOT_NAMESPACE}wizard.steps.done`;
export const PIVOT_WIZARD_HOW_AVERAGE = `${PIVOT_NAMESPACE}wizard.how.average`;
export const PIVOT_WIZARD_HOW_COUNT = `${PIVOT_NAMESPACE}wizard.how.count`;
export const PIVOT_WIZARD_HOW_UNIQUE_COUNT = `${PIVOT_NAMESPACE}wizard.how.uniqueCount`;
export const PIVOT_WIZARD_HOW_MIDDLE_VALUE = `${PIVOT_NAMESPACE}wizard.how.middleValue`;
export const PIVOT_WIZARD_HOW_SMALLEST = `${PIVOT_NAMESPACE}wizard.how.smallest`;
export const PIVOT_WIZARD_HOW_LARGEST = `${PIVOT_NAMESPACE}wizard.how.largest`;
export const PIVOT_WIZARD_HOW_LATEST = `${PIVOT_NAMESPACE}wizard.how.latest`;
export const PIVOT_WIZARD_HOW_EARLIEST = `${PIVOT_NAMESPACE}wizard.how.earliest`;
export const PIVOT_WIZARD_HOW_NUMBER_OF_DAYS = `${PIVOT_NAMESPACE}wizard.how.numberOfDays`;
export const PIVOT_WIZARD_SHOW_NUMBER = `${PIVOT_NAMESPACE}wizard.show.number`;
export const PIVOT_WIZARD_SHOW_SHARE_OF_TOTAL = `${PIVOT_NAMESPACE}wizard.show.shareOfTotal`;
export const PIVOT_WIZARD_SHOW_SHARE_OF_COLUMN = `${PIVOT_NAMESPACE}wizard.show.shareOfColumn`;
export const PIVOT_WIZARD_SHOW_SHARE_OF_ROW = `${PIVOT_NAMESPACE}wizard.show.shareOfRow`;
export const PIVOT_WIZARD_SHARE_OF_TOTAL = `${PIVOT_NAMESPACE}wizard.share.total`;
export const PIVOT_WIZARD_SHARE_OF_COLUMN = `${PIVOT_NAMESPACE}wizard.share.column`;
export const PIVOT_WIZARD_SHARE_OF_ROW = `${PIVOT_NAMESPACE}wizard.share.row`;
export const PIVOT_WIZARD_VALUE_OF = `${PIVOT_NAMESPACE}wizard.value.of`;
export const PIVOT_WIZARD_VALUE_DIRECT = `${PIVOT_NAMESPACE}wizard.value.direct`;
export const PIVOT_WIZARD_VALUE_SHOWN_AS = `${PIVOT_NAMESPACE}wizard.value.shownAs`;

export const ROW_SELECTION_NAMESPACE = 'RowSelection:';
export const ROW_SELECTION_SELECT_ROW = `${ROW_SELECTION_NAMESPACE}selectRow`;
export const ROW_SELECTION_SELECT_ALL = `${ROW_SELECTION_NAMESPACE}selectAll`;
export const ROW_SELECTION_ANNOUNCE_ROW_SELECTED = `${ROW_SELECTION_NAMESPACE}announce.rowSelected`;
export const ROW_SELECTION_ANNOUNCE_ROW_DESELECTED = `${ROW_SELECTION_NAMESPACE}announce.rowDeselected`;
export const ROW_SELECTION_ANNOUNCE_COUNT = `${ROW_SELECTION_NAMESPACE}announce.count`;
export const ROW_SELECTION_MENU_REMOVE = `${ROW_SELECTION_NAMESPACE}menu.removeSelectedRows`;
export const ROW_SELECTION_MENU_CLEAR = `${ROW_SELECTION_NAMESPACE}menu.clearSelection`;

export const FREEZE_BAR_NAMESPACE = 'FreezeBar:';
export const FREEZE_BAR_ROWS_TOP = `${FREEZE_BAR_NAMESPACE}rows.top`;
export const FREEZE_BAR_ROWS_BOTTOM = `${FREEZE_BAR_NAMESPACE}rows.bottom`;
export const FREEZE_BAR_COLUMNS_START = `${FREEZE_BAR_NAMESPACE}columns.start`;
export const FREEZE_BAR_COLUMNS_END = `${FREEZE_BAR_NAMESPACE}columns.end`;

export const ARMED_PICK_NAMESPACE = 'ArmedPick:';
export const ARMED_PICK_STARTED = `${ARMED_PICK_NAMESPACE}started`;
export const ARMED_PICK_CANCELED = `${ARMED_PICK_NAMESPACE}canceled`;

export const MANUAL_RESIZE_NAMESPACE = 'ManualResize:';
export const MANUAL_RESIZE_COLUMN_STARTED = `${MANUAL_RESIZE_NAMESPACE}columnStarted`;
export const MANUAL_RESIZE_ROW_STARTED = `${MANUAL_RESIZE_NAMESPACE}rowStarted`;
export const MANUAL_RESIZE_COMMENT_STARTED = `${MANUAL_RESIZE_NAMESPACE}commentStarted`;
export const MANUAL_RESIZE_WIDTH = `${MANUAL_RESIZE_NAMESPACE}width`;
export const MANUAL_RESIZE_HEIGHT = `${MANUAL_RESIZE_NAMESPACE}height`;

export const CELL_DESCRIPTION_NAMESPACE = 'CellDescription:';
export const CELL_DESCRIPTION_READ_ONLY = `${CELL_DESCRIPTION_NAMESPACE}readOnly`;
export const CELL_DESCRIPTION_LINK = `${CELL_DESCRIPTION_NAMESPACE}link`;
export const CELL_DESCRIPTION_MERGED = `${CELL_DESCRIPTION_NAMESPACE}merged`;

export const FORMULAS_NAMESPACE = 'Formulas:';
export const FORMULAS_CELL_DESCRIPTION = `${FORMULAS_NAMESPACE}cellDescription`;

export const NESTED_ROWS_NAMESPACE = 'NestedRows:';
export const NESTED_ROWS_ANNOUNCEMENT_EXPANDED = `${NESTED_ROWS_NAMESPACE}announcement.expanded`;
export const NESTED_ROWS_ANNOUNCEMENT_COLLAPSED = `${NESTED_ROWS_NAMESPACE}announcement.collapsed`;
export const NESTED_ROWS_ANNOUNCEMENT_LEVEL = `${NESTED_ROWS_NAMESPACE}announcement.level`;
export const NESTED_ROWS_ANNOUNCEMENT_LEVEL_EXPANDED = `${NESTED_ROWS_NAMESPACE}announcement.level.expanded`;
export const NESTED_ROWS_ANNOUNCEMENT_LEVEL_COLLAPSED = `${NESTED_ROWS_NAMESPACE}announcement.level.collapsed`;

export const COLLAPSIBLE_COLUMNS_NAMESPACE = 'CollapsibleColumns:';
export const COLLAPSIBLE_COLUMNS_ANNOUNCEMENT_EXPANDED = `${COLLAPSIBLE_COLUMNS_NAMESPACE}announcement.expanded`;
export const COLLAPSIBLE_COLUMNS_ANNOUNCEMENT_COLLAPSED = `${COLLAPSIBLE_COLUMNS_NAMESPACE}announcement.collapsed`;

export const COLUMN_SORTING_NAMESPACE = 'ColumnSorting:';
export const COLUMN_SORTING_ANNOUNCEMENT_ASCENDING = `${COLUMN_SORTING_NAMESPACE}announcement.ascending`;
export const COLUMN_SORTING_ANNOUNCEMENT_DESCENDING = `${COLUMN_SORTING_NAMESPACE}announcement.descending`;
export const COLUMN_SORTING_ANNOUNCEMENT_REMOVED = `${COLUMN_SORTING_NAMESPACE}announcement.removed`;
export const COLUMN_SORTING_ANNOUNCEMENT_ASCENDING_PRIORITY =
  `${COLUMN_SORTING_NAMESPACE}announcement.ascending.priority`;
export const COLUMN_SORTING_ANNOUNCEMENT_DESCENDING_PRIORITY =
  `${COLUMN_SORTING_NAMESPACE}announcement.descending.priority`;

export const SELECTION_NAMESPACE = 'Selection:';
export const SELECTION_ANNOUNCEMENT_RANGE = `${SELECTION_NAMESPACE}announcement.range`;
export const SELECTION_ANNOUNCEMENT_ALL = `${SELECTION_NAMESPACE}announcement.all`;
export const SELECTION_ANNOUNCEMENT_COLUMN = `${SELECTION_NAMESPACE}announcement.column`;
export const SELECTION_ANNOUNCEMENT_COLUMNS = `${SELECTION_NAMESPACE}announcement.columns`;
export const SELECTION_ANNOUNCEMENT_ROW = `${SELECTION_NAMESPACE}announcement.row`;
export const SELECTION_ANNOUNCEMENT_ROWS = `${SELECTION_NAMESPACE}announcement.rows`;
export const SELECTION_ANNOUNCEMENT_ADDED = `${SELECTION_NAMESPACE}announcement.added`;
export const SELECTION_ANNOUNCEMENT_ADDED_CELL = `${SELECTION_NAMESPACE}announcement.added.cell`;
export const SELECTION_ANNOUNCEMENT_ADDED_RANGE = `${SELECTION_NAMESPACE}announcement.added.range`;
export const SELECTION_ANNOUNCEMENT_ADDED_ALL = `${SELECTION_NAMESPACE}announcement.added.all`;
export const SELECTION_ANNOUNCEMENT_ADDED_COLUMN = `${SELECTION_NAMESPACE}announcement.added.column`;
export const SELECTION_ANNOUNCEMENT_ADDED_COLUMNS = `${SELECTION_NAMESPACE}announcement.added.columns`;
export const SELECTION_ANNOUNCEMENT_ADDED_ROW = `${SELECTION_NAMESPACE}announcement.added.row`;
export const SELECTION_ANNOUNCEMENT_ADDED_ROWS = `${SELECTION_NAMESPACE}announcement.added.rows`;

export const FORMULA_BUILDER_NAMESPACE = 'FormulaBuilder:';
export const FORMULA_BUILDER_EDITOR = `${FORMULA_BUILDER_NAMESPACE}labels.formulaEditor`;
export const FORMULA_BUILDER_INPUT = `${FORMULA_BUILDER_NAMESPACE}labels.formulaInput`;
export const FORMULA_BUILDER_CELL_ADDRESS = `${FORMULA_BUILDER_NAMESPACE}labels.cellAddress`;
export const FORMULA_BUILDER_SUGGESTIONS = `${FORMULA_BUILDER_NAMESPACE}labels.formulaSuggestions`;
export const FORMULA_BUILDER_ACCEPT_HINT = `${FORMULA_BUILDER_NAMESPACE}hints.acceptSuggestion`;
export const FORMULA_BUILDER_NAVIGATE_HINT = `${FORMULA_BUILDER_NAMESPACE}hints.navigateSuggestions`;
export const FORMULA_BUILDER_FUNCTION_HELP = `${FORMULA_BUILDER_NAMESPACE}labels.functionHelp`;
export const FORMULA_BUILDER_FUNCTION_HELP_FOR = `${FORMULA_BUILDER_NAMESPACE}labels.functionHelpFor`;
export const FORMULA_BUILDER_FUNCTION_EXAMPLE = `${FORMULA_BUILDER_NAMESPACE}labels.functionExample`;
export const FORMULA_BUILDER_FUNCTION_DESCRIPTION = `${FORMULA_BUILDER_NAMESPACE}labels.functionDescription`;
export const FORMULA_BUILDER_OPTIONAL_ARGUMENT = `${FORMULA_BUILDER_NAMESPACE}labels.optionalArgument`;
export const FORMULA_BUILDER_REPEATABLE_ARGUMENT = `${FORMULA_BUILDER_NAMESPACE}labels.repeatableArgument`;
export const FORMULA_BUILDER_LEARN_MORE = `${FORMULA_BUILDER_NAMESPACE}labels.learnMore`;
export const FORMULA_BUILDER_CLOSE = `${FORMULA_BUILDER_NAMESPACE}labels.close`;
export const FORMULA_BUILDER_INVALID_ADDRESS = `${FORMULA_BUILDER_NAMESPACE}announce.invalidCellAddress`;
export const FORMULA_BUILDER_CELL_UNAVAILABLE = `${FORMULA_BUILDER_NAMESPACE}announce.cellUnavailable`;
export const FORMULA_BUILDER_CELL_ERROR = `${FORMULA_BUILDER_NAMESPACE}announce.cellError`;
export const FORMULA_BUILDER_DEPENDENT_ERROR = `${FORMULA_BUILDER_NAMESPACE}announce.dependentCellError`;
export const FORMULA_BUILDER_DEPENDENT_ERRORS = `${FORMULA_BUILDER_NAMESPACE}announce.dependentCellErrors`;
export const FORMULA_BUILDER_RANGE_PICK_STARTED = `${FORMULA_BUILDER_NAMESPACE}announce.rangePickStarted`;

export const EDITOR_NAMESPACE = 'Editor:';
export const EDITOR_INPUT_LABEL = `${EDITOR_NAMESPACE}labels.cellInput`;
export const EDITOR_INPUT_LABEL_ROW_HEADER = `${EDITOR_NAMESPACE}labels.cellInputWithRowHeader`;
export const EDITOR_CHOICE_AVAILABLE = `${EDITOR_NAMESPACE}announcement.choiceAvailable`;
export const EDITOR_CHOICES_AVAILABLE = `${EDITOR_NAMESPACE}announcement.choicesAvailable`;
export const EDITOR_VALUE_REJECTED = `${EDITOR_NAMESPACE}announcement.valueRejected`;
export const EDITOR_INCOMPLETE_DATE_DISCARDED = `${EDITOR_NAMESPACE}announcement.incompleteDateDiscarded`;
export const EDITOR_MULTISELECT_LIST_LABEL = `${EDITOR_NAMESPACE}labels.multiSelectList`;
export const EDITOR_MULTISELECT_SEARCH_LABEL = `${EDITOR_NAMESPACE}labels.multiSelectSearch`;
export const EDITOR_MULTISELECT_SEARCH_PLACEHOLDER = `${EDITOR_NAMESPACE}placeholders.multiSelectSearch`;
export const EDITOR_MULTISELECT_NO_RESULTS = `${EDITOR_NAMESPACE}labels.multiSelectNoResults`;
export const EDITOR_MULTISELECT_LIMIT_REACHED = `${EDITOR_NAMESPACE}announcement.multiSelectLimitReached`;

export const COMMENTS_NAMESPACE = 'Comments:';
export const COMMENTS_EDITOR_LABEL = `${COMMENTS_NAMESPACE}labels.editor`;
export const COMMENTS_EDITOR_LABEL_ROW_HEADER = `${COMMENTS_NAMESPACE}labels.editorWithRowHeader`;

export const EDITABLE_HEADERS_NAMESPACE = 'EditableHeaders:';
export const EDITABLE_HEADERS_INPUT_LABEL = `${EDITABLE_HEADERS_NAMESPACE}inputLabel`;
export const EDITABLE_HEADERS_RENAMED = `${EDITABLE_HEADERS_NAMESPACE}announcement.renamed`;
