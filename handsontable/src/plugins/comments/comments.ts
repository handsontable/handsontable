import {
  addClass,
  closest,
  eventTargetEl,
  hasClass,
  isShadowRoot,
  outerHeight,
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
import DisplaySwitch from './displaySwitch';
import { getEditorAnchorHeight } from './utils';
import {
  META_COMMENT,
  META_COMMENT_VALUE,
  META_STYLE,
  META_READONLY,
  type CommentMeta,
} from './constants';
import { getViewportBox } from '../../utils/ui/popup/placement/geometry';
import {
  computeErrorPopupPosition,
  computeStackedErrorPopupPosition,
} from '../../utils/ui/popup/placement/errorPopup';
import {
  STACKED_POPUP_GAP_EXPRESSION,
  getLeadCellPopup,
  onLeadCellPopupChange,
} from '../../utils/ui/popup/leadCellPopup';
import {
  POPUP_HOVER_SHOW_DELAY,
  followScrollInFrames,
  isPopupEscape,
} from '../../utils/ui/popup/hoverPopup';
import { PopupCellSources, isSamePopupCell } from '../../utils/ui/popup/cellSources';
import addEditCommentItem from './contextMenuItem/addEditComment';
import removeCommentItem from './contextMenuItem/removeComment';
import readOnlyCommentItem from './contextMenuItem/readOnlyComment';
import { createPopupFollower } from '../../utils/ui/popup/follower';
import type { PopupFollower } from '../../utils/ui/popup/follower';
import { isInsideHoverBridge } from '../../utils/ui/popup/marker';
import { registerMenuEntries } from '../../utils/menu/menuEntries';
import { returnFocusToGrid } from '../../utils/menu/menu/utils';
import type { default as CellCoords } from '../../3rdparty/walkontable/src/cell/coords';
import { LICENSE } from './feature.generated';
import { COMMENT_EDITOR_PHRASES, setCellInputName } from '../../utils/cellInputName';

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
 * A box in viewport coordinates.
 */
type ViewportBox = { left: number; top: number; width: number; height: number };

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
      displayDelay: POPUP_HOVER_SHOW_DELAY,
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
   * Instance of {@link DisplaySwitch}.
   *
   * @type {DisplaySwitch}
   */
  #displaySwitch: DisplaySwitch | null = null;
  /**
   * The ways to resize the editor without dragging its grip: the arrow keys, and "click, then click".
   *
   * @type {CommentResize|null}
   */
  #resize: CommentResize | null = null;
  /**
   * The follower that hides the editor on the grid's own scroll and, while the editor is shown, places it
   * again on a scroll of an element that contains the grid and on a resize of the window. Created on every
   * enable, because a disable removes its hook and its listeners with the plugin's.
   *
   * @type {PopupFollower|null}
   */
  #follower: PopupFollower | null = null;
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
   * Whether the pointer or the focus opened the comment on screen (read only). Escape hides only such a
   * comment, and only such a comment follows the pointer and the focus: one the API or a shortcut opened is
   * left alone.
   *
   * @type {boolean}
   */
  #shownBySource = false;
  /**
   * The cell of this grid under the pointer (from the last `mouseover`), the cell that holds the focus, and
   * the cell Escape closed the comment of, shared in shape with the ValidationMessages popup.
   */
  #sources = new PopupCellSources();
  /**
   * Removes the listener that places the shown editor again when the lead popup of a cell (the ValidationMessages
   * popup) opens, moves, or closes.
   */
  #removeLeadListener: (() => void) | null = null;
  /**
   * The scroll listeners, which place the shown editor again once per animation frame.
   */
  #scrollFollow: { cancel: () => void } | null = null;
  /**
   * Prevents saving the comment value when the editor is blurred.
   *
   * @type {boolean}
   */
  #preventEditorSaveOnBlur = false;
  /**
   * The flag that allows processing mousedown event correctly when comments editor is triggered.
   *
   * @type {boolean}
   */
  #cellBelowCursor: Element | null = null;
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
   * The shadow root the grid renders inside, or `null` when it renders in the light DOM.
   * Listeners bound on the document sit outside that tree, so the browser retargets the
   * event to the shadow host and the real cell has to be recovered from the composed path.
   *
   * @type {ShadowRoot|null}
   */
  #gridShadowRoot: ShadowRoot | null = null;
  /**
   * Mouse events already handled for a shadow-hosted grid, so that the document listener
   * does not process one the shadow-root listener has taken. Only ever populated when the
   * grid renders inside a shadow root.
   *
   * @type {WeakSet}
   */
  #processedMouseEvents: WeakSet<object> = new WeakSet();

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
   * Enables the plugin functionality for this Handsontable instance.
   */
  enablePlugin(): void {
    if (this.enabled) {
      return;
    }

    if (!this.#editor) {
      this.#editor = new CommentEditor(this.hot.rootDocument, this.hot.isRtl(), this.hot.rootPortalElement);
      this.#editor?.addLocalHook('resize',
        (width: number, height: number) => this.#onEditorResize(width, height));
      this.#resize = new CommentResize(this.hot, this.#editor);
    }

    // Registered on every enable, not only when the editor is first built: tracked hooks are
    // removed by disablePlugin() while the editor instance survives it, so a hook inside the
    // first-create guard would be gone for good after one disable/enable round trip.
    this.addHook('afterSetTheme', (themeName: string, firstRun: boolean) => {
      if (!firstRun) {
        this.hide();
      }
    });

    if (!this.#displaySwitch) {
      this.#displaySwitch = new DisplaySwitch(this.getSetting<number>('displayDelay'));
      this.#displaySwitch.addLocalHook('hide', () => this.#onPointerLeft());
      this.#displaySwitch.addLocalHook('show', (row: number, col: number) => {
        if (this.#sources.isSuppressed({ row, col })) {
          return;
        }

        this.#showForSource({ row, col });
      });
    }

    registerMenuEntries(this, () => this.#createMenuEntries(), { contextMenu: {} });
    this.addHook('afterRenderer',
      (TD: HTMLTableCellElement, row: number, col: number, prop: string | number,
       value: unknown, cellProperties: Record<string, unknown>) =>
        this.#onAfterRenderer(TD, cellProperties));
    this.#follower = createPopupFollower({
      hot: this.hot,
      eventManager: this.eventManager,
      onResize: this.#onWindowResize,
      // A reflow moves the cell without a scroll or a resize event: it moves the grid's root, which is the box
      // to watch (a cell has no stable element: the grid redraws them).
      onAnchorMove: {
        anchor: () => (this.#editor?.isVisible() ? this.hot.rootElement : null),
        onMove: () => this.#followCell(),
      },
    });
    // The grid refreshes its size a frame after a window resize, which moves a cell of a stretched grid again.
    this.addHook('afterRefreshDimensions', this.#onAfterRefreshDimensions);
    this.addHook('afterSelection', this.#onAfterSelection);
    this.#removeLeadListener = onLeadCellPopupChange(this.hot, this.#onLeadPopupChange);
    this.#scrollFollow = followScrollInFrames({
      hot: this.hot,
      eventManager: this.eventManager,
      onFrame: this.#onScrollFrame,
    });
    this.addHook('afterLoadData', this.#onAfterLoadData);
    this.addHook('beforeUndo', this.#onBeforeUndoRedo);
    this.addHook('beforeRedo', this.#onBeforeUndoRedo);
    this.addHook('afterUndo', this.#onAfterUndoRedo);
    this.addHook('afterRedo', this.#onAfterUndoRedo);
    this.addHook('afterBeginEditing', () => this.hide());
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
    this.#displaySwitch?.updateDelay(this.getSetting<number>('displayDelay'));
    super.updatePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   */
  disablePlugin(): void {
    const manager = this.hot.getShortcutManager();

    this.#displaySwitch?.cancel();
    this.hide();
    this.#scrollFollow?.cancel();
    this.#scrollFollow = null;
    this.#removeLeadListener?.();
    this.#removeLeadListener = null;
    this.#sources.reset();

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
        this.#sources.suppressed = this.#getRangeCoords();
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
   * Registers all necessary DOM listeners.
   *
   * @private
   */
  registerListeners() {
    const { rootDocument } = this.hot;
    const editorElement = this.getEditorInputElement();
    const rootNode = this.hot.rootElement.getRootNode();

    // Every shadow-aware path in this plugin hangs off this one gate, and `isShadowRoot()`
    // recognizes a native shadow root (`DOCUMENT_FRAGMENT_NODE` carrying a `host`). A host
    // whose synthetic root does not match that shape leaves this `null`, which makes the
    // second binding, the dedupe and the point reader all inert - the grid then behaves
    // exactly as it did before this fix. The Playwright fixture mounts a native shadow root,
    // so the gate is always true there and its false side is not covered.
    this.#gridShadowRoot = isShadowRoot(rootNode) ? rootNode : null;

    const isShadowHosted = this.#gridShadowRoot !== null;

    // Claims an event for the first listener that receives it. A shadow-hosted grid binds the
    // handlers twice, and the two bindings never see the same element: a listener inside the
    // tree gets the real cell, while the document listener gets the retargeted shadow host.
    // That is intrinsic to retargeting, not specific to a sandboxed host. Left undeduped, one
    // hover would show from the shadow-root listener and then hide from the document listener -
    // which also clears the display switch's flag, so the debounced show is dropped and the
    // tooltip never appears. The shadow-root listener runs first (the event reaches the
    // ShadowRoot before it crosses to the host), so it wins for anything inside the grid and
    // the document listener keeps handling only what never entered the shadow tree.
    const dedupe = (handler: (event: Event) => void) => (event: Event) => {
      if (isShadowHosted) {
        if (this.#processedMouseEvents.has(event)) {
          return;
        }

        this.#processedMouseEvents.add(event);
      }

      handler(event);
    };

    const onMouseOver = dedupe(this.#onMouseOver);
    const onMouseDown = dedupe(this.#onMouseDown);
    const onMouseUp = dedupe(() => this.#onMouseUp());

    this.eventManager.addEventListener(rootDocument, 'mouseover', onMouseOver);
    this.eventManager.addEventListener(rootDocument, 'mousedown', onMouseDown);
    this.eventManager.addEventListener(rootDocument, 'mouseup', onMouseUp);
    this.eventManager.addEventListener(this.hot.rootWindow, 'keydown', this.#onWindowKeyDown, { capture: true });
    this.eventManager.addEventListener(this.hot.rootElement, 'focusin', this.#onFocusIn);
    this.eventManager.addEventListener(this.hot.rootElement, 'focusout', this.#onFocusOut);

    if (this.#gridShadowRoot) {
      this.eventManager.addEventListener(this.#gridShadowRoot, 'mouseover', onMouseOver);
      this.eventManager.addEventListener(this.#gridShadowRoot, 'mousedown', onMouseDown);
      this.eventManager.addEventListener(this.#gridShadowRoot, 'mouseup', onMouseUp);
    }

    if (editorElement) {
      this.eventManager.addEventListener(editorElement, 'focus', () => this.#onEditorFocus());
      this.eventManager.addEventListener(editorElement, 'blur', () => this.#onEditorBlur());
      this.eventManager.addEventListener(editorElement, 'keydown', this.#onEditorKeyDown);
    }

    const inputElement = this.getEditorInputElement();

    if (inputElement) {
      this.eventManager.addEventListener(
        inputElement,
        'mousedown',
        this.#onInputElementMouseDown
      );

      if (this.#resize) {
        this.eventManager.addEventListener(inputElement, 'mouseup', this.#resize.onInputMouseUp as EventListener);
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
   * Checks whether the element is attached to the document the grid renders into. A
   * `parentNode` walk cannot answer this: it dead-ends at the first `ShadowRoot` (whose
   * `parentNode` is `null`), which makes every element inside a shadow tree look detached.
   * The composed root node crosses shadow boundaries by following host elements, so it
   * resolves to the document for the grid's own shadow tree, for any other component's
   * shadow tree on the page, and for the light DOM alike - while a genuinely detached
   * element still resolves to its own orphaned root.
   *
   * Testing only the grid's own shadow root here would leave the tooltip open when the
   * pointer crosses straight from a commented cell into a *different* shadow tree, which
   * is an ordinary move on a page built from web components.
   *
   * @param {HTMLElement} element The element to check.
   * @returns {boolean}
   */
  #isInRenderedTree(element: HTMLElement): boolean {
    return element.getRootNode({ composed: true }) === this.hot.rootDocument;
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

    const meta = this.hot.getCellMeta<{ [META_COMMENT]?: CommentMeta }>(row, col);

    // Every show starts as "not by a source"; the pointer and focus paths set the flag after this call returns.
    this.#shownBySource = false;
    this.#displaySwitch?.cancelHiding();
    const commentMeta = meta[META_COMMENT];

    this.#editor?.setValue((commentMeta ? commentMeta[META_COMMENT_VALUE] : null) ?? '');

    const input = this.#editor?.getInputElement();

    if (input) {
      setCellInputName(this.hot, input, COMMENT_EDITOR_PHRASES, row, col);
    }

    this.#editor?.show();

    // A row the grid has not rendered has no cell to place the editor at.
    if (!this.#placeEditor()) {
      this.hide();

      return false;
    }

    this.#follower?.start();

    return true;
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
    this.#shownBySource = false;
    this.#follower?.stop();
    this.#resize?.cancel();
    this.#editor?.hide();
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

    this.#placeEditor();
  }

  /**
   * Places the editor at the cell of the plugin's range: sizes it, computes its position, shrinks and clamps it
   * to the window, and writes it. Returns the viewport box of the cell the editor is anchored to, or `null`
   * when there is no editor.
   *
   * @returns {{ left: number, top: number, width: number, height: number }|null}
   */
  #placeEditor(): ViewportBox | null {
    if (!this.#editor) {
      return null;
    }

    const { rowIndexMapper, columnIndexMapper } = this.hot;
    const { row: visualRow, col: visualColumn } = this.#getRangeCoords();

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

    renderableRow = renderableRow ?? 0;
    renderableColumn = renderableColumn ?? 0;

    const { rootWindow, view: { _wt: wt } } = this.hot;
    // TODO: Probably using `hot.getCell` would be the best. However, case for showing comment editor for hidden cell
    // potentially should be removed with that change (currently a test for it is passing).
    const TD = wt.getCell({ row: renderableRow, col: renderableColumn }, true);

    // A follow can run after the anchor row left the rendered rows (a resize re-rendered the grid, a row was
    // removed under the open editor): there is no cell to place the editor at.
    if (!isHTMLElement(TD)) {
      return null;
    }

    // Reset the editor position to (0, 0) so the opening direction calculation wouldn't be influenced by its
    // previous position. Only once the cell is known: a placement that finds no cell leaves the editor where it was.
    this.#editor.setPosition(0, 0);
    const cellMeta = this.hot.getCellMeta<{
      colspan?: number;
      rowspan?: number;
      [META_COMMENT]?: CommentMeta;
    }>(visualRow, visualColumn);
    const metaColspan = cellMeta.colspan ?? 1;
    const metaRowspan = cellMeta.rowspan ?? 1;
    const commentStyle = this.getCommentMeta(visualRow, visualColumn, META_STYLE);
    const {
      left,
      top,
      width: cellWidth,
      height: cellHeight,
    } = TD.getBoundingClientRect();

    // Always reset first: a saved style that holds only one of the sizes sets nothing, and would leave the
    // size of the previous comment's box on this one.
    this.#editor.resetSize();

    let blockHeight: number | undefined;

    if (commentStyle) {
      this.#editor.setSize(commentStyle.width, commentStyle.height);

    // A hidden row or column is anchored to a neighbor's cell, which is not the range the comment belongs to.
    } else if (!targetingPreviousRow && !targetingOtherColumn) {
      blockHeight = this.#getMergedBlockHeight(TD, visualRow, renderableRow, renderableColumn, metaRowspan);

      if (blockHeight !== undefined) {
        this.#editor.setHeight(blockHeight);
      }
    }

    const lastRowHeight = targetingPreviousRow && !isBeforeRenderedRows ? outerHeight(TD) : 0;
    const {
      width: editorWidth,
      height: editorHeight,
    } = this.#editor.getSize();
    const { rootDocument } = this.hot;
    const viewport = { width: rootWindow.innerWidth, height: rootWindow.innerHeight };
    const bounds = this.hot.rootElement.getBoundingClientRect();
    const direction = this.hot.isRtl() ? 'rtl' : 'ltr';
    const lead = getLeadCellPopup(this.hot, { row: visualRow, col: visualColumn });
    const position = lead ? computeStackedErrorPopupPosition({
      base: lead.element.getBoundingClientRect(),
      popup: { width: editorWidth, height: editorHeight },
      gap: this.hot.stylesHandler.getResolvedLength(STACKED_POPUP_GAP_EXPRESSION) ?? 0,
      viewport,
      bounds,
      direction,
    }) : computeErrorPopupPosition({
      cell: { left, top: top + lastRowHeight, width: cellWidth, height: blockHeight ?? cellHeight },
      popup: { width: editorWidth, height: editorHeight },
      viewport,
      bounds,
      direction,
    });
    const width = position.maxWidth ?? editorWidth;
    const height = position.maxHeight ?? editorHeight;

    if (width !== editorWidth || height !== editorHeight) {
      this.#editor.setSize(width, height);
    }

    this.#editor.setPosition(
      position.left - getViewportBox(rootDocument, rootWindow).originX,
      position.top + rootWindow.scrollY,
    );
    this.#editor.setReadOnlyState(this.getCommentMeta(visualRow, visualColumn, META_READONLY) ?? false);
    this.#editor.observeSize();

    return { left, top, width: cellWidth, height: cellHeight };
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
   * `mousedown` event callback.
   *
   * @param {Event} event The `mousedown` event.
   */
  #onMouseDown = (event: Event) => {
    if (!this.hot.view || !this.hot.view._wt) {
      return;
    }

    if (!this.#preventEditorAutoSwitch && !this.targetIsCommentTextArea(event)) {
      const eventCell = closest(eventTargetEl(event)!, ['TD']);
      let coordinates = null;

      if (eventCell) {
        coordinates = this.hot.getCoords(eventCell);
      }

      if (!eventCell || ((this.range.from && coordinates) &&
          (this.range.from.row !== coordinates.row || this.range.from.col !== coordinates.col))) {
        this.hide();
      }
    }
  };

  /**
   * Prevent recognizing clicking on the comment editor as clicking outside of table, and hold the
   * editor open for the rest of the pointer gesture.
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

    // A resizer drag is one such gesture. The cancel in `#onMouseOver` closes the gap one event at
    // a time; this closes it for the whole drag, so the editor cannot vanish between a stray event
    // and the cancel that follows it. This handler is the only place the flag can be set: the
    // document-level `#onMouseDown` never sees this event, because of the `stopPropagation()`.
    this.#preventEditorAutoSwitch = true;
    this.#displaySwitch?.keepVisible();
  };

  /**
   * `mouseover` event callback.
   *
   * @param {Event} event The `mouseover` event.
   */
  #onMouseOver = (event: Event) => {
    if (!this.#editor) {
      return;
    }

    const { rootDocument } = this.hot;
    const target = eventTargetEl(event)!;

    // The pointer is over the editor, so a hide armed by an earlier event has to be called off.
    // This has to run BEFORE the short circuits below, because the resizer drag reaches the
    // `#cellBelowCursor === target` one: the drag lands an event on the element underneath the
    // pointer (the browser hit-tests each "mousemove" against the textarea's pre-resize box) and
    // `elementFromPoint` already resolves to the resized textarea, so the next event - the one
    // over the textarea - matches and would return before canceling anything.
    if (this.targetIsCommentTextArea(event)) {
      this.#displaySwitch?.keepVisible();
      // Returning early skips the `#cellBelowCursor` write below, so the field would keep naming
      // the cell the pointer left the editor FOR. Moving back onto that same cell then matches the
      // `=== target` short circuit, no hide is armed, and the editor stays open until some other
      // cell is visited. Clearing it keeps the short circuit doing only its own job - dropping a
      // repeated event for one cell - across a trip over the editor.
      this.#cellBelowCursor = null;

      return;
    }

    if (isInsideHoverBridge(target)) {
      if (this.#editor.isVisible()) {
        this.#displaySwitch?.keepVisible();
      }

      this.#cellBelowCursor = null;

      return;
    }

    this.#sources.pointer = this.#cellOf(target);
    this.#releaseSuppression();

    if (this.#preventEditorAutoSwitch || this.#editor.isFocused() || hasClass(target, 'wtBorder')
        || this.#cellBelowCursor === target) {
      return;
    }

    // Hygiene, with no behavior visible today: `elementFromPoint()` does not pierce shadow
    // boundaries, so on a document it resolves to the shadow host. `#cellBelowCursor` feeds
    // only the `=== target` short circuit above, which a one-`mouseover`-per-cell pointer
    // move never reaches, so reading it from the wrong root has no observable effect - it
    // would simply hold an element that can never match.
    this.#cellBelowCursor = (this.#gridShadowRoot ?? rootDocument).elementFromPoint(
      (event as MouseEvent).clientX, (event as MouseEvent).clientY);

    if (this.targetIsCellWithComment(event)) {
      const coords = this.hot.getCoords(target);

      if (coords) {
        const range = this.hot._createCellRange(coords);

        this.#displaySwitch?.show(range);
      }

    } else if (this.#isInRenderedTree(target)) {
      this.#displaySwitch?.hide();
    }
  };

  /**
   * `keydown` event callback of the window, in the capture phase: Escape closes a comment that the pointer or
   * the focus opened, as the Formula Builder error popup closes, and keeps it closed for its cell until the
   * pointer, the focus, and the selection have all left the cell. The key is consumed. An open cell editor, an
   * IME composition, and a focus on a surface outside the grid's cells keep their Escape (`isPopupEscape()`).
   * A comment opened for editing has the focus and keeps its own Escape (the `plugin:comments` shortcut); a
   * comment the API opened stays.
   *
   * @param {Event} event The `keydown` event.
   */
  #onWindowKeyDown = (event: Event) => {
    if (!this.#shownBySource || !this.#editor?.isVisible() || this.#editor.isFocused() ||
        !isPopupEscape(this.hot, event as KeyboardEvent)) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    this.#sources.suppressed = this.#getRangeCoords();
    this.hide();
  };

  /**
   * `focusin` event callback of the grid's root: a commented cell that gets the focus (the grid focuses the
   * highlighted cell of a selection) shows its comment at once, read only, as the ValidationMessages popup
   * opens. A range selection keeps the focus on its highlighted cell, so only that cell opens one. A focus
   * on a cell without a comment moves the comment to the cell the pointer holds, or hides it.
   *
   * @param {Event} event The `focusin` event.
   */
  #onFocusIn = (event: Event) => {
    const target = eventTargetEl(event);
    const cell = target ? this.#cellOf(target) : null;

    this.#sources.focus = cell;
    this.#releaseSuppression();

    if (!cell || !this.#editor || this.#editor.isFocused() || this.#preventEditorHiding) {
      return;
    }

    if (this.#hasComment(cell) && !this.#sources.isSuppressed(cell)) {
      this.#displaySwitch?.cancelShow();
      this.#showForSource(cell);

      return;
    }

    this.#anchorToRemainingSource();
  };

  /**
   * `focusout` event callback of the grid's root: the focus that leaves the grid's cells (for a field, a
   * menu, the page) takes the comment it opened along, unless the pointer still holds a commented cell. A
   * move to another cell is left to `focusin`, and a move into the comment field is an edit.
   *
   * @param {Event} event The `focusout` event.
   */
  #onFocusOut = (event: Event) => {
    const related = (event as FocusEvent).relatedTarget;

    if (isHTMLElement(related) && (this.#cellOf(related) !== null || related === this.getEditorInputElement())) {
      return;
    }

    this.#sources.focus = null;
    this.#releaseSuppression();
    this.#anchorToRemainingSource();
  };

  /**
   * The display switch's delayed hide: the pointer left the commented cell. The comment moves to the cell
   * the focus holds, or hides.
   */
  #onPointerLeft(): void {
    const focus = this.#sources.focus;

    if (focus && this.#editor?.isVisible() && !this.#editor.isFocused() &&
        this.#hasComment(focus) && !this.#sources.isSuppressed(focus)) {
      this.#showForSource(focus);

      return;
    }

    this.hide();
  }

  /**
   * After a source left: keeps a comment the pointer or the focus opened on the cell a source still holds,
   * moves it to that cell when the cell has a comment, or hides it. A comment the API or a shortcut opened
   * is left alone.
   */
  #anchorToRemainingSource(): void {
    if (!this.#shownBySource || !this.#editor?.isVisible() || this.#editor.isFocused()) {
      return;
    }

    const cell = this.#sources.remaining();

    if (cell && this.#hasComment(cell) && !this.#sources.isSuppressed(cell)) {
      this.#showForSource(cell);

      return;
    }

    this.hide();
  }

  /**
   * Shows the comment of a cell for the pointer or the focus, read only. A comment already on screen at the
   * cell stays as it is.
   *
   * @param {{ row: number, col: number }} cell The cell.
   */
  #showForSource(cell: { row: number; col: number }): void {
    if (this.#editor?.isVisible()) {
      const shown = this.#getRangeCoords();

      if (this.range.from && isSamePopupCell(shown, cell)) {
        return;
      }
    }

    // Set after the show, which clears the flag, and only when the show succeeded: a failed one
    // (the cell left the grid inside the display delay) returns before it clears anything, and
    // the comment on screen may be one the API opened.
    if (this.showAtCell(cell.row, cell.col)) {
      this.#shownBySource = true;
    }
  }

  /**
   * Checks whether a cell has a comment.
   *
   * @param {{ row: number, col: number }} cell The cell.
   * @returns {boolean}
   */
  #hasComment(cell: { row: number; col: number }): boolean {
    const comment = this.getCommentAtCell(cell.row, cell.col);

    return comment !== undefined && comment !== null && comment !== '';
  }

  /**
   * Returns the cell of this grid an element is in, or `null`.
   *
   * @param {HTMLElement} target The element.
   * @returns {{ row: number, col: number }|null}
   */
  #cellOf(target: HTMLElement): { row: number; col: number } | null {
    const TD = closest(target, ['TD'], this.hot.rootElement);
    const coords = TD ? this.hot.getCoords(TD as HTMLTableCellElement) : null;

    return coords && coords.row !== null && coords.col !== null ? { row: coords.row, col: coords.col } : null;
  }

  /**
   * Ends the Escape suppression once the pointer, the focus, and the selection's highlight are all off its
   * cell.
   */
  #releaseSuppression(): void {
    const cell = this.#sources.suppressed;

    if (!cell) {
      return;
    }

    const highlight = this.hot.getSelectedRangeActive()?.highlight;

    this.#sources.releaseSuppression(!!highlight && highlight.row === cell.row && highlight.col === cell.col);
  }

  /**
   * The `afterSelection` hook callback: a selection moved off the cell Escape closed the comment of ends the
   * suppression when the pointer is off it too.
   */
  #onAfterSelection = () => {
    this.#releaseSuppression();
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
   * would deactivate it at once and unlisten the grid, and the editor would lose its keys.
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
   * The lead popup of a cell (the ValidationMessages popup) opened, moved, or closed: a shown comment of that
   * cell stacks under it, or goes back to the cell position. A comment being edited stays where it is, so the
   * box does not move under the user's typing.
   */
  #onLeadPopupChange = () => {
    if (!this.#editor?.isVisible() || this.#editor.isFocused() || !this.range.from) {
      return;
    }

    this.#placeEditor();
  };

  /**
   * Runs once per animation frame in which anything scrolled (the grid's cells, an element around the grid,
   * the window): places the shown editor at its cell again, read again by its coordinates, and hides it when
   * the cell is no longer rendered, as the ValidationMessages popup does.
   */
  #onScrollFrame = () => {
    this.#followCell();
  };

  /**
   * Places the editor again when the window is resized (a zoom is one too), and hides it when the resize left
   * its cell outside the window.
   */
  #onWindowResize = () => {
    this.#followCell();
  };

  /**
   * Places the editor again after the grid refreshed its size (`refreshDimensions()`, which a window resize
   * triggers a frame later), which moves a cell of a stretched or a `%`-wide grid. Nothing moved the page, so
   * the editor is not hidden for a cell outside the window: a page scroll leaves it there, and a refresh alone
   * must not hide it. It hides only when its cell is no longer rendered.
   */
  #onAfterRefreshDimensions = () => {
    if (this.#editor?.isVisible() && this.range.from && !this.#placeEditor()) {
      this.hide();
    }
  };

  /**
   * Places the shown editor at its cell again, inside the grid's box cut to the viewport, and hides it when
   * its cell is no longer rendered, focused or not. The placement keeps a saved size: the cap to the room runs
   * before `observeSize()`, as on open.
   */
  #followCell(): void {
    if (!this.#editor?.isVisible() || !this.range.from) {
      return;
    }

    if (!this.#placeEditor()) {
      this.hide();
    }
  }

  /**
   * Drops a show still waiting on the display delay when `loadData()` leaves its cell without a comment. The
   * hover that armed it rested on a cell of the old data, so the show ran over a cell of the new data (a
   * switch to another data set) and opened an empty editor there. A cell that still has a comment keeps its
   * show: an app that reloads the same data more often than the delay never let a hovered comment open. A
   * pending hide stays armed. `updateData()` is left alone: the wrappers send it on every re-render with the
   * data the grid already shows.
   */
  #onAfterLoadData = () => {
    const cell = this.#displaySwitch?.getPendingShowCell() ?? null;
    const comment = cell ? this.getCommentAtCell(cell.row, cell.col) : undefined;

    if (cell && (comment === undefined || comment === null)) {
      this.#displaySwitch?.cancelShow();
    }
  };

  /**
   * Reads the comment of the open editor's cell before an undo or a redo changes it.
   */
  #onBeforeUndoRedo = () => {
    this.#commentBeforeUndoRedo = this.#editor?.isVisible() && this.range.from ? this.getComment() : undefined;
  };

  /**
   * An undo or a redo can change the comment under an open editor. Show the comment the cell holds
   * now, so a later save cannot write the text from before the undo back. The editor is hidden when
   * its cell is gone, or when the step removed the cell's comment. A step that did not touch the
   * comment leaves the editor's text as it is – it may be a comment still being typed.
   */
  #onAfterUndoRedo = () => {
    if (!this.#editor?.isVisible() || !this.range.from) {
      return;
    }

    const { row, col } = this.#getRangeCoords();

    if (row < 0 || col < 0 || row >= this.hot.countRows() || col >= this.hot.countCols()) {
      this.hide();

      return;
    }

    const comment = this.getComment();

    if (comment === this.#commentBeforeUndoRedo) {
      this.refreshEditor(true);

      return;
    }

    if (comment === undefined) {
      this.#closeEditorWithoutSave();

      return;
    }

    this.#commentValueBeforeSave = comment;
    this.#editor.setValue(this.#commentValueBeforeSave);
    this.refreshEditor(true);
  };

  /**
   * Hides the editor without saving its text. The blur that leaving the editor fires would save
   * the text as the cell's comment, so it is fired here, with the save turned off.
   */
  #closeEditorWithoutSave() {
    if (this.#editor?.isFocused()) {
      this.#preventEditorSaveOnBlur = true;
      this.#editor.getInputElement()?.blur();
      this.#preventEditorSaveOnBlur = false;
      this.hot.getShortcutManager().setActiveContextName('grid');
    }

    this.#commentValueBeforeSave = '';
    this.hide();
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

    this.#closeEditorWithoutSave();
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
    this.#resize?.cancel();
    this.#editor?.destroy();
    this.#displaySwitch?.destroy();

    super.destroy();
  }
}
