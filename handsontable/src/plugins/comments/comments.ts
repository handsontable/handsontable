import {
  addClass,
  closest,
  eventTargetEl,
  hasClass,
  isHTMLElement,
} from '../../helpers/dom/element';
import { stopImmediatePropagation } from '../../helpers/dom/event';
import { deepClone, deepExtend } from '../../helpers/object';
import { CellRange } from '../../3rdparty/walkontable/src';
import { BasePlugin } from '../base';
import { throwWithCause } from '../../helpers/errors';
import { isRootInstance } from '../../utils/rootInstance';
import { GRID_SCOPE } from '../../shortcuts/contexts/constants';
import { isFocusScopeEnabled } from '../../focusManager/scopeManager';
import CommentEditor from './commentEditor';
import { CommentResize } from './commentResize';
import { getEditorAnchorHeight } from './utils';
import {
  META_COMMENT,
  META_COMMENT_VALUE,
  META_STYLE,
  META_READONLY,
  type CommentMeta,
} from './constants';
import {
  CELL_POPUP_RANK,
  addCellPopup,
  type CellPopupHandle,
  type CellPopupMeasure,
  type CellPopupRefreshReason,
  type CellPopupWrite,
} from '../../utils/ui/popup/cellPopupController';
import { isSamePopupCell, type PopupCell } from '../../utils/ui/popup/cellSources';
import {
  linkPopupDescription,
  unlinkPopupDescription,
  writePopupDescription,
} from '../../utils/ui/popup/describedBy';
import { formatReaderText } from '../../core/validationMessages/message';
import { COMMENTS_DESCRIPTION_TITLE } from '../../i18n/constants';
import addEditCommentItem from './contextMenuItem/addEditComment';
import removeCommentItem from './contextMenuItem/removeComment';
import readOnlyCommentItem from './contextMenuItem/readOnlyComment';
import { registerMenuEntries } from '../../utils/menu/menuEntries';
import { returnFocusToGrid } from '../../utils/menu/menu/utils';
import type { default as CellCoords } from '../../3rdparty/walkontable/src/cell/coords';
import { LICENSE } from './feature.generated';
import { COMMENT_EDITOR_PHRASES, getCellInputName } from '../../utils/cellInputName';
import { createControlId } from '../../utils/ui/controls/ids';

/**
 * The class name of the hidden copy of the shown comment's text that the cell's `aria-describedby` points at.
 */
const DESCRIPTION_CLASS_NAME = 'htCommentText';

export const PLUGIN_KEY = 'comments';
export const PLUGIN_PRIORITY = 60;

// The keys live in `constants.ts`, so `utils.ts` and the menu items read them without importing the
// plugin, which imports both. Re-exported here, where they have always been importable from.
export {
  META_COMMENT,
  META_COMMENT_VALUE,
  META_STYLE,
  META_READONLY,
  type CommentObject,
} from './constants';

/**
 * Checks if a value is a CommentMeta object.
 *
 * @param {unknown} value The value to check.
 * @returns {boolean}
 */
function isCommentMeta(value: unknown): value is CommentMeta {
  return value !== null && typeof value === 'object';
}

/**
 * Represents the range object used by the Comments plugin.
 */
interface CommentRange {
  from?: CellCoords;
  to?: CellCoords;
}
const SHORTCUTS_GROUP = PLUGIN_KEY;
const SHORTCUTS_CONTEXT_NAME = `plugin:${PLUGIN_KEY}`;
/**
 * The lines of text the editor keeps when a stack of popups on its cell runs out of room.
 */
const MIN_STACKED_EDITOR_LINES = 2;

/**
 * @plugin Comments
 * @class Comments
 *
 * @description
 * This plugin allows setting and managing cell comments by either an option in the context menu or with the use of
 * the API.
 *
 * To enable the plugin, you'll need to set the comments property of the config object to `true`:
 * ```js
 * comments: true
 * ```
 *
 * or an object with extra predefined plugin config:
 *
 * ```js
 * comments: {
 *   displayDelay: 1000,
 *   readOnly: true,
 *   style: {
 *     width: 300,
 *     height: 100
 *   }
 * }
 * ```
 *
 * To add comments at the table initialization, define the `comment` property in the `cell` config array as in an example below.
 *
 * @example
 * ::: only-for javascript
 * ```js
 * const hot = new Handsontable(document.getElementById('example'), {
 *   data: getData(),
 *   comments: true,
 *   cell: [
 *     {row: 1, col: 1, comment: {value: 'Foo'}},
 *     {row: 2, col: 2, comment: {value: 'Bar'}}
 *   ]
 * });
 *
 * // Access to the Comments plugin instance:
 * const commentsPlugin = hot.getPlugin('comments');
 *
 * // Manage comments programmatically:
 * commentsPlugin.setCommentAtCell(1, 6, 'Comment contents');
 * commentsPlugin.showAtCell(1, 6);
 * commentsPlugin.removeCommentAtCell(1, 6);
 *
 * // You can also set range once and use proper methods:
 * commentsPlugin.setRange({from: {row: 1, col: 6}});
 * commentsPlugin.setComment('Comment contents');
 * commentsPlugin.show();
 * commentsPlugin.removeComment();
 * ```
 * :::
 *
 * ::: only-for react
 * ```jsx
 * const hotRef = useRef(null);
 *
 * ...
 *
 * <HotTable
 *   ref={hotRef}
 *   data={getData()}
 *   comments={true}
 *   cell={[
 *     {row: 1, col: 1, comment: {value: 'Foo'}},
 *     {row: 2, col: 2, comment: {value: 'Bar'}}
 *   ]}
 * />
 *
 * // Access to the Comments plugin instance:
 * const hot = hotRef.current.hotInstance;
 * const commentsPlugin = hot.getPlugin('comments');
 *
 * // Manage comments programmatically:
 * commentsPlugin.setCommentAtCell(1, 6, 'Comment contents');
 * commentsPlugin.showAtCell(1, 6);
 * commentsPlugin.removeCommentAtCell(1, 6);
 *
 * // You can also set range once and use proper methods:
 * commentsPlugin.setRange({from: {row: 1, col: 6}});
 * commentsPlugin.setComment('Comment contents');
 * commentsPlugin.show();
 * commentsPlugin.removeComment();
 * ```
 * :::
 *
 * ::: only-for angular
 * ```ts
 * import { AfterViewInit, Component, ViewChild } from "@angular/core";
 * import {
 *   GridSettings,
 *   HotTableModule,
 *   HotTableComponent,
 * } from "@handsontable/angular-wrapper";
 *
 * `@Component`({
 *   selector: "app-example",
 *   standalone: true,
 *   imports: [HotTableModule],
 *   template: ` <div>
 *     <hot-table [settings]="gridSettings" />
 *   </div>`,
 * })
 * export class ExampleComponent implements AfterViewInit {
 *   `@ViewChild`(HotTableComponent, { static: false })
 *   readonly hotTable!: HotTableComponent;
 *
 *   readonly gridSettings = <GridSettings>{
 *     data: this.getData(),
 *     comments: true,
 *     cell: [
 *       { row: 1, col: 1, comment: { value: "Foo" } },
 *       { row: 2, col: 2, comment: { value: "Bar" } },
 *     ],
 *   };
 *
 *   ngAfterViewInit(): void {
 *     // Access to plugin instance:
 *     const hot = this.hotTable.hotInstance;
 *     const commentsPlugin = hot.getPlugin("comments");
 *
 *     // Manage comments programmatically:
 *     commentsPlugin.setCommentAtCell(1, 6, "Comment contents");
 *     commentsPlugin.showAtCell(1, 6);
 *     commentsPlugin.removeCommentAtCell(1, 6);
 *
 *     // You can also set range once and use proper methods:
 *     commentsPlugin.setRange({ from: { row: 1, col: 6 } });
 *     commentsPlugin.setComment("Comment contents");
 *     commentsPlugin.show();
 *   }
 *
 *   private getData(): Array<*> {
 *     // get some data
 *   }
 * }
 * ```
 * :::
 */
export class Comments extends BasePlugin {
  /**
   * Returns the plugin key used to identify this plugin in Handsontable settings.
   */
  static get PLUGIN_KEY() {
    return PLUGIN_KEY;
  }

  /**
   * Returns the priority order used to determine the order in which plugins are initialized.
   */
  static get PLUGIN_PRIORITY() {
    return PLUGIN_PRIORITY;
  }

  /**
   * Returns the license token of the plugin, its display name, where it is checked, and the tokens it
   * requires.
   */
  static get LICENSE() {
    return LICENSE;
  }

  /**
   * Returns the default settings applied when the plugin is enabled without explicit configuration.
   */
  static get DEFAULT_SETTINGS() {
    return {
      displayDelay: 250,
    };
  }

  /**
   * Current cell range, an object with `from` property, with `row` and `col` properties (e.q. `{from: {row: 1, col: 6}}`).
   *
   * @type {object}
   */
  range: CommentRange = {};
  /**
   * Instance of {@link CommentEditor}.
   *
   * @type {CommentEditor}
   */
  #editor: CommentEditor | null = null;
  /**
   * The comment's place in the cell popup controller (`addCellPopup()`), which decides when the comment shows for
   * the pointer and the selection, places it, and hides it.
   *
   * @type {CellPopupHandle|null}
   */
  #handle: CellPopupHandle | null = null;
  /**
   * The editor's size the last measure read, before the placement capped it.
   *
   * @type {{width: number, height: number}}
   */
  #measuredSize = { width: 0, height: 0 };
  /**
   * The hidden element in the grid's root element that holds the shown comment's text for the cell's ARIA link.
   *
   * @type {HTMLElement|null}
   */
  #description: HTMLElement | null = null;
  /**
   * The cell element the ARIA link was written on, while it holds it.
   *
   * @type {HTMLTableCellElement|null}
   */
  #linkedCell: HTMLTableCellElement | null = null;

  /**
   * The ways to resize the editor without dragging its grip: the arrow keys, and "click, then click".
   *
   * @type {CommentResize|null}
   */
  #resize: CommentResize | null = null;
  /**
   * Prevents showing/hiding editor that reacts on the logic triggered by the "mouseover" events.
   *
   * @type {boolean}
   */
  #preventEditorAutoSwitch = false;
  /**
   * Prevents hiding editor when the table viewport is scrolled and that scroll is triggered by the
   * keyboard shortcut that insert or edits the comment.
   *
   * @type {boolean}
   */
  #preventEditorHiding = false;
  /**
   * Prevents saving the comment value when the editor is blurred.
   *
   * @type {boolean}
   */
  #preventEditorSaveOnBlur = false;
  /**
   * Holds the comment value before it's actually saved to the cell meta.
   *
   * @type {string}
   */
  #commentValueBeforeSave = '';
  /**
   * The comment of the open editor's cell right before an undo or a redo, so the editor is left as it
   * is when the step did not touch that comment.
   */
  #commentBeforeUndoRedo: string | undefined = undefined;
  /**
   * Checks if the plugin is enabled in the handsontable settings. This method is executed in {@link Hooks#beforeInit}
   * hook and if it returns `true` then the {@link Comments#enablePlugin} method is called.
   *
   * @returns {boolean}
   */
  isEnabled(): boolean {
    return !!this.hot.getSettings()[PLUGIN_KEY];
  }

  /**
   * Enables the plugin functionality for this Handsontable instance. The pointer, the selection, Escape, the
   * scrolls, the cell editor, the theme, `loadData()`, undo and redo belong to the cell popup controller
   * (`utils/ui/popup/cellPopupController.ts`), for the comment and the error popup of its cell together. The
   * comment gives it its content, its element and its size, and keeps its own edit mode.
   */
  enablePlugin(): void {
    if (this.enabled) {
      return;
    }

    if (!this.#editor) {
      this.#editor = new CommentEditor(this.hot.rootDocument, this.hot.isRtl(), this.hot.rootPortalElement, {
        id: createControlId(this.hot, 'comment'),
        ariaTags: Boolean(this.hot.getSettings().ariaTags),
      });
      this.#editor?.addLocalHook('resize',
        (width: number, height: number) => this.#onEditorResize(width, height));
      this.#resize = new CommentResize(this.hot, this.#editor);
    }

    registerMenuEntries(this, () => this.#createMenuEntries(), { contextMenu: {} });
    this.addHook('afterRenderer',
      (TD: HTMLTableCellElement, row: number, col: number, prop: string | number,
       value: unknown, cellProperties: Record<string, unknown>) =>
        this.#onAfterRenderer(TD, cellProperties));
    this.#handle = addCellPopup(this.hot, CELL_POPUP_RANK.comment, {
      hasContent: cell => !!this.getCommentAtCell(cell.row, cell.col),
      onHiddenCell: 'anchor',
      keepsMinHeight: false,
      hoverDelay: () => this.getSetting<number>('displayDelay'),
      getElement: () => (this.#editor?.getEditorElement() as HTMLElement | undefined) ?? null,
      open: cell => this.#openEditor(cell),
      close: () => this.#closeEditor(),
      measure: cell => this.#measureEditor(cell),
      write: place => this.#writeEditor(place),
      refresh: (cell, shownBy, reason) => this.#refreshEditorContent(cell, reason),
      beforeUndoRedo: this.#onBeforeUndoRedo,
      isEditing: () => !!this.#editor?.isFocused() || this.#preventEditorHiding,
      isPointerHeld: () => this.#preventEditorAutoSwitch,
    });
    this.addHook('afterDocumentKeyDown', this.#onAfterDocumentKeyDown);
    this.addHook('beforeCompositionStart', this.#onAfterDocumentKeyDown);

    this.registerShortcuts();
    this.registerListeners();
    super.enablePlugin();
  }

  /**
   * Updates the plugin's state.
   *
   * This method is executed when [`updateSettings()`](@/api/core.md#updatesettings) is invoked with any of the following configuration options:
   *   - [`comments`](@/api/options.md#comments)
   */
  updatePlugin(): void {
    super.updatePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   */
  disablePlugin(): void {
    const manager = this.hot.getShortcutManager();

    this.#handle?.remove();
    this.#handle = null;
    this.#removeDescription();

    // The hold flag outlives a disable, because it is an instance field and `enablePlugin()` never
    // touches it. A disable that lands between the editor's own "mousedown" and the document's
    // "mouseup" - the event manager is torn down in between, so that release never arrives - would
    // otherwise hand the re-enabled plugin a stuck `true`, with hover switching dead from the start.
    this.#preventEditorAutoSwitch = false;

    if (manager.getActiveContextName() === SHORTCUTS_CONTEXT_NAME) {
      manager.setActiveContextName('grid');
    }

    this.unregisterShortcuts();
    // The marker class is written on the element by `afterRenderer`, from the cell meta. Once the
    // hook is gone only a paint removes it, so under `renderMode: 'onChange'` every cell must paint.
    this.hot.markAllCellsChanged();
    super.disablePlugin();
  }

  /**
   * Register shortcuts responsible for toggling context menu.
   *
   * @private
   */
  registerShortcuts() {
    const manager = this.hot.getShortcutManager();
    const gridContext = manager.getContext('grid');
    const pluginContext = manager.getOrCreateContext(SHORTCUTS_CONTEXT_NAME);

    gridContext?.addShortcut({
      keys: [['Control', 'Alt', 'M']],
      callback: () => {
        const range = this.hot.getSelectedRangeActive();

        this.#preventEditorHiding = true;
        this.hot.scrollToFocusedCell(() => {
          if (range) {
            this.setRange(range);
          }

          this.show();
          this.focusEditor();
          manager.setActiveContextName(SHORTCUTS_CONTEXT_NAME);

          this.hot._registerTimeout(() => {
            this.#preventEditorHiding = false;
          });
        });
      },
      stopPropagation: true,
      runOnlyIf: (): boolean => !!(this.hot.getSelectedRangeActive()?.highlight.isCell()),
      group: SHORTCUTS_GROUP,
    });

    this.#resize?.registerShortcuts(pluginContext, SHORTCUTS_GROUP);

    pluginContext.addShortcut({
      keys: [['Escape']],
      callback: () => {
        this.#editor?.setValue(this.#commentValueBeforeSave);
        this.hide();
        manager.setActiveContextName('grid');
        this.#returnFocusToCell();
      },
      runOnlyIf: (): boolean => !!(this.#editor?.isVisible() && this.#editor?.isFocused()),
      group: SHORTCUTS_GROUP,
    });

    pluginContext.addShortcut({
      keys: [['Control/Meta', 'Enter']],
      callback: () => {
        this.hide();
        manager.setActiveContextName('grid');
        this.#returnFocusToCell();
      },
      runOnlyIf: (): boolean => !!(this.#editor?.isVisible() && this.#editor?.isFocused()),
      group: SHORTCUTS_GROUP,
    });

    pluginContext.addShortcut({
      keys: [['Shift', 'Tab'], ['Tab']],
      forwardToContext: manager.getContext('grid'),
      callback: () => {
        this.#preventEditorSaveOnBlur = true;
        this.#editor?.setValue(this.#editor?.getValue());
        this.#saveEditorComment();
        this.hide();
        manager.setActiveContextName('grid');
      },
      group: SHORTCUTS_GROUP,
    });
  }

  /**
   * Unregister shortcuts responsible for toggling context menu.
   *
   * @private
   */
  unregisterShortcuts() {
    const manager = this.hot.getShortcutManager();

    manager.getContext('grid')?.removeShortcutsByGroup(SHORTCUTS_GROUP);

    // The plugin's own context outlives a disable — the manager has no way to drop one — so its
    // shortcuts are cleared here as well. Re-enabling reuses the context, and without this it
    // would carry a second copy of every shortcut in it.
    manager.getContext(SHORTCUTS_CONTEXT_NAME)?.removeShortcutsByGroup(SHORTCUTS_GROUP);
  }

  /**
   * Registers all necessary DOM listeners. The pointer listeners of the grid and the popups belong to the cell
   * popup controller; the plugin listens to its editor, and to the release anywhere that ends a press in it.
   * Nothing is read from the release's target, so a grid in a shadow root needs no second listener.
   *
   * @private
   */
  registerListeners() {
    const editorElement = this.getEditorInputElement();

    this.eventManager.addEventListener(this.hot.rootDocument, 'mouseup', () => this.#onMouseUp());

    if (editorElement) {
      this.eventManager.addEventListener(editorElement, 'focus', () => this.#onEditorFocus());
      this.eventManager.addEventListener(editorElement, 'blur', () => this.#onEditorBlur());
      this.eventManager.addEventListener(editorElement, 'keydown', this.#onEditorKeyDown);
      this.eventManager.addEventListener(editorElement, 'mousedown', this.#onInputElementMouseDown);

      if (this.#resize) {
        this.eventManager.addEventListener(editorElement, 'mouseup', this.#resize.onInputMouseUp as EventListener);
      }
    }
  }

  /**
   * Sets the current cell range to be able to use general methods like {@link Comments#setComment}, {@link Comments#removeComment}, {@link Comments#show}.
   *
   * @param {object} range Object with `from` property, each with `row` and `col` properties.
   */
  setRange(range: CommentRange): void {
    this.range = range;
  }

  /**
   * Clears the currently selected cell.
   */
  clearRange(): void {
    this.range = {};
  }

  /**
   * Checks if the event target is a cell containing a comment.
   *
   * @private
   * @param {Event} event DOM event.
   * @returns {boolean}
   */
  targetIsCellWithComment(event: Event) {
    const closestCell = closest(eventTargetEl(event)!, ['TD']);

    return !!(closestCell && hasClass(closestCell, 'htCommentCell') &&
      closest(closestCell, [this.hot.rootElement]));
  }

  /**
   * Checks if the event target is a comment textarea.
   *
   * @private
   * @param {Event} event DOM event.
   * @returns {boolean}
   */
  targetIsCommentTextArea(event: Event) {
    return this.getEditorInputElement() === eventTargetEl(event);
  }

  /**
   * Sets a comment for a cell according to the previously set range (see {@link Comments#setRange}).
   *
   * @param {string} value Comment contents.
   */
  setComment(value?: string): void {
    if (!this.range.from) {
      throwWithCause('Before using this method, first set cell range (hot.getPlugin("comment").setRange())');
    }
    const editorValue = this.#editor?.getValue();
    let comment = '';

    if (value !== null && value !== undefined) {
      comment = value;
    } else if (editorValue !== null && editorValue !== undefined) {
      comment = editorValue;
    }

    const { row, col } = this.#getRangeCoords();

    this.updateCommentMeta(row, col, { [META_COMMENT_VALUE]: comment });
    this.hot.render();
  }

  /**
   * Sets a comment for a specified cell.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string} value Comment contents.
   */
  setCommentAtCell(row: number, column: number, value: string): void {
    this.setRange({
      from: this.hot._createCellCoords(row, column)
    });
    this.setComment(value);
  }

  /**
   * Removes a comment from a cell according to previously set range (see {@link Comments#setRange}).
   *
   * @param {boolean} [forceRender=true] If set to `true`, the table will be re-rendered at the end of the operation.
   */
  removeComment(forceRender: boolean = true): void {
    if (!this.range.from) {
      throwWithCause('Before using this method, first set cell range (hot.getPlugin("comment").setRange())');
    }

    const { row, col } = this.#getRangeCoords();

    this.runOperation('comment', () => this.hot.setCellMeta(row, col, META_COMMENT, undefined));

    if (forceRender) {
      this.hot.render();
    }

    this.hide();
  }

  /**
   * Removes a comment from a specified cell.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {boolean} [forceRender=true] If `true`, the table will be re-rendered at the end of the operation.
   */
  removeCommentAtCell(row: number, column: number, forceRender: boolean = true): void {
    this.setRange({
      from: this.hot._createCellCoords(row, column)
    });
    this.removeComment(forceRender);
  }

  /**
   * Gets comment from a cell according to previously set range (see {@link Comments#setRange}).
   *
   * @returns {string|undefined} Returns a content of the comment, or `undefined` if the cell has no comment
   * or the range points at a header.
   */
  getComment(): string | undefined {
    const { row, col } = this.#getRangeCoords();

    return this.getCommentMeta(row, col, META_COMMENT_VALUE);
  }

  /**
   * Gets comment from a cell at the provided coordinates.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {string|undefined} Returns a content of the comment, or `undefined` if the cell has no comment
   * or the coordinates point at a header (a negative index).
   */
  getCommentAtCell(row: number, column: number): string | undefined {
    return this.getCommentMeta(row, column, META_COMMENT_VALUE);
  }

  /**
   * Shows the comment editor accordingly to the previously set range (see {@link Comments#setRange}).
   *
   * The editor opens even if the cell has no comment. In that case, it is empty, so you can add a comment.
   * To check first, use {@link Comments#getCommentAtCell}.
   *
   * @returns {boolean} Returns `true` if comment editor was shown. Returns `false` if the cell is outside the grid,
   * or its row is not rendered (scrolled out of the rendered rows).
   */
  show(): boolean {
    if (!this.range.from) {
      throwWithCause('Before using this method, first set cell range (hot.getPlugin("comment").setRange())');
    }

    const { row, col } = this.#getRangeCoords();

    if (row < 0 || row > this.hot.countRows() - 1 || col < 0 || col > this.hot.countCols() - 1) {
      return false;
    }

    return this.#handle?.show({ row, col }, 'api') ?? false;
  }

  /**
   * Shows comment editor according to cell coordinates.
   *
   * The editor opens even if the cell has no comment. In that case, it is empty, so you can add a comment.
   * To check first, use {@link Comments#getCommentAtCell}.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @returns {boolean} Returns `true` if comment editor was shown. Returns `false` if the cell is outside the grid,
   * or its row is not rendered (scrolled out of the rendered rows).
   */
  showAtCell(row: number, column: number): boolean {
    this.setRange({
      from: this.hot._createCellCoords(row, column)
    });

    return this.show();
  }

  /**
   * Hides the comment editor.
   */
  hide(): void {
    this.#handle?.hide();
  }

  /**
   * Refreshes comment editor position and styling.
   *
   * @param {boolean} [force=false] If `true` then recalculation will be forced.
   */
  refreshEditor(force: boolean = false): void {
    if (!force && (!this.range.from || !this.#editor?.isVisible())) {
      return;
    }

    this.#handle?.place();
  }

  /**
   * Shows the editor for a cell, still unplaced, as the cell popup controller asks: the range moves to the cell
   * (a range set through `setRange()` at that cell is kept whole), and the editor takes the cell's comment and the cell's name.
   *
   * @param {PopupCell} cell The cell.
   * @returns {boolean}
   */
  #openEditor(cell: PopupCell): boolean {
    if (!this.#editor) {
      return false;
    }

    if (!this.range.from || !isSamePopupCell(this.#getRangeCoords(), cell)) {
      this.setRange({ from: this.hot._createCellCoords(cell.row, cell.col) });
    }

    this.#editor.setValue(this.getCommentAtCell(cell.row, cell.col) ?? '');
    // Through the hidden label, so the name holds with `ariaTags` off too.
    this.#editor.setName(getCellInputName(this.hot, COMMENT_EDITOR_PHRASES, cell.row, cell.col));
    this.#editor.show();

    return true;
  }

  /**
   * Hides the editor, as the cell popup controller asks.
   */
  #closeEditor(): void {
    this.#linkDescription(null);
    this.#resize?.cancel();
    this.#editor?.hide();
  }

  /**
   * Reads the comment of the shown editor again, as the cell popup controller asks. An undo or a redo can change
   * the comment under an open editor: the editor then shows the comment the cell holds now, so a later save cannot
   * write the text from before the step back. A step that removed the cell or its comment closes the editor
   * without a save. A step that did not touch the comment leaves the editor's text as it is – it may be a comment
   * still being typed. A render and a load leave the text alone.
   *
   * @param {PopupCell} cell The cell.
   * @param {CellPopupRefreshReason} reason Why the controller asks.
   * @returns {boolean} `false` when the editor has to close.
   */
  #refreshEditorContent(cell: PopupCell, reason: CellPopupRefreshReason): boolean {
    if (reason !== 'undo') {
      return true;
    }

    const { row, col } = this.range.from ? this.#getRangeCoords() : cell;

    if (row < 0 || col < 0 || row >= this.hot.countRows() || col >= this.hot.countCols()) {
      return false;
    }

    const comment = this.getCommentAtCell(row, col);

    if (comment === this.#commentBeforeUndoRedo) {
      return true;
    }

    if (comment === undefined) {
      this.#leaveEditorWithoutSave();

      return false;
    }

    this.#commentValueBeforeSave = comment;
    this.#editor?.setValue(comment);

    return true;
  }

  /**
   * Measures the editor for a cell, as the cell popup controller asks before it places the stack: the editor goes
   * back to (0, 0) and to its saved size (the comment's style, or the height of its merged block), and the cell it
   * stands at is read. A hidden row is anchored under the row before it, and a column before the rendered ones at
   * the grid's start.
   *
   * @param {PopupCell} cell The cell.
   * @returns {CellPopupMeasure|null} `null` when the grid renders no cell to stand at.
   */
  #measureEditor(cell: PopupCell): CellPopupMeasure | null {
    const editor = this.#editor;

    if (!editor) {
      return null;
    }

    const { rowIndexMapper, columnIndexMapper } = this.hot;
    const { row: visualRow, col: visualColumn } = cell;

    let renderableRow = rowIndexMapper.getRenderableFromVisualIndex(visualRow);
    let renderableColumn = columnIndexMapper.getRenderableFromVisualIndex(visualColumn);
    // Used when the requested row is hidden, and the editor needs to be positioned on the previous row's coords.
    const targetingPreviousRow = renderableRow === null;
    // Same for a hidden column: its anchor cell belongs to a column next to it.
    const targetingOtherColumn = renderableColumn === null;

    if (renderableRow === null) {
      const nearestRow = rowIndexMapper.getNearestNotHiddenIndex(visualRow, -1);

      renderableRow = nearestRow !== null
        ? rowIndexMapper.getRenderableFromVisualIndex(nearestRow)
        : null;
    }

    if (renderableColumn === null) {
      const nearestCol = columnIndexMapper.getNearestNotHiddenIndex(visualColumn, -1);

      renderableColumn = nearestCol !== null
        ? columnIndexMapper.getRenderableFromVisualIndex(nearestCol)
        : null;
    }

    const isBeforeRenderedRows = renderableRow === null;
    const isBeforeRenderedColumns = renderableColumn === null;

    renderableRow = renderableRow ?? 0;
    renderableColumn = renderableColumn ?? 0;

    // TODO: Probably using `hot.getCell` would be the best. However, case for showing comment editor for hidden cell
    // potentially should be removed with that change (currently a test for it is passing).
    const TD = this.hot.view._wt.getCell({ row: renderableRow, col: renderableColumn }, true);

    // A placement can run after the anchor row left the rendered rows (a resize re-rendered the grid, a row was
    // removed under the open editor): there is no cell to place the editor at.
    if (!isHTMLElement(TD)) {
      return null;
    }

    // Reset the editor position to (0, 0) so the opening direction calculation wouldn't be influenced by its
    // previous position. Only once the cell is known: a placement that finds no cell leaves the editor where it was.
    editor.setPosition(0, 0);
    const cellMeta = this.hot.getCellMeta<{ rowspan?: number }>(visualRow, visualColumn);
    const metaRowspan = cellMeta.rowspan ?? 1;
    const commentStyle = this.getCommentMeta(visualRow, visualColumn, META_STYLE);
    const { left, top, width: cellWidth, height: cellHeight } = TD.getBoundingClientRect();

    // Always reset first: a saved style that holds only one of the sizes sets nothing, and would leave the
    // size of the previous comment's box on this one.
    editor.resetSize();

    if (commentStyle) {
      editor.setSize(commentStyle.width, commentStyle.height);

    // A hidden row or column is anchored to a neighbor's cell, which is not the range the comment belongs to.
    } else if (!targetingPreviousRow && !targetingOtherColumn) {
      const blockHeight = this.#getMergedBlockHeight(TD, visualRow, renderableRow, renderableColumn, metaRowspan);

      if (blockHeight !== undefined) {
        editor.setHeight(blockHeight);
      }
    }

    const { width, height } = editor.getSize();

    this.#measuredSize = { width, height };

    return {
      cell: { left, top, right: left + cellWidth, bottom: top + cellHeight },
      anchor: {
        left,
        top: targetingPreviousRow && !isBeforeRenderedRows ? top + cellHeight : top,
        width: isBeforeRenderedColumns ? 0 : cellWidth,
        height: targetingPreviousRow ? 0 : cellHeight,
      },
      width,
      height,
      minHeight: Math.min(height, this.#measureMinEditorHeight(editor)),
    };
  }

  /**
   * Writes the editor's place, as the cell popup controller asks. The cap to the grid or the window MUST happen
   * before `observeSize()`, which records the placed size: the resize observer ignores a report of that size, so
   * the capped size is not saved to the cell meta.
   *
   * @param {CellPopupWrite} place The place.
   */
  #writeEditor(place: CellPopupWrite): void {
    const editor = this.#editor!;
    const { width, height } = this.#measuredSize;
    const { row, col } = this.#getRangeCoords();

    if (place.maxWidth !== undefined || place.maxHeight !== undefined) {
      editor.setSize(place.maxWidth ?? width, place.maxHeight ?? height);
    }

    editor.setPosition(place.left, place.top);
    editor.setReadOnlyState(this.getCommentMeta(row, col, META_READONLY) ?? false);
    editor.observeSize();
    this.#linkDescription({ row, col });
  }

  /**
   * Adds or removes the link from the shown comment's cell to a hidden copy of the comment's text ("Comment." and
   * the text): the copy's id at the end of the cell's `aria-describedby`, after the column header, the cell
   * description and the error popup's copy, as the error popup links its own (`describedBy.ts`). So a screen
   * reader reads the comment with the cell, whatever opened it. The controller writes the popups of a cell from
   * the lowest rank, and calls this before the focus manager moves the focus to the cell. The link goes on the
   * cell element drawn on top, the one the focus moves to. A repaint clears the cell's ARIA attributes, so it is
   * written on each placement, and it is removed when the comment closes. A cell with no comment text (an empty
   * editor opened to add one) and a hidden cell get no link. Nothing is written while `ariaTags` is off.
   *
   * @param {PopupCell|null} cell The comment's cell, or `null` to remove the link.
   */
  #linkDescription(cell: PopupCell | null): void {
    const text = cell && this.hot.getSettings().ariaTags ? this.getCommentAtCell(cell.row, cell.col) : undefined;
    const TD = cell && text ? this.hot.getCell(cell.row, cell.col, true) : null;
    const id = this.#descriptionId();

    if (this.#linkedCell && this.#linkedCell !== TD) {
      unlinkPopupDescription(this.#linkedCell, id);
      this.#linkedCell = null;
    }

    if (!TD || !text) {
      return;
    }

    this.#description = writePopupDescription(this.hot.rootElement, this.#description, {
      id,
      className: DESCRIPTION_CLASS_NAME,
      text: formatReaderText(this.hot.getTranslatedPhrase(COMMENTS_DESCRIPTION_TITLE) ?? '', text),
    });
    linkPopupDescription(TD, id);
    this.#linkedCell = TD;
  }

  /**
   * Returns the id of the hidden copy of the shown comment's text.
   *
   * @returns {string}
   */
  #descriptionId(): string {
    return `${this.hot.guid}-comment`;
  }

  /**
   * Removes the cell's link to the comment's copy, and the copy.
   */
  #removeDescription(): void {
    this.#linkDescription(null);
    this.#description?.remove();
    this.#description = null;
  }

  /**
   * Measures the smallest height the editor shrinks to in a stack of popups that runs out of room: two lines of
   * text, with the textarea's padding and borders (the textarea is `border-box`).
   *
   * @param {CommentEditor} editor The comment editor.
   * @returns {number}
   */
  #measureMinEditorHeight(editor: CommentEditor): number {
    const input = editor.getInputElement();

    if (!input) {
      return 0;
    }

    const style = this.hot.rootWindow.getComputedStyle(input);
    const lineHeight = parseFloat(style.lineHeight) || (parseFloat(style.fontSize) * 1.2) || 0;
    const chrome = ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth']
      .reduce((sum, key) => sum + (parseFloat(style[key as keyof CSSStyleDeclaration] as string) || 0), 0);

    return Math.ceil((lineHeight * MIN_STACKED_EDITOR_LINES) + chrome);
  }

  /**
   * Gets the height of the merged block a comment belongs to, when its box takes that height.
   *
   * The master table's cell holds the whole block. The topmost one can be an overlay's copy, which keeps the
   * block's `rowSpan` but is drawn only as tall as the overlay, so a block that crosses a freeze line is cut in
   * it. The copy is used only when no master cell exists and no freeze line crosses the block: one in a frozen
   * start column that the grid has scrolled away from, or one that sits wholly in the frozen rows. The count of
   * rows is the visible ones, because hidden rows of the block are not drawn.
   *
   * @param {HTMLTableCellElement} anchorTD The topmost rendered cell of the comment.
   * @param {number} visualRow Visual row index of the cell.
   * @param {number} renderableRow Renderable row index of the cell.
   * @param {number} renderableColumn Renderable column index of the cell.
   * @param {number} metaRowspan The rowspan value from the cell meta (1 for non-merged cells).
   * @returns {number | undefined} The height in pixels, or `undefined` when the default box height applies.
   */
  #getMergedBlockHeight(
    anchorTD: HTMLTableCellElement,
    visualRow: number,
    renderableRow: number,
    renderableColumn: number,
    metaRowspan: number
  ): number | undefined {
    if (metaRowspan === 1) {
      return undefined;
    }

    const masterTD = this.hot.view._wt.getCell({ row: renderableRow, col: renderableColumn });

    if (isHTMLElement(masterTD)) {
      return getEditorAnchorHeight(masterTD.rowSpan, masterTD.getBoundingClientRect().height);
    }

    const { rowIndexMapper, view } = this.hot;
    let visibleRows = 0;

    for (let row = visualRow; row < visualRow + metaRowspan; row++) {
      if (rowIndexMapper.getRenderableFromVisualIndex(row) !== null) {
        visibleRows += 1;
      }
    }

    const lastRow = renderableRow + visibleRows - 1;
    const bottomBandStart = rowIndexMapper.getRenderableIndexesLength() - view.countNotHiddenFixedRowsBottom();
    const freezeLines = [view.countNotHiddenFixedRowsTop(), bottomBandStart];
    const crossesFreezeLine = freezeLines.some(line => renderableRow < line && lastRow >= line);

    return crossesFreezeLine ?
      undefined : getEditorAnchorHeight(visibleRows, anchorTD.getBoundingClientRect().height);
  }

  /**
   * Focuses the comments editor element.
   */
  focusEditor(): void {
    this.#editor?.focus();
  }

  /**
   * Sets or update the comment-related cell meta.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {object} metaObject Object defining all the comment-related meta information.
   */
  updateCommentMeta(row: number, column: number, metaObject: Record<string, unknown>): void {
    this.runOperation('comment', () => this.#updateCommentMeta(row, column, metaObject));
  }

  /**
   * The body of `updateCommentMeta()`, run inside its operation.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {object} metaObject Object defining all additional parameters.
   */
  #updateCommentMeta(row: number, column: number, metaObject: Record<string, unknown>): void {
    const oldComment = this.hot.getCellMeta<{ [META_COMMENT]?: Record<string, unknown> }>(row, column)[META_COMMENT];
    let newComment;

    if (oldComment) {
      newComment = deepClone(oldComment);
      deepExtend(newComment, metaObject);
    } else {
      newComment = metaObject;
    }

    this.hot.setCellMeta(row, column, META_COMMENT, newComment);
  }

  /**
   * Gets the comment related meta information.
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string} property Cell meta property.
   * @returns {Mixed} Returns `undefined` if the cell has no comment or the coordinates point at a header (a negative index).
   */
  /**
   * @overload
   */
  getCommentMeta(row: number, column: number, property: typeof META_COMMENT_VALUE): string | undefined;
  /**
   * @overload
   */
  getCommentMeta(row: number, column: number, property: typeof META_READONLY): boolean | undefined;
  /**
   * @overload
   */
  getCommentMeta(
    row: number, column: number, property: typeof META_STYLE
  ): { width: number; height: number } | undefined;
  /**
   * @overload
   */
  getCommentMeta(row: number, column: number, property: string): unknown;
  /**
   * Returns the value of a specific meta property from the comment attached to the given cell.
   */
  getCommentMeta(row: number, column: number, property: string): unknown {
    // Header coordinates are negative, and `getCellMeta()` asserts unsigned indexes.
    if (row < 0 || column < 0) {
      return undefined;
    }

    const cellMeta = this.hot.getCellMetaTransient<{ [META_COMMENT]?: CommentMeta }>(row, column);
    const comment = cellMeta[META_COMMENT];

    if (!comment) {
      return undefined;
    }

    return comment[property as keyof CommentMeta];
  }

  /**
   * Returns the browser focus to the highlighted cell after a shortcut closed the focused editor.
   * Hiding the editor leaves the focus on its hidden textarea, and then on the document body, where a
   * screen reader has nothing to read (WCAG 2.4.3). The focus is moved only while it is still in the
   * editor or on the body, and only to a rendered cell: with no cell selected it stays where it is.
   */
  #returnFocusToCell() {
    returnFocusToGrid(this.hot, this.#editor?.getEditorElement());
  }

  /**
   * Prevent recognizing clicking on the comment editor as clicking outside of table, and hold the
   * editor open for the rest of the pointer gesture (a resizer drag): the cell popup controller reads the hold
   * (`isPointerHeld()`) and leaves the stack alone until the release.
   *
   * @param {Event} event The `mousedown` event.
   */
  #onInputElementMouseDown = (event: Event) => {
    event.stopPropagation();
    this.#resize?.onInputMouseDown(event as MouseEvent);

    // Only the primary button starts a gesture the editor has to survive. The flag below is
    // cleared by the document's "mouseup", and a secondary-button press is the shape most likely
    // not to deliver one - a right press opens the platform's own menu - which would strand the
    // flag and leave hover switching and the click-outside hide dead until the next click.
    if ((event as MouseEvent).button !== 0) {
      return;
    }

    this.#preventEditorAutoSwitch = true;
  };

  /**
   * `mouseup` event callback.
   */
  #onMouseUp() {
    this.#preventEditorAutoSwitch = false;
  }

  /**
   * The `afterRenderer` hook callback.
   *
   * @param {HTMLTableCellElement} TD The rendered `TD` element.
   * @param {object} cellProperties The rendered cell's property object.
   */
  #onAfterRenderer(TD: HTMLTableCellElement, cellProperties: Record<string, unknown>) {
    const rawComment = cellProperties[META_COMMENT];

    if (isCommentMeta(rawComment) && rawComment[META_COMMENT_VALUE]) {
      const className = cellProperties.commentedCellClassName;

      if (typeof className === 'string') {
        addClass(TD, className);
      }
    }
  }

  /**
   * Hook observer the "blur" event from the comments editor element. The hook clears the
   * editor content and gives back the keyboard shortcuts control by switching to the "grid" context.
   */
  #onEditorBlur() {
    if (this.#preventEditorSaveOnBlur) {
      this.#preventEditorSaveOnBlur = false;

      return;
    }

    this.#saveEditorComment();
    this.#commentValueBeforeSave = '';
    this.hot.getShortcutManager().setActiveContextName('grid');
  }

  /**
   * Saves the editor's text as the cell's comment. When the text is the one the editor was focused
   * with, the save is not recorded, so leaving the editor without a change adds no undo step.
   */
  #saveEditorComment() {
    if ((this.#editor?.getValue() ?? '') === this.#commentValueBeforeSave) {
      this.hot._getOperationScope().suppress(() => this.setComment());
    } else {
      this.setComment();
    }
  }

  /**
   * Hook observer the "focus" event from the comments editor element. The hook takes the control of
   * the keyboard shortcuts by switching the context to plugins one, after it gives the keyboard to the grid's
   * focus scope (see `#giveKeyboardToGridScope()`).
   */
  #onEditorFocus() {
    const { row, col } = this.#getRangeCoords();

    // A range on a header has no comment to edit, and the blur that follows could not save one.
    if (row < 0 || col < 0) {
      return;
    }

    this.#commentValueBeforeSave = this.getComment() ?? '';
    this.hot.listen();
    this.#giveKeyboardToGridScope();
    this.hot.getShortcutManager().setActiveContextName(SHORTCUTS_CONTEXT_NAME);
  }

  /**
   * Gives the keyboard to the grid's focus scope before the editor takes its context.
   *
   * The `focusin` that follows this field's `focus` event would otherwise do it, after the editor set its
   * context. With no scope active (with `ariaTags: false` a cell selected through the API leaves the focus on
   * `body`), that is the grid scope's first activation: it switches the context to `grid` and records the
   * plugin's context as the one to restore, so a later explicit deactivation (a dialog closing) puts the
   * plugin's context back with the editor closed. With another scope active (an application's own scope
   * around the grid), it switches the context to `grid` at once, and the arrow keys move the selection.
   *
   * A disabled grid scope (`navigableHeaders` with no row or column headers) is left alone: the `focusin`
   * would deactivate it at once. The scope manager keeps the grid listening for a field in that scope's area.
   */
  #giveKeyboardToGridScope(): void {
    if (!isRootInstance(this.hot) || !isFocusScopeEnabled(this.hot, GRID_SCOPE)) {
      return;
    }

    const scopeManager = this.hot.getFocusScopeManager();

    if (scopeManager.getActiveScopeId() !== GRID_SCOPE) {
      scopeManager.activateScope(GRID_SCOPE);
    }
  }

  /**
   * Stops keyboard events from propagating to the grid's shortcut system while the comment
   * textarea is visible. Without this, keys like Ctrl+A trigger grid-level actions (e.g.
   * "select all cells") instead of native textarea behavior. Events matching shortcuts
   * registered in the `plugin:comments` context are allowed through.
   *
   * @param {Event} event The keydown event from the comment textarea.
   */
  #onEditorKeyDown = (event: Event) => {
    if (!this.#editor?.isVisible()) {
      return;
    }

    if (!this.hot.getShortcutManager().hasEventShortcut(SHORTCUTS_CONTEXT_NAME, event as KeyboardEvent)) {
      event.stopPropagation();
    }
  };

  /**
   * Saves the comments editor size to the cell meta.
   *
   * @param {number} width The new width of the editor.
   * @param {number} height The new height of the editor.
   */
  #onEditorResize(width: number, height: number) {
    const { row, col } = this.#getRangeCoords();

    // The box size is a view setting, and the observer reports every frame of a drag, so a resize
    // is saved without being recorded as an undo step.
    this.hot._getOperationScope().suppress(() => this.updateCommentMeta(row, col, {
      [META_STYLE]: { width, height }
    }));
  }

  /**
   * Observes the pressed keys and if there is already opened the comment editor prevents open
   * the table editor into the fast edit mode.
   *
   * @param {Event} event The keydown event.
   */
  #onAfterDocumentKeyDown = (event: Event) => {
    if (this.#editor?.isFocused()) {
      stopImmediatePropagation(event);
    }
  };

  /**
   * Reads the comment of the open editor's cell before an undo or a redo changes it.
   */
  #onBeforeUndoRedo = () => {
    this.#commentBeforeUndoRedo = this.#editor?.isVisible() && this.range.from ? this.getComment() : undefined;
  };

  /**
   * Leaves the editor without saving its text. The blur that leaving the editor fires would save
   * the text as the cell's comment, so it is fired here, with the save turned off.
   */
  #leaveEditorWithoutSave() {
    if (this.#editor?.isFocused()) {
      this.#preventEditorSaveOnBlur = true;
      this.#editor.getInputElement()?.blur();
      this.#preventEditorSaveOnBlur = false;
      this.hot.getShortcutManager().setActiveContextName('grid');
    }

    this.#commentValueBeforeSave = '';
  }

  /**
   * Saves the open editor's text as the comment of its cell, the way leaving the editor does, and
   * closes the editor. The sheets bar calls it before a switch captures the departing sheet: an
   * editor opened through the API is not blurred by a switch made through the API, so it stayed
   * over the arriving sheet and saved its text into that sheet's cell.
   *
   * Only a focused editor is saved. Typing needs the focus, and a blur saves on its own, so an
   * unfocused editor holds nothing new: a hover preview, or one the API opened. Its text may also
   * belong to another cell than the plugin's range, which `setCommentAtCell()` moves without
   * touching the editor, so saving it could write one cell's comment over another's.
   *
   * @private
   */
  _saveAndCloseEditor(): void {
    if (!this.#editor?.isVisible() || !this.range.from) {
      return;
    }

    if (this.#editor.isFocused()) {
      this.#saveEditorComment();
    }

    this.#leaveEditorWithoutSave();
    this.hide();
  }

  /**
   * Creates the comment entries of the context menu.
   *
   * @returns {object[]}
   */
  #createMenuEntries() {
    return [
      addEditCommentItem(this),
      removeCommentItem(this),
      readOnlyCommentItem(this),
    ];
  }

  /**
   * Gets the editors input element.
   *
   * @private
   * @returns {HTMLTextAreaElement}
   */
  getEditorInputElement() {
    return this.#editor?.getInputElement() ?? null;
  }

  /**
   * Gets the coords object from the range object.
   *
   * @returns {CellCoords} The coords object.
   */
  #getRangeCoords(): { row: number; col: number } {
    if (this.range instanceof CellRange) {
      const { row, col } = this.range.highlight;

      return { row: row ?? 0, col: col ?? 0 };
    }

    return {
      row: this.range.from!.row ?? 0,
      col: this.range.from!.col ?? 0
    };
  }

  /**
   * Destroys the plugin instance.
   */
  destroy(): void {
    this.#handle?.remove();
    this.#handle = null;
    this.#removeDescription();
    this.#resize?.cancel();
    this.#editor?.destroy();

    super.destroy();
  }
}
