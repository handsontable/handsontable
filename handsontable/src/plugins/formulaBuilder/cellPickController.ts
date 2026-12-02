// Only the `#` fields use the package's types; signatures use `gridContract.ts` (see there).
import type { HeaderDragTracker, RangeDragTracker } from 'hyperformula-ui';
import { isMacOS } from '../../helpers/browser';
import {
  getFirstChangedTouch,
  getTouchPointById,
  hasTouchList,
  isLeftClick,
} from '../../helpers/dom/event';
import { getDeepActiveElement, isHTMLElement } from '../../helpers/dom/element';
import { keepPageTextSelection } from '../../utils/pageTextSelection';
import type { HandsontableAdapter } from './handsontableAdapter';
import type { CellAddress, CellRange, HeaderAxis, HeaderPick, PickingEditor } from './gridContract';

/**
 * The `hyperformula-ui` module namespace (see `internalTypes.ts` for why it is not shared).
 */
type CoreModule = typeof import('hyperformula-ui');

/**
 * Header controls that other plugins claim from their own `beforeOnCellMouseDown` listener and act on
 * when the press is released. Those listeners run after the pick and do not read the claim, so a pick
 * started on one would insert a reference and also run the control (collapse a group, check a column,
 * select a row). A press on one is left to its plugin instead.
 */
const HEADER_CONTROL_SELECTOR = [
  '.collapsibleIndicator',
  '.ht_nestingButton',
  '.htCheckboxHeaderInput',
  '.htRowSelectionCell',
  '.htRowSelectionCheckbox',
].join(', ');
/**
 * Cell controls that another plugin claims on `mousedown` and toggles on the release (see
 * `HEADER_CONTROL_SELECTOR`).
 */
const CELL_CONTROL_SELECTOR = '.htRowSelectionCheckbox';
/**
 * The part of a checkbox cell whose native `click` toggles the box: the input, or a label around it.
 */
const CHECKBOX_TOGGLE_SELECTOR = 'input[type="checkbox"], label';

/**
 * Row/column coordinates in visual space.
 */
interface GridCoords {
  row: number;
  col: number;
}

/**
 * Where a pick starts, in HyperFormula coordinates: a cell, or the span of the header a header pick
 * started on (a nested-header group covers several columns).
 */
type PickAnchor =
  | { kind: 'cell'; cell: CellAddress }
  | { kind: 'header'; axis: HeaderAxis; start: number; end: number };

/**
 * The last pick of the edit: where it started, the editor text and caret right after it, whether it
 * started a range (a double-click), which the next plain press ends, and whether it extended the pick
 * before it into a range.
 */
interface LastPick {
  anchor: PickAnchor;
  text: string;
  caret: number;
  startsRange: boolean;
  extended: boolean;
}

/**
 * Handsontable's `beforeOnCellMouseDown`/`beforeOnCellMouseOver` event controller.
 */
interface SelectionController {
  row: boolean;
  column: boolean;
  cell: boolean;
}

/**
 * Dependencies injected by the plugin into {@link CellPickController}.
 */
export interface CellPickControllerDeps {
  /**
   * The injected `hyperformula-ui` module namespace.
   */
  core: unknown;
  /**
   * Returns the live adapter, or `null` before enable/after destroy.
   *
   * @returns {HandsontableAdapter | null}
   */
  getAdapter(): HandsontableAdapter | null;
  /**
   * Returns the live core formula editor, or `null` when not editing.
   *
   * @returns {PickingEditor | null}
   */
  getActiveEditor(): PickingEditor | null;
  /**
   * Returns the visual coordinates of the cell the formula bar edits, or `null`.
   *
   * @returns {GridCoords | null}
   */
  getBarSelected(): GridCoords | null;
  /**
   * Maps visual coordinates to HyperFormula coordinates.
   *
   * @param {GridCoords} coords The visual coordinates.
   * @returns {GridCoords}
   */
  toHfCoords(coords: GridCoords): GridCoords;
  /**
   * Requests the bar-to-inline editing handoff.
   */
  emitSwitchToInline(): void;
  /**
   * Returns Handsontable's active editor instance.
   *
   * @returns {unknown}
   */
  getHostActiveEditor(): unknown;
  /**
   * Hands the keyboard back to the grid after a pick of an in-cell edit. A drag released outside the
   * grid leaves the grid unlistened (the `click` after the release unlistens it), so the implementation
   * must listen after that click. A pick of a bar-hosted edit does not call it, wherever it was
   * released: the focus stays in the bar, and a listening grid would run its shortcuts on the keys
   * typed there.
   */
  relisten(): void;
  /**
   * Takes the keyboard from the grid again after a pick of a bar-hosted edit. The grid's own cell
   * `mousedown` handler calls `listen()` before the pick claims the press, so without it the keys
   * typed in the bar would run the grid's shortcuts. The implementation must run
   * after the `click` that follows the release.
   */
  unlisten(): void;
  /**
   * Whether the open edit is hosted by the formula bar (the in-cell editor is hidden).
   *
   * @returns {boolean}
   */
  isBarHostedEdit(): boolean;
  /**
   * Returns the master overlay scroll holder, or `null`.
   *
   * @returns {HTMLElement | null}
   */
  getScrollHolder(): HTMLElement | null;
  /**
   * Returns the host document.
   *
   * @returns {Document}
   */
  getRootDocument(): Document;
  /**
   * Returns the visual columns a column header covers: one column, or a nested-header group's span.
   *
   * @param {GridCoords} coords The header coordinates (a negative row).
   * @returns {{ start: number, end: number }}
   */
  getColumnHeaderSpan(coords: GridCoords): { start: number; end: number };
  /**
   * Returns the first visual row the viewport shows in full, which a drag held on a column header
   * clamps to. Frozen rows count as shown, so a grid with frozen rows reports its first row.
   *
   * @returns {number}
   */
  firstVisibleRow(): number;
  /**
   * Returns the first visual column the viewport shows in full, which a drag held on a row header
   * clamps to. Frozen columns count as shown, so a grid with frozen columns reports its first column.
   *
   * @returns {number}
   */
  firstVisibleCol(): number;
  /**
   * Runs the callback in a later task, after the event being dispatched now has reached every
   * listener.
   *
   * @param {Function} callback The callback.
   */
  deferTask(callback: () => void): void;
  /**
   * Tells a screen reader that a double-click started a range and that the next click ends it.
   */
  announceRangeStart(): void;
}

/**
 * Whether a press may start a pick: a primary-button mouse press or a touch. A right-click opens the
 * context menu and a middle click scrolls, so neither picks. On macOS Ctrl+click is the context menu
 * gesture too, although it reports the primary button.
 *
 * @param {MouseEvent | undefined} event The press event, or `undefined` for a press made by the API.
 * @returns {boolean}
 */
function isPickPress(event: MouseEvent | undefined): boolean {
  if (event === undefined || hasTouchList(event)) {
    return true;
  }

  return isLeftClick(event) && !(isMacOS() && event.ctrlKey);
}

/**
 * Whether a press appends a reference instead of replacing the one at the caret: Ctrl or Cmd, the
 * modifier the grid adds a selection layer with. A macOS Ctrl+click never gets here, see
 * `isPickPress()`.
 *
 * @param {MouseEvent | undefined} event The press event.
 * @returns {boolean}
 */
function isAppendPress(event: MouseEvent | undefined): boolean {
  return Boolean(event?.metaKey || event?.ctrlKey);
}

/**
 * Whether a press is the second press of a double-click with no modifier held: the single-pointer way
 * to start a range, which the next plain press ends. A tap reports no click count, so it never starts one.
 *
 * @param {MouseEvent | undefined} event The press event.
 * @returns {boolean}
 */
function isRangeStartPress(event: MouseEvent | undefined): boolean {
  if (event === undefined || hasTouchList(event)) {
    return false;
  }

  return event.detail === 2 && !event.shiftKey && !isAppendPress(event);
}

/**
 * Reads the viewport position of a press, from the first changed touch of a touch event.
 *
 * @param {MouseEvent | undefined} event The press event.
 * @returns {{ x: number, y: number } | undefined}
 */
function readPressPoint(event: MouseEvent | undefined): { x: number; y: number } | undefined {
  if (event === undefined) {
    return undefined;
  }

  if (hasTouchList(event)) {
    const touch = getFirstChangedTouch(event);

    return touch ? { x: touch.clientX, y: touch.clientY } : undefined;
  }

  return { x: event.clientX, y: event.clientY };
}

/**
 * Returns the nearest element matching the selector from the event's target up, or `null`.
 *
 * @param {MouseEvent | undefined} event The mouse event.
 * @param {string} selector The CSS selector.
 * @returns {Element | null}
 */
function closestTarget(event: MouseEvent | undefined, selector: string): Element | null {
  const target = event?.target as Element | null | undefined;

  return typeof target?.closest === 'function' ? target.closest(selector) : null;
}

/**
 * Owns click/drag reference picking on the grid, cells and headers alike.
 *
 * A pick claims the whole mouse gesture: its listeners run first (order index `-1`, see the
 * plugin's `AGENTS.md`), set every flag of the selection controller, and stop the event's
 * immediate propagation. The core then skips its own selection handling and every
 * `afterOnCell*` listener - so NestedHeaders never selects a group span under a header pick -
 * and DragToScroll, which runs later in the same hook, sees the stopped event and stays out of
 * the drag that the pick's own edge auto-scroller drives.
 *
 * Handsontable reports header coordinates as negative (`{row: -1}` on a column
 * header, `{col: -1}` on a row header, both negative on the corner - bailed on),
 * so a negative-axis mousedown routes to the header tracker instead of the cell
 * tracker. An eligible header mousedown also arms a one-shot document-capture
 * click swallow - the DropdownMenu plugin opens its menu from a root-element
 * `click` on the header's button, which a suppressed mousedown alone does not stop.
 */
export class CellPickController {
  /**
   * Injected plugin dependencies.
   */
  readonly #deps: CellPickControllerDeps;
  /**
   * The injected `hyperformula-ui` module namespace.
   */
  readonly #core: CoreModule;
  /**
   * Cell/range reference drag tracker.
   */
  readonly #tracker: RangeDragTracker;
  /**
   * Header reference drag tracker.
   */
  readonly #headerTracker: HeaderDragTracker;
  /**
   * The element focused before a pick began, restored on drop.
   */
  #focusBeforePick: HTMLElement | null = null;
  /**
   * The axis of the active header drag, or `null`.
   */
  #headerAxis: HeaderAxis | null = null;
  /**
   * Disarms the pending trailing click swallow (header or checkbox), when armed.
   */
  #clickSwallowCleanup: (() => void) | null = null;
  /**
   * Removes the document and window listeners of the active drag, when one is active. They are
   * bound for the length of a drag only, so an idle grid adds no document `mousemove` listener.
   */
  #removeDragListeners: (() => void) | null = null;
  /**
   * The identifier of the finger a touch pick follows, or `null` for a mouse pick.
   */
  #touchId: number | null = null;
  /**
   * Removes the pending one-shot `touchend` listener a touch pick arms, when armed.
   */
  #touchEndCancelCleanup: (() => void) | null = null;
  /**
   * The HyperFormula span of the header a header drag started on (a nested-header group covers
   * several), whether it appends, and the index the header tracker is anchored at now.
   */
  #headerDrag: { start: number; end: number; append: boolean; trackerAnchor: number } | null = null;
  /**
   * Removes the listeners that end a drag `reset()` cancelled mid-gesture, `null` when none is held.
   * While set, the rest of that gesture stays claimed (see `reset()`).
   */
  #releaseCancelledDrag: (() => void) | null = null;
  /**
   * The anchor of the active cell drag, in HyperFormula coordinates.
   */
  #cellDragAnchor: CellAddress | null = null;
  /**
   * The last pick of the edit (a cell, a range or a header), with the editor text and caret right after
   * it. A Shift+press, or any plain press after a pick that started a range, extends that pick while the
   * editor still holds exactly that text and caret.
   */
  #lastPick: LastPick | null = null;
  /**
   * Whether the press of the active drag starts a range: the second press of a double-click
   * (`isRangeStartPress()`) that does not extend a pick.
   */
  #pressStartsRange = false;
  /**
   * Whether the press of the active drag extends the last pick into a range.
   */
  #pressExtends = false;

  /**
   * `beforeOnCellMouseDown` hook listener.
   *
   * @param {MouseEvent | undefined} event The mouse event.
   * @param {GridCoords} coords The visual cell coordinates.
   * @param {HTMLTableCellElement | undefined} cellEl The clicked cell element.
   * @param {SelectionController} eventController Handsontable's selection suppressor.
   */
  onBeforeMouseDown = (
    event: MouseEvent | undefined,
    coords: GridCoords,
    cellEl: HTMLTableCellElement | undefined,
    eventController: SelectionController,
  ): void => this.#handleBeforeMouseDown(event, coords, eventController);

  /**
   * `beforeOnCellMouseOver` and `beforeOnCellMouseOverOutside` hook listener.
   *
   * @param {MouseEvent | undefined} event The mouse event.
   * @param {GridCoords} coords The visual cell coordinates.
   * @param {HTMLTableCellElement | undefined} cellEl The hovered cell element.
   * @param {SelectionController} eventController Handsontable's selection suppressor.
   */
  onBeforeMouseOver = (
    event: MouseEvent | undefined,
    coords: GridCoords,
    cellEl: HTMLTableCellElement | undefined,
    eventController: SelectionController,
  ): void => {
    if (this.#releaseCancelledDrag !== null || this.#handleHover(coords, eventController)) {
      this.#suppress(eventController);
      this.#claim(event);
    }
  };

  /**
   * Document `mousemove` listener driving drag auto-scroll and stuck-drag recovery.
   *
   * @param {MouseEvent} event The mouse event.
   */
  onDocMouseMove = (event: MouseEvent): void => this.#handleDocMouseMove(event);

  /**
   * Document capture-phase `scroll` listener re-extending an active reference drag.
   */
  onDocScroll = (): void => this.#handleDocScroll();

  /**
   * Window `blur` listener finishing a drag interrupted by focus loss.
   */
  onWindowBlur = (): void => this.#handleWindowBlur();

  /**
   * Document `mouseup` listener finishing the active drag.
   */
  onDocMouseUp = (): void => this.#handleDocMouseUp();

  /**
   * Document `touchend`/`touchcancel` listener finishing a touch pick. On a touch device the press
   * reaches the grid from `touchend` (Walkontable defers it there), and Walkontable then cancels the
   * compatibility mouse events, so no `mouseup` ever finishes the pick.
   *
   * @param {TouchEvent} event The touch event.
   */
  onDocTouchEnd = (event: TouchEvent): void => {
    if (this.#touchId === null || getTouchPointById(event, this.#touchId) === null) {
      // A touch drag ends where it started (`touchend` targets the touched element), inside the grid.
      this.#handleDocMouseUp();
    }
  };

  /**
   * @param {CellPickControllerDeps} deps Injected plugin dependencies.
   */
  constructor(deps: CellPickControllerDeps) {
    this.#deps = deps;
    this.#core = deps.core as CoreModule;
    this.#tracker = new this.#core.RangeDragTracker({
      // The package types the container as an `HTMLElement` but reads only the members of
      // `AutoScrollTarget`, which the window's viewport stand-in also has.
      getScrollElement: () => (this.#deps.getAdapter()?.getAutoScrollTarget() ?? null) as HTMLElement | null,
      getCellAddressAt: (x, y) => this.#deps.getAdapter()?.getCellAddressAt(x, y) ?? null,
      onPreview: (range, append) => this.#previewRange(range, append),
      onDragEnd: () => this.#deps.getAdapter()?.clearEphemeralHighlight(),
      onDropCell: pick => this.#deps.getAdapter()?.emitCellPick(pick),
      onDropRange: (pick) => {
        const adapter = this.#deps.getAdapter();

        adapter?.emitRangePick({ ...pick, ref: adapter.expandRangeOverMerges(pick.ref) });
      },
    });
    this.#headerTracker = new this.#core.HeaderDragTracker({
      sheet: '',
      onPreview: pick => this.#previewHeader(pick),
      onDrop: pick => this.#deps.getAdapter()?.emitHeaderPick(pick),
      onDragEnd: () => {
        this.#headerAxis = null;
        this.#deps.getAdapter()?.clearEphemeralHighlight();
      },
    });
  }

  /**
   * Whether a header pick drag is in progress (consulted by the `beforeColumnSort` guard).
   *
   * @returns {boolean}
   */
  isHeaderPickActive(): boolean {
    return this.#headerTracker.isActive();
  }

  /**
   * Cancels any active drag and disarms the click swallow. A drag cancelled while the button is still
   * held (Escape closed the edit mid-drag) stays claimed until the button is released: the grid saw
   * the press as its own, so every later `mouseover` would extend a native range selection from the
   * edited cell.
   */
  reset(): void {
    const wasDragging = this.#tracker.isActive() || this.#headerTracker.isActive();

    this.#unlistenDrag();
    this.#tracker.cancel();
    this.#headerTracker.cancel();
    this.#disarmClickSwallow();
    this.#disarmTouchEndCancel();
    this.#focusBeforePick = null;
    this.#headerDrag = null;
    this.#cellDragAnchor = null;
    this.#lastPick = null;
    this.#markPress(undefined, false);

    if (wasDragging && this.#touchId === null) {
      this.#holdCancelledDrag();
    }

    this.#touchId = null;
  }

  /**
   * Keeps claiming the hovers of a cancelled drag until its button is released (a `mouseup`, a
   * buttonless `mousemove` after a release outside the window, or the window losing focus).
   */
  #holdCancelledDrag(): void {
    this.#releaseCancelledDrag?.();

    const rootDocument = this.#deps.getRootDocument();
    const rootWindow = rootDocument.defaultView;
    const release = (): void => {
      rootDocument.removeEventListener('mouseup', release);
      rootDocument.removeEventListener('mousemove', onMove);
      rootWindow?.removeEventListener('blur', release);
      this.#releaseCancelledDrag = null;
    };
    const onMove = (event: MouseEvent): void => {
      if (event.buttons === 0) {
        release();
      }
    };

    rootDocument.addEventListener('mouseup', release);
    rootDocument.addEventListener('mousemove', onMove);
    rootWindow?.addEventListener('blur', release);
    this.#releaseCancelledDrag = release;
  }

  /**
   * Paints the drag preview highlight for a cell/range pick.
   *
   * @param {CellRange} range The previewed range.
   * @param {boolean} append Whether the pick appends to the formula.
   */
  #previewRange(range: CellRange, append: boolean): void {
    const adapter = this.#deps.getAdapter();
    const editor = this.#deps.getActiveEditor();

    if (!adapter || !editor) {
      return;
    }

    // A one-cell preview drops as a cell pick, which a merge does not grow; a range drops grown over
    // every merge it touches (see `onDropRange`), so its preview grows the same way.
    const isSingleCell = range.start.row === range.end.row && range.start.col === range.end.col;
    const shown = isSingleCell ? range : adapter.expandRangeOverMerges(range);

    adapter.highlightRange(shown, editor.getRefPreviewColor(shown, append));
  }

  /**
   * Paints the drag preview highlight for a header pick.
   *
   * @param {HeaderPick} pick The previewed header pick.
   */
  #previewHeader(pick: HeaderPick): void {
    const adapter = this.#deps.getAdapter();
    const editor = this.#deps.getActiveEditor();

    if (!adapter || !editor) {
      return;
    }

    const expanded = this.#core.expandHeaderSpan(pick, adapter.getGridSize());

    adapter.highlightRange(expanded, editor.getRefPreviewColor(expanded, pick.append, pick.axis));
  }

  /**
   * Routes a grid mousedown: header picks to the header tracker, in-ref-mode cell
   * mousedowns to the range tracker, bar-cell clicks to the inline handoff, and
   * everything else to Handsontable's native handling.
   *
   * @param {MouseEvent | undefined} event The mouse event.
   * @param {GridCoords} coords The visual cell coordinates.
   * @param {SelectionController} eventController Handsontable's selection suppressor.
   */
  #handleBeforeMouseDown(
    event: MouseEvent | undefined,
    coords: GridCoords,
    eventController: SelectionController,
  ): void {
    const adapter = this.#deps.getAdapter();
    const editor = this.#deps.getActiveEditor();

    if (coords.row < 0 && coords.col < 0) {
      return;
    }

    if (!isPickPress(event)) {
      return;
    }

    if (coords.row < 0 || coords.col < 0) {
      this.#handleHeaderMouseDown(event, coords, eventController, adapter, editor);

      return;
    }

    if (!editor || !adapter) {
      return;
    }

    if (!editor.isFormula()) {
      return;
    }

    const barSelected = this.#deps.getBarSelected();

    if (barSelected && coords.row === barSelected.row && coords.col === barSelected.col) {
      this.#suppress(eventController);
      // Claimed, not only suppressed: the `afterOnCell*` listeners would otherwise treat the press as
      // a plain click (RowSelection's click selection), and DragToScroll would follow its drag.
      this.#claim(event);
      this.#deps.emitSwitchToInline();

      return;
    }

    if (!editor.isRefSelectionActive()) {
      editor.closeUnbalancedParens();

      return;
    }

    if (closestTarget(event, CELL_CONTROL_SELECTOR)) {
      return;
    }

    const anchor = this.#deps.toHfCoords(coords);

    if (anchor.row < 0 || anchor.col < 0) {
      return;
    }

    this.#suppress(eventController);
    this.#claim(event);
    this.#armCheckboxClickSwallow(event);
    this.#armAnchorClickSwallow(event);
    this.#focusBeforePick = this.#activeElement();

    this.#listenDrag(event);
    this.#beginCellDrag(event, anchor, editor);

    // A touch press arrives from `touchend`, with the finger already lifted: the tap is the whole pick.
    if (event !== undefined && hasTouchList(event)) {
      this.#finishTouchPick();
    }
  }

  /**
   * Begins a cell drag. A Shift+press, like the grid's Shift+click, extends the pending pick: the drag
   * is anchored where that pick was, so it drops as a range that replaces the pick's reference. A plain
   * press after a double-click on a cell does the same, so a range needs no drag and no key held.
   *
   * @param {MouseEvent | undefined} event The press event.
   * @param {GridCoords} anchor The pressed cell, in HyperFormula coordinates.
   * @param {PickingEditor} editor The live formula editor.
   */
  #beginCellDrag(event: MouseEvent | undefined, anchor: GridCoords, editor: PickingEditor): void {
    const append = isAppendPress(event);
    const pressed = { sheet: '', col: anchor.col, row: anchor.row };
    const pending = this.#extendablePick(event, editor);
    const extendFrom = pending?.kind === 'cell' ? pending.cell : null;

    this.#markPress(event, extendFrom !== null);
    this.#cellDragAnchor = extendFrom ?? pressed;
    this.#tracker.begin(this.#cellDragAnchor, append, readPressPoint(event));

    if (extendFrom) {
      this.#tracker.extendTo(pressed);
    }
  }

  /**
   * Returns the anchor of the last pick when this press extends it: a Shift+press, a plain press after a
   * pick that started a range, or the second press of a double-click on the cell or header that just ended
   * a range (it keeps that range instead of starting another), with no Ctrl/Cmd held (that appends).
   *
   * @param {MouseEvent | undefined} event The press event.
   * @param {PickingEditor} editor The live formula editor.
   * @returns {PickAnchor | null}
   */
  #extendablePick(event: MouseEvent | undefined, editor: PickingEditor): PickAnchor | null {
    if (isAppendPress(event)) {
      return null;
    }

    const pending = this.#pendingPick(editor);

    if (pending === null) {
      return null;
    }

    const repeatsExtension = pending.extended && isRangeStartPress(event);

    return event?.shiftKey === true || pending.startsRange || repeatsExtension ? pending.anchor : null;
  }

  /**
   * Records what the press of the active drag does to the last pick: extends it, or starts a range.
   *
   * @param {MouseEvent | undefined} event The press event.
   * @param {boolean} extendsPick Whether the press extends the last pick.
   */
  #markPress(event: MouseEvent | undefined, extendsPick: boolean): void {
    this.#pressExtends = extendsPick;
    this.#pressStartsRange = !extendsPick && isRangeStartPress(event);
  }

  /**
   * Returns the last pick while the editor still holds the text and caret that pick left, or `null`
   * once anything changed them (typing, a caret move, another edit).
   *
   * @param {PickingEditor} editor The live formula editor.
   * @returns {LastPick | null}
   */
  #pendingPick(editor: PickingEditor): LastPick | null {
    const last = this.#lastPick;

    return last && editor.getValue() === last.text && editor.getCaretOffset() === last.caret ? last : null;
  }

  /**
   * Remembers where a pick that just dropped started, with the editor state it left, and announces a
   * range the pick started.
   *
   * @param {PickAnchor | null} anchor Where the drag that dropped started.
   */
  #rememberPick(anchor: PickAnchor | null): void {
    const editor = this.#deps.getActiveEditor();
    const startsRange = this.#pressStartsRange;
    const extended = this.#pressExtends;

    this.#markPress(undefined, false);
    this.#lastPick = anchor && editor ?
      { anchor, text: editor.getValue(), caret: editor.getCaretOffset(), startsRange, extended } : null;

    if (this.#lastPick?.startsRange) {
      this.#deps.announceRangeStart();
    }
  }

  /**
   * Begins a header pick drag from a header mousedown.
   *
   * @param {MouseEvent | undefined} event The mouse event.
   * @param {GridCoords} coords The visual coordinates (one axis negative).
   * @param {SelectionController} eventController Handsontable's selection suppressor.
   * @param {HandsontableAdapter | null} adapter The live adapter.
   * @param {PickingEditor | null} editor The live formula editor.
   */
  #handleHeaderMouseDown(
    event: MouseEvent | undefined,
    coords: GridCoords,
    eventController: SelectionController,
    adapter: HandsontableAdapter | null,
    editor: PickingEditor | null,
  ): void {
    if (closestTarget(event, HEADER_CONTROL_SELECTOR)) {
      return;
    }

    if (!adapter || !editor) {
      return;
    }

    if (!editor.isFormula()) {
      return;
    }

    if (!editor.isRefSelectionActive()) {
      return;
    }

    const axis: HeaderAxis = coords.col < 0 ? 'row' : 'column';
    // A nested-header group covers several columns, and a pick of it inserts all of them, the way a
    // click on it selects them all.
    const span = axis === 'column' ? this.#deps.getColumnHeaderSpan(coords) : { start: coords.row, end: coords.row };
    const hfStart = this.#toHfAxisIndex(axis, span.start);
    const hfEnd = this.#toHfAxisIndex(axis, span.end);

    if (hfStart < 0 || hfEnd < 0) {
      return;
    }

    this.#suppress(eventController);
    this.#claim(event);
    this.#focusBeforePick = this.#activeElement();

    this.#headerAxis = axis;
    this.#listenDrag(event);
    this.#beginHeaderDrag(event, coords, {
      axis,
      start: Math.min(hfStart, hfEnd),
      end: Math.max(hfStart, hfEnd),
    }, editor);

    this.#armHeaderClickSwallow();

    if (event !== undefined && hasTouchList(event)) {
      this.#finishTouchPick();
    }
  }

  /**
   * Begins a header drag on the pressed header span. A press that extends the last header pick of the same
   * axis starts the drag on that pick's header instead, then extends it over the pressed one, the way a
   * drag from there would.
   *
   * @param {MouseEvent | undefined} event The press event.
   * @param {GridCoords} coords The pressed visual coordinates (one axis negative).
   * @param {object} pressed The pressed header span, in HyperFormula indexes.
   * @param {HeaderAxis} pressed.axis The header axis.
   * @param {number} pressed.start The first index the pressed header covers.
   * @param {number} pressed.end The last index the pressed header covers.
   * @param {PickingEditor} editor The live formula editor.
   */
  #beginHeaderDrag(
    event: MouseEvent | undefined,
    coords: GridCoords,
    pressed: { axis: HeaderAxis; start: number; end: number },
    editor: PickingEditor,
  ): void {
    const { axis } = pressed;
    const pending = this.#extendablePick(event, editor);
    const extendFrom = pending?.kind === 'header' && pending.axis === axis ? pending : null;
    const { start, end } = extendFrom ?? pressed;

    this.#markPress(event, extendFrom !== null);
    this.#headerDrag = { start, end, append: isAppendPress(event), trackerAnchor: start };
    this.#headerTracker.begin(axis, start, this.#headerDrag.append);

    if (end !== start) {
      this.#headerTracker.extendTo(axis, end);
    }

    if (extendFrom) {
      this.#extendHeaderDrag(coords, axis === 'row' ? coords.row : coords.col);
    }
  }

  /**
   * Extends the header drag over a hovered header. The pick always covers the whole header the drag
   * started on and the whole hovered one (a nested-header group spans several columns), so the
   * tracker, which keeps one anchor index, is re-anchored at the far side of the start header when
   * the drag crosses to its other side.
   *
   * @param {GridCoords} coords The hovered coordinates.
   * @param {number} axisCoordinate The hovered visual index on the drag's axis.
   */
  #extendHeaderDrag(coords: GridCoords, axisCoordinate: number): void {
    const axis = this.#headerAxis;
    const drag = this.#headerDrag;

    if (axis === null || drag === null) {
      return;
    }

    const span = axis === 'column' && coords.row < 0 ?
      this.#deps.getColumnHeaderSpan(coords) : { start: axisCoordinate, end: axisCoordinate };
    const hfStart = this.#toHfAxisIndex(axis, span.start);
    const hfEnd = this.#toHfAxisIndex(axis, span.end);

    if (hfStart < 0 || hfEnd < 0) {
      return;
    }

    const towardStart = Math.min(hfStart, hfEnd) < drag.start;
    const anchor = towardStart ? drag.end : drag.start;
    const far = towardStart ? Math.min(hfStart, hfEnd) : Math.max(hfStart, hfEnd, drag.end);

    if (anchor !== drag.trackerAnchor) {
      drag.trackerAnchor = anchor;
      this.#headerTracker.begin(axis, anchor, drag.append);
    }

    this.#headerTracker.extendTo(axis, far);
  }

  /**
   * Maps a visual header index to the HyperFormula index of its axis.
   *
   * @param {HeaderAxis} axis The header axis.
   * @param {number} visualIndex The visual row or column index.
   * @returns {number}
   */
  #toHfAxisIndex(axis: HeaderAxis, visualIndex: number): number {
    return axis === 'row' ?
      this.#deps.toHfCoords({ row: visualIndex, col: 0 }).row :
      this.#deps.toHfCoords({ row: 0, col: visualIndex }).col;
  }

  /**
   * Finishes a pick a tap started. Walkontable runs the press from `touchend` and hands it the
   * `touchstart` event, which has already been dispatched, so the claim's `preventDefault()` cancels
   * nothing. The browser then fires the compatibility `mousedown`, `mouseup`, and `click` for the tap,
   * and that `mousedown` moves the focus from the formula editor onto the cell, so the next typed
   * characters are lost and a phone closes its soft keyboard. Cancelling the `touchend` that is being
   * dispatched now stops the browser from firing them. The click swallows the pick armed have no
   * `click` left to swallow (and the compatibility `mousedown` used to disarm them before its own
   * `click` anyway), so they are disarmed too.
   */
  #finishTouchPick(): void {
    this.#disarmClickSwallow();
    this.#armTouchEndCancel();
    this.#handleDocMouseUp();
  }

  /**
   * Arms a one-shot document `touchend` listener that cancels the `touchend` being dispatched now:
   * this method runs from a Walkontable `touchend` listener on the grid's holder, so the event still
   * bubbles to the document. A task later the listener is removed unused, so it never cancels the
   * `touchend` of a later tap.
   */
  #armTouchEndCancel(): void {
    this.#disarmTouchEndCancel();

    const rootDocument = this.#deps.getRootDocument();
    const cancelTouchEnd = (event: TouchEvent): void => {
      this.#disarmTouchEndCancel();

      if (event.cancelable) {
        event.preventDefault();
      }
    };

    rootDocument.addEventListener('touchend', cancelTouchEnd);
    this.#touchEndCancelCleanup = () => rootDocument.removeEventListener('touchend', cancelTouchEnd);
    this.#deps.deferTask(() => this.#disarmTouchEndCancel());
  }

  /**
   * Removes the pending one-shot `touchend` listener, if any.
   */
  #disarmTouchEndCancel(): void {
    this.#touchEndCancelCleanup?.();
    this.#touchEndCancelCleanup = null;
  }

  /**
   * Arms a one-shot document-capture click swallow for header clicks.
   */
  #armHeaderClickSwallow(): void {
    this.#armClickSwallow(clickTarget => Boolean(clickTarget.closest('th')));
  }

  /**
   * Arms a one-shot click swallow when a cell pick starts on a checkbox or its label. The claim
   * prevents the `mousedown` default only; the checkbox toggles on the `click` that follows, and the
   * renderer then writes the flipped value through its `change` listener.
   *
   * @param {MouseEvent | undefined} event The press that started the pick.
   */
  #armCheckboxClickSwallow(event: MouseEvent | undefined): void {
    const toggle = closestTarget(event, CHECKBOX_TOGGLE_SELECTOR);

    // A label toggles a box only when it holds one (the renderer's `label` option).
    if (toggle && (toggle.tagName !== 'LABEL' || toggle.querySelector('input[type="checkbox"]'))) {
      this.#armClickSwallow(clickTarget => toggle.contains(clickTarget));
    }
  }

  /**
   * Arms a one-shot click swallow when a cell pick starts on a link. The claim prevents the
   * `mousedown` default only; the browser follows the link on the `click` that follows. A cell that
   * holds a checkbox and a link keeps the checkbox swallow, which the pick arms first.
   *
   * @param {MouseEvent | undefined} event The press that started the pick.
   */
  #armAnchorClickSwallow(event: MouseEvent | undefined): void {
    const anchor = closestTarget(event, 'a[href]');

    if (anchor && !closestTarget(event, CHECKBOX_TOGGLE_SELECTOR)) {
      this.#armClickSwallow(clickTarget => anchor.contains(clickTarget));
    }
  }

  /**
   * Arms a one-shot document-capture click swallow, replacing a pending one.
   *
   * @param {Function} shouldSwallow Whether the trailing click on the given element is swallowed.
   */
  #armClickSwallow(shouldSwallow: (clickTarget: Element) => boolean): void {
    this.#disarmClickSwallow();

    const swallowDocument = this.#deps.getScrollHolder()?.ownerDocument ??
      this.#deps.getRootDocument();

    this.#clickSwallowCleanup = this.#core.armTrailingClickSwallow(swallowDocument, shouldSwallow);
  }

  /**
   * Disarms the pending click swallow, if any.
   */
  #disarmClickSwallow(): void {
    this.#clickSwallowCleanup?.();
    this.#clickSwallowCleanup = null;
  }

  /**
   * Drives drag auto-scroll and recovers from drags whose mouseup was missed.
   *
   * @param {MouseEvent} event The mouse event.
   */
  #handleDocMouseMove(event: MouseEvent): void {
    if (!this.#tracker.isActive() && !this.#headerTracker.isActive()) {
      return;
    }

    // Released outside the window: no `mouseup` reached the document.
    if (event.buttons === 0) {
      this.#handleDocMouseUp();

      return;
    }

    if (this.#tracker.isActive()) {
      this.#tracker.updateAutoScroll(event.clientX, event.clientY);
    }
  }

  /**
   * Re-extends the active cell/range drag after a scroll moved the grid under a
   * stationary pointer, which fires no `mousemove` or edge auto-scroll on its own.
   */
  #handleDocScroll(): void {
    if (this.#tracker.isActive()) {
      this.#tracker.reextendFromLastPointer();
    }
  }

  /**
   * Finishes an active drag when the window loses focus.
   */
  #handleWindowBlur(): void {
    if (this.#tracker.isActive() || this.#headerTracker.isActive()) {
      this.#handleDocMouseUp();
    }
  }

  /**
   * Finishes the active drag, emits the pick, and restores focus.
   */
  #handleDocMouseUp(): void {
    const wasActive = this.#tracker.isActive() || this.#headerTracker.isActive();
    const anchor = this.#readDragAnchor();

    this.#unlistenDrag();

    this.#tracker.finish();
    this.#headerTracker.finish();

    // The drop inserted the reference synchronously, so the editor now holds the text it left.
    if (wasActive) {
      this.#rememberPick(anchor);
    }

    this.#cellDragAnchor = null;

    // A bar-hosted edit keeps the focus in the bar after a pick, wherever it was released (the bar
    // itself sits outside the grid), so the grid is left unlistened there: its shortcuts would
    // otherwise run on the keys typed in the bar.
    if (wasActive && !this.#deps.isBarHostedEdit()) {
      this.#deps.relisten();
    } else if (wasActive) {
      this.#deps.unlisten();
    }

    if (this.#focusBeforePick) {
      // The drag may have auto-scrolled the grid; focusing the editor must not scroll it back.
      this.#focusBeforePick.focus({ preventScroll: true });
    } else if (wasActive) {
      (this.#deps.getHostActiveEditor() as { focus?: () => void } | undefined)?.focus?.();
    }

    this.#focusBeforePick = null;
    this.#touchId = null;
    this.#headerDrag = null;
  }

  /**
   * Returns where the active drag started: its anchor cell, or the header it started on.
   *
   * @returns {PickAnchor | null}
   */
  #readDragAnchor(): PickAnchor | null {
    if (this.#tracker.isActive() && this.#cellDragAnchor) {
      return { kind: 'cell', cell: this.#cellDragAnchor };
    }

    const axis = this.#headerAxis;
    const drag = this.#headerDrag;

    if (this.#headerTracker.isActive() && axis !== null && drag !== null) {
      return { kind: 'header', axis, start: drag.start, end: drag.end };
    }

    return null;
  }

  /**
   * Binds the document and window listeners that follow a drag until it ends.
   *
   * @param {MouseEvent | undefined} event The press that started the drag.
   */
  #listenDrag(event: MouseEvent | undefined): void {
    this.#unlistenDrag();

    const rootDocument = this.#deps.getRootDocument();
    const rootWindow = rootDocument.defaultView;

    this.#touchId = event !== undefined && hasTouchList(event) ?
      getFirstChangedTouch(event)?.identifier ?? null : null;

    rootDocument.addEventListener('mouseup', this.onDocMouseUp);
    rootDocument.addEventListener('mousemove', this.onDocMouseMove);
    rootDocument.addEventListener('touchend', this.onDocTouchEnd);
    rootDocument.addEventListener('touchcancel', this.onDocTouchEnd);
    rootDocument.addEventListener('scroll', this.onDocScroll, { capture: true });
    rootWindow?.addEventListener('blur', this.onWindowBlur);

    this.#removeDragListeners = () => {
      rootDocument.removeEventListener('mouseup', this.onDocMouseUp);
      rootDocument.removeEventListener('mousemove', this.onDocMouseMove);
      rootDocument.removeEventListener('touchend', this.onDocTouchEnd);
      rootDocument.removeEventListener('touchcancel', this.onDocTouchEnd);
      rootDocument.removeEventListener('scroll', this.onDocScroll, { capture: true });
      rootWindow?.removeEventListener('blur', this.onWindowBlur);
    };
  }

  /**
   * Removes the listeners the drag bound.
   */
  #unlistenDrag(): void {
    this.#removeDragListeners?.();
    this.#removeDragListeners = null;
  }

  /**
   * Claims the mouse gesture for the pick: keeps the focus in the formula editor and stops the
   * event, so the core skips its selection handling and the `afterOnCell*` listeners, and
   * DragToScroll stays out (see the class description).
   *
   * @param {MouseEvent | undefined} event The mouse event.
   */
  #claim(event: MouseEvent | undefined): void {
    if (!event) {
      return;
    }

    event.preventDefault();
    // Only the grid's own flag, which `TableView` and DragToScroll read. The shared
    // `stopImmediatePropagation()` helper also sets `cancelBubble`, so the press would never reach
    // `document`, and a context menu or dropdown menu open at that moment would stay open over the pick.
    (event as MouseEvent & { isImmediatePropagationEnabled: boolean }).isImmediatePropagationEnabled = false;
    // WebKit ties the formula editor's caret to the page's text selection, which `TableView` would
    // clear on this press.
    keepPageTextSelection(event);
  }

  /**
   * Returns the focused element, looking through open shadow roots - a raw
   * `document.activeElement` names the shadow host when the grid renders inside one, and
   * restoring the focus to the host would not reach the editor.
   *
   * @returns {HTMLElement | null}
   */
  #activeElement(): HTMLElement | null {
    const element = getDeepActiveElement(this.#deps.getRootDocument());

    // `isHTMLElement()`, not `instanceof HTMLElement`: a grid in an iframe has elements of its own realm.
    return isHTMLElement(element) ? element : null;
  }

  /**
   * Suppresses Handsontable's own selection handling for the current event.
   *
   * @param {SelectionController} eventController Handsontable's selection suppressor.
   */
  #suppress(eventController: SelectionController): void {
    eventController.row = true;
    eventController.column = true;
    eventController.cell = true;
  }

  /**
   * Extends the active drag (cell or header) as the pointer moves over cells.
   *
   * @param {GridCoords} coords The visual cell coordinates.
   * @param {SelectionController} eventController Handsontable's selection suppressor.
   * @returns {boolean} Whether an active drag claimed the event.
   */
  #handleHover(coords: GridCoords, eventController: SelectionController): boolean {
    if (this.#headerTracker.isActive() && this.#headerAxis) {
      const axisCoordinate = this.#headerAxis === 'column' ? coords.col : coords.row;

      if (axisCoordinate >= 0) {
        this.#extendHeaderDrag(coords, axisCoordinate);
      }

      this.#suppress(eventController);

      return true;
    }

    const adapter = this.#deps.getAdapter();
    const editor = this.#deps.getActiveEditor();

    if (!editor || !adapter) {
      return false;
    }

    if (!editor.isFormula()) {
      return false;
    }

    if (!this.#tracker.isActive() && !editor.isRefSelectionActive()) {
      return false;
    }

    this.#suppress(eventController);

    if (!this.#tracker.isActive()) {
      return false;
    }

    // A header hover has a negative index on one axis only: that axis clamps to the first visible
    // track, not to the first one, which a scrolled grid has left behind.
    const clamped = {
      row: coords.row < 0 ? Math.max(this.#deps.firstVisibleRow(), 0) : coords.row,
      col: coords.col < 0 ? Math.max(this.#deps.firstVisibleCol(), 0) : coords.col,
    };
    const mapped = this.#deps.toHfCoords(clamped);

    if (mapped.row >= 0 && mapped.col >= 0) {
      this.#tracker.extendTo({ sheet: '', col: mapped.col, row: mapped.row });
    }

    return true;
  }
}
