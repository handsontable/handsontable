import EventManager from '../../../eventManager';
import type { HotInstance } from '../../../core/types';
import type { HookCallback } from '../../../core/hooks/bucket';
import { closest, getParentWindow, hasClass, isHTMLElement, isShadowRoot } from '../../../helpers/dom/element';
import { isKeyDownInProgress } from '../../../shortcuts/keyDownState';
import { isSamePopupCell, PopupCellSources, type PopupCell } from './cellSources';
import {
  isPopupCellInGridView,
  resolvePopupAnchorCell,
  type PopupHiddenCellRule,
} from './cellInView';
import { createPopupFollower, decideCellPopupScroll, type CellPopupOpener, type PopupFollower } from './follower';
import { containsInFlatTree } from './flatTree';
import { getViewportBox } from './placement/geometry';
import {
  computeCellPopupPosition,
  computeStackedCellPopupPosition,
  resolveCellPopupFollow,
} from './placement/cellPopup';
import { clipCellPopup, crossesCellPopupBlockBand, measureCellPopupBandEdges, type ClipBox } from './cellClip';
import { cancelCellPopupHover, scheduleCellPopupHover } from './cellPopupHover';

/**
 * The order popups of one cell stack in, from the one that keeps the cell position down. A popup stacks under
 * every shown popup of the same cell with a lower rank.
 */
export const CELL_POPUP_RANK = {
  formulaError: 0,
  validationError: 1,
  comment: 2,
} as const;

/**
 * The gap between two stacked popups of one cell, resolved through `StylesHandler#getResolvedLength()`.
 */
export const CELL_POPUP_STACK_GAP = 'var(--ht-gap-size)';

/**
 * The order index of the controller's `afterRender` hook: below the default 0 of the focus manager's, which moves
 * the focus to the selected cell, so a member links its cell to its text before the focus reaches the cell.
 */
const AFTER_RENDER_ORDER = -1;

/**
 * The rank the controller arms the hover clock with: one open step and one close step for the whole stack.
 */
const STACK_RANK = 0;

/**
 * What showed a popup of the stack: the pointer resting on the cell (`hover`), the selection a key moved to the
 * cell (`selection`), an edit of the cell (`edit`, the error popup of a rejected edit), or the member itself
 * (`api`, a comment shown through the API, a shortcut or the context menu).
 */
export type CellPopupShownBy = 'hover' | 'selection' | 'edit' | 'api';

/**
 * Why the controller asks a member to read its content again.
 */
export type CellPopupRefreshReason = 'render' | 'load' | 'undo';

/**
 * What a member measured for a placement: the cell it stands at, the box it is anchored to, its size, and the
 * height it can shrink to when the stack runs out of room.
 */
export interface CellPopupMeasure {
  /**
   * The box of the cell element the popup stands at, in viewport coordinates. The clip and the frozen-band rule
   * read it.
   */
  cell: ClipBox;
  /**
   * The box the popup is placed beside, in viewport coordinates: the cell's box, or, for a hidden row or column,
   * the edge of the cell before it.
   */
  anchor: { left: number; top: number; width: number; height: number };
  width: number;
  height: number;
  minHeight: number;
}

/**
 * Where the controller writes a popup: its page coordinates (page x = 0 sits at the viewport's `originX`, so a
 * window scroll carries the popup with its cell), and the caps of a popup that ran out of room.
 */
export interface CellPopupWrite {
  left: number;
  top: number;
  maxWidth?: number;
  maxHeight?: number;
}

/**
 * A popup of a cell's stack, as the controller drives it. The member owns its element and its content; the
 * controller decides when it shows, where it stands, and when it hides.
 */
export interface CellPopupMember {
  /**
   * Checks whether the popup has something to show for a cell (an error message, a comment).
   */
  hasContent(cell: PopupCell): boolean;
  /**
   * What the popup does when the row or the column of its cell is hidden: the error popup closes, the comment
   * stands at the nearest visible cell before it, or at the grid's start (`resolvePopupAnchorCell()`).
   */
  onHiddenCell: PopupHiddenCellRule;
  /**
   * Whether the popup keeps its `minHeight` when it stands beside its cell. The error popup keeps its title and two
   * lines; the comment shrinks to the room left, as on develop, and uses its `minHeight` only under another popup
   * of its cell. The two popups differ here on purpose; in a stack both minimums apply.
   */
  keepsMinHeight: boolean;
  /**
   * The member's hover delay, or `undefined` for the shared one (`CELL_POPUP_HOVER_DELAY`).
   */
  hoverDelay?(): number | undefined;
  /**
   * The popup element, the one whose box the popups above it stack on and the pointer rests over.
   */
  getElement(): HTMLElement | null;
  /**
   * Writes the content for a cell and shows the element, still unplaced. Returns `false` when there is nothing to
   * show, and then changes nothing.
   */
  open(cell: PopupCell, shownBy: CellPopupShownBy): boolean;
  /**
   * Hides the element.
   */
  close(): void;
  /**
   * Resets the popup's size and measures it for its cell, or returns `null` when the grid renders no cell to
   * stand at.
   */
  measure(cell: PopupCell): CellPopupMeasure | null;
  /**
   * Writes the popup's place.
   */
  write(place: CellPopupWrite): void;
  /**
   * Reads the content of the shown popup again after a render, a `loadData()`, an undo or a redo. Returns `false`
   * when the popup has to close.
   */
  refresh(cell: PopupCell, shownBy: CellPopupShownBy, reason: CellPopupRefreshReason): boolean;
  /**
   * Called before an undo or a redo changes the grid, so the member can read what it shows first.
   */
  beforeUndoRedo?(): void;
  /**
   * Whether the user edits in the popup (the comment's field has the focus). An edited popup is left to the
   * member: the pointer, the selection and Escape leave it, and a grid scroll treats it as an edit.
   */
  isEditing?(): boolean;
  /**
   * Whether the pointer holds the popup (a press in it, until the release). The pointer moves and presses leave
   * the stack alone meanwhile.
   */
  isPointerHeld?(): boolean;
}

/**
 * The handle a member gets from `addCellPopup()`.
 */
export interface CellPopupHandle {
  /**
   * Shows the popup for a cell, and places the stack. Returns `false` when the popup did not show: it had nothing
   * to show, or the grid renders no cell to stand at.
   */
  show(cell: PopupCell, shownBy: CellPopupShownBy): boolean;
  /**
   * Hides the popup.
   */
  hide(): void;
  /**
   * Hides the popup and hands the stack back to the controller, which shows the selected cell's popups again when
   * a key holds the cell (the error popup of a rejected edit, once the edit ended).
   */
  release(): void;
  /**
   * Places the stack again (the popup's size changed). Returns `false` when the popup closed, because the grid
   * renders no cell to stand at.
   */
  place(): boolean;
  /**
   * The cell the popup is shown for, or `null` while it is hidden.
   */
  getCell(): PopupCell | null;
  /**
   * What showed the popup, or `null` while it is hidden.
   */
  getShownBy(): CellPopupShownBy | null;
  /**
   * Removes the popup from the controller, hiding it first.
   */
  remove(): void;
}

/**
 * One popup of the stack: its member and what the controller keeps for it.
 */
interface Entry {
  rank: number;
  member: CellPopupMember;
  cell: PopupCell | null;
  shownBy: CellPopupShownBy | null;
  opening: boolean;
  besideCell: boolean;
}

/**
 * The cell editor, as the controller listens to it.
 */
interface CellPopupEditor {
  isOpened(): boolean;
  _addFinishListener(listener: () => void): void;
  _removeFinishListener(listener: () => void): void;
}

/**
 * Reads the data cell the selection highlights, or `null` for no selection or a header.
 *
 * @param {HotInstance} hot The grid instance.
 * @returns {PopupCell|null}
 */
function readSelectedCell(hot: HotInstance): PopupCell | null {
  const highlight = hot.getSelectedRangeActive()?.highlight;

  return highlight && highlight.row !== null && highlight.col !== null && highlight.row >= 0 && highlight.col >= 0 ?
    { row: highlight.row, col: highlight.col } : null;
}

/**
 * The one owner of a grid's cell popups (the error popup of a cell and its comment). It decides once for the
 * whole stack and carries the decision out: it listens to the pointer (one set of listeners, deduplicated for a
 * grid in a shadow root), to Escape (in the grid's window and every parent window it can reach), to the selection,
 * the cell editor, the theme, `loadData()`, undo and redo, and to every scroll and resize (one follower). It
 * places the popups of one cell in one pass, the lowest rank first and each next one under it, and clips them
 * under the headers and the frozen bands.
 */
class CellPopupController {
  /**
   * The Handsontable instance.
   */
  readonly hot: HotInstance;
  /**
   * The listeners of the controller, removed when the last popup leaves.
   */
  readonly eventManager: EventManager;
  /**
   * The popups, by rank.
   */
  #entries = new Map<number, Entry>();
  /**
   * The hooks the controller added, removed when the last popup leaves.
   */
  #hooks: Array<[string, HookCallback]> = [];
  /**
   * The cell under the pointer, the selected cell, and the cell Escape suppressed.
   */
  #sources = new PopupCellSources();
  /**
   * The selected cell the last selection change saw.
   */
  #selectedCell: PopupCell | null = null;
  /**
   * The selected cell the last sync saw, to tell a move from a repeat.
   */
  #syncedCell: PopupCell | null = null;
  /**
   * Whether a key made the last move of the selection.
   */
  #byKey = false;
  /**
   * Whether a sync runs, so a sync started inside a popup's call returns.
   */
  #syncing = false;
  /**
   * Whether a placement runs, so a placement started inside it returns.
   */
  #placing = false;
  /**
   * The one follower of the grid's popups: the grid's scroll, an outside scroll, a resize, a reflow.
   */
  #follower: PopupFollower;
  /**
   * The cell editor the finish listener was added to, while it holds it.
   */
  #editor: CellPopupEditor | null = null;
  /**
   * The pointer events handled already: a grid in a shadow root hears each one twice.
   */
  #handledEvents = new WeakSet<Event>();

  /**
   * @param {HotInstance} hot The Handsontable instance.
   */
  constructor(hot: HotInstance) {
    this.hot = hot;
    this.eventManager = new EventManager(this);

    this.#addHook('afterRender', this.#onAfterRender, AFTER_RENDER_ORDER);
    this.#addHook('afterSelectionEnd', this.#onSelectionChange);
    this.#addHook('afterDeselect', this.#onSelectionChange);
    this.#addHook('afterBeginEditing', this.#onAfterBeginEditing);
    this.#addHook('afterSetTheme', this.#onAfterSetTheme);
    this.#addHook('afterLoadData', this.#onAfterLoadData);
    this.#addHook('beforeUndo', this.#onBeforeUndoRedo);
    this.#addHook('beforeRedo', this.#onBeforeUndoRedo);
    this.#addHook('afterUndo', this.#onAfterUndoRedo);
    this.#addHook('afterRedo', this.#onAfterUndoRedo);
    this.#addHook('afterRefreshDimensions', this.#onAfterRefreshDimensions);
    this.#addHook('afterDestroy', this.#onAfterDestroy);

    this.#follower = createPopupFollower({
      hot,
      eventManager: this.eventManager,
      gridScroll: {
        addHook: (name, callback) => this.#addHook(name, callback),
        onScroll: this.#onGridScroll,
      },
      onScroll: this.#onScrollOutsideGrid,
      onResize: () => this.#placeAll(),
      onAnchorMove: {
        anchor: () => (this.#hasShown() ? this.hot.rootElement : null),
        onMove: () => this.#placeAll(),
      },
    });

    this.#listen();
  }

  /**
   * Adds a member at a rank.
   *
   * @param {number} rank The member's rank (`CELL_POPUP_RANK`).
   * @param {CellPopupMember} member The member.
   * @returns {CellPopupHandle}
   */
  add(rank: number, member: CellPopupMember): CellPopupHandle {
    const entry: Entry = { rank, member, cell: null, shownBy: null, opening: false, besideCell: false };

    this.#entries.set(rank, entry);

    return {
      show: (cell, shownBy) => this.#showEntries([entry], cell, shownBy).includes(entry),
      hide: () => {
        this.#close(entry);
        this.#placeAll();
      },
      release: () => {
        this.#close(entry);
        this.#placeAll();
        this.#sync();
      },
      place: () => {
        if (entry.cell) {
          this.#placeAll();
        }

        return entry.cell !== null;
      },
      getCell: () => entry.cell,
      getShownBy: () => entry.shownBy,
      remove: () => {
        if (this.#entries.get(rank) !== entry) {
          return;
        }

        this.#close(entry);
        this.#entries.delete(rank);

        if (this.#entries.size === 0) {
          this.#destroy();
        }
      },
    };
  }

  /**
   * Adds a hook that the controller removes when it is destroyed.
   *
   * @param {string} name The hook name.
   * @param {Function} callback The callback.
   * @param {number} [orderIndex] The order index of the callback.
   */
  #addHook(name: string, callback: HookCallback, orderIndex?: number): void {
    this.hot.addHook(name, callback, orderIndex);
    this.#hooks.push([name, callback]);
  }

  /**
   * Removes the hooks, the listeners and the follower, once the last member left.
   */
  #destroy(): void {
    CONTROLLERS.delete(this.hot);
    cancelCellPopupHover(this.hot, 'open', STACK_RANK);
    cancelCellPopupHover(this.hot, 'close', STACK_RANK);
    this.#follower.stop();
    this.#hooks.forEach(([name, callback]) => this.hot.removeHook(name, callback));
    this.#hooks = [];
    this.#editor?._removeFinishListener(this.#onEditorFinish);
    this.#editor = null;
    this.eventManager.destroy();
  }

  /**
   * `afterDestroy` hook callback. The grid is gone, so the controller drops its popups and its listeners, which sit
   * on the document and would otherwise read a grid with no root element.
   */
  #onAfterDestroy = (): void => {
    this.#entries.clear();
    this.#destroy();
  };

  /**
   * Adds the pointer and the keyboard listeners. The pointer listeners sit on the grid's document and, for a grid
   * in a shadow root, on the shadow root too: a listener on the document gets an event from inside the shadow
   * root retargeted to its host, and only the one on the shadow root sees the cell. The shadow root's listener
   * runs first, and each event is handled once (`#once()`). The Escape listener sits on the grid's window and on
   * every parent window the page can reach, in the capture phase, so it reads the cell editor before the grid acts
   * on the key, and a hover popup of a grid in a frame hides on an Escape in the page around the frame too.
   */
  #listen(): void {
    const { rootDocument, rootElement } = this.hot;
    const rootNode = rootElement.getRootNode();
    const targets: Array<ShadowRoot | Document> = isShadowRoot(rootNode) ? [rootNode, rootDocument] : [rootDocument];

    targets.forEach((target) => {
      this.eventManager.addEventListener(target, 'mouseover', this.#once(this.#onPointerOver));
      this.eventManager.addEventListener(target, 'mouseout', this.#once(this.#onPointerOut));
      this.eventManager.addEventListener(target, 'mousedown', this.#once(this.#onPointerDown));
    });

    let frame: Window | null = this.hot.rootWindow;

    while (frame) {
      this.eventManager.addEventListener(frame, 'keydown', this.#onKeyDown, { capture: true });
      frame = getParentWindow(frame);
    }
  }

  /**
   * Wraps a pointer listener so each event runs it once, whichever of its listeners gets the event first.
   *
   * @param {Function} handler The listener.
   * @returns {Function}
   */
  #once(handler: (event: Event) => void): (event: Event) => void {
    return (event: Event) => {
      if (this.hot.isDestroyed || this.#handledEvents.has(event)) {
        return;
      }

      this.#handledEvents.add(event);
      handler(event);
    };
  }

  /**
   * Returns the members sorted by rank.
   *
   * @returns {Entry[]}
   */
  #sorted(): Entry[] {
    return Array.from(this.#entries.values()).sort((a, b) => a.rank - b.rank);
  }

  /**
   * Checks whether any popup is shown.
   *
   * @returns {boolean}
   */
  #hasShown(): boolean {
    return this.#sorted().some(entry => entry.cell !== null);
  }

  /**
   * Checks whether a member edits or the pointer holds a popup, which leaves the stack to it.
   *
   * @returns {boolean}
   */
  #isHeld(): boolean {
    return this.#sorted().some(({ member }) => !!member.isEditing?.() || !!member.isPointerHeld?.());
  }

  /**
   * Checks whether a member's popup is edited.
   *
   * @param {Entry} entry The member.
   * @returns {boolean}
   */
  #isEditing(entry: Entry): boolean {
    return !!entry.member.isEditing?.();
  }

  /**
   * Checks whether a shown popup's cell is in the grid's view: the cell it stands at, by its hidden-cell rule.
   *
   * @param {Entry} entry The member.
   * @param {PopupCell} cell The cell.
   * @returns {boolean}
   */
  #isInView(entry: Entry, cell: PopupCell): boolean {
    const anchor = resolvePopupAnchorCell(this.hot, cell, entry.member.onHiddenCell);

    return anchor !== null && isPopupCellInGridView(this.hot, anchor);
  }

  /**
   * Checks whether a member has content for a cell, for a cell the grid holds.
   *
   * @param {Entry} entry The member.
   * @param {PopupCell} cell The cell.
   * @returns {boolean}
   */
  #hasContent(entry: Entry, cell: PopupCell): boolean {
    return cell.row >= 0 && cell.col >= 0 && cell.row < this.hot.countRows() && cell.col < this.hot.countCols() &&
      entry.member.hasContent(cell);
  }

  /**
   * Shows members for a cell, and places the stack. Returns the members that show.
   *
   * @param {Entry[]} entries The members.
   * @param {PopupCell} cell The cell.
   * @param {CellPopupShownBy} shownBy What shows them.
   * @returns {Entry[]}
   */
  #showEntries(entries: Entry[], cell: PopupCell, shownBy: CellPopupShownBy): Entry[] {
    const shown = entries.filter((entry) => {
      const moved = !isSamePopupCell(entry.cell, cell);

      if (!entry.member.open({ row: cell.row, col: cell.col }, shownBy)) {
        return false;
      }

      entry.opening = entry.opening || moved;
      entry.cell = { row: cell.row, col: cell.col };
      entry.shownBy = shownBy;

      return true;
    });

    if (shown.length > 0) {
      this.#follower.start();
    }

    this.#placeAll();

    return shown.filter(entry => entry.cell !== null);
  }

  /**
   * Hides a member's popup.
   *
   * @param {Entry} entry The member.
   */
  #close(entry: Entry): void {
    const wasShown = entry.cell !== null;

    entry.cell = null;
    entry.shownBy = null;
    entry.opening = false;

    if (wasShown) {
      entry.member.close();
    }

    if (!this.#hasShown()) {
      this.#follower.stop();
    }
  }

  /**
   * Places every shown popup: the popups of one cell in one pass, from the lowest rank. The first one stands
   * beside its anchor and keeps free under it the room the others need at their smallest; each next one stands
   * under the one before. A popup whose cell the grid no longer renders closes.
   */
  #placeAll(): void {
    if (this.#placing) {
      return;
    }

    this.#placing = true;

    try {
      const groups = new Map<string, Entry[]>();

      this.#sorted().forEach((entry) => {
        if (entry.cell) {
          const key = `${entry.cell.row},${entry.cell.col}`;

          groups.set(key, [...(groups.get(key) ?? []), entry]);
        }
      });

      groups.forEach(group => this.#placeStack(group));
    } finally {
      this.#placing = false;
    }

    if (!this.#hasShown()) {
      this.#follower.stop();
    }
  }

  /**
   * Places the popups of one cell, sorted by rank (`#placeAll()`).
   *
   * @param {Entry[]} group The members shown for the cell.
   */
  #placeStack(group: Entry[]): void {
    const measured = group
      .map(entry => ({ entry, measure: entry.member.measure(entry.cell!) }))
      .filter(({ entry, measure }) => {
        if (!measure) {
          this.#close(entry);
        }

        return measure !== null;
      }) as Array<{ entry: Entry, measure: CellPopupMeasure }>;

    if (measured.length === 0) {
      return;
    }

    const { rootDocument, rootWindow } = this.hot;
    const { documentElement } = rootDocument;
    const viewport = { width: documentElement.clientWidth, height: documentElement.clientHeight };
    const gridRect = this.hot.rootElement.getBoundingClientRect();
    const bounds = { left: gridRect.left, top: gridRect.top, right: gridRect.right, bottom: gridRect.bottom };
    const direction = this.hot.isRtl() ? 'rtl' : 'ltr';
    const edges = measureCellPopupBandEdges(this.hot);
    const gap = this.hot.stylesHandler?.getResolvedLength(CELL_POPUP_STACK_GAP) ?? 0;
    const { originX } = getViewportBox(rootDocument, rootWindow);
    let base: ClipBox | null = null;

    measured.forEach(({ entry, measure }, index) => {
      const popup = { width: measure.width, height: measure.height };
      const slidesUnderBand = crossesCellPopupBlockBand(measure.cell, edges);
      const follow = resolveCellPopupFollow(entry.besideCell, entry.opening, measure.anchor, viewport);

      entry.besideCell = follow.besideCell;
      entry.opening = false;

      const position = base ? computeStackedCellPopupPosition({
        base,
        popup,
        viewport,
        gap,
        direction,
        slidesUnderBand,
        minHeight: measure.minHeight,
      }) : computeCellPopupPosition({
        cell: measure.anchor,
        popup,
        viewport,
        bounds,
        direction,
        slidesUnderBand,
        reserve: measured.slice(index + 1).reduce((sum, next) => sum + next.measure.minHeight + gap, 0),
        minHeight: entry.member.keepsMinHeight ? measure.minHeight : undefined,
        followsCell: follow.followsCell,
      });

      entry.member.write({
        left: position.left - originX,
        top: position.top + rootWindow.scrollY,
        maxWidth: position.maxWidth,
        maxHeight: position.maxHeight,
      });

      const element = entry.member.getElement();

      if (element) {
        clipCellPopup(element, measure.cell, edges);

        const { left, top, right, bottom } = element.getBoundingClientRect();

        base = { left, top, right, bottom };
      }
    });
  }

  /**
   * Finds the cell of this grid an event target sits in, when a member has content for it.
   *
   * @param {EventTarget|null} target The event target.
   * @returns {PopupCell|null}
   */
  #contentCellFrom(target: EventTarget | null): PopupCell | null {
    const { rootElement } = this.hot;

    if (!isHTMLElement(target) || !rootElement.contains(target)) {
      return null;
    }

    const TD = closest(target, ['TD'], rootElement);
    const coords = isHTMLElement(TD) ? this.hot.getCoords(TD) : null;

    if (!coords || coords.row === null || coords.col === null) {
      return null;
    }

    const cell = { row: coords.row, col: coords.col };

    return this.#sorted().some(entry => this.#hasContent(entry, cell)) ? cell : null;
  }

  /**
   * Checks whether an element sits in a shown popup of the stack.
   *
   * @param {EventTarget|null} target The element.
   * @returns {boolean}
   */
  #isInShownPopup(target: EventTarget | null): boolean {
    if (!target || typeof (target as Node).nodeType !== 'number') {
      return false;
    }

    return this.#sorted().some(entry => entry.cell !== null && !!entry.member.getElement()?.contains(target as Node));
  }

  /**
   * `mouseover` listener. The pointer over a shown popup keeps the stack. The pointer over a cell a member has
   * content for opens the stack there after the hover delay. The pointer over anything else in the page closes the
   * popups the pointer or the API opened, after the hover delay, which a return cancels. A selection border drawn
   * over a cell is part of the cell. While a member edits or the pointer holds a popup, the pointer changes nothing.
   *
   * @param {Event} event The `mouseover` event.
   */
  #onPointerOver = (event: Event): void => {
    const { target } = event;

    if (this.#isHeld()) {
      return;
    }

    if (this.#isInShownPopup(target)) {
      cancelCellPopupHover(this.hot, 'open', STACK_RANK);
      cancelCellPopupHover(this.hot, 'close', STACK_RANK);

      return;
    }

    if (isHTMLElement(target) && hasClass(target, 'wtBorder')) {
      return;
    }

    const cell = this.#contentCellFrom(target);

    if (cell) {
      this.#pointAt(cell);
    } else if (isHTMLElement(target) && target.getRootNode({ composed: true }) === this.hot.rootDocument) {
      this.#pointAway();
    }
  };

  /**
   * `mouseout` listener. A pointer that leaves the window (no `relatedTarget`) is over nothing of the stack.
   *
   * @param {Event} event The `mouseout` event.
   */
  #onPointerOut = (event: Event): void => {
    if ((event as MouseEvent).relatedTarget === null && !this.#isHeld()) {
      this.#pointAway();
    }
  };

  /**
   * The pointer moved onto a cell a member has content for: the stack opens there after the hover delay, unless
   * Escape hid it there, or every member with content is shown there already and no popup of another cell would
   * close (`#closesOnHover()`).
   *
   * @param {PopupCell} cell The cell.
   */
  #pointAt(cell: PopupCell): void {
    cancelCellPopupHover(this.hot, 'close', STACK_RANK);

    if (isSamePopupCell(cell, this.#sources.pointer)) {
      return;
    }

    this.#sources.pointer = cell;
    this.#sources.releaseSuppression();

    if (this.#sources.isSuppressed(cell)) {
      cancelCellPopupHover(this.hot, 'open', STACK_RANK);

      return;
    }

    const members = this.#sorted().filter(entry => this.#hasContent(entry, cell));

    if (members.every(entry => isSamePopupCell(entry.cell, cell)) &&
        !this.#sorted().some(entry => this.#closesOnHover(entry, cell))) {
      cancelCellPopupHover(this.hot, 'open', STACK_RANK);

      return;
    }

    const paces = members.map(entry => entry.member.hoverDelay?.()).filter(pace => pace !== undefined);

    scheduleCellPopupHover(this.hot, 'open', STACK_RANK, cell, () => this.#openForPointer(cell),
      paces.length > 0 ? Math.max(...(paces as number[])) : undefined);
  }

  /**
   * The pointer moved off every cell with content and every shown popup: the popups the pointer or the API opened
   * close after the hover delay.
   */
  #pointAway(): void {
    cancelCellPopupHover(this.hot, 'open', STACK_RANK);
    this.#sources.pointer = null;
    this.#sources.releaseSuppression();

    if (this.#sorted().some(entry => entry.shownBy === 'hover' || entry.shownBy === 'api')) {
      scheduleCellPopupHover(this.hot, 'close', STACK_RANK, null, () => this.#closeForPointer());
    } else {
      cancelCellPopupHover(this.hot, 'close', STACK_RANK);
    }
  }

  /**
   * The open step of the hover: every member with content for the cell shows there, except one the selection
   * shows there already. One cell's stack shows at a time, and the pointer takes over: a member shown at another
   * cell and without content here closes, also one the selection showed (`#sync()` shows it again once the pointer
   * left). A member an edit shows, or one that is edited, stays.
   *
   * @param {PopupCell} cell The cell.
   */
  #openForPointer(cell: PopupCell): void {
    if (!isSamePopupCell(cell, this.#sources.pointer) || this.#sources.isSuppressed(cell)) {
      return;
    }

    const entries = this.#sorted();

    if (!entries.some(entry => this.#hasContent(entry, cell))) {
      return;
    }

    const toShow: Entry[] = [];

    entries.forEach((entry) => {
      if (this.#hasContent(entry, cell)) {
        if (!(isSamePopupCell(entry.cell, cell) && entry.shownBy !== 'api') && entry.shownBy !== 'edit') {
          toShow.push(entry);
        }
      } else if (this.#closesOnHover(entry, cell)) {
        this.#close(entry);
      }
    });

    this.#showEntries(toShow, cell, 'hover');
  }

  /**
   * Checks whether the open step of the hover at a cell closes a member's popup: one shown, without content at the
   * cell, and neither shown by an edit nor edited.
   *
   * @param {Entry} entry The member.
   * @param {PopupCell} cell The hovered cell.
   * @returns {boolean}
   */
  #closesOnHover(entry: Entry, cell: PopupCell): boolean {
    return entry.shownBy !== null && entry.shownBy !== 'edit' && !this.#isEditing(entry) &&
      !this.#hasContent(entry, cell);
  }

  /**
   * The close step of the hover: the popups the pointer or the API opened close, and the selected cell's stack
   * shows again when a key holds it.
   */
  #closeForPointer(): void {
    this.#sorted().forEach((entry) => {
      if ((entry.shownBy === 'hover' || entry.shownBy === 'api') && !this.#isEditing(entry)) {
        this.#close(entry);
      }
    });
    this.#placeAll();
    this.#sync();
  }

  /**
   * `mousedown` listener. A press outside every cell, or on a cell other than a popup's, closes the popups the
   * pointer or the API opened. A press in a shown popup, or while the pointer holds one, changes nothing.
   *
   * @param {Event} event The `mousedown` event.
   */
  #onPointerDown = (event: Event): void => {
    const { target } = event;

    if (!this.hot.view || this.#sorted().some(entry => !!entry.member.isPointerHeld?.()) ||
        this.#isInShownPopup(target)) {
      return;
    }

    const TD = isHTMLElement(target) ? closest(target, ['TD']) : null;
    const coords = isHTMLElement(TD) ? this.hot.getCoords(TD) : null;
    const cell = coords && coords.row !== null && coords.col !== null ? { row: coords.row, col: coords.col } : null;
    let closed = false;

    this.#sorted().forEach((entry) => {
      if ((entry.shownBy === 'hover' || entry.shownBy === 'api') && (!cell || !isSamePopupCell(cell, entry.cell))) {
        this.#close(entry);
        closed = true;
      }
    });

    if (closed) {
      this.#placeAll();
    }
  };

  /**
   * `keydown` listener of the grid's window and its parent windows, in the capture phase. Escape hides the stack
   * until the pointer and the selection have left its cell. The key is not consumed: the page still receives it.
   * An open cell editor keeps its Escape, an input method composition keeps the key, and an edited popup keeps it
   * (the member's own shortcut handles it). A popup the pointer opened hides on any Escape; one the selection
   * opened hides only while its grid has the keyboard; one the API or an edit opened stays.
   *
   * @param {Event} event The `keydown` event.
   */
  #onKeyDown = (event: Event): void => {
    if (!('key' in event) || event.key !== 'Escape' || ('isComposing' in event && event.isComposing)) {
      return;
    }

    if (this.hot.isDestroyed || this.hot.getActiveEditor()?.isOpened() ||
        this.#sorted().some(entry => entry.cell !== null && this.#isEditing(entry))) {
      return;
    }

    const isListening = this.hot.isListening();
    const toHide = this.#sorted().filter(entry => entry.shownBy === 'hover' ||
      (entry.shownBy === 'selection' && isListening));

    if (toHide.length === 0) {
      return;
    }

    cancelCellPopupHover(this.hot, 'open', STACK_RANK);
    this.#sources.suppressed = toHide[0].cell;
    toHide.forEach(entry => this.#close(entry));
    this.#placeAll();
  };

  /**
   * The grid scrolled its cells (`afterScroll`). Each popup follows the shared scroll rule
   * (`decideCellPopupScroll()`): one the pointer or the API opened closes, one the selection or an edit opened
   * follows its cell and closes once the cell left the grid's view. The rest are placed in one pass, and the
   * selected cell's stack shows again when the scroll brought its cell back.
   */
  #onGridScroll = (): void => {
    this.#sorted().forEach((entry) => {
      if (!entry.cell || !entry.shownBy) {
        return;
      }

      const shownBy = this.#scrollOpener(entry);

      if (decideCellPopupScroll(shownBy, 'grid', this.#isInView(entry, entry.cell)) === 'close') {
        this.#close(entry);
      }
    });
    this.#placeAll();
    this.#onSelectionChange();
  };

  /**
   * Returns what opened a popup, in the terms of the scroll rule: a popup being edited counts as an edit, and one
   * the API opened as one the pointer opened.
   *
   * @param {Entry} entry The popup.
   * @returns {CellPopupOpener}
   */
  #scrollOpener(entry: Entry): CellPopupOpener {
    if (this.#isEditing(entry) || entry.shownBy === 'edit') {
      return 'edit';
    }

    return entry.shownBy === 'api' || entry.shownBy === null ? 'hover' : entry.shownBy;
  }

  /**
   * Places the popups again when an element that contains the grid scrolls, which moves the cell and not the
   * page-absolute popups. A scroll of the window moves the popups with the page, so it places nothing (its target
   * is the document), and neither does a scroll inside a popup or of an unrelated element. Containment is read in
   * the flat tree, for a grid in a shadow root or in a slot.
   *
   * @param {Event} event The `scroll` event.
   */
  #onScrollOutsideGrid = (event: Event): void => {
    const { target } = event;

    if (isHTMLElement(target) && containsInFlatTree(target, this.hot.rootElement)) {
      this.#placeAll();
    }
  };

  /**
   * `afterRefreshDimensions` hook callback: the grid changed its size, which moves a cell of a stretched grid.
   */
  #onAfterRefreshDimensions = (): void => {
    this.#placeAll();
  };

  /**
   * `afterSelectionEnd` and `afterDeselect` hook callback, and the end of the other callbacks. A selection that
   * moved to another cell releases the Escape suppression its old cell held. Then the selected cell's stack shows
   * or hides (`#sync()`).
   */
  #onSelectionChange = (): void => {
    const cell = readSelectedCell(this.hot);

    if (!isSamePopupCell(cell, this.#selectedCell) && !(cell === null && this.#selectedCell === null)) {
      this.#selectedCell = cell;
      this.#sources.selection = cell;
      this.#sources.releaseSuppression();
    }

    this.#sync();
  };

  /**
   * Shows or hides the popups of the selected cell's stack. While a cell editor is open, every popup hides except
   * the error popup of a rejected edit. The stack shows while a key moved the selection to the cell
   * (`isKeyDownInProgress()` of the grid's shortcut manager, which counts the grid's own menus) and the cell is in
   * the grid's view; each popup shows when it has something for the cell and Escape did not hide it there.
   * Otherwise each popup the selection opened hides. One cell's stack shows at a time: while the pointer holds
   * another cell (`#isPointerElsewhere()`), a hidden popup of the selected cell stays hidden until the pointer
   * leaves; a key move takes the stack back and closes what the pointer showed elsewhere. A call that changes
   * nothing does nothing, so the stack follows the state of the grid, not the events on the way.
   */
  #sync(): void {
    if (this.#syncing) {
      return;
    }

    const selected = readSelectedCell(this.hot);
    const moved = !isSamePopupCell(selected, this.#syncedCell) && !(selected === null && this.#syncedCell === null);

    if (moved) {
      this.#syncedCell = selected;
      this.#byKey = selected !== null && isKeyDownInProgress(this.hot.getShortcutManager());
    }

    this.#syncing = true;

    try {
      if (this.hot.getActiveEditor()?.isOpened()) {
        this.#hideForEditor();
        this.#placeAll();

        return;
      }

      const cell = this.#syncedCell;
      const toShow: Entry[] = [];
      const pointerHolds = cell !== null && !(moved && this.#byKey) && this.#isPointerElsewhere(cell);

      this.#sorted().forEach((entry) => {
        if (this.#isEditing(entry) || entry.shownBy === 'edit') {
          return;
        }

        if (cell && this.#byKey && this.#isInView(entry, cell) && this.#hasContent(entry, cell) &&
            !this.#sources.isSuppressed(cell)) {
          const keeps = entry.cell !== null &&
            (!moved || (entry.shownBy === 'selection' && isSamePopupCell(cell, entry.cell)));

          if (!keeps && !pointerHolds) {
            toShow.push(entry);
          }
        } else if (entry.shownBy === 'selection') {
          this.#close(entry);
        }
      });

      if (cell && toShow.length > 0) {
        this.#closeElsewhere(cell);
        this.#showEntries(toShow, cell, 'selection');
      } else {
        this.#placeAll();
      }
    } finally {
      this.#syncing = false;
    }
  }

  /**
   * Whether the pointer holds another cell than the selected one: a popup the pointer showed stands at another
   * cell, or the pointer rests on another cell a member has content for. The selected cell's stack then does not
   * show (one cell's stack at a time), until the pointer leaves or a key moves the selection.
   *
   * @param {PopupCell} cell The selected cell.
   * @returns {boolean}
   */
  #isPointerElsewhere(cell: PopupCell): boolean {
    const entries = this.#sorted();
    const { pointer } = this.#sources;

    if (entries.some(entry => entry.shownBy === 'hover' && !isSamePopupCell(entry.cell, cell))) {
      return true;
    }

    return pointer !== null && !isSamePopupCell(pointer, cell) &&
      entries.some(entry => this.#hasContent(entry, pointer));
  }

  /**
   * Closes the popups the pointer showed at another cell than the one the selection shows its stack at, so a key
   * move leaves one cell's stack on screen.
   *
   * @param {PopupCell} cell The selected cell.
   */
  #closeElsewhere(cell: PopupCell): void {
    this.#sorted().forEach((entry) => {
      if (entry.shownBy === 'hover' && !isSamePopupCell(entry.cell, cell) && !this.#isEditing(entry)) {
        this.#close(entry);
      }
    });
  }

  /**
   * Hides every popup while a cell editor is open, except the error popup of a rejected edit.
   */
  #hideForEditor(): void {
    this.#sorted().forEach((entry) => {
      if (entry.shownBy !== 'edit') {
        this.#close(entry);
      }
    });
  }

  /**
   * `afterBeginEditing` hook callback. The popups hide while the cell editor is open, and the selected cell's
   * stack shows again once the edit ends. The finish listener is added once per editor.
   */
  #onAfterBeginEditing = (): void => {
    this.#hideForEditor();

    const editor = this.hot.getActiveEditor() as CellPopupEditor | undefined;

    if (!editor || this.#editor === editor) {
      return;
    }

    this.#editor?._removeFinishListener(this.#onEditorFinish);
    editor._addFinishListener(this.#onEditorFinish);
    this.#editor = editor;
  };

  /**
   * The cell editor's finish listener: once it closed, the selected cell's stack shows again.
   */
  #onEditorFinish = (): void => {
    if (!this.hot.getActiveEditor()?.isOpened()) {
      this.#sync();
    }
  };

  /**
   * Reads the content of every shown popup again: a popup the pointer or the selection opened closes when its cell
   * has nothing to show, and each member refreshes the rest (`CellPopupMember#refresh()`).
   *
   * @param {CellPopupRefreshReason} reason Why.
   */
  #refresh(reason: CellPopupRefreshReason): void {
    this.#sorted().forEach((entry) => {
      const { cell, shownBy } = entry;

      if (!cell || !shownBy) {
        return;
      }

      const contentDriven = shownBy === 'hover' || shownBy === 'selection';

      if ((contentDriven && !this.#isEditing(entry) && !this.#hasContent(entry, cell)) ||
          !entry.member.refresh(cell, shownBy, reason)) {
        this.#close(entry);
      }
    });
  }

  /**
   * `afterRender` hook callback, added ahead of the focus manager's (`AFTER_RENDER_ORDER`). A render can change
   * what a cell holds, move a cell, or repaint it, so the shown popups read their content again and the stack is
   * placed again. The selected cell's stack opens here first for a cell a key moved the selection to, so a member
   * links the cell to its text before the focus reaches the cell.
   */
  #onAfterRender = (): void => {
    this.#refresh('render');
    this.#onSelectionChange();
  };

  /**
   * `afterLoadData` hook callback. The cells hold new data: a pending hover open is dropped when its cell has
   * nothing to show now, and the shown popups read their content again.
   */
  #onAfterLoadData = (): void => {
    const { pointer } = this.#sources;

    if (pointer && !this.#sorted().some(entry => this.#hasContent(entry, pointer))) {
      cancelCellPopupHover(this.hot, 'open', STACK_RANK);
    }

    this.#refresh('load');
    this.#placeAll();
  };

  /**
   * `beforeUndo` and `beforeRedo` hook callback.
   */
  #onBeforeUndoRedo = (): void => {
    this.#sorted().forEach(entry => entry.member.beforeUndoRedo?.());
  };

  /**
   * `afterUndo` and `afterRedo` hook callback: the shown popups read their content again.
   */
  #onAfterUndoRedo = (): void => {
    this.#refresh('undo');
    this.#placeAll();
  };

  /**
   * `afterSetTheme` hook callback. A theme switch changes the sizes the popups were placed with, so every popup
   * hides, and none opens again before the pointer or a key moves to a cell.
   *
   * @param {string} themeName The theme's class name.
   * @param {boolean} firstRun Whether the grid sets its first theme.
   */
  #onAfterSetTheme = (themeName: string, firstRun: boolean): void => {
    if (firstRun) {
      return;
    }

    cancelCellPopupHover(this.hot, 'open', STACK_RANK);
    cancelCellPopupHover(this.hot, 'close', STACK_RANK);
    this.#byKey = false;
    this.#sources.pointer = null;
    this.#sorted().forEach(entry => this.#close(entry));
  };
}

const CONTROLLERS = new WeakMap<object, CellPopupController>();

/**
 * Adds a popup to its grid's cell popup controller, made on first use. The controller decides when the popup shows,
 * places it with the other popups of its cell, and hides it; the member gives it its content and its element.
 * Removing the last popup removes the controller with its hooks and listeners.
 *
 * @param {HotInstance} hot The grid instance.
 * @param {number} rank The popup's rank (`CELL_POPUP_RANK`).
 * @param {CellPopupMember} member The popup.
 * @returns {CellPopupHandle}
 */
export function addCellPopup(hot: HotInstance, rank: number, member: CellPopupMember): CellPopupHandle {
  let controller = CONTROLLERS.get(hot);

  if (!controller) {
    controller = new CellPopupController(hot);
    CONTROLLERS.set(hot, controller);
  }

  return controller.add(rank, member);
}
