import { BasePlugin } from '../base';
import {
  getFirstChangedTouch,
  getTouchPointById,
  isImmediatePropagationStopped,
  isRightClick,
} from '../../helpers/dom/event';
import { getParentWindow } from '../../helpers/dom/element';
import { getCellCoordsFromMousePosition } from '../../helpers/dom/cellCoords';
import { AutoScroller } from './autoScroller';
import { LICENSE } from './feature.generated';

export const PLUGIN_KEY = 'dragToScroll';
export const PLUGIN_PRIORITY = 100;

/**
 * Represents viewport boundaries used for drag-to-scroll detection.
 */
interface Boundaries {
  width?: number;
  height?: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * @description
 * Plugin used to scroll Handsontable DataGrid by selecting a cell and dragging outside of the visible viewport.
 *
 *
 * @class DragToScroll
 * @plugin DragToScroll
 */
export class DragToScroll extends BasePlugin {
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
      interval: {
        min: 20,
        max: 500,
      },
      rampDistance: 120,
    };
  }

  /**
   * Size of an element and its position relative to the viewport,
   * e.g. {bottom: 449, height: 441, left: 8, right: 814, top: 8, width: 806, x: 8, y:8}.
   *
   * @type {DOMRect}
   */
  boundaries: Boundaries | null = null;
  /**
   * Callback function.
   *
   * @private
   * @type {Function}
   */
  callback: ((diffX: number, diffY: number) => void) | null = null;
  /**
   * Flag indicates mouseDown/mouseUp.
   *
   * @private
   * @type {boolean}
   */
  listening = false;
  /**
   * Auto scroller for managing independent horizontal and vertical scroll timers.
   *
   * @type {AutoScroller}
   */
  #autoScroller = new AutoScroller(
    (fn: () => void, delay: number) => this.hot._registerTimeout(fn, delay) as unknown as number
  )
    .addLocalHook('scrollHorizontal', (distance: number) => this.#scrollHorizontal(distance))
    .addLocalHook('scrollVertical', (distance: number) => this.#scrollVertical(distance));
  /**
   * Flag indicates if the mouse is outside the viewport.
   *
   * @type {boolean}
   */
  #isOutsideViewport = false;
  /**
   * Kind of drag currently active. Cell drags extend the selection directly. Corner,
   * move, and handle drags only use the auto-scroll timers because their owning plugins
   * update their state through the `afterScroll` hook.
   *
   * @type {('cell'|'corner'|'move'|'handle'|null)}
   */
  #activeDragKind: 'cell' | 'corner' | 'move' | 'handle' | null = null;
  /**
   * Last observed mouse X coordinate (client space). Cached so that the viewport
   * can recompute the edge cell on each `afterScroll` tick even when the mouse
   * stays stationary outside the viewport.
   *
   * @type {number | null}
   */
  #lastClientX: number | null = null;
  /**
   * Last observed mouse Y coordinate (client space).
   *
   * @type {number | null}
   */
  #lastClientY: number | null = null;
  /**
   * Reference to the controller object from `beforeOnCellMouseDown`. The
   * object is mutated in-place by all hook handlers, so by the time
   * `#onAfterScroll` reads it the flags are fully set.
   *
   * @type {object | null}
   */
  #mouseDownController: { row?: boolean; column?: boolean } | null = null;
  /**
   * `Touch.identifier` of the finger that started a touch drag, so later touch events can be told
   * apart from any other finger on the screen.
   *
   * @type {number | null}
   */
  #dragTouchId: number | null = null;

  /**
   * Checks if the plugin is enabled in the handsontable settings. This method is executed in {@link Hooks#beforeInit}
   * hook and if it returns `true` then the {@link DragToScroll#enablePlugin} method is called.
   *
   * @returns {boolean}
   */
  isEnabled(): boolean {
    return !!this.hot.getSettings()[PLUGIN_KEY];
  }

  /**
   * Enables the plugin functionality for this Handsontable instance.
   */
  enablePlugin() {
    if (this.enabled) {
      return;
    }

    this.#autoScroller.configure({
      intervalRange: this.getSetting<{ min: number; max: number }>('interval'),
      rampDistance: this.getSetting<number>('rampDistance'),
    });

    this.addHook('beforeOnCellMouseDown', (event: MouseEvent, _coords: unknown, _TD: unknown, controller: unknown) => {
      // A listener that stopped the event owns the gesture: the core skips its selection handling
      // for it, so there is no selection to extend, and the owner scrolls on its own if it needs
      // to (the FormulaBuilder reference drag runs its own edge auto-scroller). Listening anyway
      // would scroll the viewport a second time on every tick of that drag.
      if (isImmediatePropagationStopped(event)) {
        return;
      }

      const typedController = (typeof controller === 'object' && controller !== null)
        ? controller as { row?: boolean; column?: boolean }
        : null;

      this.#setupListening('cell', event, typedController);
    });
    this.addHook('afterOnCellCornerMouseDown', this.#onCellCornerMouseDown);
    this.addHook('afterOnSelectionEdgeMouseDown', this.#onSelectionEdgeMouseDown);
    this.addHook('afterOnSelectionHandleMouseDown', this.#onSelectionHandleMouseDown);
    this.addHook('afterSelection', this.#onAfterSelection);
    this.addHook('afterScroll', this.#onAfterScroll);
    this.addHook('beforeLoadData', this.#onBeforeLoadData);

    this.registerEvents();

    super.enablePlugin();
  }

  /**
   * Updates the plugin's state.
   *
   * This method is executed when [`updateSettings()`](@/api/core.md#updatesettings) is invoked with any of the following configuration options:
   *  - [`dragToScroll`](@/api/options.md#dragtoscroll)
   */
  updatePlugin() {
    this.disablePlugin();
    this.enablePlugin();

    super.updatePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   */
  disablePlugin() {
    this.#autoScroller.stop();
    this.unregisterEvents();

    super.disablePlugin();
  }

  /**
   * Sets the boundaries/dimensions of the scrollable viewport.
   *
   * @param {DOMRect|{left: number, right: number, top: number, bottom: number}} [boundaries] An object with
   * coordinates. Contains the window boundaries by default. The object is compatible with DOMRect.
   */
  setBoundaries(boundaries: Boundaries = {
    left: 0,
    right: this.hot.rootWindow.innerWidth,
    top: 0,
    bottom: this.hot.rootWindow.innerHeight,
  }): void {
    this.boundaries = boundaries;
  }

  /**
   * Changes callback function.
   *
   * @param {Function} callback The callback function.
   */
  setCallback(callback: (diffX: number, diffY: number) => void): void {
    this.callback = callback;
  }

  /**
   * Checks if the mouse position (X, Y) is outside the viewport and fires a callback with calculated X an Y diffs
   * between passed boundaries.
   *
   * @param {number} x Mouse X coordinate to check.
   * @param {number} y Mouse Y coordinate to check.
   */
  check(x: number, y: number): void {
    let diffX = 0;
    let diffY = 0;
    const { boundaries } = this;

    if (boundaries) {
      if (y < boundaries.top) {
        // y is less than top
        diffY = y - boundaries.top;

      } else if (y > boundaries.bottom) {
        // y is more than bottom
        diffY = y - boundaries.bottom;
      }

      if (x < boundaries.left) {
        // x is less than left
        diffX = x - boundaries.left;

      } else if (x > boundaries.right) {
        // x is more than right
        diffX = x - boundaries.right;
      }
    }

    this.#isOutsideViewport = diffY !== 0 || diffX !== 0;

    if (this.callback) {
      this.callback(diffX, diffY);
    }
  }

  /**
   * Enables listening on the `mousemove` and `touchmove` events.
   *
   * @private
   */
  listen() {
    this.listening = true;
  }

  /**
   * Disables listening on the `mousemove` and `touchmove` events.
   *
   * @private
   */
  unlisten() {
    this.listening = false;
    this.#activeDragKind = null;
    this.#dragTouchId = null;
    this.#lastClientX = null;
    this.#lastClientY = null;
    this.#isOutsideViewport = false;
    this.#mouseDownController = null;
    this.#autoScroller.stop();
  }

  /**
   * Returns current state of listening.
   *
   * @private
   * @returns {boolean}
   */
  isListening() {
    return this.listening;
  }

  /**
   * Registers dom listeners.
   *
   * @private
   */
  registerEvents() {
    const { rootWindow } = this.hot;

    let frame: Window | null = rootWindow;

    while (frame) {
      this.eventManager.addEventListener(frame.document, 'contextmenu', () => this.unlisten());
      this.eventManager.addEventListener(frame.document, 'mouseup', () => this.unlisten());
      this.eventManager.addEventListener(frame.document, 'keydown', (event: Event) => {
        if ('key' in event && event.key === 'Escape') {
          this.unlisten();
        }
      });
      this.eventManager.addEventListener(frame.document, 'mousemove', (event: Event) => {
        this.#onMouseMove(event as MouseEvent);
      });

      // Touch input needs its own listeners: a browser fires no `mousemove` while a finger is
      // down, so without these the auto-scroller never receives a position on mobile (#11658).
      this.eventManager.addEventListener(frame.document, 'touchstart', this.#onTouchStart);
      this.eventManager.addEventListener(frame.document, 'touchmove', this.#onTouchMove);
      this.eventManager.addEventListener(frame.document, 'touchend', this.#onTouchEnd);
      this.eventManager.addEventListener(frame.document, 'touchcancel', this.#onTouchEnd);

      frame = getParentWindow(frame) as Window | null;
    }
  }

  /**
   * Unbinds the events used by the plugin.
   *
   * @private
   */
  unregisterEvents() {
    this.eventManager.clear();
  }

  /**
   * On after on cell/cellCorner mouse down listener.
   *
   * @param {('cell'|'corner'|'move'|'handle')} kind The active drag interaction.
   * @param {Event} event The pointer event that started the drag - a `mousedown` on desktop, a
   * `touchstart` on mobile.
   * @param {object} [controller] The controller object from `beforeOnCellMouseDown`.
   */
  #setupListening(
    kind: 'cell' | 'corner' | 'move' | 'handle',
    event: Event,
    controller: { row?: boolean; column?: boolean } | null = null
  ) {
    if (isRightClick(event)) {
      return;
    }

    // Regular drag-select is a no-op when selectionMode is 'single'. Autofill
    // drag is unaffected.
    if (kind === 'cell' && this.hot.getSettings().selectionMode === 'single') {
      return;
    }

    this.#activeDragKind = kind;
    this.#mouseDownController = controller;

    const scrollHandler = this.hot.view._wt.wtOverlays.topOverlay.mainTableScrollableElement;

    if (scrollHandler === this.hot.rootWindow) {
      this.setBoundaries();
    } else {
      const boundaries = (scrollHandler as HTMLElement).getBoundingClientRect();

      // The row headers sit on the inline start side: the left edge in LTR, the right edge in RTL.
      // Reserving their width on the wrong side makes a pointer over the columns next to that edge (the
      // `fixedColumnsEnd` columns, in RTL) look like it is past the viewport.
      const rowHeaderWidth = this.hot.view.getRowHeaderWidth();
      const isRtl = this.hot.isRtl();

      this.setBoundaries({
        left: boundaries.left + (isRtl ? 0 : rowHeaderWidth),
        right: boundaries.right - (isRtl ? rowHeaderWidth : 0),
        top: boundaries.top + this.hot.view.getColumnHeaderHeight(),
        bottom: boundaries.bottom,
      });
    }

    this.setCallback((scrollX: number, scrollY: number) => {
      const { selection } = this.hot;

      // Suppress the irrelevant scroll axis for header-based selections:
      // row header drags only need vertical scrolling, column header drags only horizontal.
      const x = selection.isSelectedByRowHeader() ? 0 : scrollX;
      const y = selection.isSelectedByColumnHeader() ? 0 : scrollY;

      // Always call update — passing (0, 0) stops the timers when the mouse
      // returns inside the viewport.
      this.#autoScroller.update({ x, y });
    });

    this.listen();
  }

  /**
   * Stops auto-scrolling a move-cells or autofill drag when `loadData()` replaces the data. Both
   * plugins end such a drag there, and the button is still held, so without this the auto-scroller
   * kept scrolling the data that replaced it until the release.
   */
  #onBeforeLoadData = (): void => {
    if (this.#activeDragKind === 'move' || this.#activeDragKind === 'corner') {
      this.unlisten();
    }
  };

  /**
   * Starts auto-scrolling for a move-zone drag, but only if MoveCells actually began one.
   *
   * The `afterOnSelectionEdgeMouseDown` hook fires unconditionally from `TableView`, while MoveCells
   * may reject the press (no movable range, a drag already running). MoveCells owns the drag and its
   * listener runs first — plugins initialize in ascending `PLUGIN_PRIORITY` order, and MoveCells is
   * 25 against this plugin's 100 — so the drag state is already settled by the time this runs.
   * Without the check, auto-scroll would run with no drag in progress.
   *
   * @param {MouseEvent} event The move-zone mouse event.
   */
  #onSelectionEdgeMouseDown = (event: MouseEvent): void => {
    if (this.hot.getPlugin('moveCells')?.isDragActive() !== true) {
      return;
    }

    this.#setupListening('move', event);
  };

  /**
   * Starts auto-scrolling for a fill handle drag, but only if Autofill actually began one. Autofill
   * starts no gesture for a press of another button than the primary one, and its listener runs first
   * (priority 20 against this plugin's 100), so its session already runs or not when this runs.
   * Without the check, a middle press on the fill handle scrolled the grid with no fill.
   *
   * @param {MouseEvent} event The fill handle mouse event.
   */
  #onCellCornerMouseDown = (event: MouseEvent): void => {
    const autofill = this.hot.getPlugin('autofill');

    if (!autofill?.enabled || !this.hot._getDragController().isPressed(autofill)) {
      return;
    }

    this.#setupListening('corner', event);
  };

  /**
   * Starts auto-scrolling for a selection-handle drag, but only if SelectionHandles actually began
   * one. Same ordering guarantee as `#onSelectionEdgeMouseDown` (SelectionHandles is priority 24).
   *
   * @param {MouseEvent} event The selection-handle mouse event.
   */
  #onSelectionHandleMouseDown = (event: MouseEvent): void => {
    if (this.hot.getPlugin('selectionHandles')?.isDragActive() !== true) {
      return;
    }

    this.#setupListening('handle', event);
  };

  /**
   * Starts auto-scrolling for a mobile selection-handle drag.
   *
   * The mobile handles run entirely on touch events, so no `mousedown` reaches them and the
   * `afterOnSelectionHandleMouseDown` hook never fires - hence this separate entry point. The
   * ordering is guaranteed by DOM bubbling rather than by plugin priority: MultipleSelectionHandles
   * listens on `rootElement`, a descendant of the document this listener sits on, so it has already
   * recorded the drag by the time this runs.
   *
   * @param {Event} event The `touchstart` event.
   */
  #onTouchStart = (event: Event): void => {
    // Every later finger lands while the handle drag is still running, so this fires again for each
    // one. Keep following the finger that started the drag - taking the newest instead would leave
    // auto-scroll chasing a resting thumb, and would end the drag when that thumb lifted.
    if (this.#dragTouchId !== null) {
      return;
    }

    const touch = getFirstChangedTouch(event);

    // No identifier means no way to tell this finger from any other later on, so there would be no
    // safe moment to stop. Better not to start: `#dragTouchId` stays in step with being touch-armed,
    // which is what `#onTouchEnd` relies on.
    if (touch === null) {
      return;
    }

    // Ask about THIS finger, not merely whether some drag is running. A drag can outlive the
    // auto-scroller - `unlisten()` also runs on Escape and on `contextmenu` - and `isDragged()`
    // alone would then let the next touch anywhere in the document start scrolling the grid.
    if (this.hot.getPlugin('multipleSelectionHandles')?.isDraggedBy(touch.identifier) !== true) {
      return;
    }

    this.#dragTouchId = touch.identifier;

    this.#setupListening('handle', event);
  };

  /**
   * Feeds the moving finger's position to the auto-scroller.
   *
   * @param {Event} event The `touchmove` event.
   */
  #onTouchMove = (event: Event): void => {
    if (!this.isListening() || this.#dragTouchId === null) {
      return;
    }

    const point = getTouchPointById(event, this.#dragTouchId);

    if (point === null) {
      return;
    }

    this.#trackPointer(point.clientX, point.clientY);
  };

  /**
   * Stops auto-scrolling once the finger that started the drag leaves the screen.
   *
   * `touchend` and `touchcancel` fire once per finger, so "a finger lifted" is not the same question
   * as "the dragging finger lifted". Answering the first would let a palm or a second finger stop a
   * drag still in progress - and nothing re-arms short of a new `touchstart`, so auto-scroll would
   * stay dead for the rest of it.
   *
   * @param {Event} event The `touchend` or `touchcancel` event.
   */
  #onTouchEnd = (event: Event): void => {
    // Nothing of ours is running on touch. A mouse drag can be, though - these listeners sit on the
    // document, and a hybrid device fires touch events during one - and it is not this handler's to
    // end.
    if (this.#dragTouchId === null) {
      return;
    }

    if (getTouchPointById(event, this.#dragTouchId) !== null) {
      return;
    }

    this.unlisten();
  };

  /**
   * Scrolls the viewport horizontally by one column. Stops the horizontal axis
   * of the auto-scroller when `scrollViewportTo` reports that no scroll
   * happened — meaning the viewport is already pegged against the first or
   * last column.
   *
   * Under RTL, the screen-x → column-index mapping is visually inverted:
   * a mouse past the screen-right edge wants to reveal LOWER column indexes
   * (which are visually to the right of the current viewport), and past the
   * screen-left edge wants HIGHER column indexes.
   *
   * @param {number} distance Horizontal distance from viewport edge (positive = right, negative = left).
   */
  #scrollHorizontal(distance: number) {
    const shouldAdvance = this.hot.isRtl() ? distance < 0 : distance > 0;
    // Advance (right in LTR / left in RTL): target the first column past the last fully visible one.
    // Retreat (left in LTR / right in RTL): target the column before the first partially visible one.
    // No explicit horizontalSnap — auto-snapping in scrollViewportHorizontally detects which side the
    // target column is on and snaps accordingly: off-screen right → 'end' (right edge), off-screen
    // left → 'start' (left edge). This keeps the selection stuck to whichever viewport edge the
    // mouse pushed past, and works correctly for both LTR and RTL layouts.
    const scrollColumn = shouldAdvance
      ? this.hot.getLastFullyVisibleColumn() + 1
      : this.hot.getFirstPartiallyVisibleColumn() - 1;

    // The no-op callback causes hot.scrollViewportTo to call view.render() after scrolling,
    // which ensures afterScroll fires even in environments where programmatic window.scrollTo()
    // does not emit a native `scroll` DOM event (e.g. headless Chrome without scroll-event support).
    const isScrolled = this.hot.scrollViewportTo({ col: scrollColumn }, () => {});

    if (!isScrolled) {
      this.#autoScroller.stopHorizontal();
    }
  }

  /**
   * Scrolls the viewport vertically by one row. Stops the vertical axis of the
   * auto-scroller when `scrollViewportTo` reports that no scroll happened.
   *
   * @param {number} distance Vertical distance from viewport edge (positive = down, negative = up).
   */
  #scrollVertical(distance: number) {
    const firstVisibleRow = this.hot.getFirstFullyVisibleRow();
    const lastVisibleRow = this.hot.getLastFullyVisibleRow();
    const scrollRow = distance > 0 ? lastVisibleRow + 1 : firstVisibleRow - 1;

    // See the comment in #scrollHorizontal for why a no-op callback is passed.
    const isScrolled = this.hot.scrollViewportTo({ row: scrollRow }, () => {});

    if (!isScrolled) {
      this.#autoScroller.stopVertical();
    }
  }

  /**
   * Prevents viewport scroll when the cursor is outside the viewport during
   * an active drag-scroll. Limited to the active-drag window so that ordinary
   * `selectCell` / mouse-click selections still scroll-into-view normally.
   *
   * @param {number} row Selection start visual row index.
   * @param {number} column Selection start visual column index.
   * @param {number} endRow Selection end visual row index.
   * @param {number} endColumn Selection end visual column index.
   * @param {object} preventScrolling A reference to the observable object with the `value` property.
   *                                  Property `preventScrolling.value` expects a boolean value that
   *                                  Handsontable uses to control scroll behavior after selection.
   */
  #onAfterSelection = (
    row: number, column: number, endRow: number, endColumn: number, preventScrolling: { value: boolean }
  ) => {
    if (this.listening && this.#isOutsideViewport) {
      preventScrolling.value = true;
    }
  };

  /**
   * 'mouseMove' event callback.
   *
   * @private
   * @param {MouseEvent} event `mousemove` event properties.
   */
  #onMouseMove(event: MouseEvent) {
    if (!this.isListening()) {
      return;
    }

    this.#trackPointer(event.clientX, event.clientY);
  }

  /**
   * Records the latest pointer position and runs the viewport-boundary check that drives the
   * auto-scroller. Shared by the mouse and the touch input paths.
   *
   * @param {number} clientX The pointer's viewport X coordinate.
   * @param {number} clientY The pointer's viewport Y coordinate.
   */
  #trackPointer(clientX: number, clientY: number) {
    this.#lastClientX = clientX;
    this.#lastClientY = clientY;

    this.check(clientX, clientY);
  }

  /**
   * Extends the regular drag-select selection to the cell at the clamped mouse position
   * after each viewport auto-scroll tick. Autofill drags are skipped — the autofill plugin
   * owns its own selection extension via its `afterScroll` hook.
   */
  #onAfterScroll = () => {
    if (this.#activeDragKind !== 'cell') {
      return;
    }

    if (!this.#isOutsideViewport) {
      return;
    }

    if (this.#lastClientX === null || this.#lastClientY === null) {
      return;
    }

    if (this.hot.getSettings().selectionMode === 'single') {
      return;
    }

    // When another plugin claimed the drag via the controller (e.g. manualRowMove
    // sets controller.row = true), skip selection extension. The controller object
    // is captured by reference in #setupListening and mutated in-place by later
    // handlers, so by now the flags reflect the final state.
    if (this.#mouseDownController?.row || this.#mouseDownController?.column) {
      return;
    }

    const { selection, view } = this.hot;
    const edgeCell = getCellCoordsFromMousePosition(this.hot, this.#lastClientX, this.#lastClientY);

    if (!edgeCell) {
      return;
    }

    let targetRow = edgeCell.row ?? 0;
    let targetCol = edgeCell.col ?? 0;

    // Clamp the target to the last fully visible row/column so that the
    // selection border stays inside the viewport. Without this, the target
    // could land on a partially visible row/column whose border is clipped
    // by the viewport edge.
    const firstFullyVisibleRow = view.getFirstFullyVisibleRow() ?? 0;
    const lastFullyVisibleRow = view.getLastFullyVisibleRow() ?? 0;
    const firstFullyVisibleColumn = view.getFirstFullyVisibleColumn() ?? 0;
    const lastFullyVisibleColumn = view.getLastFullyVisibleColumn() ?? 0;

    if (targetRow > lastFullyVisibleRow) {
      targetRow = lastFullyVisibleRow;
    } else if (targetRow < firstFullyVisibleRow) {
      targetRow = firstFullyVisibleRow;
    }

    if (targetCol > lastFullyVisibleColumn) {
      targetCol = lastFullyVisibleColumn;
    } else if (targetCol < firstFullyVisibleColumn) {
      targetCol = firstFullyVisibleColumn;
    }

    // Preserve "whole row" / "whole column" semantics for header-based selections.
    // This mirrors the logic in mouseEventHandler.js mouseOver().
    if (selection.isSelectedByRowHeader()) {
      targetCol = this.hot.countCols() - 1;
    }
    if (selection.isSelectedByColumnHeader()) {
      targetRow = this.hot.countRows() - 1;
    }

    const target = this.hot._createCellCoords(targetRow, targetCol);
    const currentRange = this.hot.getSelectedRangeLast();

    // Skip the setRangeEnd call when the edge cell matches the current
    // selection end. Avoids a redundant `afterSelection` firing and re-render
    // on each tick.
    if (currentRange && currentRange.to.row === target.row && currentRange.to.col === target.col) {
      return;
    }

    selection.setRangeEnd(target);
  };

  /**
   * Destroys the plugin instance.
   */
  destroy() {
    this.#autoScroller.destroy();

    super.destroy();
  }
}
