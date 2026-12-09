/**
 * What the screen reader scenarios cover, page by page of the axe catalog (`a11y/pages.mjs`) and plugin
 * by plugin and editor by editor of the axe coverage map (`a11y/coverage.mjs`).
 *
 * Every catalog page and every plugin or editor key there has one entry here, and
 * `lib/__tests__/screenreader-coverage.test.mjs` (root `test:tooling`) fails on a page, a plugin or an
 * editor without one, so a new surface cannot ship without someone saying how a screen reader reads it.
 * An entry is one of three kinds:
 *
 * - `scenarios`: the scenarios of `screenreader/scenarios/` that read it. A page lists a scenario that
 *   opens that catalog page, or one that runs on a fixture of its own and names the page in its
 *   `catalogPages` (`grid-core` stands for `grid` and `text-editor`), and every page a scenario stands
 *   for lists it.
 * - `none`: it draws nothing a screen reader meets, and why (sizing, events, a pointer-only guide, a color
 *   scheme that changes no element of the tree).
 * - `gap`: a reader meets it and no scenario reads it yet, and what is missing. A gap is debt, not a
 *   verdict: `SR_GAP_LIMIT` is exactly the number of gaps, so a new gap fails the test and the change
 *   that closes one lowers the limit, like the axe coverage map's ratchet.
 */

/**
 * @typedef {{ scenarios: string[] } | { none: string } | { gap: string }} ScreenReaderCoverage
 */

/** @type {Record<string, ScreenReaderCoverage>} */
export const SR_PAGE_COVERAGE = {
  grid: { scenarios: ['reading-mode-traversal', 'reading-mode-traversal-plain', 'default-mode', 'virtualization', 'virtualization-reading', 'grid-core', 'grid-core-horizon', 'grid-core-single-tab-stop', 'row-selection-corner'] },
  'shared-demo': { scenarios: ['shared-demo'] },
  'complex-demo': { scenarios: ['complex-demo'] },
  'read-only': { scenarios: ['read-only'] },
  checkbox: { scenarios: ['checkbox-cell', 'checkbox-header'] },
  'nested-headers': { scenarios: ['nested-headers'] },
  'collapsible-headers': { scenarios: ['collapsible-headers'] },
  'nested-rows': { scenarios: ['nested-rows'] },
  'exact-row-heights': { none: 'an exact row height clips what is drawn, not what is in the accessibility tree: a reader reads the cells the grid page reads' },
  'merge-cells': { scenarios: ['merge-cells'] },
  'column-summary': { scenarios: ['column-summary'] },
  loading: { scenarios: ['loading'] },
  'empty-data': { scenarios: ['empty-data'] },
  'sheets-bar': { scenarios: ['sheets-bar', 'sheets-bar-menus'] },
  'data-provider-sheets-bar': { scenarios: ['data-provider-sheets-bar'] },
  pagination: { scenarios: ['pagination'] },
  'pivot-sidebar': { gap: 'no scenario reads the pivot view with the field pane yet: the nested pivot grid with its row groups and column groups, the switch, the search box, the field checkboxes, the zones and their pills, and the announcements of a field added, removed or moved; a scenario needs a recorded golden per reader' },
  'pivot-toolbar': { gap: 'no scenario reads the pivot view with the zone bar yet: the zone groups, their add buttons and menus, the pills and their menus (aggregation, show values as, move), and the announcements; a scenario needs a recorded golden per reader' },
  'pivot-wizard': { gap: 'no scenario reads the pivot wizard yet: the dialog and its title, the step question after a step change with the announced progress line, the field cards and their pressed state, the two radio groups, the hint of a blocked Finish, the preview table, and the done notification' },
  dialog: { scenarios: ['dialog'] },
  notification: { scenarios: ['notification'] },
  'license-bar': { scenarios: ['license-bar'] },
  'license-powered-by': { scenarios: ['license-powered-by'] },
  'license-missing-features': { scenarios: ['license-missing-features'] },
  'side-layout-slots': { none: 'the layout slots add role-less containers, borders and corner radii, nothing in the accessibility tree: a reader meets the panels\' own content, which the page owns, and the grid the grid page reads' },
  'context-menu': { scenarios: ['context-menu-checkable', 'context-menu-custom-renderer'] },
  'context-menu-submenu': { scenarios: ['context-menu-submenu', 'rtl-context-menu-submenu'] },
  'dropdown-menu': { scenarios: ['dropdown-menu', 'filters-by-value', 'column-menu-trigger'] },
  'filters-conditions': { scenarios: ['filters-by-condition'] },
  'text-editor': { scenarios: ['grid-core', 'grid-core-horizon', 'editor-rejection'] },
  'formula-builder': { scenarios: ['formula-builder', 'formula-bar'] },
  'formula-builder-suggestions': { scenarios: ['formula-builder', 'formula-suggestions'] },
  'formula-builder-function-help': { scenarios: ['formula-builder', 'formula-function-help'] },
  'formula-builder-tokens': { scenarios: ['formula-builder'] },
  'formula-builder-named-expression': { scenarios: ['formula-builder'] },
  'autocomplete-editor': { scenarios: ['autocomplete-editor'] },
  'dropdown-editor': { scenarios: ['dropdown-editor'] },
  'handsontable-editor': { scenarios: ['handsontable-editor'] },
  'multiselect-editor': { scenarios: ['multiselect-editor'] },
  'multiselect-editor-limit': { scenarios: ['multiselect-editor-limit'] },
  'multiselect-editor-no-results': { gap: 'the multiselect scenario does not type a search that matches nothing yet, so no reader has read the "No results found" text' },
  'select-editor': { scenarios: ['select-editor'] },
  'date-editor': { scenarios: ['date-editor'] },
  'datetime-editor': { scenarios: ['datetime-editor'] },
  comments: { scenarios: ['comment-editor'] },
  'freeze-bar': { scenarios: ['freeze-bar'] },
  'selection-handles': { none: 'the drag handles of a desktop selection are drawn under the pointer only, with no role, name or focus a reader meets' },
  'mobile-selection-handles': { gap: 'the touch handles a phone draws on a selection are for the mobile readers, whose lanes do not exist yet' },
  'auto-link': { scenarios: ['auto-link'] },
  'row-selection': { scenarios: ['row-selection'] },
  'async-values': { scenarios: ['async-values'] },
  'editable-headers': { scenarios: ['editable-headers'] },
  'time-editor': { scenarios: ['time-editor'] },
  'intl-date-editor': { scenarios: ['intl-date-editor'] },
  'intl-time-editor': { scenarios: ['intl-time-editor'] },
  'password-editor': { scenarios: ['password-editor'] },
  'dark-grid': { none: 'the dark color scheme changes colors, never an element, a role or a name: a reader reads the grid page\'s tree' },
  'dark-context-menu': { none: 'the dark color scheme changes colors, never an element, a role or a name: a reader reads the context menu page\'s tree' },
  'dark-dropdown-menu': { none: 'the dark color scheme changes colors, never an element, a role or a name: a reader reads the dropdown menu page\'s tree' },
  'dark-dialog': { none: 'the dark color scheme changes colors, never an element, a role or a name: a reader reads the dialog page\'s tree' },
  'rtl-grid': { scenarios: ['reading-mode-traversal-rtl'] },
  'rtl-dropdown-menu': { scenarios: ['rtl-dropdown-menu'] },
};

/**
 * The plugins and editors, by the keys of the axe coverage map (`PLUGIN_COVERAGE` and `EDITOR_COVERAGE`
 * in `a11y/coverage.mjs`, which follow the folders on disk).
 *
 * @type {Record<string, ScreenReaderCoverage>}
 */
export const SR_FEATURE_COVERAGE = {
  // Plugins.
  asyncValues: { scenarios: ['async-values'] },
  autoColumnSize: { none: 'measures column widths and draws nothing a reader meets' },
  autoLink: { scenarios: ['auto-link'] },
  autoRowHeaderSize: { none: 'measures the row header width and draws nothing a reader meets' },
  autoRowSize: { none: 'measures row heights and draws nothing a reader meets' },
  autofill: { none: 'draws a pointer-only drag handle with no role, name or focus' },
  bindRowsWithHeaders: { none: 'keeps row headers bound to their rows; a reader reads the headers the grid draws' },
  checkboxHeader: { scenarios: ['checkbox-header'] },
  collapsibleColumns: { scenarios: ['collapsible-headers'] },
  columnSorting: { scenarios: ['grid-core'] },
  columnSummary: { scenarios: ['column-summary'] },
  comments: { scenarios: ['comment-editor'] },
  contextMenu: { scenarios: ['grid-core', 'context-menu-custom-renderer', 'rtl-context-menu-submenu'] },
  copyPaste: { none: 'handles clipboard events, which announce nothing by design; its menu items read like every context menu item' },
  customBorders: { none: 'draws borders, a decoration with no role, name or text' },
  dataProvider: { scenarios: ['data-provider-sheets-bar'] },
  dialog: { scenarios: ['dialog', 'loading'] },
  dragToScroll: { none: 'scrolls the grid while a pointer drags and draws nothing a reader meets' },
  dropdownMenu: { scenarios: ['dropdown-menu', 'filters-by-value', 'filters-by-condition', 'column-menu-trigger'] },
  editableHeaders: { scenarios: ['editable-headers'] },
  emptyDataState: { scenarios: ['empty-data', 'data-provider-sheets-bar'] },
  exportFile: { none: 'writes data to a file and draws nothing a reader meets' },
  filters: { scenarios: ['filters-by-value', 'filters-by-condition'] },
  formulaBuilder: { scenarios: ['formula-builder', 'formula-bar', 'formula-suggestions', 'formula-function-help'] },
  formulas: { scenarios: ['formula-bar'] },
  freezeBar: { scenarios: ['freeze-bar'] },
  hiddenColumns: { scenarios: ['shared-demo'] },
  hiddenRows: { scenarios: ['complex-demo'] },
  importFile: { none: 'reads data from a file and draws nothing a reader meets' },
  loading: { scenarios: ['loading'] },
  manualColumnFreeze: { none: 'adds freeze items to the context menu, which read like every menu item, and moves columns; draws nothing of its own' },
  manualColumnMove: { none: 'draws a guide and a ghost only while a pointer drags a column' },
  manualColumnResize: { none: 'draws a resize handle on header hover and a guide only while a pointer drags' },
  manualRowMove: { none: 'draws a guide and a ghost only while a pointer drags a row' },
  manualRowResize: { none: 'draws a resize handle on header hover and a guide only while a pointer drags' },
  mergeCells: { scenarios: ['merge-cells'] },
  moveCells: { none: 'drags the selection by its border and draws only during the drag' },
  multiColumnSorting: { scenarios: ['shared-demo'] },
  multipleSelectionHandles: { gap: 'the phone\'s selection handles are for the mobile readers, whose lanes do not exist yet' },
  nestedHeaders: { scenarios: ['nested-headers'] },
  nestedRows: { scenarios: ['nested-rows'] },
  notification: { scenarios: ['notification', 'data-provider-sheets-bar'] },
  pagination: { scenarios: ['pagination'] },
  pivot: { gap: 'no scenario reads the pivot surfaces yet: the fields UI (pivot-sidebar and pivot-toolbar), the header menu of the pivot view, the "Create pivot table" context menu entry, the wizard dialog (pivot-wizard), and the drill-through dialog with its editable grid and its "Changes saved" announcement' },
  rowSelection: { scenarios: ['row-selection', 'row-selection-corner'] },
  search: { none: 'adds a class to matching cells and announces nothing' },
  selectionHandles: { none: 'draws pointer-only handles with no role, name or focus' },
  sheetsBar: { scenarios: ['sheets-bar', 'data-provider-sheets-bar', 'sheets-bar-menus'] },
  stretchColumns: { none: 'computes column widths and draws nothing a reader meets' },
  touchScroll: { none: 'fades the frozen overlays during a touch scroll and draws nothing a reader meets' },
  trimRows: { none: 'removes rows from the data a reader reads; draws nothing of its own' },
  undoRedo: { none: 'keeps the edit history; an undo re-renders the cells a reader reads, and its menu items read like every menu item' },
  viewState: { none: 'reads and restores the sort, filter and column state through an API, and draws nothing' },
  // Editors.
  autocompleteEditor: { scenarios: ['autocomplete-editor'] },
  checkboxEditor: { scenarios: ['checkbox-cell'] },
  dateEditor: { scenarios: ['date-editor'] },
  dropdownEditor: { scenarios: ['dropdown-editor'] },
  handsontableEditor: { scenarios: ['handsontable-editor'] },
  intlDateEditor: { scenarios: ['intl-date-editor'] },
  intlDatetimeEditor: { scenarios: ['datetime-editor'] },
  intlTimeEditor: { scenarios: ['intl-time-editor'] },
  multiSelectEditor: { scenarios: ['multiselect-editor', 'multiselect-editor-limit'] },
  numericEditor: { none: 'draws the text editor\'s textarea, which grid-core reads' },
  passwordEditor: { scenarios: ['password-editor'] },
  selectEditor: { scenarios: ['select-editor'] },
  textEditor: { scenarios: ['grid-core', 'editor-rejection'] },
  timeEditor: { scenarios: ['time-editor'] },
};

/**
 * The number of `gap` entries in both maps. It only goes down: closing a gap lowers it in the same
 * change, and a new gap fails the coverage test until another gap is closed.
 */
export const SR_GAP_LIMIT = 7;
