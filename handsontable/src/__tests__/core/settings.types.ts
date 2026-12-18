import type Handsontable from 'handsontable';
import HyperFormula from 'hyperformula';
import type {
  CellProperties, CellCoords, RangeType, RemoveIndexSignature, OmitHooks, Events, HotInstance, CellChange, ChangeSource,
  AppliedCellChange,
} from 'handsontable';
import type { PendingChangeSet, PendingChangesSummary } from 'handsontable/plugins/pendingChanges';

// Helpers to verify multiple different settings and prevent TS control-flow from eliminating unreachable values
declare function oneOf<T extends Array<string | number | boolean | undefined | null | object>>(...args: T): T[number];
declare const true_or_false: true | false;

// Enums prevent type widening of literals -- for use with objects inside oneOf(), not required by users
// This can be replaced once `as const` context is shipped: https://github.com/Microsoft/TypeScript/pull/29510
enum DisableVisualSelection { current = 'current', area = 'area', header = 'header' }

// An interface, not a type alias: interfaces have no implicit index signature, so this is the shape
// a `sourceLabel` parameter typed as `Record<string, unknown>` would wrongly reject.
interface SourceLabelAirport { name: string; city: string; }

const numericIntlFormatOptions: Intl.NumberFormatOptions = {
  style: 'currency',
  currency: 'USD',
  useGrouping: false,
  maximumFractionDigits: 20,
  minimumFractionDigits: 2,
  maximumSignificantDigits: 20,
  minimumSignificantDigits: 2,
  localeMatcher: 'best fit',
};

// Use `Required<GridSettings>` to ensure every defined setting is covered here.
const allSettings: Required<Handsontable.GridSettings> = {
  activeHeaderClassName: 'foo',
  allowEmpty: true,
  allowHtml: true,
  allowInsertColumn: true,
  allowInsertRow: true,
  allowInvalid: true,
  allowRemoveColumn: true,
  allowRemoveRow: true,
  ariaDescribedby: 'grid-description',
  ariaLabel: 'Quarterly sales',
  ariaLabelledby: 'grid-heading',
  ariaTags: true,
  asyncValues: oneOf(
    true,
    { flush: 'frame' as const, concurrency: 4, copyPendingAs: 'empty' as const, saveToDataProvider: true },
    { flush: 50 },
  ),
  autoColumnSize: true,
  autoLink: oneOf(true, {
    target: '_self' as const,
    schemes: ['http', 'https'] as Array<'http' | 'https' | 'mailto' | 'tel'>,
    inline: false,
    strict: false,
    className: 'company-link',
  }),
  autoRowSize: true,
  autoRowHeaderSize: oneOf(true, { samplingRatio: 3, allowSampleDuplicates: true, syncLimit: 500 },
    { syncLimit: '40%' }),
  autoWrapCol: true,
  autoWrapRow: true,
  bindRowsWithHeaders: true,
  cell: [
    {
      row: 0,
      col: 0,
      readOnly: true
    }
  ],
  cells(row, column, prop) {
    const cellProperties: Handsontable.CellMeta = {};
    const visualRowIndex = this.instance.toVisualRow(row);
    const visualColIndex = this.instance.toVisualColumn(column);

    if (visualRowIndex === 0 && visualColIndex === 0) {
      cellProperties.readOnly = true;
    }

    return cellProperties;
  },
  checkedTemplate: oneOf(true, 123, 'foo'),
  className: oneOf('foo', ['foo']),
  colHeaders: oneOf(true, ['first-class-name', 'second-class-name']),
  collapsibleColumns: true,
  colorScheme: oneOf('light', 'dark', 'auto'),
  density: oneOf('default', 'compact', 'comfortable'),
  columnHeaderHeight: oneOf(35, [35, 55], '35', '35px', ['35px', 55]),
  columns: [
    {
      type: 'numeric',
      numericFormat: { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 },
      emptyValue: null,
    },
    { type: 'text', readOnly: true }
  ],
  columnSorting: true,
  columnSummary: [],
  colWidths: oneOf(
    100, '100px', [100, '100px'], ((index: number) => oneOf('100px', 100)),
    null, [120, null, undefined], ((index: number) => oneOf(100, null, undefined)),
  ),
  commentedCellClassName: 'foo',
  comments: true,
  contextMenu: true,
  copyable: true,
  copyPaste: true,
  currentColClassName: 'foo',
  currentHeaderClassName: 'foo',
  currentRowClassName: 'foo',
  customBorders: true,
  customBordersProgressive: oneOf(true, { chunkSize: 5000 }),
  applyCellsToDataReads: oneOf(true, false),
  data: oneOf([{}, {}, {}], [[], [], []]),
  dataDotNotation: oneOf(true),
  rowId: oneOf('id', 'meta.id', (row: Handsontable.RowObject | unknown[]) => row, true, false),
  dataProvider: {
    rowId: 'id',
    fetchRows: async() => ({ rows: [], totalRows: 0 }),
    onRowsCreate: async() => [],
    onRowsUpdate: async() => {},
    onRowsRemove: async() => {},
  },
  dataSchema: oneOf({}, [[]], (index: number) => oneOf([index], { index })),
  dateFormat: oneOf({ year: 'numeric', month: '2-digit', day: '2-digit' } as Intl.DateTimeFormatOptions),
  dateTimeFormat: oneOf(
    { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' } as
      Intl.DateTimeFormatOptions
  ),
  defaultDate: 'foo',
  dependsOn: ['quantity', 0],
  timeFormat: oneOf({ hour: 'numeric', minute: '2-digit' } as Intl.DateTimeFormatOptions),
  tabNavigation: oneOf(false),
  disableVisualSelection: oneOf(
    true,
    'current',
    'area',
    'header',
    [DisableVisualSelection.current, DisableVisualSelection.area, DisableVisualSelection.header]
  ),
  dragToScroll: false,
  dropdownMenu: true,
  editor: oneOf(true, 'autocomplete', 'checkbox', 'date', 'dropdown', 'handsontable', 'mobile',
    'password', 'select', 'text', 'time', 'custom.editor'),
  emptyValue: oneOf('' as const, null),
  enterBeginsEditing: true,
  enterCommits: true,
  enterMoves: oneOf({ col: 1, row: 1 }, (event: KeyboardEvent) => ({ row: 1, col: 1 })),
  exportFile: { engines: { xlsx: {} } },
  importFile: { engines: { xlsx: {} } },
  fillHandle: true,
  filter: true,
  filterSelectedItems: true,
  filteringCaseSensitive: true,
  filters: false,
  filterValueComparator: (a: unknown, b: unknown) => String(a).localeCompare(String(b)),
  fixedColumnsEnd: 123,
  fixedColumnsLeft: 123,
  fixedColumnsStart: 123,
  fixedRowsBottom: 123,
  fixedRowsTop: 123,
  formulaBuilder: oneOf(false, {
    builder: class {},
    showFormulaBar: true,
  }),
  formulas: {
    engine: HyperFormula,
  },
  fragmentSelection: oneOf(true, 'cell'),
  headerClassName: 'htCenter test',
  getValue: oneOf('name', function(this: Handsontable) {
    return this.getDataAtCell(0, 0);
  }),
  handsontable: {
    data: [[]],
    colHeaders: true,
    getValue: 'name',
  },
  hashLength: 8,
  hashRevealDelay: 1000,
  hashSymbol: '#',
  height: oneOf(500, 'auto', '250', '250px', '50%', '75vh', 'calc(100% - 40px)', () => 500, () => 'auto'),
  hiddenColumns: true,
  hiddenRows: true,
  initialState: {
    manualColumnMove: [1, 0],
    fragmentSelection: true,
    columns: [
      {
        type: 'numeric',
        applyCellsToDataReads: true,
      },
    ],
    cells: () => ({ readOnly: true }),
  },
  invalidCellClassName: 'foo',
  imeFastEdit: true,
  injectCoreCss: true,
  isEmptyCol: col => col === 0,
  isEmptyRow: row => row === 0,
  label: { property: 'name.last', position: 'after', value: oneOf('My label: ', () => 'My label') },
  language: 'foo',
  layout: {
    top: ['toolbar'],
    bottom: ['pagination', 'summary'],
    start: ['navigation', 'outline'],
    end: ['details'],
  },
  layoutDirection: oneOf('rtl', 'ltr', 'inherit'),
  licenseKey: '',
  limitFixedToViewport: true,
  locale: 'pl-PL',
  freezeBar: { rows: true, columns: false },
  editableHeaders: { columnHeaders: true, rowHeaders: false },
  manualColumnFreeze: true,
  manualColumnMove: true,
  manualColumnResize: true,
  manualRowMove: true,
  manualRowResize: true,
  maxCols: 123,
  maxLength: 123,
  maxRows: 123,
  maxSelections: 123,
  mergeCells: true,
  minCols: 123,
  minRowHeights: oneOf(100, '100px', [100, 120, 90], (index: number) => index * 10),
  minRows: 123,
  minSpareCols: 123,
  minSpareRows: 123,
  navigableHeaders: true,
  multiColumnSorting: true,
  nestedHeaders: [
    ['Region', { label: 'Q1 2025', colspan: 4 }],
    [
      'Region',
      { label: 'Jan', visibleWhen: 'expanded' },
      { label: 'Feb', visibleWhen: 'expanded' },
      { label: 'Total', visibleWhen: 'collapsed' },
      { label: 'Note', visibleWhen: 'always', headerClassName: 'htRight', rowspan: 1 },
    ],
  ],
  nestedRows: true,
  noWordWrapClassName: 'foo',
  numericFormat: numericIntlFormatOptions,
  preserveNumericLiteral: true,
  observeDOMVisibility: true,
  outsideClickDeselects: oneOf(true, (target: HTMLElement) => false),
  pendingChanges: oneOf(true, {
    autoStart: false, removed: 'hide' as const, blockCommitOnInvalid: false, showImpact: true,
  }),
  pagination: oneOf(true, {
    pageSize: 10,
    pageSizeList: [5, 10, 20, 50, 100],
    initialPage: 1,
    showPageSize: true,
    showCounter: true,
    showNavigation: true,
    uiContainer: document.body,
  }),
  parsePastedValue: true,
  placeholder: 'foo',
  placeholderCellClassName: 'foo',
  preserveTextValue: true,
  preventOverflow: oneOf(true, 'vertical', 'horizontal'),
  preventWheel: true,
  readOnly: true,
  readOnlyCellClassName: 'foo',
  readOnlyStyling: true,
  searchInput: true,
  renderAllColumns: true,
  renderAllRows: true,
  renderMode: 'onChange',
  renderer: oneOf(
    'autocomplete', 'checkbox', 'html', 'numeric', 'password', 'text', 'time', 'custom.renderer',
    (instance: Handsontable, TD: HTMLTableCellElement, row: number, col: number,
     prop: number | string, value: any, cellProperties: Handsontable.CellProperties) => TD
  ),
  rowHeaders: oneOf(true, ['1', '2', '3'], (index: number) => `Row ${index}`),
  rowHeaderWidth: oneOf(25, [25, 30, 55], '25', '25px', ['25px', 30]),
  rowHeights: oneOf(100, '100px', [100, 120, 90], (index: number) => index * 10),
  rowSelection: oneOf(true, {
    mode: oneOf('multiRow' as const, 'singleRow' as const),
    checkboxes: oneOf(true, (rowData: unknown, physicalRow: number) => physicalRow > 0),
    headerCheckbox: true,
    selectAll: oneOf('all' as const, 'filtered' as const, 'currentPage' as const),
    enableClickSelection: oneOf(true, 'enableSelection' as const, 'enableDeselection' as const),
    isRowSelectable: (rowData: unknown, physicalRow: number) => physicalRow !== 0,
    hideDisabledCheckboxes: false,
    checkboxLocation: oneOf('rowHeader' as const, 'firstColumn' as const, { column: 'selected' }, { column: 0 }),
    groupSelects: oneOf('descendants' as const, 'self' as const, 'topLevel' as const),
  }),
  // The option's own signature is unchanged; `SanitizerContext` is the opt-in annotation. Full
  // coverage, including the call-arity axis, lives in `sanitizer.types.ts`.
  sanitizer: oneOf(
    (content: string) => content,
    (content: string, source: string) => content,
    (content: string, source: Handsontable.SanitizerContext) => content,
    (content: string, source: 'innerHTML' | 'CopyPaste.paste') => content,
  ),
  search: true,
  // The `true` shorthand selects the built-in extraction. Full coverage, including the union's
  // effect on reading the option back out, lives in `textExtractor.types.ts`.
  textExtractor: oneOf(
    true,
    false,
    (content: string) => content,
    (content: string, source: string) => content,
    (content: string, source: Handsontable.TextExtractorContext) => content,
    (content: string, source: 'ExportFile.columnHeader') => content,
  ),
  selectionMode: oneOf('single', 'range', 'multiple'),
  selectionHandles: true,
  moveCells: true,
  sheetsBar: oneOf(true, {
    sheets: [{ name: 'Budget', data: [[1, 2]], settings: { readOnly: true }, tabMenu: false }],
    activeSheet: 0,
    controls: oneOf(true, false, { addSheet: false, allSheets: true }, { allSheets: false }, {}),
    tabMenu: true,
    paging: true,
    uiContainer: document.body,
    animation: oneOf(true, false, { switch: true, add: false }, { move: false }),
  }),
  selectOptions: oneOf(
    ['A', 'B', 'C'],
    { a: 'A', b: 'B', c: 'C' },
    (visualRow: number, visualColumn: number, prop: string | number) => ['A', 'B', 'C'],
    (visualRow: number, visualColumn: number, prop: string | number) => ({ a: 'A', b: 'B', c: 'C' }),
  ),
  skipColumnOnPaste: true,
  skipRowOnPaste: true,
  sortByRelevance: true,
  source: (oneOf(
    ['A', 'B', 'C', 'D'],
    (query: string, callback: (item: string[]) => void) => callback(['A', 'B', 'C', 'D'])
  ) as any),
  sourceDataValidator: oneOf((value: any, cellMeta: CellProperties) => true),
  sourceLabel: oneOf(
    'name',
    'address.city',
    (value: Record<string, unknown>) => `${value.name} (${value.currency})`,
    (value: Record<string, unknown>) => value.name,
    (airport: { name: string, city: string }) => `${airport.city} - ${airport.name}`,
    (airport: SourceLabelAirport) => airport.name,
  ),
  sourceDataWarningMessage: oneOf('The source data is invalid.'),
  sourceSortFunction: (entries: any[]) => entries,
  startCols: 123,
  startRows: 123,
  stretchH: 'none',
  strict: true,
  tableClassName: oneOf('foo', ['first-class-name', 'second-class-name']),
  tabMoves: oneOf({ col: 1, row: 1 }, (event: KeyboardEvent) => ({ row: 2, col: 2 })),
  textEllipsis: oneOf(true_or_false, 3),
  themeName: 'ht-theme-some-theme',
  theme: '',
  title: 'foo',
  trimDropdown: true,
  trimRows: true,
  trimWhitespace: true,
  type: oneOf('autocomplete', 'checkbox', 'date', 'dropdown', 'handsontable', 'numeric', 'password',
    'text', 'time', 'custom.cell.type'),
  uncheckedTemplate: oneOf(true, 'foo', 123),
  headerCheckbox: oneOf(true, { scope: oneOf('all' as const, 'filtered' as const, 'currentPage' as const) }),
  undo: true,
  dialog: oneOf(true, {
    template: {
      type: 'confirm' as const,
      title: 'Confirm',
      description: 'This is a confirm',
      buttons: [
        {
          text: 'OK',
          type: 'primary' as const,
          callback: (event: MouseEvent) => {},
        },
      ],
    },
    content: 'foo',
    closable: true,
    customClassName: 'foo',
    animation: true,
    background: 'solid' as const,
    contentBackground: true,
    a11y: {
      role: 'dialog' as const,
      ariaLabel: 'Dialog',
      ariaLabelledby: '',
      ariaDescribedby: '',
    }
  }),
  loading: oneOf(true, {
    icon: '<svg />',
    title: 'Loading...',
    description: 'Loading...',
  }),
  notification: oneOf(true, {
    stackLimit: 5,
    animation: false,
  }),
  emptyDataState: oneOf(true, {
    message: 'No data available',
  }, {
    message: {
      title: 'No data available',
      description: 'There\'s nothing to display yet.',
      buttons: [
        {
          text: 'Reset filters',
          type: 'secondary' as const,
          callback: () => {},
        },
      ],
    },
  }, {
    message: (source: string) => {
      switch (source) {
        case 'filters':
          return {
            title: 'No data available',
            description: 'There\'s nothing to display yet.',
            buttons: [
              {
                text: 'Reset filters',
                type: 'secondary' as const,
                callback: () => {},
              },
            ],
          };
        default:
          return {
            title: 'No data available',
            description: 'There\'s nothing to display yet.',
          };
      }
    },
  }),
  validationMessage: oneOf(
    'Enter a number',
    { title: 'Quantity', description: 'Enter a whole number' },
    { description: 'Enter a whole number' },
    (value: unknown, cellMeta: CellProperties) => `${String(value)} is not allowed in ${String(cellMeta.prop)}`,
    (value: unknown) => ({ title: 'Error', description: String(value) })
  ),
  validationMessages: oneOf(true, false),
  validator: oneOf(
    (value: any, callback: (valid: boolean) => void) => callback(true),
    (value: any, callback: (valid: boolean, message?: string) => void) => callback(false, 'Too long'),
    (value: any, callback: (valid: boolean, message?: { title?: string, description: string }) => void) =>
      callback(false, { title: 'Code', description: 'Use three letters' }),
    /^[0-9]$/,
    'autocomplete', 'date', 'numeric', 'time', 'custom.validator'
  ),
  valueFormatter: (value: any, cellMeta: CellProperties) => value,
  valueParser: (value: any, cellMeta: CellProperties) => value,
  valueGetter: (value: any, row: number, column: number, cellMeta: CellProperties) => value,
  valueSetter: (value: any, row: number, column: number, cellMeta: CellProperties) =>
    `${value} at row ${row}, column ${column}`,
  viewportColumnRenderingOffset: oneOf(100, 'auto'),
  viewportRowRenderingOffset: oneOf(100, 'auto'),
  viewportColumnRenderingThreshold: oneOf(100, 'auto'),
  viewportRowRenderingThreshold: oneOf(100, 'auto'),
  visibleRows: 123,
  width: oneOf(500, 'auto', '250', '250px', '50%', '75vw', 'calc(100% - 40px)', () => 500, () => 'auto'),
  wordWrap: true,

  // Hooks via settings object
  afterAddChild: (parent, element, index) => {},
  afterAsyncValueCancel: (physicalRow, prop, reason, rowId) => {
    const _physicalRow: number = physicalRow;
    const _prop: string | number = prop;
    const _reason: 'edit' | 'dependency' | 'restart' | 'rowRemoved' | 'columnsChanged' | 'dataReplaced' |
      'manual' | 'disabled' | 'vetoed' = reason;
    const _rowId: unknown = rowId;
  },
  afterAsyncValueReject: (physicalRow, prop, error, message, rowId) => {
    const _message: string = message;
  },
  afterAsyncValueResolve: (physicalRow, prop, value, rowId) => {},
  afterAsyncValuesIdle: () => {},
  afterAsyncValueStart: (physicalRow, prop, rowId) => {
    const _physicalRow: number = physicalRow;
  },
  afterAutofill: (start, end, data) => {},
  afterBeginEditing: (row, column) => {},
  afterCellMetaReset: () => {},
  afterChange: (changes, source) => {
    if (changes !== null) {
      changes.forEach(change => change[0]?.toFixed());
      // @ts-expect-error The row of an applied change is `null` for a record trimmed out of the visual space.
      changes.forEach(change => change[0].toFixed());
    }

    switch (source) {
      case 'auto':
      case 'edit':
      case 'loadData':
      case 'updateData':
      case 'populateFromArray':
      case 'spliceCol':
      case 'spliceRow':
      case 'timeValidate':
      case 'dateValidate':
      case 'validateCells':
      case 'Autofill.fill':
      case 'ContextMenu.clearColumn':
      case 'ContextMenu.columnLeft':
      case 'ContextMenu.columnRight':
      case 'ContextMenu.removeColumn':
      case 'ContextMenu.removeRow':
      case 'ContextMenu.rowAbove':
      case 'ContextMenu.rowBelow':
      case 'CopyPaste.paste':
      case 'UndoRedo.redo':
      case 'UndoRedo.undo':
      case 'ColumnSummary.set':
      case 'ColumnSummary.reset':
        break;
    }
  },
  afterChangesObserved: () => {},
  afterColumnCollapse: (currentCollapsedColumn, destinationCollapsedColumns, collapsePossible,
                        successfullyCollapsed) => {},
  afterColumnExpand: (currentCollapsedColumn, destinationCollapsedColumns, expandPossible,
                      successfullyExpanded) => {},
  afterColumnFreeze: (columnIndex, isFreezingPerformed) => {},
  afterColumnMove: (columns, target) => {},
  afterColumnResize: (newSize, column, isDoubleClick) => {},
  afterFreezeChange: (edge, newCount, oldCount, source) => {
    const pinnedEdge: 'top' | 'bottom' | 'start' | 'end' = edge;
    const pinnedSource: 'drag' | 'keyboard' | 'api' = source;
  },
  afterColumnSequenceChange: (source) => {},
  afterCustomBordersUpdate: () => {},
  afterColumnSequenceCacheUpdate: (indexesChangesState) => {
    const _source: 'init' | 'remove' | 'insert' | 'move' | 'update' | undefined =
      indexesChangesState.indexesChangeSource;
  },
  afterColumnSort: (currentSortConfig, destinationSortConfigs, sortPossible) => {
    const _sortPossible: boolean = sortPossible;
  },
  afterColumnUnfreeze: (columnIndex, isFreezingPerformed, finalIndex) => {
    const _finalIndex: number = finalIndex;
  },
  beforeCompositionStart: (event) => {
    const _event: CompositionEvent = event;
  },
  afterContextMenuDefaultOptions: (predefinedItems) => {},
  afterContextMenuHide: (context) => {},
  afterContextMenuShow: (context) => {},
  afterCopy: (data, coords) => {},
  afterCopyLimit: (selectedRows, selectedColumns, copyRowsLimit, copyColumnsLimit) => {},
  afterCreateCol: (index, amount, source) => {},
  afterCreateRow: (index, amount, source) => {},
  afterCut: (data, coords) => {},
  afterDeselect: () => {},
  afterDestroy: () => {},
  afterDetachChild: (parent, element, finalElementPosition, source) => {
    const _source: string | undefined = source;
  },
  afterDialogFocus: (focusSource) => {},
  afterDialogHide: () => {},
  afterDialogShow: () => {},
  afterDocumentKeyDown: (event) => {},
  afterDrawSelection: (currentRow, currentColumn, cornersOfSelection, layerLevel) => {
    const _currentRow: number = currentRow;
    const _currentColumn: number = currentColumn;
    const _cornersOfSelection: number[] = cornersOfSelection;
    const _layerLevel: number | undefined = layerLevel;
  },
  afterDropdownMenuDefaultOptions: (predefinedItems) => {},
  afterDropdownMenuHide: (instance) => {},
  afterDropdownMenuShow: (instance) => {},
  afterEmptyDataStateShow: () => {},
  afterEmptyDataStateHide: () => {},
  afterFilter: conditionsStack => conditionsStack[0].column,
  afterFormulasValuesUpdate: (changes) => {},
  afterGetCellMeta: (row, col, cellProperties) => {},
  afterGetColHeader: (col, TH, headerLevel) => {},
  afterGetColumnHeaderRenderers: (array) => {},
  afterGetRowHeader: (row, TH) => {},
  afterHeaderChange: (axis, visualIndex, newValue, oldValue) => {
    const headerAxis: 'column' | 'row' = axis;
    const name: string = newValue;
  },
  afterGetRowHeaderRenderers: (array) => {},
  afterHideColumns: (currentHideConfig, destinationHideConfig, actionPossible, stateChanged) => {},
  afterHideRows: (currentHideConfig, destinationHideConfig, actionPossible, stateChanged) => {},
  afterImport: (result, format) => {},
  afterInit: () => {},
  afterLanguageChange: (languageCode) => {},
  afterListen: () => {},
  afterLoadData: (sourceData, firstTime, source) => {},
  afterMergeCells: (cellRange, mergeParent, auto) => {},
  beforeLoadingShow: () => {},
  afterLoadingShow: () => {},
  beforeLoadingHide: () => {},
  afterLoadingHide: () => {},
  afterNotificationHide: (_id) => {},
  afterNotificationShow: (_id, _options) => {},
  modifySourceData: (row, col, valueHolder, ioMode) => {},
  afterModifyTransformEnd: (coords, rowTransformDir, colTransformDir) => {
    const row: number | null = coords.row;
    const col: number | null = coords.col;
    const rowTransform: number = rowTransformDir;
    const colTransform: number = colTransformDir;
  },
  afterModifyTransformFocus: (coords, rowTransformDir, colTransformDir) => {
    const row: number | null = coords.row;
    const col: number | null = coords.col;
    const rowTransform: number = rowTransformDir;
    const colTransform: number = colTransformDir;
  },
  afterModifyTransformStart: (coords, rowTransformDir, colTransformDir) => {
    const row: number | null = coords.row;
    const col: number | null = coords.col;
    const rowTransform: number = rowTransformDir;
    const colTransform: number = colTransformDir;
  },
  afterMomentumScroll: () => {},
  afterMoveCells: (sourceRange, targetRange, isCopy) => {},
  afterNamedExpressionAdded: (namedExpressionName, changes) => {},
  afterNamedExpressionRemoved: (namedExpressionName, changes) => {},
  afterOnCellContextMenu: (event, coords, TD) => {},
  afterOnCellCornerDblClick: (event) => {},
  afterOnCellCornerMouseDown: (event) => {},
  afterOnSelectionHandleMouseDown: (event, edge) => {},
  afterOnSelectionEdgeMouseDown: (event, edge) => {},
  afterOnCellMouseDown: (event, coords, TD) => {},
  afterOnCellMouseOver: (event, coords, TD) => {},
  afterOnCellMouseOverOutside: (event, coords, TD) => {},
  afterOnCellMouseOut: (event, coords, TD) => {},
  afterOnCellMouseUp: (event, coords, TD) => {},
  afterPageChange(oldPage, newPage) {
    const _oldPage: number = oldPage;
    const _newPage: number = newPage;
  },
  afterPageSizeChange(oldPageSize, newPageSize) {
    const _oldPageSize: number | 'auto' = oldPageSize;
    const _newPageSize: number | 'auto' = newPageSize;
  },
  afterPageSizeVisibilityChange(isVisible) {
    const _isVisible: boolean = isVisible;
  },
  afterPageCounterVisibilityChange(isVisible) {
    const _isVisible: boolean = isVisible;
  },
  afterPageNavigationVisibilityChange(isVisible) {
    const _isVisible: boolean = isVisible;
  },
  afterPaste: (data, coords) => {},
  afterPluginsInitialized: () => {},
  afterRedo: (action) => {},
  afterRedoStackChange: (undoneActionsBefore, undoneActionsAfter) => {},
  afterRefreshDimensions: (previousDimensions, currentDimensions, stateChanged) => {},
  afterRemoveCellMeta: (row, column, key, value) => {},
  afterRemoveCol: (index, amount, physicalColumns = [1, 2, 3], source) => {},
  afterRemoveRow: (index, amount, physicalRows = [1, 2, 3], source) => {},
  afterRowsMutation: (operation, payload) => {},
  afterRowsMutationError: (operation, error, payload) => {},
  afterRender: (isForced) => {},
  afterRenderer: (TD, row, col, prop, value, cellProperties) => {},
  afterResumeExecution: () => {},
  afterRowCollapse: (currentCollapsedRows, destinationCollapsedRows, collapsePossible,
                     successfullyCollapsed) => {},
  afterRowExpand: (currentCollapsedRows, destinationCollapsedRows, expandPossible,
                   successfullyExpanded) => {},
  afterRowMove: (movedRows, finalIndex, dropIndex, movePossible,
                 orderChanged) => movedRows.forEach(row => row.toFixed(1) === finalIndex.toFixed(1)),
  afterRowIdsRemoved: (rowIds, source) => rowIds.forEach(id => id === source),
  afterRowIdsReset: () => {},
  afterRowResize: (newSize, row, isDoubleClick) => {},
  afterRowSelectionChange: (selectedRows, deselectedRows, source) => {},
  afterRowSequenceChange: (source) => {},
  afterRowSequenceCacheUpdate: (indexesChangesState) => {
    const _source: 'init' | 'remove' | 'insert' | 'move' | 'update' | undefined =
      indexesChangesState.indexesChangeSource;
  },
  afterScrollHorizontally: () => {},
  afterScrollVertically: () => {},
  afterScroll: () => {},
  afterSelectAll: (from, to, highlight) => {
    const _from: CellCoords = from;
    const _to: CellCoords = to;
    const _highlight: CellCoords | undefined = highlight;
  },
  afterSelectColumns: (from, to, highlight) => {
    const _from: CellCoords = from;
    const _to: CellCoords = to;
    const _highlight: CellCoords = highlight;
  },
  afterSelection: (r, c, r2, c2, preventScrolling, selectionLayerLevel) => preventScrolling.value = true,
  afterSelectionByProp: (r, p, r2, p2, preventScrolling, selectionLayerLevel) => preventScrolling.value = true,
  afterSelectionEnd: (r, c, r2, c2, selectionLayerLevel) => {},
  afterSelectionEndByProp: (r, p, r2, p2, selectionLayerLevel) => {},
  afterSelectionFocusSet: (row, column, preventScrolling) => {
    row.toFixed();
    column.toFixed();
    preventScrolling.value = true;
  },
  afterSelectRows: (from, to, highlight) => {},
  afterSetCellMeta: (row, col, key, value) => {},
  afterSetDataAtCell: (changes, source) => {},
  afterSetDataAtRowProp: (changes, source) => {},
  afterSetSourceDataAtCell: (changes, source) => {},
  afterSetTheme: (themeName, firstRun) => {},
  afterFontsLoad: () => {},
  afterSheetAdded: (addedSheetDisplayName) => {},
  afterSheetRemoved: (removedSheetDisplayName, changes) => {},
  afterSheetRenamed: (oldDisplayName, newDisplayName) => {},
  afterSheetTabAdd: (sheetId, name, duplicateOfId, source) => {},
  afterSheetTabChange: (oldSheetId, newSheetId, source) => {},
  afterSheetTabMove: (sheetId, finalIndex, source) => {},
  afterSheetTabRemove: (sheetId, source) => {},
  afterSheetTabRename: (sheetId, oldName, newName, source) => {},
  afterSheetTabStateCapture: (sheetId, viewState) => {},
  afterSheetTabStateRestore: (sheetId, viewState) => {},
  afterStartChanges: () => {},
  beforeCommitChanges: (changes) => {
    const _changes: PendingChangeSet = changes;

    return false;
  },
  afterCommitChanges: (changes) => {
    const _changes: PendingChangeSet = changes;
  },
  beforeDiscardChanges: (changes) => {
    const _changes: PendingChangeSet = changes;

    return false;
  },
  afterDiscardChanges: (changes) => {
    const _changes: PendingChangeSet = changes;
  },
  afterUpdateChanges: (summary) => {
    const _summary: PendingChangesSummary = summary;
    const _total: number = summary.total;
    const _hasChanges: boolean = summary.hasChanges;
  },
  afterSuspendExecution: () => {},
  afterTrimRow: (rows) => {},
  afterUndo: (action) => {},
  afterUndoStackChange: (doneActionsBefore, doneActionsAfter) => {},
  afterUnhideColumns: (currentHideConfig, destinationHideConfig, actionPossible, stateChanged) => {},
  afterUnhideRows: (currentHideConfig, destinationHideConfig, actionPossible, stateChanged) => {},
  afterUnlisten: () => {},
  afterUnmergeCells: (cellRange, auto) => {},
  afterUntrimRow: (rows) => {},
  afterUpdateData: (sourceData, firstTime, source) => {},
  afterDataProviderFetch: (result) => {
    const restored: boolean | undefined = result.isRestored;

    void restored;
  },
  afterDataProviderFetchError: (error, queryParameters, isVisible) => {},
  afterDataProviderFetchAbort: (queryParameters, reason) => {},
  afterUpdateSettings: () => {},
  afterValidate: () => {},
  afterViewportColumnCalculatorOverride: (calc) => {},
  afterViewportRowCalculatorOverride: (calc) => {},
  afterViewRender: (isForced) => {},
  beforeAddChild: (parent, element, index) => {},
  beforeAsyncValueResolve: (value, physicalRow, prop, rowId) => (value === 'spam' ? false : value),
  beforeAsyncValueStart: (physicalRow, prop, rowId) => physicalRow !== 0,
  beforeAutofill: (start, end, data) => {},
  beforeBeginEditing: (row: number, column: number, initialValue, event, fullEditMode: boolean) => {
    event.preventDefault();

    return true;
  },
  beforeCellAlignment: (stateBefore, range, type, alignmentClass) => {},
  beforeReadOnlyToggle: (stateBefore, ranges, readOnly) => {},
  beforeChange: (changes, source) => {
    if (changes?.[0] !== null) { changes[0][3] = 10; }

    return false;
  },
  beforeChangeRender: (changes, source) => {
    const _row: number | null = changes[0][0];
    // @ts-expect-error The row of an applied change is `null` for a record trimmed out of the visual space.
    const _numberRow: number = changes[0][0];
  },
  beforeAlter: (action, index, amount, source, keepEmptyRows) => true,
  beforeColumnCollapse: (currentCollapsedColumn, destinationCollapsedColumns, collapsePossible) => {},
  beforeColumnExpand: (currentCollapsedColumn, destinationCollapsedColumns, expandPossible) => {},
  beforeColumnFreeze: (columnIndex, isFreezingPerformed) => false,
  beforeColumnMove: (columns, target) => {},
  beforeColumnResize: (newSize, column, isDoubleClick) => false,
  beforeFreezeChange: (edge, newCount, oldCount, source) => false,
  beforeColumnSort: (currentSortConfig, destinationSortConfigs, sortPossible) => {
    const _sortPossible: boolean = sortPossible;
  },
  beforeColumnWrap: (isActionInterrupted, newCoords, isColumnFlipped) => {
    const _isActionInterrupted: boolean = isActionInterrupted.value;
    const _isColumnFlipped: boolean = isColumnFlipped;

    isActionInterrupted.value = false;
    newCoords.clone();
  },
  beforeColumnUnfreeze: (columnIndex, isFreezingPerformed, finalIndex) => {
    const _finalIndex: number = finalIndex;

    return false;
  },
  beforeContextMenuSetItems: (menuItems) => {},
  beforeContextMenuShow: (context) => {},
  beforeCopy: (data, coords) => {
    data.splice(0, 1);

    return false;
  },
  beforeCreateCol: (index, amount, source) => {},
  beforeCreateRow: (index, amount, source) => {},
  beforeRowsMutation: (operation, payload) => true,
  beforeCut: (data, coords) => {
    data.splice(0, 1);

    return false;
  },
  beforeDetachChild: (parent, element, source) => {
    const _source: string | undefined = source;
  },
  beforeDialogHide: () => {},
  beforeDialogShow: () => {},
  beforeDrawBorders: (corners, borderClassName) => {},
  beforeDropdownMenuSetItems: (menuItems) => {},
  beforeDropdownMenuShow: (instance) => {},
  beforeEmptyDataStateShow: () => {},
  beforeEmptyDataStateHide: () => {},
  beforeNotificationHide: (_id) => {},
  beforeNotificationShow: (_options) => {},
  beforeFilter: (conditionsStack, previousConditionStack) => {
    conditionsStack[0].conditions[0].name === 'begins_with';
  },
  beforeGetCellMeta: (row, col, cellProperties) => {},
  beforeHeightChange: (height) => {
    const _height: number | string = height;

    return height;
  },
  beforeHideColumns: (currentHideConfig, destinationHideConfig, actionPossible) => {},
  beforeHideRows: (currentHideConfig, destinationHideConfig, actionPossible) => {},
  beforeHeaderChange: (axis, visualIndex, newValue, oldValue) => axis === 'row' && newValue !== '',
  beforeHighlightingColumnHeader: (column, headerLevel, highlightMeta) => {
    const _column: number = column;
    const _headerLevel: number = headerLevel;
    const selectionType: string = highlightMeta.selectionType;
    const columnCursor: number = highlightMeta.columnCursor;
    const selectionWidth: number = highlightMeta.selectionWidth;

    return 10;
  },
  beforeHighlightingRowHeader: (row, headerLevel, highlightMeta) => {
    const _row: number = row;
    const _headerLevel: number = headerLevel;
    const selectionType: string = highlightMeta.selectionType;
    const columnCursor: number = highlightMeta.rowCursor;
    const selectionWidth: number = highlightMeta.selectionHeight;

    return 10;
  },
  beforeImport: (result, format) => {},
  beforeInit: () => {},
  beforeInitWalkontable: (walkontableConfig) => {},
  beforeKeyDown: (event) => {},
  beforeLanguageChange: (languageCode) => {},
  beforeLoadData: (sourceData, firstTime, source) => {},
  beforeMergeCells: (cellRange, auto) => {},
  beforeMoveCells: (sourceRange, targetTopLeft, isCopy) => {},
  beforeOnCellContextMenu: (event, coords, TD) => {},
  beforeOnCellMouseDown: (event, coords, TD, controller) => {},
  beforeOnCellMouseOut: (event, coords, TD) => {},
  beforeOnCellMouseOver: (event, coords, TD, controller) => {},
  beforeOnCellMouseOverOutside: (event, coords, TD, controller) => {},
  beforeOnCellMouseUp: (event, coords, TD) => {},
  beforeDataProviderFetch: queryParameters => true,
  beforePageChange(oldPage, newPage) {
    const _oldPage: number = oldPage;
    const _newPage: number = newPage;

    return true;
  },
  beforePageSizeChange(oldPageSize, newPageSize) {
    const _oldPageSize: number | 'auto' = oldPageSize;
    const _newPageSize: number | 'auto' = newPageSize;

    return true;
  },
  beforePasteParse: (clipboardData, event) => {
    const _types: string[] = clipboardData.types;
    const _text: string = clipboardData.getData('text/plain');
    const _event: ClipboardEvent | null = event;

    clipboardData.setData('text/plain', _text);
    clipboardData.clearData('text/html');
    clipboardData.clearData();

    return false;
  },
  beforePaste: (data, coords) => {
    data.splice(0, 1);

    return false;
  },
  beforeRedo: (action) => {},
  beforeRedoStackChange: (undoneActions) => {},
  beforeRefreshDimensions: (previousDimensions, currentDimensions, actionPossible) => {},
  beforeRemoveCellClassNames: () => {},
  beforeRemoveCellMeta: (row, column, key, value) => false,
  beforeRemoveCol: (index, amount, physicalColumns = [1, 2, 3], source) => {},
  beforeRemoveRow: (index, amount, physicalRows = [1, 2, 3], source) => {},
  beforeRender: (isForced) => {},
  beforeRenderer: (TD, row, col, prop, value, cellProperties) => {},
  beforeResumeExecution: () => {},
  beforeRowCollapse: (currentCollapsedRows, destinationCollapsedRows, collapsePossible) => {},
  beforeRowExpand: (currentCollapsedRows, destinationCollapsedRows, expandPossible) => {},
  beforeRowMove: (movedRows, finalIndex, dropIndex, movePossible) => {},
  beforeRowResize: (newSize, row, isDoubleClick) => false,
  beforeRowSelectionChange: (rowsToSelect, rowsToDeselect, source) => false,
  beforeRowWrap: (isActionInterrupted, newCoords, isRowFlipped) => {
    const _isActionInterrupted: boolean = isActionInterrupted.value;
    const _isRowFlipped: boolean = isRowFlipped;

    isActionInterrupted.value = false;
    newCoords.clone();
  },
  beforeSelectAll: (from, to, highlight) => {
    const _from: CellCoords = from;
    const _to: CellCoords = to;
    const _highlight: CellCoords | undefined = highlight;
  },
  beforeSelectColumns: (from, to, highlight) => {
    const _from: CellCoords = from;
    const _to: CellCoords = to;
    const _highlight: CellCoords = highlight;
  },
  beforeSelectionFocusSet: (coords) => {
    const row: number | null = coords.row;
    const col: number | null = coords.col;
  },
  beforeSelectionHighlightSet: () => {},
  beforeSelectRows: (from, to, highlight) => {},
  beforeSetCellMeta: (row, col, key, value) => {},
  beforeSetRangeEnd: (coords) => {},
  beforeSetRangeStart: (coords) => {},
  beforeSetRangeStartOnly: (coords) => {},
  beforeSheetTabAdd: (name, duplicateOfId, source) => {},
  beforeSheetTabChange: (oldSheetId, newSheetId, source) => {},
  beforeSheetTabMove: (sheetId, finalIndex, source) => {},
  beforeSheetTabRemove: (sheetId, source) => {},
  beforeSheetTabRename: (sheetId, oldName, newName, source) => {},
  beforeStretchingColumnWidth: (stretchedWidth, column) => {
    const _stretchedWidth: number = stretchedWidth;
    const _column: number = column;
  },
  beforeSuspendExecution: () => {},
  beforeTouchScroll: () => {},
  beforeTrimRow: (currentTrimConfig, destinationTrimConfig, actionPossible) => {},
  beforeUndo: (action) => {},
  beforeUndoStackChange: (doneActions, source) => {},
  beforeUnhideColumns: (currentHideConfig, destinationHideConfig, actionPossible) => {},
  beforeUnhideRows: (currentHideConfig, destinationHideConfig, actionPossible) => {},
  beforeUnmergeCells: (cellRange, auto) => {},
  beforeUntrimRow: (currentTrimConfig, destinationTrimConfig, actionPossible) => {},
  beforeUpdateData: (sourceData, firstTime, source) => {},
  beforeValidate: (value, row, prop, source) => {},
  beforeValueRender: (value) => {},
  beforeViewportScrollVertically: (visualRow, snapping) => {
    const _snapping: 'auto' | 'top' | 'bottom' = snapping;

    return visualRow === 0 ? visualRow + 1 : false;
  },
  beforeViewportScrollHorizontally: (visualColumn, snapping) => {
    const _snapping: 'auto' | 'start' | 'end' = snapping;

    return visualColumn === 0 ? visualColumn + 1 : false;
  },
  beforeViewportScroll: () => {},
  beforeViewRender: (isForced, skipRender) => {},
  beforeWidthChange: (width) => {
    const _width: number | string = width;

    return width;
  },
  construct: () => {},
  dialogFocusNextElement: () => {},
  dialogFocusPreviousElement: () => {},
  hasExternalDataSource: () => false,
  init: () => {},
  modifyAutoColumnSizeSeed: (seed, cellProperties, cellValue) => '1',
  modifyAutofillRange: (entireArea, startArea) => {
    const _entireArea: [number, number, number, number] = entireArea;
    const _startArea: [number, number, number, number] = startArea;

    return _startArea[0] === _entireArea[0] ? _startArea : _entireArea;
  },
  modifyColHeader: (column) => {},
  modifyColumnHeaderHeight: () => {},
  modifyColumnHeaderValue: (headerValue, visualColumnIndex, headerLevel) => {},
  modifyColWidth: (width, column, source) => {
    const _width: number = width;
    const _column: number = column;
    const _source: string | undefined = source;
  },
  modifyCopyableRange: (copyableRanges) => {
    const _copyableRanges: RangeType[] = copyableRanges;

    return _copyableRanges;
  },
  modifyFiltersMatchedRows: (matchedRows, blankMatchedRows) => {
    const blank = new Set(blankMatchedRows);

    return matchedRows.filter(row => !blank.has(row));
  },
  modifyFiltersMultiSelectValue: (value, meta) => '123',
  modifyFocusedElement: (row, column, focusedElement) => document.createElement('TD'),
  modifyData: (row) => {
    const _row: number | null = row;
    // @ts-expect-error A write to a record trimmed out of the visual space reports no visual row.
    const _numberRow: number = row;
  },
  modifyFocusOnTabNavigation: (tabActivationDir, visualCoords) => {},
  modifyGetCellCoords: (row, column, topmost, source) => {
    const _row: number = row;
    const _column: number = column;
    const _topmost: boolean = topmost;
    const _source: string = source ?? '';

    return [_row, _column, _row + 1, _column + 1];
  },
  modifyGetCoordsElement: (row, column) => {
    const _row: number = row;
    const _column: number = column;

    return [_row, _column];
  },
  modifyRowData: (row) => {},
  modifyRowHeader: (row) => {},
  modifyRowHeaderValue: (headerValue, visualRowIndex) => `${headerValue}`,
  modifyRowHeaderWidth: rowHeaderWidth => oneOf(80, [80, 40]),
  modifyRowHeight: (height, row, source) => {
    const _height: number = height;
    const _row: number = row;
    const _source: string | undefined = source;
  },
  modifyRowHeightByOverlayName: (height, row, overlayType) => {
    const _height: number = height;
    const _row: number = row;
    const _overlayType: string = overlayType;
  },
  modifySinglePassLayout: (singlePassLayout) => {
    const _singlePassLayout: boolean = singlePassLayout;

    return false;
  },
  modifyTransformEnd: (delta) => {
    const rowDelta: number | null = delta.row;
    const colDelta: number | null = delta.row;
  },
  modifyTransformFocus: (delta) => {
    const rowDelta: number | null = delta.row;
    const colDelta: number | null = delta.row;
  },
  modifyTransformStart: (delta) => {
    const rowDelta: number | null = delta.row;
    const colDelta: number | null = delta.row;
  },
};

// === cell-meta typing regression ===
// Assert that CellProperties has well-known members typed precisely (not widened to `any` via the index signature)
declare const cellProperties: CellProperties;
const _readOnly: boolean | undefined = cellProperties.readOnly;

// Assert that a CellProperties value is assignable as the last argument of a renderer function
const _rendererCellProps: Handsontable.CellProperties = cellProperties;

// Assert that a CellProperties value is assignable as the validator `this` context type
const _validatorCellProps: CellProperties = cellProperties;

// === `validator` function `this` typing ===
// Handsontable calls a validator with the cell properties object as `this`, so a regular-function
// validator written in a typed settings object gets `this: CellProperties` from the option type.
const _validatorThisInColumn: Handsontable.ColumnSettings = {
  validator(value, callback) {
    const visualRow: number = this.visualRow;
    // @ts-expect-error `this.visualCol` is a number, not a string.
    const visualCol: string = this.visualCol;

    this.instance.getDataAtCell(this.visualRow, this.visualCol);
    callback(visualRow >= 0 && visualCol !== '' && value !== null);
  },
};
const _validatorThisInGrid: Handsontable.GridSettings = {
  columns: [{
    validator(value, callback) {
      // @ts-expect-error `this.row` is a number, not a string.
      const row: string = this.row;

      callback(row !== '' && value !== null);
    },
  }],
};
const _validatorThisSatisfies = [{
  data: 'sku',
  validator(value: unknown, callback: (valid: boolean) => void) {
    const rowCount: number = this.instance.countRows();
    // @ts-expect-error `this.col` is a number, not a string.
    const col: string = this.col;

    callback(rowCount > 0 && col !== '' && value !== null);
  },
}] satisfies Handsontable.ColumnSettings[];
// A column object with no contextual type infers `this` from the object literal itself, so it still
// needs an explicit `this: CellProperties` (or an annotated array) to reach the cell properties.
const _validatorThisUntypedLiteral = [{
  data: 'sku',
  validator(value: unknown, callback: (valid: boolean) => void) {
    // @ts-expect-error `row` is not a member of the untyped column literal.
    callback(this.row >= 0 && value !== null);
  },
}];
const _validatorThisExplicit: Handsontable.GridSettings = {
  columns: _validatorThisUntypedLiteral.map(column => ({
    ...column,
    validator(this: CellProperties, value: unknown, callback: (valid: boolean) => void) {
      callback(this.visualRow >= 0 && value !== null);
    },
  })),
};
// A validator that declares a `this` the cell properties object does not satisfy is rejected.
const _validatorThisIncompatible: Handsontable.ColumnSettings = {
  // @ts-expect-error `this` must accept `CellProperties`.
  validator(this: { notACellProperty: string }, value: unknown, callback: (valid: boolean) => void) {
    callback(this.notACellProperty === value);
  },
};

// Reading the validator back from `getCellMeta()` and calling it as a method still compiles,
// because `getCellMeta()` returns `CellProperties`.
declare const _hotForValidatorThis: HotInstance;
const _metaForValidatorThis = _hotForValidatorThis.getCellMeta(0, 0);

if (typeof _metaForValidatorThis.validator === 'function') {
  _metaForValidatorThis.validator('value', () => {});
}

// Calling a validator read back from column or grid settings, or detached from its object, has no
// cell properties object as `this`, so it is rejected. Passing one with `call()` compiles.
const _columnForValidatorThis: Handsontable.ColumnSettings = _validatorThisInColumn;
const _gridForValidatorThis: Handsontable.GridSettings = _validatorThisInGrid;

if (typeof _columnForValidatorThis.validator === 'function') {
  // @ts-expect-error `this` would be the column settings, not `CellProperties`.
  _columnForValidatorThis.validator('value', () => {});

  _columnForValidatorThis.validator.call(_metaForValidatorThis, 'value', () => {});

  const detachedValidator = _columnForValidatorThis.validator;

  // @ts-expect-error a detached call has no `this`.
  detachedValidator('value', () => {});
}

if (typeof _gridForValidatorThis.validator === 'function') {
  // @ts-expect-error `this` would be the grid settings, not `CellProperties`.
  _gridForValidatorThis.validator('value', () => {});
}

// A value typed `CellMeta` has no `row` or `instance`, so it is not a valid `this` either.
declare const _cellMetaForValidatorThis: Handsontable.CellMeta;

if (typeof _cellMetaForValidatorThis.validator === 'function') {
  // @ts-expect-error `this` would be `CellMeta`, not `CellProperties`.
  _cellMetaForValidatorThis.validator('value', () => {});
}

// A hand-typed `this` must accept every `CellProperties` value: `prop` is `string | number`.
const _validatorThisNarrowProp: Handsontable.ColumnSettings = {
  // @ts-expect-error `prop: string` is narrower than `CellProperties['prop']`.
  validator(this: { visualRow: number; prop: string }, value, callback) {
    callback(this.visualRow >= 0 && this.prop !== '');
  },
};

// `getCellValidator()` keeps its type: the function it returns declares no `this`.
const _validatorFromGetCellValidator = _hotForValidatorThis.getCellValidator(0, 0);

if (typeof _validatorFromGetCellValidator === 'function') {
  _validatorFromGetCellValidator('value', () => {});
  _validatorFromGetCellValidator('value', (valid: boolean, message?: Handsontable.ValidationMessage) => {});
}

// === `handsontable` cell-type setting typing ===
// `getValue` is a regular top-level grid setting (read by `Core#getValue`), usable both at the
// instance level and inside the nested `handsontable` config of the `handsontable` cell type. Its
// function form binds `this` to the instance.

// `getValue` also works as a top-level grid setting (read by `Core#getValue`), not only nested.
const _hotTopLevelGetValueString: Handsontable.GridSettings = { getValue: 'name' };
const _hotTopLevelGetValueFn: Handsontable.GridSettings = {
  getValue() {
    return this.getDataAtCell(0, 0);
  },
};

// Nested `handsontable` config (global and per-column), with both `getValue` forms.
const _hotGlobal: Handsontable.GridSettings = {
  handsontable: { data: [[]], getValue: 'name' },
};
const _hotColumn: Handsontable.ColumnSettings = {
  handsontable: { data: [[]], getValue: 'name' },
};
const _hotColumnGetValueFn: Handsontable.ColumnSettings = {
  handsontable: {
    // Relies on the *contextual* `this` (no explicit annotation) on purpose: this fails to compile
    // if a `[key: string]: unknown` index signature is re-added to `ColumnSettings`, because the
    // value-type mismatch with the `[key: string]: any` inherited from `GridSettings` widens `this`
    // to `{}`. Keeps the no-index-signature decision in `settings.ts` honest.
    getValue() {
      return this.getDataAtCell(0, 0);
    },
  },
};

// Custom plugin/meta keys still allowed via the `[key: string]: any` signature inherited from `GridSettings`.
const _columnArbitraryKeys: Handsontable.ColumnSettings = { someCustomPluginKey: 123 };
const _cellMetaArbitraryKeys: Handsontable.CellMeta = { someCustomMetaKey: true };

// DEV-2020 regression: `GridSettings` carries a `[key: string]: any` index signature. `Omit`/`Pick`
// over a type with a string index signature widens `keyof` to `string`, which collapses the result to
// a bare index signature and drops every named option. The framework wrappers derive their prop types
// with `Omit`, so without stripping the index signature first their props lose all option names (and
// IDE autocomplete). `RemoveIndexSignature<T>` removes the index signature while keeping the named
// members — the following asserts it does exactly that, so wrappers can `Omit` over the result safely.
type _StrippedGridSettings = RemoveIndexSignature<Handsontable.GridSettings>;
// The named options keep their real types after stripping.
// @ts-expect-error `width` is `number | string | (() => number | string)`, not `boolean`.
const _strippedWidthTyped: _StrippedGridSettings = { width: true };
// @ts-expect-error `readOnly` is `boolean`, not `string`.
const _strippedReadOnlyTyped: _StrippedGridSettings = { readOnly: 'nope' };
// The index signature is gone, so arbitrary keys are no longer accepted on the stripped type.
// @ts-expect-error `someCustomPluginKey` is not a known `GridSettings` option.
const _strippedNoArbitraryKeys: _StrippedGridSettings = { someCustomPluginKey: 123 };
// A valid, fully-typed config still compiles (options resolve to their real types).
const _strippedTypedConfig: _StrippedGridSettings = {
  width: 80,
  readOnly: true,
  className: 'foo',
};

// `OmitHooks<T>` drops the hook callbacks (`afterChange`, `beforeKeyDown`, `modifyData`, ...) from a
// settings type, keeping the options that merely hold a function (`renderer`, `validator`, `cells`).
// The React wrapper builds `HotColumnProps` with it, because hooks never fire from a column.
type _NoHooks = OmitHooks<RemoveIndexSignature<Handsontable.GridSettings>>;
type _HasKey<T, K extends string> = K extends keyof T ? true : false;
const _afterChangeDropped: _HasKey<_NoHooks, 'afterChange'> = false;
const _beforeKeyDownDropped: _HasKey<_NoHooks, 'beforeKeyDown'> = false;
const _modifyDataDropped: _HasKey<_NoHooks, 'modifyData'> = false;
const _initDropped: _HasKey<_NoHooks, 'init'> = false;
const _afterChangesObservedDropped: _HasKey<_NoHooks, 'afterChangesObserved'> = false;
const _constructDropped: _HasKey<_NoHooks, 'construct'> = false;
const _hasExternalDataSourceDropped: _HasKey<_NoHooks, 'hasExternalDataSource'> = false;
const _dialogFocusNextElementDropped: _HasKey<_NoHooks, 'dialogFocusNextElement'> = false;
const _dialogFocusPreviousElementDropped: _HasKey<_NoHooks, 'dialogFocusPreviousElement'> = false;
const _rendererKept: _HasKey<_NoHooks, 'renderer'> = true;
const _validatorKept: _HasKey<_NoHooks, 'validator'> = true;
const _cellsKept: _HasKey<_NoHooks, 'cells'> = true;
const _readOnlyKept: _HasKey<_NoHooks, 'readOnly'> = true;
// Kept options keep their real types.
// @ts-expect-error `readOnly` is `boolean`, not `string`.
const _omitHooksReadOnlyTyped: _NoHooks = { readOnly: 'nope' };

// DEV-2056 regression: `ColumnSettings` derives from `Omit<RemoveIndexSignature<GridSettings>, 'data'>`
// (NOT from `GridSettings` directly), so named options keep their real declared types through
// `ColumnSettings`, `CellMeta`, and `CellProperties` instead of collapsing into the index-signature
// `any`. Renderers and plugins read these options straight off `CellProperties` — no local
// re-declaration (like the removed `CheckboxCellProperties`) is needed.
declare const _cellPropsForNamedOptions: Handsontable.CellProperties;
// `checkedTemplate` is declared `unknown` on `GridSettings` — an `any` read would let this compile.
// @ts-expect-error `checkedTemplate` resolves to `unknown`, not `any` — no arithmetic on it.
const _checkedTemplateIsUnknown: number = _cellPropsForNamedOptions.checkedTemplate + 1;
// @ts-expect-error `readOnly` is `boolean`, not `string`, when read through `CellProperties`.
const _cellPropsReadOnlyTyped: string = _cellPropsForNamedOptions.readOnly;
// The `source` option keeps its declared union type through the chain.
const _cellPropsSourceTyped: unknown[] | ((query: string, callback: (items: unknown[]) => void) => void) | undefined =
  _cellPropsForNamedOptions.source;

// `sourceDataValidator` is a public option and is declared on `GridSettings` (with its
// `rowIndependent` batching flag), so validators typed against the documented signature compile.
const _sourceDataValidatorTyped: Handsontable.GridSettings = {
  sourceDataWarningMessage: 'The source data is invalid.',
  sourceDataValidator: (value, cellMeta) => cellMeta.allowEmpty === true || typeof value === 'string',
};
const _sourceDataValidatorBadReturn: Handsontable.GridSettings = {
  // @ts-expect-error the validator must return `boolean`, not `string`.
  sourceDataValidator: () => 'yes',
};

// DEV-2072 regression: `Events` is derived from `GridSettings` via `HookKey`. Without stripping
// `GridSettings`'s index signature first, `HookKey` (and thus `Events`) collapsed to a bare index
// signature, so every hook callback typed through `Events[hookName]` inferred its parameters as `any`.
const _onAfterChange: Events['afterChange'] = (changes, source) => {
  // These assignments only compile if the parameters keep their real, non-`any` types.
  const _changes: AppliedCellChange[] | null = changes;
  // @ts-expect-error An applied change's row can be `null`, so it is not a `CellChange`.
  const _cellChanges: CellChange[] | null = changes;
  const _source: ChangeSource = source;
};
const _onAfterValidate: Events['afterValidate'] = (isValid, value, row) => {
  const _row: number | null = row;
  // @ts-expect-error The row of a record a filter took out of the visual rows while it was validated is `null`.
  const _visualRow: number = row;
};
const _madeChange: CellChange = [0, 'name', 'a', 'b'];
const _appliedFromMade: AppliedCellChange = _madeChange;
// Newly-documented hooks (previously missing from `GridSettings`) resolve to real callback types too.
const _onBeforeOnCellMouseOverOutside: Events['beforeOnCellMouseOverOutside'] = (event, coords, TD, controller) => {
  const _event: MouseEvent = event;
  const _coords: CellCoords = coords;
  const _TD: HTMLTableCellElement = TD;
  const _controller: { row: boolean, column: boolean, cell: boolean } = controller;
};

// @ts-expect-error `notARealHook` is not a hook-shaped `GridSettings` property.
type _NotAHook = Events['notARealHook'];
// @ts-expect-error An arbitrary string is not a member of the now-finite `keyof Events` union.
const _arbitraryHookKey: keyof Events = 'someArbitraryString';

declare const hot: HotInstance;
// Rung 1 of the `addHook` overload ladder: an unannotated arrow under a known hook name
// gets full parameter inference from `Events[K]`.
hot.addHook('afterChange', (changes, source) => {
  const _changes: AppliedCellChange[] | null = changes;
  const _source: ChangeSource = source;
});
// Rung 2: an explicitly-annotated callback that doesn't exactly match the declared hook
// signature is still accepted under a known hook name (back-compat with pre-tightening code).
hot.addHook('afterCreateRow', (index: number, amount: number, source: string) => {});
// Rung 3: a dynamic/plugin-only hook name still compiles, including with a typed callback
// (the `HookCallback` fallback is the sound function top type, not `(...args: unknown[])`).
hot.addHook('someCustomPluginHook', (payload: { id: number }, flag: boolean) => {});

// Regression: selectionHandles must be accepted by updateSettings.
hot.updateSettings({ selectionHandles: true });

// Regression: moveCells must be accepted by updateSettings.
hot.updateSettings({ moveCells: true });
hot.updateSettings({ dataProvider: null });

// Regression: afterOnSelectionHandleMouseDown must be accepted by updateSettings.
hot.updateSettings({ afterOnSelectionHandleMouseDown(event, edge) {} });
hot.updateSettings({ afterOnSelectionEdgeMouseDown(event, edge) {} });

// Regression: beforeMoveCells and afterMoveCells must be accepted by updateSettings.
hot.updateSettings({ beforeMoveCells(sourceRange, targetTopLeft, isCopy) { return true; } });
hot.updateSettings({ afterMoveCells(sourceRange, targetRange, isCopy) {} });

// Regression: MoveCells exposes moveCellRange with correct arg/return types.
const moveResult: boolean = hot.getPlugin('moveCells')
  .moveCellRange(hot.getSelectedRangeLast()!, hot._createCellCoords(5, 5), false);

// Regression: beforeInit accepts the array form, which the runtime has always supported (#5933).
hot.updateSettings({ beforeInit: [() => {}, () => {}] });
hot.updateSettings({ beforeInit: () => {} });

// Regression: `emptyValue` must reach `ColumnSettings` from `GridSettings`, not through the
// `[key: string]: any` index signature that `ColumnSettings` also carries. A literal inside the
// `columns` array compiles either way, so it proves nothing on its own — this reads the property
// type back out and fails if the option is ever dropped from `GridSettings`.
const columnEmptyValue: Handsontable.ColumnSettings['emptyValue'] = null;
const cellEmptyValue: Handsontable.CellMeta['emptyValue'] = null;

// Regression: sheetsBar settings and hooks must be accepted by updateSettings.
hot.updateSettings({ sheetsBar: true });
hot.updateSettings({
  sheetsBar: {
    sheets: [{ name: 'Budget', data: [[1, 2]], settings: { readOnly: true }, tabMenu: false }],
    activeSheet: 0,
    controls: { addSheet: false },
    tabMenu: false,
    paging: false,
    position: 'top',
    uiContainer: document.createElement('div'),
    animation: { switch: true, add: true, remove: true, move: false },
  },
  beforeSheetTabChange: (oldSheetId, newSheetId, source) => false,
  afterSheetTabChange: (oldSheetId, newSheetId, source) => {},
  afterSheetTabAdd: (sheetId, name, duplicateOfId, source) => {},
});
hot.updateSettings({
  sheetsBar: {
    sheets: [{ name: 'Employees', data: [{ name: 'Ana García', department: 'Engineering' }] }],
  },
});

// DEV-2723: `modifyData` receives `null` as its column for a numeric property that names no column,
// so the declared parameter must admit it. The directive below turns into an "unused" error if the
// parameter is ever narrowed back to `number`.
const _modifyDataColumnIsNullable: Handsontable.GridSettings = {
  modifyData(row, column) {
    // @ts-expect-error `column` can be `null`, which does not fit a plain `number`.
    const _plainNumberColumn: number = column;
    const _nullableColumn: number | null = column;
  },
};

// === `cells` function `this` typing ===
// Handsontable calls a `cells` function with the cell properties object as `this`, so a regular
// function written in a typed settings object gets `this: CellProperties` from the option type.
const _cellsThisInGrid: Handsontable.GridSettings = {
  cells(row, column) {
    const visualRow: number = this.instance.toVisualRow(row);
    // @ts-expect-error `this.visualCol` is a number, not a string.
    const visualCol: string = this.visualCol;

    return { readOnly: visualRow === 0 && visualCol !== '' && column === 0 };
  },
};
const _cellsThisInColumn: Handsontable.ColumnSettings = {
  cells() {
    // @ts-expect-error `this.row` is a number, not a string.
    const row: string = this.row;

    return { readOnly: row === '' };
  },
};
const _cellsThisSatisfies = {
  cells(row: number, column: number) {
    const rowCount: number = this.instance.countRows();
    // @ts-expect-error `this.col` is a number, not a string.
    const col: string = this.col;

    return { readOnly: rowCount > row && col !== '' && column >= 0 };
  },
} satisfies Handsontable.GridSettings;
// Control, true before and after the `this` type: a settings object with no contextual type infers
// `this` from the object literal itself, so it needs an explicit `this: CellProperties` (or a typed
// object) to reach the cell properties.
const _cellsThisUntypedLiteral = {
  cells(row: number) {
    // @ts-expect-error `instance` is not a member of the untyped settings literal.
    return { readOnly: this.instance.countRows() > row };
  },
};
const _cellsThisExplicit: Handsontable.GridSettings = {
  cells(this: CellProperties, row: number) {
    return { readOnly: this.visualRow === row };
  },
};
// A `cells` function that declares a `this` the cell properties object does not satisfy is rejected.
const _cellsThisIncompatible: Handsontable.GridSettings = {
  // @ts-expect-error `this` must accept `CellProperties`.
  cells(this: { notACellProperty: string }, row: number) {
    return { readOnly: this.notACellProperty === String(row) };
  },
};
// A hand-typed `this` that `CellProperties` satisfies still compiles.
const _cellsThisInstanceOnly: Handsontable.GridSettings = {
  cells(this: { instance: Handsontable }, row: number) {
    return { readOnly: this.instance.countRows() > row };
  },
};
// An arrow function has no `this`, so an arrow `cells` function is not affected.
const _cellsArrow: Handsontable.GridSettings = {
  cells: row => ({ readOnly: row === 0 }),
};
// A function expression and a `cells` function passed to `updateSettings()` get the same `this`.
const _cellsThisFunctionExpression: Handsontable.GridSettings = {
  // eslint-disable-next-line object-shorthand -- the function expression form is the one under test.
  cells: function(row) {
    // @ts-expect-error `this.visualRow` is a number, not a string.
    const visualRow: string = this.visualRow;

    return { readOnly: visualRow === String(row) };
  },
};

hot.updateSettings({
  cells(row) {
    // @ts-expect-error `this.visualRow` is a number, not a string.
    const visualRow: string = this.visualRow;

    return { readOnly: visualRow === String(row) };
  },
});

// Reading `cells` back from `getCellMeta()` and calling it as a method still compiles, because
// `getCellMeta()` returns `CellProperties`.
const _metaForCellsThis = hot.getCellMeta(0, 0);

if (typeof _metaForCellsThis.cells === 'function') {
  _metaForCellsThis.cells(0, 0, 0);
}

// Calling `cells` read back from grid or column settings, or detached from its object, has no cell
// properties object as `this`, so it is rejected. Passing one with `call()` compiles.
const _gridForCellsThis: Handsontable.GridSettings = _cellsThisInGrid;
const _columnForCellsThis: Handsontable.ColumnSettings = _cellsThisInColumn;
const _settingsForCellsThis = hot.getSettings();

if (typeof _gridForCellsThis.cells === 'function') {
  // @ts-expect-error `this` would be the grid settings, not `CellProperties`.
  _gridForCellsThis.cells(0, 0, 0);

  _gridForCellsThis.cells.call(_metaForCellsThis, 0, 0, 0);

  const detachedCells = _gridForCellsThis.cells;

  // @ts-expect-error a detached call has no `this`.
  detachedCells(0, 0, 0);
}

if (typeof _columnForCellsThis.cells === 'function') {
  // @ts-expect-error `this` would be the column settings, not `CellProperties`.
  _columnForCellsThis.cells(0, 0, 0);
}

if (typeof _settingsForCellsThis.cells === 'function') {
  // @ts-expect-error `this` would be the settings that `getSettings()` returns, not `CellProperties`.
  _settingsForCellsThis.cells(0, 0, 0);

  _settingsForCellsThis.cells.call(_metaForCellsThis, 0, 0, 0);
}

// A value typed `CellMeta` has no `row` or `instance`, so it is not a valid `this` either.
const _cellMetaForCellsThis: Handsontable.CellMeta = hot.getCellMeta(0, 0);

if (typeof _cellMetaForCellsThis.cells === 'function') {
  // @ts-expect-error `this` would be `CellMeta`, not `CellProperties`.
  _cellMetaForCellsThis.cells(0, 0, 0);
}

// === `source` function `this` typing ===
// Handsontable calls a `source` function with the cell properties object as `this`, so a regular
// function written in a typed settings object gets `this: CellProperties` from the option type.
const _sourceThisInColumn: Handsontable.ColumnSettings = {
  type: 'autocomplete',
  source(query, callback) {
    const visualRow: number = this.visualRow;
    // @ts-expect-error `this.visualCol` is a number, not a string.
    const visualCol: string = this.visualCol;

    callback(this.instance.getDataAtCol(this.visualCol).filter(item => item !== query && visualRow >= 0 &&
      visualCol !== ''));
  },
};
const _sourceThisInGrid: Handsontable.GridSettings = {
  columns: [{
    type: 'dropdown',
    source(query, callback) {
      // @ts-expect-error `this.row` is a number, not a string.
      const row: string = this.row;

      callback([query, row]);
    },
  }],
};
const _sourceThisSatisfies = [{
  type: 'autocomplete',
  source(query: string, callback: (items: unknown[]) => void) {
    const rowCount: number = this.instance.countRows();
    // @ts-expect-error `this.col` is a number, not a string.
    const col: string = this.col;

    callback([query, rowCount, col]);
  },
}] satisfies Handsontable.ColumnSettings[];
// Control, true before and after the `this` type: a column object with no contextual type infers
// `this` from the object literal itself, so it needs an explicit `this: CellProperties` (or an
// annotated array) to reach the cell properties.
const _sourceThisUntypedLiteral = [{
  type: 'autocomplete',
  source(query: string, callback: (items: unknown[]) => void) {
    // @ts-expect-error `row` is not a member of the untyped column literal.
    callback([query, this.row]);
  },
}];
const _sourceThisExplicit: Handsontable.GridSettings = {
  columns: [{
    type: 'autocomplete',
    source(this: CellProperties, query: string, callback: (items: unknown[]) => void) {
      callback([query, this.visualRow]);
    },
  }],
};
// A `source` method returned by a `columns` function gets the same `this`.
const _sourceThisInColumnsFunction: Handsontable.GridSettings = {
  columns: () => ({
    type: 'autocomplete',
    source(query, callback) {
      // @ts-expect-error `this.visualRow` is a number, not a string.
      const visualRow: string = this.visualRow;

      callback([query, visualRow]);
    },
  }),
};
// A `source` function that declares a `this` the cell properties object does not satisfy is rejected.
const _sourceThisIncompatible: Handsontable.ColumnSettings = {
  // @ts-expect-error `this` must accept `CellProperties`.
  source(this: { notACellProperty: string }, query: string, callback: (items: unknown[]) => void) {
    callback([query, this.notACellProperty]);
  },
};
// A hand-typed `this` must accept every `CellProperties` value: `prop` is `string | number`.
const _sourceThisNarrowProp: Handsontable.ColumnSettings = {
  // @ts-expect-error `prop: string` is narrower than `CellProperties['prop']`.
  source(this: { visualRow: number; prop: string }, query: string, callback: (items: unknown[]) => void) {
    callback([query, this.visualRow, this.prop]);
  },
};
// The same hand-typed `this` with `prop: string | number` compiles.
const _sourceThisWideProp: Handsontable.ColumnSettings = {
  source(this: { visualRow: number; prop: string | number }, query: string, callback: (items: unknown[]) => void) {
    callback([query, this.visualRow, this.prop]);
  },
};
// An arrow function has no `this`, so an arrow `source` function is not affected.
const _sourceArrow: Handsontable.ColumnSettings = {
  source: (query, callback) => callback([query]),
};
// An array `source` is not affected.
const _sourceArray: Handsontable.ColumnSettings = {
  source: ['A', 'B'],
};

// Reading `source` back from `getCellMeta()` and calling it as a method still compiles, because
// `getCellMeta()` returns `CellProperties`.
const _metaForSourceThis = hot.getCellMeta(0, 0);

if (typeof _metaForSourceThis.source === 'function') {
  _metaForSourceThis.source('query', () => {});
}

// Calling `source` read back from column or grid settings, or detached from its object, has no cell
// properties object as `this`, so it is rejected. Passing one with `call()` compiles.
const _columnForSourceThis: Handsontable.ColumnSettings = _sourceThisInColumn;
const _gridForSourceThis: Handsontable.GridSettings = _sourceThisInGrid;

if (typeof _columnForSourceThis.source === 'function') {
  // @ts-expect-error `this` would be the column settings, not `CellProperties`.
  _columnForSourceThis.source('query', () => {});

  _columnForSourceThis.source.call(_metaForSourceThis, 'query', () => {});

  const detachedSource = _columnForSourceThis.source;

  // @ts-expect-error a detached call has no `this`.
  detachedSource('query', () => {});
}

if (typeof _gridForSourceThis.source === 'function') {
  // @ts-expect-error `this` would be the grid settings, not `CellProperties`.
  _gridForSourceThis.source('query', () => {});
}

// A value typed `CellMeta` has no `row` or `instance`, so it is not a valid `this` either.
const _cellMetaForSourceThis: Handsontable.CellMeta = hot.getCellMeta(0, 0);

if (typeof _cellMetaForSourceThis.source === 'function') {
  // @ts-expect-error `this` would be `CellMeta`, not `CellProperties`.
  _cellMetaForSourceThis.source('query', () => {});
}
