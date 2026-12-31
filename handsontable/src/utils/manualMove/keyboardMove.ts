import type { HotInstance } from '../../core/types';
import type { IndexMapper } from '../../translations';
import type { OperationHold } from '../../core/operationScope';
import { announce } from '../a11yAnnouncer';
import { addClass, removeClass } from '../../helpers/dom/element';
import { normalizeEventKey } from '../../shortcuts/utils';
import * as C from '../../i18n/constants';
import { EDITOR_EDIT_GROUP, GRID_GROUP } from '../../shortcuts/contexts';
import { isRowSelection } from '../manualResize/axis';
import { getAllowedStepDropIndex, getRestoreDropIndex, type StepDirection } from './stepMove';

/**
 * The keys of a keyboard move besides the arrows of its axis. They keep the move only when pressed alone: with a
 * modifier they are other keys (`Ctrl`+`Enter` fills the selection).
 */
const MODE_KEYS = new Set(['Enter', 'Escape']);

/**
 * The modifiers, which keep the move when pressed alone.
 */
const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta']);

/**
 * Tells whether the key is the chord that starts a keyboard move, `Ctrl`/`Cmd`+`Alt`+`G`. The letter is read the way
 * the shortcut manager reads it (`normalizeEventKey()`), because `event.key` is what the layout typed with the
 * modifiers (`©` for `Alt`+`G` on macOS).
 *
 * @param {KeyboardEvent} event The key event.
 * @returns {boolean}
 */
function isStartChord(event: KeyboardEvent): boolean {
  return (event.ctrlKey || event.metaKey) && event.altKey && normalizeEventKey(event) === 'g';
}

/**
 * Tells whether `AltGr` is held. On Windows it reaches the page as `Ctrl`+`Alt`, so `AltGr`+`G`, which types a
 * character on some layouts (`]` on the Croatian, Slovenian and Hungarian ones), would match the chord.
 *
 * @param {KeyboardEvent} [event] The key event.
 * @returns {boolean}
 */
function isAltGraphHeld(event?: KeyboardEvent): boolean {
  return event?.getModifierState?.('AltGraph') === true;
}

/**
 * Tells whether a modifier is held with the key.
 *
 * @param {KeyboardEvent} event The key event.
 * @returns {boolean}
 */
function hasModifier(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;
}

/**
 * The plugin that owns the moves: ManualColumnMove or ManualRowMove. The mover never touches an index map itself,
 * every move goes through the plugin's own `drag*()` method, so the hooks and the `isMovePossible()` bounds are the
 * drag's.
 */
export interface MoveOwner {
  /**
   * Tells whether moving without a drag is available: the plugin is enabled, and nothing moves the tracks by a
   * path of its own.
   */
  canMove(): boolean;
  /**
   * Moves the indexes to the drop index (`dragColumns()` or `dragRows()`).
   */
  drag(indexes: number[], dropIndex: number): boolean;
  /**
   * Converts a drop index into the final index (`countFinalIndex()`).
   */
  countFinalIndex(indexes: number[], dropIndex: number): number;
  /**
   * Tells whether the move is possible (`isMovePossible()`).
   */
  isMovePossible(indexes: number[], finalIndex: number): boolean;
  /**
   * Returns the drop index right after the visible index, the one a pointer drop at its far edge gives.
   */
  dropIndexAfter(visualIndex: number): number;
  /**
   * Returns the tree the moves happen in, or `null` when the tracks are not in one. Only the row plugin has it, while
   * NestedRows is enabled.
   */
  getTree?(): TreeMoves | null;
}

/**
 * The tree a block moves in: which steps it allows, and what a visual index alone does not say about a row.
 */
export interface TreeMoves {
  /**
   * Tells whether the indexes can move at all.
   */
  canMove(indexes: number[]): boolean;
  /**
   * Tells whether indexes that can move may be dropped at the drop index by a step.
   */
  canDrop(dropIndex: number): boolean;
  /**
   * Returns the drop index a step makes its drop with, for an allowed drop index it found. The two differ when the
   * indexes would land behind a hidden row that becomes their parent.
   */
  getStepDropIndex(dropIndex: number): number;
  /**
   * Runs `drag`, a call of `MoveOwner#drag()`, and tells whether it moved the indexes. The tree makes the move inside
   * the `before*Move` hook and refuses the owner's own one, so the result of `drag` does not tell.
   */
  run(drag: () => void): boolean;
  /**
   * Tells whether the last `run()` moved the indexes, also when it threw.
   */
  hasMoved(): boolean;
  /**
   * Tells whether a move is changing the tree now. The selection changes of that time are the tree's own, and it puts
   * the selection back on the moved indexes before the move ends.
   */
  isRewriting(): boolean;
  /**
   * Records where the indexes are in the tree.
   */
  captureOrigin(indexes: number[]): TreeMoveOrigin;
  /**
   * Tells whether the indexes are at the recorded place.
   */
  isAtOrigin(origin: TreeMoveOrigin, indexes: number[]): boolean;
  /**
   * Puts the tree back as it was when the place was recorded. It runs `drag` like `run()` does, so the move hooks fire
   * and can refuse it.
   */
  restore(origin: TreeMoveOrigin, drag: () => void): boolean;
  /**
   * Gets where an index sits in the tree, or `null` when the tree does not know it.
   */
  getPosition(index: number): TreeMovePosition | null;
}

/**
 * The place in the tree a keyboard move started from. It is plain data, because a settings update during the move can
 * replace the `TreeMoves` that recorded it: always hand it to the current one.
 */
export interface TreeMoveOrigin {
  /**
   * The paths of the indexes in the tree.
   */
  readonly paths: string;
  /**
   * The recorded tree, readable only by the plugin that recorded it.
   */
  readonly shape: object | undefined;
}

/**
 * The position of a row in the tree, the placeholders of the phrase announced after a step.
 */
export type TreeMovePosition = {
  /**
   * The text that names the parent row.
   */
  parent: string;
  /**
   * The 1-based level of the row.
   */
  level: number;
  /**
   * The 1-based position of the row among its siblings.
   */
  childPosition: number;
  /**
   * The number of rows the parent has.
   */
  childCount: number;
};

/**
 * The axis a mover moves along.
 */
export interface MoveAxis {
  /**
   * The name of the shortcut group the mover registers its keys in.
   */
  shortcutsGroup: string;
  /**
   * The name of the operation (and of the undo step) a move records.
   */
  operationName: string;
  /**
   * The source of that operation.
   */
  operationSource: string;
  /**
   * The phrase announced when the keyboard move starts.
   */
  startedPhrase: string;
  /**
   * The phrase announced after each step, with `[position]` and `[count]`.
   */
  positionPhrase: string;
  /**
   * The class name the grid's root element carries while a keyboard move runs, the visible cue of the mode.
   */
  keyboardMovingClassName: string;
  /**
   * Gets the details the undo step of a move carries: the moved indexes and the index they landed at, under the
   * names the move plugin's own operation uses, so an undo and a redo select the moved tracks.
   */
  describeMove(indexes: number[], finalIndex: number): Record<string, unknown>;
  /**
   * The arrow keys that move the block toward the lower and the higher visual indexes.
   */
  getArrowKeys(hot: HotInstance): [string, string];
  /**
   * Tells whether the selection belongs to this axis, so that one selection never starts both moves.
   */
  ownsSelection(hot: HotInstance): boolean;
  /**
   * Tells whether the selection selects whole tracks of this axis through their headers.
   */
  isSelectedByHeader(hot: HotInstance): boolean;
  /**
   * Gets the index mapper of the axis.
   */
  getIndexMapper(hot: HotInstance): IndexMapper;
  /**
   * Gets the number of visual indexes the grid draws on the axis (`countCols()` or `countRows()`, capped by
   * `maxCols` or `maxRows`), the ones a move may reach.
   */
  getLength(hot: HotInstance): number;
  /**
   * Reads the index of the axis from coordinates.
   */
  getIndex(coords: { row: number | null; col: number | null }): number;
  /**
   * Returns the coordinates moved by `delta` along the axis.
   */
  offset(coords: { row: number | null; col: number | null }, delta: number): { row: number; col: number };
  /**
   * Selects whole tracks of the axis, from `start` to `end`, with the focus on `focus`.
   */
  selectTracks(hot: HotInstance, start: number, end: number, focus: { row: number; col: number }): void;
}

/**
 * The column axis.
 */
export const COLUMN_MOVE_AXIS: MoveAxis = {
  shortcutsGroup: 'manualColumnMove',
  operationName: 'col_move',
  operationSource: 'manualColumnMove.col_move',
  startedPhrase: C.MANUAL_MOVE_COLUMN_STARTED,
  positionPhrase: C.MANUAL_MOVE_COLUMN_POSITION,
  keyboardMovingClassName: 'on-keyboard-moving--columns',
  describeMove(indexes, finalIndex) {
    return { columns: indexes, finalColumnIndex: finalIndex };
  },
  getArrowKeys(hot) {
    // The arrows act in the direction they point on the screen, so a right-to-left grid swaps them.
    return hot.isRtl() ? ['ArrowRight', 'ArrowLeft'] : ['ArrowLeft', 'ArrowRight'];
  },
  ownsSelection(hot) {
    const highlight = hot.getSelectedRangeActive()?.highlight;

    return !!highlight && highlight.col !== null && highlight.col >= 0 && !isRowSelection(hot);
  },
  isSelectedByHeader(hot) {
    return hot.selection.isSelectedByColumnHeader();
  },
  getIndexMapper(hot) {
    return hot.columnIndexMapper;
  },
  getLength(hot) {
    return hot.countCols();
  },
  getIndex(coords) {
    return coords.col ?? -1;
  },
  offset({ row, col }, delta) {
    return { row: row ?? 0, col: (col ?? 0) + delta };
  },
  selectTracks(hot, start, end, focus) {
    hot.selectColumns(start, end, focus);
  },
};

/**
 * The row axis.
 */
export const ROW_MOVE_AXIS: MoveAxis = {
  shortcutsGroup: 'manualRowMove',
  operationName: 'row_move',
  operationSource: 'manualRowMove.row_move',
  startedPhrase: C.MANUAL_MOVE_ROW_STARTED,
  positionPhrase: C.MANUAL_MOVE_ROW_POSITION,
  keyboardMovingClassName: 'on-keyboard-moving--rows',
  describeMove(indexes, finalIndex) {
    return { rows: indexes, finalRowIndex: finalIndex };
  },
  getArrowKeys() {
    return ['ArrowUp', 'ArrowDown'];
  },
  ownsSelection(hot) {
    return isRowSelection(hot);
  },
  isSelectedByHeader(hot) {
    return hot.selection.isSelectedByRowHeader();
  },
  getIndexMapper(hot) {
    return hot.rowIndexMapper;
  },
  getLength(hot) {
    return hot.countRows();
  },
  getIndex(coords) {
    return coords.row ?? -1;
  },
  offset({ row, col }, delta) {
    return { row: (row ?? 0) + delta, col: col ?? 0 };
  },
  selectTracks(hot, start, end, focus) {
    hot.selectRows(start, end, focus);
  },
};

interface Block {
  start: number;
  end: number;
}

interface StepTarget {
  indexes: number[];
  dropIndex: number;
  finalIndex: number;
}

/**
 * Moves the selected columns or rows one visible place at a time, without a drag: from the keyboard (a mode that
 * `Ctrl`/`Cmd`+`Alt`+`G` starts, the arrow keys step, `Enter` ends and `Escape` cancels) and from the menu items
 * (one step per click). Each step is one `drag*()` call, so one pair of move hooks, and the selection follows the
 * moved block. A keyboard move is one undo step, however many steps it took; a menu step is one undo step.
 */
export class KeyboardMove {
  /**
   * The Handsontable instance.
   */
  #hot: HotInstance;
  /**
   * The axis the mover moves along.
   */
  #axis: MoveAxis;
  /**
   * The plugin that owns the moves.
   */
  #owner: MoveOwner;
  /**
   * Whether the keyboard move is running.
   */
  #active = false;
  /**
   * The visual index the block started at when the keyboard move started, for `Escape`.
   */
  #originStart = 0;
  /**
   * The place in the tree the block started at, or `null` when the tracks are not in a tree.
   */
  #origin: TreeMoveOrigin | null = null;
  /**
   * The visual index the block starts at now, for the undo step the keyboard move records. The selection cannot
   * tell: the move often ends on a selection change.
   */
  #currentStart = 0;
  /**
   * The number of indexes the moved block holds.
   */
  #blockLength = 0;
  /**
   * Whether the mover is laying the selection itself, so its own selection change does not end the keyboard move.
   */
  #relaying = false;
  /**
   * The undo step the keyboard move holds open from its start to its end, so all its steps undo together.
   */
  #pendingStep: OperationHold | null = null;

  /**
   * @param {HotInstance} hot The Handsontable instance.
   * @param {MoveAxis} axis The axis the mover moves along.
   * @param {MoveOwner} owner The plugin that owns the moves.
   */
  constructor(hot: HotInstance, axis: MoveAxis, owner: MoveOwner) {
    this.#hot = hot;
    this.#axis = axis;
    this.#owner = owner;
  }

  /**
   * Registers the shortcuts in the grid context: the one that starts the keyboard move, and the ones that steer it
   * while it runs. The plugin calls it from `enablePlugin()`, and `unregisterShortcuts()` from `disablePlugin()`.
   */
  registerShortcuts() {
    const context = this.#hot.getShortcutManager().getContext('grid');
    const group = this.#axis.shortcutsGroup;
    const whileActive = {
      runOnlyIf: () => this.#active,
      group,
      relativeToGroup: GRID_GROUP,
      position: 'before' as const,
      // the grid's own arrow keys, Enter and Escape must not run after these
      stopPropagation: true,
    };

    context?.addShortcut({
      keys: [['Control/Meta', 'Alt', 'G']],
      callback: () => {
        // The chord pressed during a move is claimed and does nothing: it must not end the move and start another.
        if (!this.#active) {
          this.start();
        }

        // `false` ends the walk through the actions of the key, so the grid does not take the letter as an edit
        return false;
      },
      runOnlyIf: (event?: KeyboardEvent) => !isAltGraphHeld(event) && (this.#active || this.#canStart()),
      group,
      // the key is a letter, which the grid would otherwise take as the start of an edit
      stopPropagation: true,
      relativeToGroup: GRID_GROUP,
      position: 'before',
    });
    context?.addShortcut({
      // Both layouts use the same pair, only their meaning flips (`getArrowKeys()` is read again on each press).
      keys: this.#axis.getArrowKeys(this.#hot).map(key => [key]),
      callback: (event: KeyboardEvent) => {
        const [lower] = this.#axis.getArrowKeys(this.#hot);

        this.#keyboardStep(event.key === lower ? -1 : 1);

        return false;
      },
      ...whileActive,
    });
    context?.addShortcut({
      keys: [['Enter']],
      callback: () => {
        this.#finish();

        return false;
      },
      ...whileActive,
      // the grid opens the editor on Enter from the group of the editor, not from its default one
      relativeToGroup: EDITOR_EDIT_GROUP,
    });
    context?.addShortcut({
      keys: [['Escape']],
      callback: () => {
        this.#cancelKeyboardMove();

        return false;
      },
      ...whileActive,
    });
  }

  /**
   * Removes the shortcuts `registerShortcuts()` added. The keyboard move keeps running: a plugin that is disabled
   * for good ends it with `cancel()`, and the `disablePlugin(); enablePlugin();` cycle a framework wrapper sends on
   * every render must not end it.
   */
  unregisterShortcuts() {
    this.#hot.getShortcutManager().getContext('grid')?.removeShortcutsByGroup(this.#axis.shortcutsGroup);
  }

  /**
   * Starts the keyboard move of the selected columns or rows.
   *
   * @returns {boolean} `true` when the move started.
   */
  start(): boolean {
    const block = this.#getBlock();

    if (!block || this.#active || !this.#canStart()) {
      return false;
    }

    const scope = this.#hot._getOperationScope();

    this.#active = true;
    this.#originStart = block.start;
    this.#origin = this.#getTree()?.captureOrigin(this.#indexesOf(block)) ?? null;
    this.#currentStart = block.start;
    this.#blockLength = block.end - block.start + 1;
    addClass(this.#hot.rootElement, this.#axis.keyboardMovingClassName);
    // Every step of the move runs in this one transaction, so one undo puts the whole move back, and a move that
    // `Escape` puts back records nothing.
    scope.run(this.#axis.operationName, this.#axis.operationSource, () => {
      this.#pendingStep = scope.hold(() => this.#finish());
    });
    announce(String(this.#hot.getTranslatedPhrase(this.#axis.startedPhrase, this.getPluralForm()) ?? ''), 'polite');

    return true;
  }

  /**
   * Ends the keyboard move where the block is now, without moving anything, and announces the end. The plugins call
   * it when the indexes it holds stop meaning the same tracks (new data, a new column order, a disabled plugin).
   */
  cancel() {
    this.#finish();
  }

  /**
   * Ends the keyboard move without an announcement, for a plugin that is being destroyed. The move is recorded, so a
   * plugin destroyed in the middle of a move leaves an undo step that puts the tracks back. Inside `hot.destroy()`
   * the operation scope is torn down first, so the release records nothing there.
   */
  dispose() {
    this.#finish(false);
  }

  /**
   * Tells whether the keyboard move is running.
   *
   * @returns {boolean}
   */
  isActive(): boolean {
    return this.#active;
  }

  /**
   * Gets the plural form of the phrases that name the selected block: `0` for one index, `1` for more.
   *
   * @returns {number}
   */
  getPluralForm(): number {
    const block = this.#getBlock();

    return block !== null && block.end > block.start ? 1 : 0;
  }

  /**
   * Tells whether the selection belongs to this axis and moving is available, so the menu shows the move items of
   * this axis.
   *
   * @returns {boolean}
   */
  appliesToSelection(): boolean {
    return this.#owner.canMove() && this.#axis.ownsSelection(this.#hot);
  }

  /**
   * Tells whether the selected block can move one visible place in the direction.
   *
   * @param {StepDirection} direction The direction of the move.
   * @returns {boolean}
   */
  canStep(direction: StepDirection): boolean {
    return this.#getPossibleStep(direction) !== null;
  }

  /**
   * Moves the selected block one visible place in the direction, and lays the selection on the moved block. A step
   * that cannot be made does nothing and fires no hook.
   *
   * @param {StepDirection} direction The direction of the move.
   * @returns {boolean} `true` when the order changed.
   */
  step(direction: StepDirection): boolean {
    const target = this.#getPossibleStep(direction);

    if (target === null) {
      return false;
    }

    return this.#moveTo(target);
  }

  /**
   * Makes one step from a menu item, and announces when a `before*Move` hook refused it. The item is disabled for
   * a step the plugin refuses, but a hook's answer is known only once the move runs.
   *
   * @param {StepDirection} direction The direction of the move.
   */
  menuStep(direction: StepDirection) {
    if (!this.step(direction)) {
      this.#announce(C.MANUAL_MOVE_REFUSED);
    }
  }

  /**
   * Ends the keyboard move when the selection changes by anything but the mover itself. The plugin registers it on
   * `afterSelection`.
   */
  onSelectionChange = () => {
    // `updateData()` lays the same selection again, and the React and Angular wrappers send `data` on every
    // render: an app that saves the order in its state after each step would end the move after the first one.
    if (!this.#relaying && !this.#isTreeRewriting() && this.#hot.selection.getSelectionSource() !== 'updateData') {
      this.#finish();
    }
  };

  /**
   * Ends the keyboard move when the grid loses its selection or the keyboard (a click outside the grid, an opened
   * menu). The keys that steer the move no longer reach the grid then, and the undo step the move holds would stay
   * open: `undo()` would do nothing, and a write made meanwhile would join the move's undo step. The plugin
   * registers it on `afterDeselect` and `afterUnlisten`, and on `beforeContextMenuShow` and
   * `beforeDropdownMenuShow`: a menu takes the keys in the grid's own shortcut manager, so the grid keeps listening
   * and fires no `afterUnlisten`.
   */
  onGridLeft = () => {
    if (!this.#isTreeRewriting()) {
      this.#finish();
    }
  };

  /**
   * Ends the keyboard move on any key that is not one of its own, before the key does what it normally does. The
   * plugin registers it on `beforeKeyDown`.
   *
   * @param {KeyboardEvent} event The key event.
   */
  onBeforeKeyDown = (event: KeyboardEvent) => {
    if (this.#active && !this.#isModeKey(event)) {
      this.#finish();
    }
  };

  /**
   * Tells whether the key keeps the keyboard move: a modifier alone, the starting chord, or one of the move's own
   * keys pressed with no modifier.
   *
   * @param {KeyboardEvent} event The key event.
   * @returns {boolean}
   */
  #isModeKey(event: KeyboardEvent): boolean {
    if (MODIFIER_KEYS.has(event.key) || isStartChord(event)) {
      return true;
    }

    return !hasModifier(event) &&
      (MODE_KEYS.has(event.key) || this.#axis.getArrowKeys(this.#hot).includes(event.key));
  }

  /**
   * Announces a phrase politely.
   *
   * @param {string} phrase The i18n phrase.
   */
  #announce(phrase: string) {
    announce(String(this.#hot.getTranslatedPhrase(phrase) ?? ''), 'polite');
  }

  /**
   * Makes one step of the keyboard move, inside the undo step the move holds, and announces when the block cannot
   * move further that way.
   *
   * @param {StepDirection} direction The direction of the move.
   */
  #keyboardStep(direction: StepDirection) {
    const possible = this.canStep(direction);
    const moved = this.#runInStep(() => this.step(direction));

    if (!moved) {
      // An edge, or the frozen end band, is "cannot move further"; a `before*Move` hook that refused is not an edge.
      this.#announce(possible ? C.MANUAL_MOVE_REFUSED : C.MANUAL_MOVE_BLOCKED);
    }
  }

  /**
   * Tells whether the shortcut may start a keyboard move: something of this axis is selected and it can move at
   * least one way. A selection that cannot move at all (every row selected with `Ctrl`+`A`) leaves the chord to the
   * grid, and starts no mode whose every arrow key would be refused.
   *
   * @returns {boolean}
   */
  #canStart(): boolean {
    return this.#getBlock() !== null && (this.canStep(-1) || this.canStep(1));
  }

  /**
   * Ends the keyboard move and releases its undo step, which records it. The undo step is described as one move
   * from where the block started to where it is now, so an undo and a redo select the moved tracks.
   *
   * @param {boolean} [announceEnd=true] Whether to announce that the move ended.
   */
  #finish(announceEnd = true) {
    if (!this.#active) {
      return;
    }

    const step = this.#pendingStep;
    const scope = this.#hot._getOperationScope();
    const origin = this.#originStart;
    const indexes = this.#indexesOf({ start: origin, end: origin + this.#blockLength - 1 });
    const finalIndex = this.#currentStart;

    this.#active = false;
    this.#origin = null;
    this.#pendingStep = null;
    removeClass(this.#hot.rootElement, this.#axis.keyboardMovingClassName);

    if (step) {
      // The steps ran one level down in the transaction, where `describe()` is ignored; the hold runs this at its top.
      step.resume(() => scope.describe(this.#axis.describeMove(indexes, finalIndex)));
      step.release();
    }

    if (announceEnd) {
      this.#announce(C.MANUAL_MOVE_FINISHED);
    }
  }

  /**
   * Runs the callback inside the undo step the keyboard move holds. A callback that throws (a listener of a move
   * hook) ends the move. The error is caught inside the step, so the step is still recorded as one, and thrown again
   * after the end.
   *
   * @param {Function} callback The callback.
   * @param {Function} [endMove] Ends the move when the callback throws.
   * @returns {boolean}
   */
  #runInStep(callback: () => boolean, endMove = () => this.#finish()): boolean {
    if (this.#pendingStep === null) {
      return callback();
    }

    let failure: { error: unknown } | null = null;

    const result = this.#pendingStep.resume(() => {
      try {
        return callback();
      } catch (error) {
        failure = { error };

        return false;
      }
    });

    if (failure !== null) {
      endMove();

      throw (failure as { error: unknown }).error;
    }

    return result;
  }

  /**
   * Puts the block back where the keyboard move started, and ends the move.
   */
  #cancelKeyboardMove() {
    const block = this.#getBlock();

    if (block && !this.#isAtOrigin(block.start)) {
      const indexes = this.#indexesOf(block);
      const dropIndex = getRestoreDropIndex(block.start, this.#originStart, indexes.length);
      const finalIndex = this.#owner.countFinalIndex(indexes, dropIndex);

      this.#runInStep(
        () => this.#moveTo({ indexes, dropIndex, finalIndex }, false, this.#origin),
        () => this.#finishCanceled()
      );
    }

    this.#finishCanceled();
  }

  /**
   * Ends a canceled move, and announces whether the block is back. A `before*Move` hook can refuse the move back: the
   * block stays where it is, and the move is recorded there.
   */
  #finishCanceled() {
    const isRestored = this.#isAtOrigin(this.#currentStart);

    this.#finish(false);
    this.#announce(isRestored ? C.ARMED_PICK_CANCELED : C.MANUAL_MOVE_REFUSED);
  }

  /**
   * Tells whether the block is where the keyboard move started. In a tree the visual index alone does not say it: the
   * same index can belong to another parent.
   *
   * @param {number} start The visual index the block starts at.
   * @returns {boolean}
   */
  #isAtOrigin(start: number): boolean {
    const tree = this.#getTree();

    return this.#origin === null || tree === null ?
      start === this.#originStart :
      tree.isAtOrigin(this.#origin, this.#indexesOf({ start, end: start + this.#blockLength - 1 }));
  }

  /**
   * Gets the tree the block moves in, or `null`.
   *
   * @returns {TreeMoves | null}
   */
  #getTree(): TreeMoves | null {
    return this.#owner.getTree?.() ?? null;
  }

  /**
   * Tells whether the tree drops and restores the selection itself now, as a part of a move.
   *
   * @returns {boolean}
   */
  #isTreeRewriting(): boolean {
    return this.#getTree()?.isRewriting() ?? false;
  }

  /**
   * Moves the indexes to the drop index and, when the order changed, lays the selection on them.
   *
   * @param {StepTarget} target The move.
   * @param {boolean} [announcePosition=true] Whether to announce the new position.
   * @param {TreeMoveOrigin | null} [origin=null] The place in the tree the move puts the block back to.
   * @returns {boolean} `true` when the order changed.
   */
  #moveTo(
    { indexes, dropIndex, finalIndex }: StepTarget, announcePosition = true, origin: TreeMoveOrigin | null = null
  ): boolean {
    const mapper = this.#axis.getIndexMapper(this.#hot);
    const tree = this.#getTree();
    const firstPhysicalIndex = mapper.getPhysicalFromVisualIndex(indexes[0]!);
    const drag = () => this.#owner.drag(indexes, dropIndex);
    const hasLanded = () => (tree ? tree.hasMoved() :
      firstPhysicalIndex !== null && mapper.getVisualFromPhysicalIndex(firstPhysicalIndex) === finalIndex);
    let moved = false;

    try {
      if (tree) {
        moved = origin ? tree.restore(origin, drag) : tree.run(drag);
      } else {
        moved = drag();
      }

    } catch (error) {
      // An `after*Move` listener throws once the order has changed: draw that order and keep the selection on the block.
      if (hasLanded()) {
        this.#showMovedBlock(indexes, finalIndex);
      }

      throw error;
    }

    if (!moved) {
      return false;
    }

    this.#showMovedBlock(indexes, finalIndex);

    if (announcePosition) {
      this.#announcePosition(finalIndex);
    }

    return true;
  }

  /**
   * Draws the new order and lays the selection on the moved block. `moveColumns()` and `moveRows()` leave the render
   * to the caller, as a drop does.
   *
   * @param {number[]} indexes The visual indexes of the block before the move.
   * @param {number} finalIndex The visual index the block starts at now.
   */
  #showMovedBlock(indexes: number[], finalIndex: number) {
    if (this.#active) {
      this.#currentStart = finalIndex;
    }

    this.#hot.render();
    this.#followSelection(finalIndex - indexes[0]!);
  }

  /**
   * Gets what one step in the direction would do, or `null` when it cannot be made: nothing is selected on this
   * axis, no visible index is left that way, or the plugin refuses the move (`isMovePossible()`). In a tree the step
   * goes on past the places the tree refuses.
   *
   * @param {StepDirection} direction The direction of the move.
   * @returns {StepTarget | null}
   */
  #getPossibleStep(direction: StepDirection): StepTarget | null {
    const block = this.#getBlock();

    if (block === null) {
      return null;
    }

    const indexes = this.#indexesOf(block);
    const tree = this.#getTree();

    if (tree?.canMove(indexes) === false) {
      return null;
    }

    const mapper = this.#axis.getIndexMapper(this.#hot);
    const allowedDropIndex = getAllowedStepDropIndex(block.start, block.end, direction, {
      length: this.#axis.getLength(this.#hot),
      isHidden: (visualIndex) => {
        const physicalIndex = mapper.getPhysicalFromVisualIndex(visualIndex);

        return physicalIndex === null || mapper.isHidden(physicalIndex);
      },
      dropIndexAfter: visualIndex => this.#owner.dropIndexAfter(visualIndex),
    }, stepDropIndex => tree?.canDrop(stepDropIndex) !== false);

    if (allowedDropIndex === null) {
      return null;
    }

    const dropIndex = tree?.getStepDropIndex(allowedDropIndex) ?? allowedDropIndex;
    const finalIndex = this.#owner.countFinalIndex(indexes, dropIndex);

    return this.#owner.isMovePossible(indexes, finalIndex) ? { indexes, dropIndex, finalIndex } : null;
  }

  /**
   * Gets the block the selection holds on this axis, or `null` when there is nothing to move: no selection, a
   * selection of several ranges (a drag refuses those too), a selection that belongs to the other axis, or moving
   * that is not available.
   *
   * @returns {Block | null}
   */
  #getBlock(): Block | null {
    const hot = this.#hot;
    const range = hot.getSelectedRangeActive();

    if (!this.#owner.canMove() || !range || hot.selection.isNonContiguous() || !this.#axis.ownsSelection(hot)) {
      return null;
    }

    const from = this.#axis.getIndex(range.from);
    const to = this.#axis.getIndex(range.to);
    const start = Math.max(0, Math.min(from, to));
    const end = Math.max(from, to);

    return end < 0 ? null : { start, end };
  }

  /**
   * Lists the visual indexes of the block.
   *
   * @param {Block} block The block.
   * @returns {number[]}
   */
  #indexesOf(block: Block): number[] {
    const indexes = [];

    for (let index = block.start; index <= block.end; index++) {
      indexes.push(index);
    }

    return indexes;
  }

  /**
   * Lays the selection on the moved block: the same shape, the same focus, moved by the distance the block moved.
   * A header selection goes through `selectColumns()` / `selectRows()`, because `selectCell()` refuses a range that
   * holds headers and is not a single header.
   *
   * In a tree the selection is on the moved block already, and laying it there again scrolls the grid to it.
   *
   * @param {number} distance The number of visual indexes the block moved by.
   */
  #followSelection(distance: number) {
    const hot = this.#hot;
    const range = hot.getSelectedRangeActive();
    const isInTree = this.#getTree() !== null;
    const delta = isInTree ? 0 : distance;

    if (!range || (delta === 0 && !isInTree)) {
      return;
    }

    const from = this.#axis.offset(range.from, delta);
    const to = this.#axis.offset(range.to, delta);
    const highlight = this.#axis.offset(range.highlight, delta);

    this.#relaying = true;

    try {
      if (this.#axis.isSelectedByHeader(hot)) {
        this.#axis.selectTracks(hot, this.#axis.getIndex(from), this.#axis.getIndex(to), highlight);

      } else {
        hot.selectCell(from.row, from.col, to.row, to.col);

        if (highlight.row !== from.row || highlight.col !== from.col) {
          hot.selection.setRangeFocus(hot._createCellCoords(highlight.row, highlight.col));
        }
      }
    } finally {
      this.#relaying = false;
    }
  }

  /**
   * Announces where the block landed, counted in the tracks the grid shows. In a tree the message names the parent and
   * the level too, because a step can change them.
   *
   * @param {number} finalIndex The visual index the block starts at.
   */
  #announcePosition(finalIndex: number) {
    const mapper = this.#axis.getIndexMapper(this.#hot);
    // The block starts at a visible index after a step, so it has a renderable index.
    const renderable = mapper.getRenderableFromVisualIndex(finalIndex) ?? 0;
    const treePosition = this.#getTree()?.getPosition(finalIndex) ?? null;
    const phraseKey = treePosition ? C.MANUAL_MOVE_ROW_TREE_POSITION : this.#axis.positionPhrase;
    const phrase = this.#hot.getTranslatedPhrase(phraseKey, {
      position: renderable + 1,
      count: mapper.getRenderableIndexesLength(),
      ...treePosition,
    });

    announce(String(phrase ?? ''), 'polite');
  }
}
