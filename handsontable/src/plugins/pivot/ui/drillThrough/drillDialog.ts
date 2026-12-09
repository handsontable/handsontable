import type { HotInstance } from '../../../../core/types';
import { GRID_SCOPE } from '../../../../shortcuts/contexts/constants';
import { createButton } from '../../../../utils/ui/controls/button';
import type { ButtonHandle } from '../../../../utils/ui/controls/types';
import { applyNestedGridTheme, createNestedGrid } from '../../grid/nestedGrid';
import type { CellSource } from '../../types';
import { createIconButton } from '../common/controls';
import { fieldLabel } from '../common/labels';
import type { PivotUiContext } from '../context';
import { DirtyTracker, createDraft, diff, prefill } from './draft';
import type { DraftRow } from './draft';

/**
 * The part of the Dialog plugin of the source grid the drill-through uses.
 */
export interface DialogApi {
  enabled: boolean;
  show(options: Record<string, unknown>): void;
  hide(): void;
  isVisible(): boolean;
}

/**
 * A column definition of the source grid.
 */
type ColumnSettings = Record<string, unknown> & { data?: unknown; title?: unknown; width?: unknown };

/**
 * The block of the dialog content, and the class the dialog itself takes.
 */
const BLOCK = 'ht-pivot-drill';

export const DIALOG_CLASS = 'ht-pivot-drill-dialog';

/**
 * The row items of the context menu of the draft grid.
 */
const CONTEXT_MENU_ITEMS = ['row_above', 'row_below', 'remove_row'];

/**
 * The group of the Escape shortcut of the draft grid.
 */
const SHORTCUT_GROUP = 'pivot.drillThrough.draft';

/**
 * Returns the column of the draft grid for `field`: the column definition of the source grid with
 * that `data` (type, format, validator, `readOnly`), titled with its own title, the header of the
 * source grid, or the field label, and as wide as the source column, so AutoColumnSize never scans
 * the draft rows.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {string} field The field key.
 * @returns {object}
 */
function columnFor(ctx: PivotUiContext, field: string): ColumnSettings {
  const { hot, controller } = ctx;
  const settings = hot.getSettings() as unknown as Record<string, unknown>;
  const columns = Array.isArray(settings.columns) ? settings.columns as ColumnSettings[] : [];
  const index = columns.findIndex(column => column.data === field);
  const definition = index >= 0 ? columns[index] as ColumnSettings : { data: field };
  const headers = Array.isArray(settings.colHeaders) ? settings.colHeaders as unknown[] : [];
  const title = definition.title ?? (index >= 0 ? headers[index] : undefined)
    ?? fieldLabel(field, controller.getFields());
  const width = definition.width ?? (index >= 0 ? hot.getColWidth(hot.toVisualColumn(index)) : undefined);

  return { ...definition, data: field, title, ...(width === undefined ? {} : { width }) };
}

/**
 * The cell of the pivot view the dialog was opened from. It takes the focus back on close.
 */
export interface DrillCell {
  row: number;
  column: number;
}

/**
 * One open drill-through dialog, shown with the Dialog plugin of the source grid. It holds a draft
 * (copies of the source rows of the cell, the shown fields only) in a nested grid. Save commits the
 * difference through `controller.commitSourceChanges()`; Cancel, the close button, and Escape discard
 * the draft.
 */
export class DrillDialog {
  /**
   * The context of the pivot UI.
   *
   * @type {PivotUiContext}
   */
  #ctx: PivotUiContext;
  /**
   * The Dialog plugin of the source grid.
   *
   * @type {DialogApi}
   */
  #dialog: DialogApi;
  /**
   * The cell the dialog was opened from.
   *
   * @type {DrillCell}
   */
  #cell: DrillCell;
  /**
   * The source of that cell.
   *
   * @type {CellSource}
   */
  #source: CellSource;
  /**
   * Tells whether the draft differs from the opened rows.
   *
   * @type {DirtyTracker}
   */
  #dirty: DirtyTracker;
  /**
   * The draft rows: the data array of the draft grid, changed in place by it.
   *
   * @type {DraftRow[]}
   */
  #rows: DraftRow[];
  /**
   * The content element of the dialog.
   *
   * @type {HTMLElement}
   */
  #content: HTMLElement;
  /**
   * The element of the row count.
   *
   * @type {HTMLElement}
   */
  #count: HTMLElement;
  /**
   * The element the draft grid is built in. It is the Tab stop of the grid while the focus is
   * outside it.
   *
   * @type {HTMLElement}
   */
  #gridHost: HTMLElement;
  /**
   * The buttons of the dialog.
   *
   * @type {ButtonHandle[]}
   */
  #buttons: ButtonHandle[] = [];
  /**
   * The Save button.
   *
   * @type {ButtonHandle}
   */
  #save: ButtonHandle;
  /**
   * The Add row button, shown for an empty draft only.
   *
   * @type {ButtonHandle}
   */
  #addRow: ButtonHandle;
  /**
   * The draft grid.
   *
   * @type {HotInstance}
   */
  #grid: HotInstance;
  /**
   * The removers of the DOM listeners.
   *
   * @type {Function[]}
   */
  #removeListeners: (() => void)[] = [];
  /**
   * What closing does with the draft.
   *
   * @type {'save' | 'cancel'}
   */
  #outcome: 'save' | 'cancel' = 'cancel';
  /**
   * Whether the cell of the pivot view takes the focus on close.
   *
   * @type {boolean}
   */
  #restoreFocus = true;
  /**
   * Whether the dialog is open.
   *
   * @type {boolean}
   */
  #open = true;
  /**
   * Runs once the dialog closed.
   *
   * @type {Function}
   */
  #onClose: () => void;

  /**
   * @param {PivotUiContext} ctx The context of the pivot UI.
   * @param {DialogApi} dialog The Dialog plugin of the source grid.
   * @param {CellSource} source The source of the cell.
   * @param {DrillCell} cell The cell the dialog opens from.
   * @param {Function} onClose Runs once the dialog closed.
   */
  constructor(ctx: PivotUiContext, dialog: DialogApi, source: CellSource, cell: DrillCell, onClose: () => void) {
    const { hot, labels, eventManager } = ctx;
    const { rootDocument } = hot;

    this.#ctx = ctx;
    this.#dialog = dialog;
    this.#cell = cell;
    this.#source = source;
    this.#onClose = onClose;
    this.#dirty = new DirtyTracker(source.physicalRows.length);

    const titleId = ctx.createId('drill-title');
    const header = this.#element('div', 'header');
    const title = this.#element('h2', 'title', source.title);
    const footer = this.#element('div', 'footer');
    const close = createIconButton(ctx, { icon: 'chipClose', label: labels.close, className: `${BLOCK}__close` });
    const cancel = createButton({
      ...ctx.ui, label: labels.cancel, variant: 'secondary', className: `${BLOCK}__cancel`,
    });

    this.#content = this.#element('div');
    this.#content.className = `${BLOCK} handsontable`;
    this.#count = this.#element('p', 'count');
    this.#gridHost = this.#element('div', 'grid');
    this.#addRow = createButton({
      ...ctx.ui, label: labels.addRow, variant: 'secondary', className: `${BLOCK}__add-row`,
    });
    this.#save = createButton({ ...ctx.ui, label: labels.save, variant: 'primary', className: `${BLOCK}__save` });
    this.#buttons = [close, cancel, this.#addRow, this.#save];

    title.id = titleId;
    this.#gridHost.tabIndex = 0;

    if (hot.getSettings().ariaTags) {
      this.#gridHost.setAttribute('role', 'group');
      this.#gridHost.setAttribute('aria-labelledby', titleId);
    }

    header.append(title, close.element);
    footer.append(this.#addRow.element, cancel.element, this.#save.element);
    this.#content.append(header, this.#count, this.#gridHost, footer);

    close.onActivate(() => this.close());
    cancel.onActivate(() => this.close());
    this.#save.onActivate(() => this.save());
    this.#addRow.onActivate(() => this.#onAddRow());
    this.#removeListeners.push(
      eventManager.addEventListener(this.#gridHost, 'focusin', this.#onGridFocusIn),
      eventManager.addEventListener(this.#gridHost, 'focusout', this.#onGridFocusOut),
      // After the listener of the focus scope manager of the source grid, which sits on the same
      // element and was added when the source grid was built.
      eventManager.addEventListener(rootDocument.documentElement, 'click', this.#onDocumentClick),
    );
    hot.addHook('afterDialogHide', this.#onHide);

    // Shown first, so the draft grid measures a laid-out container.
    dialog.show({
      content: this.#content,
      closable: true,
      customClassName: DIALOG_CLASS,
      background: 'semi-transparent',
      contentBackground: true,
      a11y: { role: 'dialog', ariaLabel: source.title, ariaLabelledby: titleId, ariaDescribedby: '' },
    });

    // The draft grid edits the only copy of the source rows; the opened values are read again from
    // the source grid on Save (it cannot change while the dialog is open).
    this.#rows = this.#openedRows();
    this.#grid = this.#createGrid();
    this.#refresh();
    this.#focusStart();
  }

  /**
   * The draft grid.
   *
   * @returns {HotInstance}
   */
  get grid(): HotInstance {
    return this.#grid;
  }

  /**
   * The content element of the dialog.
   *
   * @returns {HTMLElement}
   */
  get element(): HTMLElement {
    return this.#content;
  }

  /**
   * Returns the draft rows as they are now.
   *
   * @returns {DraftRow[]}
   */
  getDraft(): DraftRow[] {
    return this.#rows.map(row => ({ ...row }));
  }

  /**
   * Commits the draft (when it differs from the opened rows) and closes the dialog.
   */
  save(): void {
    if (!this.#open || !this.#dirty.isDirty()) {
      return;
    }

    this.#outcome = 'save';
    this.#hide();
  }

  /**
   * Closes the dialog and discards the draft. Does nothing once the dialog is closing or closed.
   *
   * @param {object} [options] The options.
   * @param {boolean} [options.restoreFocus=true] `false` leaves the focus alone (a teardown).
   */
  close({ restoreFocus = true }: { restoreFocus?: boolean } = {}): void {
    // Already closing (the config change of a Save lands here): keep its outcome and focus restore.
    if (!this.#open) {
      return;
    }

    this.#outcome = 'cancel';
    this.#restoreFocus = restoreFocus;
    this.#hide();
  }

  /**
   * Creates an element of the dialog content.
   *
   * @param {string} tag The tag name.
   * @param {string} [name] The element name within the block.
   * @param {string} [text] The text content.
   * @returns {HTMLElement}
   */
  #element(tag: string, name?: string, text?: string): HTMLElement {
    const element = this.#ctx.hot.rootDocument.createElement(tag);

    if (name !== undefined) {
      element.className = `${BLOCK}__${name}`;
    }

    if (text !== undefined) {
      element.textContent = text;
    }

    return element;
  }

  /**
   * Returns a new draft copy of the source rows of the cell, as they are in the source grid now.
   *
   * @returns {DraftRow[]}
   */
  #openedRows(): DraftRow[] {
    const { hot } = this.#ctx;
    const source = this.#source;

    return createDraft(
      source, source.physicalRows.map(row => hot.getSourceDataAtRow(row) as Record<string, unknown>)
    );
  }

  /**
   * Returns the draft row objects at the visual rows `from` … `from + amount - 1`. The draft grid
   * edits, inserts into, and removes from its `data` array in place.
   *
   * @param {number} from The first visual row.
   * @param {number} amount The number of rows.
   * @returns {DraftRow[]}
   */
  #rowsAt(from: number, amount: number): DraftRow[] {
    return Array.from(
      { length: amount }, (_, offset) => this.#rows[this.#grid.toPhysicalRow(from + offset)] as DraftRow
    );
  }

  /**
   * Builds the draft grid.
   *
   * @returns {HotInstance}
   */
  #createGrid(): HotInstance {
    const { hot } = this.#ctx;
    const source = this.#source;
    const grid = createNestedGrid(hot, this.#gridHost, {
      data: this.#rows,
      // New rows (Add row, the inserts of the context menu) start from the path values of the cell.
      dataSchema: prefill(source),
      columns: source.fields.map(field => columnFor(this.#ctx, field)),
      colHeaders: true,
      rowHeaders: true,
      // A nested grid has no portal of its own: its menu goes to the portal of the source grid,
      // which carries the theme.
      contextMenu: { items: CONTEXT_MENU_ITEMS, uiContainer: hot.rootPortalElement },
      // A click on the title, the count, or the footer keeps the selection of the draft.
      outsideClickDeselects: false,
      // Tab leaves the grid for the buttons of the dialog; the arrow keys move between the cells.
      tabNavigation: false,
      width: '100%',
      height: '100%',
      // The columns carry the widths of the source grid. AutoColumnSize would measure every visible
      // column again on each full render, formatting every draft value.
      autoColumnSize: false,
      // A few narrow columns still fill the dialog.
      stretchH: 'all',
    });

    // The color scheme and the density of the source grid are written under its scope class.
    applyNestedGridTheme(hot, grid, hot.getCurrentThemeName());
    grid.addHook('afterChange', this.#onChange);
    grid.addHook('afterCreateRow', this.#onCreateRow);
    grid.addHook('beforeRemoveRow', this.#onBeforeRemoveRow);
    grid.addHook('afterRemoveRow', this.#onRemoveRow);
    grid.getShortcutManager().getContext(GRID_SCOPE)?.addShortcut({
      keys: [['Escape']],
      // The shortcuts of the Dialog plugin run while the source grid listens, and the draft grid
      // listens while the focus is in it.
      callback: () => this.close(),
      runOnlyIf: () => !grid.getActiveEditor()?.isOpened(),
      group: SHORTCUT_GROUP,
    });

    return grid;
  }

  /**
   * The focus came into the draft grid, or onto its Tab stop. The grid takes the keyboard, and the
   * Tab stop steps aside so Shift+Tab leaves the grid.
   *
   * @param {FocusEvent} event The `focusin` event.
   */
  #onGridFocusIn = (event: Event): void => {
    const grid = this.#grid;

    if (!this.#open || !grid) {
      return;
    }

    this.#gridHost.tabIndex = -1;

    if (event.target !== this.#gridHost) {
      grid.listen();

      return;
    }

    if (grid.countRows() === 0 || grid.countCols() === 0) {
      return;
    }

    const last = grid.getSelectedRangeLast()?.highlight;

    grid.selectCell(Math.max(last?.row ?? 0, 0), Math.max(last?.col ?? 0, 0));
    grid.listen();
  };

  /**
   * The focus left the draft grid for another part of the dialog: the source grid takes the keyboard
   * back, so the Tab cycle and Escape of the Dialog plugin run, and Enter on a button edits no cell.
   *
   * @param {FocusEvent} event The `focusout` event.
   */
  #onGridFocusOut = (event: Event): void => {
    const next = (event as FocusEvent).relatedTarget as Node | null;

    if (!this.#open || !next || this.#gridHost.contains(next)) {
      return;
    }

    this.#gridHost.tabIndex = 0;

    if (this.#content.contains(next)) {
      this.#grid?.unlisten();
      this.#ctx.hot.listen();
    }
  };

  /**
   * The focus scope manager of the source grid makes the source grid listen on every click inside
   * its dialog, which takes the keyboard from the draft grid. A click in the draft grid hands it
   * back.
   *
   * @param {MouseEvent} event The `click` event.
   */
  #onDocumentClick = (event: Event): void => {
    const target = event.target as Node | null;

    if (this.#open && target && this.#gridHost.contains(target) && this.#grid?.getSelectedLast()) {
      this.#grid.listen();
    }
  };

  /**
   * Records the previous value of each changed cell (the first change of a cell is its opened value).
   *
   * @param {Array[]|null} changes The changes.
   * @param {string} changeSource The source of the change.
   */
  #onChange = (changes: [number, string | number, unknown, unknown][] | null, changeSource: string): void => {
    if (changeSource === 'loadData' || !changes || !this.#grid) {
      return;
    }

    changes.forEach(([row, prop, previous]) => {
      this.#dirty.edit(this.#rows[this.#grid.toPhysicalRow(row)] as DraftRow, String(prop), previous);
    });
    this.#refresh();
  };

  /**
   * Records the rows the draft grid created.
   *
   * @param {number} index The first visual row.
   * @param {number} amount The number of rows.
   */
  #onCreateRow = (index: number, amount: number): void => {
    this.#dirty.insert(this.#rowsAt(index, amount));
    this.#refresh();
  };

  /**
   * Records the rows the draft grid is about to remove.
   *
   * @param {number} _index The first visual row.
   * @param {number} _amount The number of rows.
   * @param {number[]} physicalRows The physical rows.
   */
  #onBeforeRemoveRow = (_index: number, _amount: number, physicalRows: number[]): void => {
    this.#dirty.remove(physicalRows.map(row => this.#rows[row] as DraftRow));
  };

  /**
   * After the last row goes, nothing in the draft grid can take the focus; Add row (now shown) takes
   * it.
   */
  #onRemoveRow = (): void => {
    this.#refresh();

    if (this.#open && this.#grid && this.#grid.countRows() === 0) {
      this.#grid.deselectCell();
      this.#grid.unlisten();
      this.#ctx.hot.listen();
      this.#addRow.control.focus();
    }
  };

  /**
   * Updates the row count, Save, and Add row. It runs on every edit.
   */
  #refresh(): void {
    // The hooks of the grid fire while it is being built (before `#grid` is set) and after teardown.
    if (!this.#open || !this.#grid) {
      return;
    }

    const rows = this.#grid.countSourceRows();

    this.#count.textContent = this.#ctx.labels.sourceRows(rows);
    this.#save.setDisabled(!this.#dirty.isDirty());
    // Rows are added and removed through the context menu of a row; Add row is there for an empty
    // draft, which has no row to open that menu from.
    this.#addRow.element.hidden = rows > 0;
  }

  /**
   * Adds a row to the draft and selects its first cell.
   */
  #onAddRow(): void {
    const grid = this.#grid;

    grid.alter('insert_row_below');
    grid.selectCell(grid.countRows() - 1, 0);
    grid.listen();
  }

  /**
   * Moves the focus into the dialog: to the first cell of the draft, or to Add row for an empty one.
   */
  #focusStart(): void {
    if (this.#grid.countRows() > 0) {
      this.#grid.selectCell(0, 0);
      this.#grid.listen();
    } else {
      this.#addRow.control.focus();
    }
  }

  /**
   * Hides the dialog.
   */
  #hide(): void {
    if (this.#dialog.enabled && this.#dialog.isVisible()) {
      this.#dialog.hide();
    }

    // A dialog another caller replaced, or a plugin that is going away, sends no hide for this one.
    this.#onHide();
  }

  /**
   * The dialog hid: commits or drops the draft, and releases everything.
   */
  #onHide = (): void => {
    if (!this.#open) {
      return;
    }

    const { hot, controller } = this.#ctx;
    // The only full comparison: on Save.
    const changes = this.#outcome === 'save' ? diff(this.getDraft(), this.#openedRows()) : null;

    this.#open = false;
    hot.removeHook('afterDialogHide', this.#onHide);
    this.#removeListeners.forEach(remove => remove());
    this.#removeListeners = [];
    this.#buttons.forEach(button => button.destroy());
    this.#buttons = [];
    this.#grid.destroy();
    // The hidden dialog keeps its last content; this one is dead (destroyed buttons and grid).
    this.#content.remove();

    if (changes) {
      controller.commitSourceChanges(changes);
      this.#ctx.announce(this.#ctx.labels.announce.sourceSaved());
    }

    this.#onClose();

    if (this.#restoreFocus) {
      this.#focusCell();
    }
  };

  /**
   * Gives the focus back to the cell of the pivot view (clamped: a Save may have made the view
   * smaller).
   */
  #focusCell(): void {
    const { hot, controller } = this.#ctx;

    if (hot.isDestroyed || !controller.isPivotOn()) {
      return;
    }

    const view = controller.getGrids().pivot;

    if (view.isDestroyed || view.countRows() === 0 || view.countCols() === 0) {
      return;
    }

    view.selectCell(
      Math.min(this.#cell.row, view.countRows() - 1), Math.min(this.#cell.column, view.countCols() - 1)
    );
    view.listen();
  }
}
