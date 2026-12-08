/**
 * Registry mapping plugin keys to their class types.
 * Used by HotInstance.getPlugin() to provide a typed return value.
 *
 * Keeping all plugin imports in one place avoids polluting src/common.ts
 * with 40+ plugin-specific import statements.
 */
import type { AsyncValues } from './asyncValues';
import type { AutoColumnSize } from './autoColumnSize';
import type { Autofill } from './autofill';
import type { AutoLink } from './autoLink';
import type { AutoRowSize } from './autoRowSize';
import type { BindRowsWithHeaders } from './bindRowsWithHeaders';
import type { CollapsibleColumns } from './collapsibleColumns';
import type { ColumnSorting } from './columnSorting';
import type { ColumnSummary } from './columnSummary';
import type { Comments } from './comments';
import type { ContextMenu } from './contextMenu';
import type { CopyPaste } from './copyPaste';
import type { CustomBorders } from './customBorders';
import type { DataProvider } from './dataProvider';
import type { Dialog } from './dialog';
import type { DragToScroll } from './dragToScroll';
import type { DropdownMenu } from './dropdownMenu';
import type { EmptyDataState } from './emptyDataState';
import type { ExportFile } from './exportFile';
import type { Filters } from './filters';
import type { FormulaBuilder } from './formulaBuilder';
import type { Formulas } from './formulas';
import type { FreezeBar } from './freezeBar';
import type { HiddenColumns } from './hiddenColumns';
import type { HiddenRows } from './hiddenRows';
import type { ImportFile } from './importFile';
import type { Loading } from './loading';
import type { ManualColumnFreeze } from './manualColumnFreeze';
import type { ManualColumnMove } from './manualColumnMove';
import type { ManualColumnResize } from './manualColumnResize';
import type { ManualRowMove } from './manualRowMove';
import type { ManualRowResize } from './manualRowResize';
import type { MergeCells } from './mergeCells';
import type { MoveCells } from './moveCells';
import type { MultiColumnSorting } from './multiColumnSorting';
import type { MultipleSelectionHandles } from './multipleSelectionHandles';
import type { NestedHeaders } from './nestedHeaders';
import type { NestedRows } from './nestedRows';
import type { Notification } from './notification';
import type { Pagination } from './pagination';
import type { RowSelection } from './rowSelection';
import type { CheckboxHeader } from './checkboxHeader';
import type { EditableHeaders } from './editableHeaders';
import type { Search } from './search';
import type { SheetsBar } from './sheetsBar';
import type { SelectionHandles } from './selectionHandles';
import type { StretchColumns } from './stretchColumns';
import type { TouchScroll } from './touchScroll';
import type { TrimRows } from './trimRows';
import type { UndoRedo } from './undoRedo';
import type { ValidationMessages } from './validationMessages';
import type { ViewState } from './viewState';

/**
 * Maps plugin keys (as passed to getPlugin()) to their plugin class types.
 * Extend this interface via module augmentation when adding new plugins.
 */
export interface PluginTypeMap {
  asyncValues: AsyncValues;
  autoColumnSize: AutoColumnSize;
  autofill: Autofill;
  autoLink: AutoLink;
  autoRowSize: AutoRowSize;
  bindRowsWithHeaders: BindRowsWithHeaders;
  collapsibleColumns: CollapsibleColumns;
  columnSorting: ColumnSorting;
  columnSummary: ColumnSummary;
  comments: Comments;
  contextMenu: ContextMenu;
  copyPaste: CopyPaste;
  customBorders: CustomBorders;
  dataProvider: DataProvider;
  dialog: Dialog;
  dragToScroll: DragToScroll;
  dropdownMenu: DropdownMenu;
  emptyDataState: EmptyDataState;
  exportFile: ExportFile;
  filters: Filters;
  formulaBuilder: FormulaBuilder;
  formulas: Formulas;
  freezeBar: FreezeBar;
  hiddenColumns: HiddenColumns;
  hiddenRows: HiddenRows;
  importFile: ImportFile;
  loading: Loading;
  manualColumnFreeze: ManualColumnFreeze;
  manualColumnMove: ManualColumnMove;
  manualColumnResize: ManualColumnResize;
  manualRowMove: ManualRowMove;
  manualRowResize: ManualRowResize;
  mergeCells: MergeCells;
  moveCells: MoveCells;
  multiColumnSorting: MultiColumnSorting;
  multipleSelectionHandles: MultipleSelectionHandles;
  nestedHeaders: NestedHeaders;
  nestedRows: NestedRows;
  notification: Notification;
  pagination: Pagination;
  rowSelection: RowSelection;
  checkboxHeader: CheckboxHeader;
  editableHeaders: EditableHeaders;
  search: Search;
  selectionHandles: SelectionHandles;
  sheetsBar: SheetsBar;
  stretchColumns: StretchColumns;
  touchScroll: TouchScroll;
  trimRows: TrimRows;
  undoRedo: UndoRedo;
  validationMessages: ValidationMessages;
  viewState: ViewState;
}
