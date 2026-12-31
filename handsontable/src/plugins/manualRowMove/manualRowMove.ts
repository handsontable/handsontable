import { BasePlugin } from '../base';
import { Hooks } from '../../core/hooks';
import { arrayReduce } from '../../helpers/array';
import { addClass, removeClass, offset, getTrimmingContainer } from '../../helpers/dom/element';
import { isImmediatePropagationStopped, isPastPointerDragTolerance } from '../../helpers/dom/event';
import { rangeEach } from '../../helpers/number';
import BacklightUI from './ui/backlight';
import GuidelineUI from './ui/guideline';
import { LICENSE } from './feature.generated';
import { registerMenuEntries } from '../../utils/menu/menuEntries';
import { KeyboardMove, ROW_MOVE_AXIS } from '../../utils/manualMove/keyboardMove';
import { createRowMoveItems } from '../../utils/manualMove/menuItems';

Hooks.getSingleton().register('beforeRowMove');
Hooks.getSingleton().register('afterRowMove');

export const PLUGIN_KEY = 'manualRowMove';
export const PLUGIN_PRIORITY = 140;
const CSS_PLUGIN = 'ht__manualRowMove';
const CSS_SHOW_UI = 'show-ui';
const CSS_ON_MOVING = 'on-moving--rows';
const CSS_AFTER_SELECTION = 'after-selection--rows';

/**
 * @plugin ManualRowMove
 * @class ManualRowMove
 *
 * @description
 * This plugin allows to change rows order.
 *
 * API:
 * - `moveRow` - move single row to the new position.
 * - `moveRows` - move many rows (as an array of indexes) to the new position.
 * - `dragRow` - drag single row to the new position.
 * - `dragRows` - drag many rows (as an array of indexes) to the new position.
 *
 * [Documentation](@/guides/rows/row-moving/row-moving.md) explain differences between drag and move actions. Please keep in mind that if you want apply visual changes,
 * you have to call manually the `render` method on the instance of Handsontable.
 *
 * The plugin creates additional components to make moving possibly using user interface:
 * - backlight - highlight of selected rows.
 * - guideline - line which shows where rows has been moved.
 *
 * Rows also move without a drag. With whole rows selected, or a row header focused, `Ctrl`/`Cmd`+`Alt`+`G` starts
 * a keyboard move: the up and down arrow keys move the rows one place, `Enter` ends the move, and `Escape` puts
 * the rows back. The context menu lists the `move_row_up` and `move_row_down` items while the plugin is enabled.
 * While the [`NestedRows`](@/api/nestedRows.md) plugin is enabled, a row moves through the tree and can change its
 * parent. Parent rows and top-level rows cannot move.
 *
 * @class ManualRowMove
 * @plugin ManualRowMove
 */
export class ManualRowMove extends BasePlugin {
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
   * Returns the list of settings keys observed by the plugin for configuration changes.
   */
  static get SETTING_KEYS() {
    return [PLUGIN_KEY];
  }

  /**
   * Backlight UI object.
   *
   * @type {object}
   */
  readonly #backlight = new BacklightUI(this.hot);
  /**
   * Guideline UI object.
   *
   * @type {object}
   */
  readonly #guideline = new GuidelineUI(this.hot);
  /**
   * Moves the selected rows without a drag: the keyboard move and the menu items.
   */
  readonly #mover = new KeyboardMove(this.hot, ROW_MOVE_AXIS, {
    // a keyboard move started during a held drag would move the tracks the drag's release still points at
    canMove: () => this.enabled && !this.#isPressed(),
    drag: (rows, dropIndex) => this.dragRows(rows, dropIndex),
    countFinalIndex: (rows, dropIndex) => this.countFinalIndex(rows, dropIndex),
    isMovePossible: (rows, finalIndex) => this.isMovePossible(rows, finalIndex),
    dropIndexAfter: row => this.getLowerHalfDropIndex(row),
    // NestedRows makes the moves itself, see `moveRows()`
    getTree: () => this.hot.getPlugin('nestedRows')?.getTreeMoves() ?? null,
  });
  /**
   * @type {number[]}
   */
  #rowsToMove: number[] = [];
  /**
   * Whether `updatePlugin()` is restarting the plugin. A restart keeps a held drag and a keyboard move: the framework wrappers
   * send the settings again on every render.
   */
  #restarting = false;
  /**
   * @type {object}
   */
  #target: {
    coords?: { row: number; col: number };
    TD?: HTMLTableCellElement;
    eventPageY?: number;
    eventClientY?: number;
    row?: number;
  } = {};
  /**
   * @type {number}
   */
  #cachedDropIndex: number | undefined;

  /**
   * Checks if the plugin is enabled in the handsontable settings. This method is executed in {@link Hooks#beforeInit}
   * hook and if it returns `true` then the {@link ManualRowMove#enablePlugin} method is called.
   * When {@link Options#dataProvider} is a complete server-backed configuration, the DataProvider plugin blocks this plugin from enabling.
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

    this.addHook('beforeOnCellMouseDown', this.#onBeforeOnCellMouseDown);
    this.addHook('beforeOnCellMouseOver', this.#onBeforeOnCellMouseOver);
    this.addHook('beforeOnCellMouseOverOutside',
      (event: unknown, coords: unknown, TD: unknown, controller: unknown) =>
        this.#onBeforeOnCellMouseOverOutside(controller as Record<string, unknown>));
    this.addHook('afterScrollHorizontally', this.#onAfterScrollHorizontally);
    this.addHook('afterLoadData', this.#onAfterLoadData);
    this.addHook('beforeLoadData', this.#onBeforeLoadData);
    this.addHook('afterSelection', this.#mover.onSelectionChange);
    this.addHook('afterDeselect', this.#mover.onGridLeft);
    this.addHook('afterUnlisten', this.#mover.onGridLeft);
    this.addHook('beforeKeyDown', this.#mover.onBeforeKeyDown);

    registerMenuEntries(this, () => createRowMoveItems(this.#mover), { contextMenu: {} });
    this.#mover.registerShortcuts();

    this.buildPluginUI();
    this.registerEvents();

    // TODO: move adding plugin classname to BasePlugin.
    addClass(this.hot.rootElement, CSS_PLUGIN);

    super.enablePlugin();
  }

  /**
   * Updates the plugin's state.
   *
   * This method is executed when [`updateSettings()`](@/api/core.md#updatesettings) is invoked with any of the following configuration options:
   *  - [`manualRowMove`](@/api/options.md#manualrowmove)
   */
  updatePlugin() {
    this.#restarting = true;
    this.disablePlugin();
    this.#restarting = false;
    this.enablePlugin();

    // The wrappers send the option on every render. Applied again during a keyboard move, an array order would
    // move the tracks under the move, and `Escape` would then put the block back into that order, not the start.
    if (!this.#mover.isActive()) {
      this.moveBySettingsOrLoad();
    }

    super.updatePlugin();
  }

  /**
   * Disables the plugin functionality for this Handsontable instance.
   */
  disablePlugin() {
    if (!this.#restarting) {
      this.hot._getDragController().cancelOwner(this);
      this.#mover.cancel();
    }

    this.#mover.unregisterShortcuts();

    removeClass(this.hot.rootElement, CSS_PLUGIN);

    this.unregisterEvents();
    this.#backlight.destroy();
    this.#guideline.destroy();

    super.disablePlugin();
  }

  /**
   * Moves a single row.
   *
   * To see the outcome, rerender your grid by calling [`render()`](@/api/core.md#render).
   *
   * @param {number} row Visual row index to be moved.
   * @param {number} finalIndex Visual row index, being a start index for the moved rows. Points to where the elements will be placed after the moving action.
   * To check the visualization of the final index, please take a look at [documentation](@/guides/rows/row-moving/row-moving.md#drag-and-move-actions-of-manualrowmove-plugin).
   * @fires Hooks#beforeRowMove
   * @fires Hooks#afterRowMove
   * @returns {boolean}
   */
  moveRow(row: number, finalIndex: number): boolean {
    return this.moveRows([row], finalIndex);
  }

  /**
   * Moves multiple rows.
   *
   * To see the outcome, rerender your grid by calling [`render()`](@/api/core.md#render).
   *
   * @param {Array} rows Array of visual row indexes to be moved.
   * @param {number} finalIndex Visual row index, being a start index for the moved rows. Points to where the elements will be placed after the moving action.
   * To check the visualization of the final index, please take a look at [documentation](@/guides/rows/row-moving/row-moving.md#drag-and-move-actions-of-manualrowmove-plugin).
   * @fires Hooks#beforeRowMove
   * @fires Hooks#afterRowMove
   * @returns {boolean}
   */
  moveRows(rows: number[], finalIndex: number): boolean {
    return this.runOperation('row_move', () => {
      const dropIndex = this.#cachedDropIndex;
      const movePossible = this.isMovePossible(rows, finalIndex);
      const beforeMoveHook = this.hot.runHooks('beforeRowMove', rows, finalIndex, dropIndex, movePossible);

      this.#cachedDropIndex = undefined;

      if (beforeMoveHook === false) {
        return false;
      }

      // Read after the hook: a listener can rebuild the plugin.
      const nestedRows = this.hot.getPlugin('nestedRows');

      if (nestedRows?.enabled) {
        nestedRows.moveRows(rows, finalIndex, dropIndex, movePossible);

        // The tree changed under fixed row indexes, so for the caller no index moved.
        return false;
      }

      const movePerformed = movePossible && this.isRowOrderChanged(rows, finalIndex);

      // A move that leaves the order as it is must not reach the mapper: `moveIndexes()` ignores
      // trimmed indexes, so it would put the rows on the far side of any trimmed one next to them.
      if (movePerformed) {
        this.hot.rowIndexMapper.moveIndexes(rows, finalIndex);
      }

      this.hot.runHooks('afterRowMove', rows, finalIndex, dropIndex, movePossible, movePerformed);

      return movePerformed;
    }, { rows: Array.isArray(rows) ? rows.slice() : rows, finalRowIndex: finalIndex });
  }

  /**
   * Drag a single row to drop index position.
   *
   * @param {number} row Visual row index to be dragged.
   * @param {number} dropIndex Visual row index, being a drop index for the moved rows. Points to where we are going to drop the moved elements.
   * To check visualization of drop index please take a look at [documentation](@/guides/rows/row-moving/row-moving.md#drag-and-move-actions-of-manualrowmove-plugin).
   * @fires Hooks#beforeRowMove
   * @fires Hooks#afterRowMove
   * @returns {boolean}
   */
  dragRow(row: number, dropIndex: number): boolean {
    return this.dragRows([row], dropIndex);
  }

  /**
   * Drag multiple rows to drop index position.
   *
   * @param {Array} rows Array of visual row indexes to be dragged.
   * @param {number} dropIndex Visual row index, being a drop index for the moved rows. Points to where we are going to drop the moved elements.
   * To check visualization of drop index please take a look at [documentation](@/guides/rows/row-moving/row-moving.md#drag-and-move-actions-of-manualrowmove-plugin).
   * @fires Hooks#beforeRowMove
   * @fires Hooks#afterRowMove
   * @returns {boolean}
   */
  dragRows(rows: number[], dropIndex: number): boolean {
    const treeDropIndex = this.hot.getPlugin('nestedRows')?.getTreeMoves()?.getDropIndex(dropIndex) ?? dropIndex;
    const finalIndex = this.countFinalIndex(rows, treeDropIndex);

    this.#cachedDropIndex = treeDropIndex;

    return this.moveRows(rows, finalIndex);
  }

  /**
   * Indicates if it's possible to move rows to the desired position. Some of the actions aren't possible, i.e. You can’t move more than one element to the last position.
   *
   * @param {Array} movedRows Array of visual row indexes to be moved.
   * @param {number} finalIndex Visual row index, being a start index for the moved rows. Points to where the elements will be placed after the moving action.
   * To check the visualization of the final index, please take a look at [documentation](@/guides/rows/row-moving/row-moving.md#drag-and-move-actions-of-manualrowmove-plugin).
   * @returns {boolean}
   */
  isMovePossible(movedRows: number[], finalIndex: number): boolean {
    const length = this.hot.rowIndexMapper.getNotTrimmedIndexesLength();

    // An attempt to transfer more rows to start destination than is possible (only when moving from the top to the bottom).
    const tooHighDestinationIndex = movedRows.length + finalIndex > length;

    const tooLowDestinationIndex = finalIndex < 0;
    const tooLowMovedRowIndex = movedRows.some(movedRow => movedRow < 0);
    const tooHighMovedRowIndex = movedRows.some(movedRow => movedRow >= length);

    if (tooHighDestinationIndex || tooLowDestinationIndex || tooLowMovedRowIndex || tooHighMovedRowIndex) {
      return false;
    }

    return true;
  }

  /**
   * Indicates if order of rows was changed.
   *
   * @private
   * @param {Array} movedRows Array of visual row indexes to be moved.
   * @param {number} finalIndex Visual row index, being a start index for the moved rows. Points to where the elements will be placed after the moving action.
   * To check the visualization of the final index, please take a look at [documentation](@/guides/rows/row-moving/row-moving.md#drag-and-move-actions-of-manualrowmove-plugin).
   * @returns {boolean}
   */
  isRowOrderChanged(movedRows: number[], finalIndex: number) {
    return movedRows.some((row: number, nrOfMovedElement: number) => row - nrOfMovedElement !== finalIndex);
  }

  /**
   * Count the final row index from the drop index.
   *
   * @private
   * @param {Array} movedRows Array of visual row indexes to be moved.
   * @param {number} dropIndex Visual row index, being a drop index for the moved rows.
   * @returns {number} Visual row index, being a start index for the moved rows.
   */
  countFinalIndex(movedRows: number[], dropIndex: number) {
    const numberOfRowsLowerThanDropIndex = arrayReduce(movedRows, (acc, currentRowIndex) => {
      if (currentRowIndex < dropIndex) {
        return acc + 1;
      }

      return acc;
    }, 0);

    return dropIndex - numberOfRowsLowerThanDropIndex;
  }

  /**
   * Gets the drop index for a pointer in the lower half of a row.
   *
   * A gap between two visible rows has two drop indexes when hidden rows sit in it: the lower half of the row above
   * (it points at the first hidden row) and the upper half of the row below (it points at the visible row). The first
   * one would land the moved rows in front of the hidden block and the second one after it. Stepping over the hidden
   * rows gives both the same drop index.
   *
   * The index stays right after the hovered row, in front of the hidden rows, when there is no visible row to step
   * to (the hidden rows run to the end of the grid), and so the drop never leaves the place the guideline shows, in
   * three more cases. A step that would cross into or out of a fixed-rows band. The NestedRows plugin, which reads the
   * parent of the row at the drop index, so a step over hidden rows could make the moved row a child of a hidden row.
   * A step that would put the moved rows inside a merged cell: the visible row after the hidden ones is not the
   * first row of its merge, so the rows would land between the merged rows and split the merge.
   *
   * @private
   * @param {number} hoveredRow Visual row index of the row the pointer is on.
   * @returns {number} Visual row index of the first visible row after the hovered one, or `hoveredRow + 1` when the
   * step is skipped (hidden rows at the end of the grid, a fixed-band edge, NestedRows, or a merged cell).
   */
  getLowerHalfDropIndex(hoveredRow: number) {
    const dropIndex = hoveredRow + 1;
    const rowIndexMapper = this.hot.rowIndexMapper;
    // The hovered row is rendered, so the next visible row is the next renderable one: no walk over the hidden rows.
    const hoveredRenderableRow = rowIndexMapper.getRenderableFromVisualIndex(hoveredRow);
    const nextVisibleRow = hoveredRenderableRow === null ?
      null : rowIndexMapper.getVisualFromRenderableIndex(hoveredRenderableRow + 1);

    if (nextVisibleRow === null || nextVisibleRow === dropIndex || this.hot.getPlugin('nestedRows')?.enabled) {
      return dropIndex;
    }

    const crossesFixedBand = this.isFixedRowTop(hoveredRow) !== this.isFixedRowTop(nextVisibleRow) ||
      this.isFixedRowBottom(hoveredRow) !== this.isFixedRowBottom(nextVisibleRow);

    return crossesFixedBand || this.isInsideMergedCell(nextVisibleRow) ? dropIndex : nextVisibleRow;
  }

  /**
   * Checks if the provided row is a part of a merged cell, but not its first row.
   *
   * @private
   * @param {number} row Visual row index to check.
   * @returns {boolean}
   */
  isInsideMergedCell(row: number) {
    const mergeCells = this.hot.getPlugin('mergeCells');

    return mergeCells?.enabled === true &&
      mergeCells.mergedCellsCollection.mergedCells.some(mergedCell => mergedCell.row < row &&
        row < mergedCell.row + mergedCell.rowspan);
  }

  /**
   * Gets the sum of the heights of rows in the provided range.
   *
   * @private
   * @param {number} fromRow Visual row index.
   * @param {number} toRow Visual row index.
   * @returns {number}
   */
  getRowsHeight(fromRow: number, toRow: number) {
    const rowMapper = this.hot.rowIndexMapper;
    let rowsHeight = 0;

    for (let visualRowIndex = fromRow; visualRowIndex <= toRow; visualRowIndex++) {
      const renderableIndex = rowMapper.getRenderableFromVisualIndex(visualRowIndex);

      if (renderableIndex !== null) {
        const wt = this.hot.view._wt;
        const wtRowHeight = wt?.wtTable?.getRowHeight(renderableIndex);
        const rowHeight = wtRowHeight !== null && wtRowHeight !== undefined ? wtRowHeight : 0;

        rowsHeight += rowHeight || (this.hot.stylesHandler.getDefaultRowHeight() ?? 0);
      }
    }

    return rowsHeight;
  }

  /**
   * Moves rows when the plugin was initialized as an array of row positions.
   *
   * @private
   */
  moveBySettingsOrLoad() {
    const pluginSettings = this.hot.getSettings()[PLUGIN_KEY];

    if (Array.isArray(pluginSettings)) {
      this.moveRows(pluginSettings, 0);
    }
  }

  /**
   * Checks if the provided row is in the fixedRowsTop section.
   *
   * @private
   * @param {number} row Visual row index to check.
   * @returns {boolean}
   */
  isFixedRowTop(row: number) {
    return row < (this.hot.view?.countFixedRowsTop() ?? this.hot.getSettings().fixedRowsTop ?? 0);
  }

  /**
   * Checks if the provided row is in the fixedRowsBottom section.
   *
   * @private
   * @param {number} row Visual row index to check.
   * @returns {boolean}
   */
  isFixedRowBottom(row: number) {
    const fixedRowsBottom = this.hot.view?.countFixedRowsBottom() ?? this.hot.getSettings().fixedRowsBottom ?? 0;

    return row > this.hot.countRows() - 1 - fixedRowsBottom;
  }

  /**
   * Prepares an array of indexes based on actual selection.
   *
   * @private
   * @returns {Array}
   */
  prepareRowsToMoving() {
    const selection = this.hot.getSelectedRangeActive();
    const selectedRows: number[] = [];

    if (!selection) {
      return selectedRows;
    }

    const { from, to } = selection;
    const start = Math.min(from.row ?? 0, to.row ?? 0);
    const end = Math.max(from.row ?? 0, to.row ?? 0);

    rangeEach(start, end, (i) => {
      selectedRows.push(i);
    });

    return selectedRows;
  }

  /**
   * Update the UI visual position.
   *
   * @private
   */
  refreshPositions() {
    const coords = this.#target.coords;
    const TD = this.#target.TD;

    if (!coords || !TD) {
      return;
    }

    const firstVisible = this.hot.getFirstFullyVisibleRow();
    const lastVisible = this.hot.getLastFullyVisibleRow();
    const countRows = this.hot.countRows();

    if (this.isFixedRowTop(coords.row) && firstVisible > 0) {
      const nearestTop = this.hot.rowIndexMapper.getNearestNotHiddenIndex(firstVisible - 1, -1);

      if (nearestTop !== null) {
        this.hot.scrollViewportTo(nearestTop);
      }
    }
    if (this.isFixedRowBottom(coords.row) && lastVisible < countRows) {
      const nearestBottom = this.hot.rowIndexMapper.getNearestNotHiddenIndex(lastVisible + 1, 1);

      if (nearestBottom !== null) {
        this.hot.scrollViewportTo(nearestBottom, undefined, true);
      }
    }

    const wtTable = this.hot.view._wt.wtTable;
    const rootElement = this.hot.rootElement;
    const rootElementOffset = offset(rootElement);
    const trimmingContainer = getTrimmingContainer(rootElement);
    const tableScroll = wtTable.holder.scrollTop;
    const trimmingContainerScroll = trimmingContainer instanceof HTMLElement
      ? trimmingContainer.scrollTop : 0;

    const pixelsAbove = rootElementOffset.top - trimmingContainerScroll;
    const pixelsRelToTableStart = (this.#target.eventPageY ?? 0) - pixelsAbove + tableScroll;
    const hiderHeight = wtTable.hider.offsetHeight;
    const tbodyOffsetTop = wtTable.TBODY?.offsetTop ?? 0;
    const backlightElemMarginTop = this.#backlight.getOffset().top;
    const backlightElemHeight = this.#backlight.getSize().height;
    const tdMiddle = (TD.offsetHeight / 2);
    const tdHeight = TD.offsetHeight;
    // `getRowsHeight` sums the LOGICAL row heights, which fall 1px short of the rendered band once
    // the first rendered row is behind us — but only when that row draws its own `border-top`, which
    // since DEV-2786 means a grid that renders no head row (when one is rendered it owns that
    // gridline and every body row is the same height). Fold the shortfall in so `tdStartPixel` is
    // the hovered row's real top edge in both shapes; the guideline is then put on the gridline just
    // above it. The question goes through `StylesHandler` rather than `hasColHeaders()` because a
    // plugin can add head rows to a grid that declared none — see the note on the predicate.
    const firstRowBorderCompensation =
      (coords.row > 0 && this.hot.stylesHandler.firstRenderedRowDrawsTopBorder()) ? 1 : 0;
    let tdStartPixel = this.hot.view.THEAD.offsetHeight +
      this.getRowsHeight(0, coords.row - 1) + firstRowBorderCompensation;

    // The pointer and the hider are measured in boxes the browser drew, which past the tallest element it allows
    // is not where a sum of row heights puts the row. A frozen top row stands at the start of both.
    if (!this.isFixedRowTop(coords.row)) {
      tdStartPixel = this.hot.view.getDrawnRowPosition(tdStartPixel);
    }

    const isBelowTable = this.#getFrozenRowTable(coords.row) ?
      this.#isPointerBelowMiddle(TD) : pixelsRelToTableStart >= tdStartPixel + tdMiddle;

    if (this.isFixedRowTop(coords.row)) {
      tdStartPixel += this.hot.view._wt.wtOverlays.topOverlay.getOverlayOffset();
    }

    if (coords.row < 0) {
      // if hover on colHeader
      this.#target.row = firstVisible > 0 ? firstVisible - 1 : firstVisible;
    } else if (isBelowTable) {
      // if hover on lower part of TD - the boundary moves to this row's bottom edge, which is its
      // RENDERED height away (no first-row special case: `tdStartPixel` above is already the real
      // top edge, and `tdHeight` is read from the DOM).
      // A drop on the lower half of a moved row is the gesture of grabbing a row and releasing it in place:
      // it stays where it is, so the drop index is not moved past the hidden rows that follow.
      this.#target.row = this.#rowsToMove.includes(coords.row) ?
        coords.row + 1 : this.getLowerHalfDropIndex(coords.row);
      tdStartPixel += tdHeight;

    } else {
      // elsewhere on table
      this.#target.row = coords.row;
    }

    let backlightTop = pixelsRelToTableStart;
    // The drop boundary is the gridline shared by the two rows, which is the last pixel of the
    // element ABOVE it - so one pixel up from the row's top edge. `Math.max` covers the one boundary
    // with nothing above it: the top edge of a grid with no column headers, where the gridline is
    // row 0's own `border-top` and therefore sits AT the edge.
    let guidelineTop = Math.max(tdStartPixel - 1, 0);

    if (pixelsRelToTableStart + backlightElemHeight + backlightElemMarginTop >= hiderHeight) {
      // prevent display backlight below table
      backlightTop = hiderHeight - backlightElemHeight - backlightElemMarginTop;

    } else if (pixelsRelToTableStart + backlightElemMarginTop < tbodyOffsetTop) {
      // prevent display above below table
      backlightTop = tbodyOffsetTop + Math.abs(backlightElemMarginTop);
    }

    if (tdStartPixel >= hiderHeight - 1) {
      // prevent display guideline below table
      guidelineTop = hiderHeight - 1;
    }

    // The guideline first: placing it measures the overlays, and a style written before that forces another layout.
    this.#placeGuideline(coords.row, TD, isBelowTable, guidelineTop);
    this.#backlight.setPosition(backlightTop);
  }

  /**
   * Gets the overlay table that draws the given row, or `undefined` for a row that scrolls and for a column header.
   *
   * @param {number} row Visual row index.
   * @returns {Table | undefined}
   */
  #getFrozenRowTable(row: number) {
    const { topOverlay, bottomOverlay } = this.hot.view._wt.wtOverlays;

    // a column header has a negative index, which `isFixedRowTop()` takes for a frozen row
    if (row < 0) {
      return undefined;
    }

    if (this.isFixedRowTop(row)) {
      return topOverlay.clone?.wtTable;
    }

    return this.isFixedRowBottom(row) ? bottomOverlay.clone?.wtTable : undefined;
  }

  /**
   * Tells whether the pointer is in the lower half of a cell, by where the cell is drawn. It reads the pointer's
   * position in the window: a scroll made since the event moves the page under the pointer, not the pointer.
   *
   * @param {HTMLElement} TD The cell to check.
   * @returns {boolean}
   */
  #isPointerBelowMiddle(TD: HTMLElement): boolean {
    const { top, height } = TD.getBoundingClientRect();

    return (this.#target.eventClientY ?? 0) >= top + (height / 2);
  }

  /**
   * Places the guideline. An overlay paints over the master table as a whole (the master is a stacking context), so
   * a guideline living in the master is covered there however high its `z-index` is. The line goes into the overlay
   * when the hovered row is drawn in it, and when the overlay covers the line of a scrolling row. It stays in the
   * master everywhere else, where it scrolls with the rows.
   *
   * @param {number} row Visual index of the hovered row.
   * @param {HTMLElement} TD The hovered cell.
   * @param {boolean} isBelow `true` when the line goes under the hovered row, `false` when it goes above it.
   * @param {number} masterTop The guideline position in the master table.
   */
  #placeGuideline(row: number, TD: HTMLElement, isBelow: boolean, masterTop: number) {
    const frozenRowTable = this.#getFrozenRowTable(row);
    const table = frozenRowTable ?? this.#getOverlayTableOverLine(row, TD, isBelow);

    if (!table) {
      this.#attachGuideline(this.hot.view._wt.wtTable.hider);
      this.#guideline.setPosition(masterTop);

      return;
    }

    const tableHeight = table.TABLE.offsetHeight;
    // Zoomed out, the browser draws the 1px line thicker. `offsetHeight` would round that fraction away.
    const lineHeight = parseFloat(
      this.hot.rootWindow.getComputedStyle(this.#guideline._element!).borderTopWidth) || 1;
    let boundary;

    if (frozenRowTable) {
      boundary = TD.offsetTop + (isBelow ? TD.offsetHeight : 0);
    } else {
      // a covered line goes to the edge of the overlay that covers it, the closest place where it can be seen
      boundary = isBelow ? 0 : tableHeight;
    }

    this.#attachGuideline(table.hider);
    // The overlay clips anything outside its table.
    this.#guideline.setPosition(Math.min(Math.max(boundary - 1, 0), tableHeight - lineHeight));
  }

  /**
   * Gets the overlay table that covers the line above or under a scrolling row: the column headers and the frozen top
   * rows can cover a line above it, the frozen bottom rows a line under it. The row can be next to the overlay or
   * partly under it.
   *
   * @param {number} row Visual index of the hovered row.
   * @param {HTMLElement} TD The hovered cell.
   * @param {boolean} isBelow `true` when the line goes under the hovered row, `false` when it goes above it.
   * @returns {Table | undefined}
   */
  #getOverlayTableOverLine(row: number, TD: HTMLElement, isBelow: boolean) {
    const { topOverlay, bottomOverlay } = this.hot.view._wt.wtOverlays;
    const overlay = isBelow ? bottomOverlay : topOverlay;
    const table = overlay.shouldBeRendered() ? overlay.clone?.wtTable : undefined;

    // an overlay whose rows are all hidden is empty and covers nothing
    if (row < 0 || !table || table.TABLE.offsetHeight === 0) {
      return undefined;
    }

    const rowRect = TD.getBoundingClientRect();
    const overlayRect = table.TABLE.getBoundingClientRect();
    const distance = isBelow ? overlayRect.top - rowRect.bottom : rowRect.top - overlayRect.bottom;

    // one pixel of slack: zoomed, the edges of two touching boxes differ by a fraction
    return distance <= 1 ? table : undefined;
  }

  /**
   * Moves the guideline into the given hider, unless it is already there. A guideline that was never appended is
   * left alone: the header press appends it together with the backlight, and appending it here first would make that
   * check skip the backlight.
   *
   * @param {HTMLElement} hider The hider of the table to draw the guideline in.
   */
  #attachGuideline(hider: HTMLElement) {
    if (this.#guideline.isAppended() && this.#guideline._element!.parentElement !== hider) {
      this.#guideline.appendTo(hider);
    }
  }

  /**
   * Binds the events used by the plugin.
   *
   * @private
   */
  registerEvents() {
    const { documentElement } = this.hot.rootDocument;

    this.eventManager.addEventListener(documentElement, 'mouseup', this.#onDocumentMouseUp);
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
   * Change the behavior of selection / dragging.
   *
   * @param {MouseEvent} event `mousedown` event properties.
   * @param {CellCoords} coords Visual cell coordinates where was fired event.
   * @param {HTMLElement} TD Cell represented as HTMLElement.
   * @param {object} controller An object with properties `row`, `column` and `cell`. Each property contains
   *                            a boolean value that allows or disallows changing the selection for that particular area.
   */
  #onBeforeOnCellMouseDown = (
    event: MouseEvent, coords: { row: number; col: number }, TD: HTMLTableCellElement,
    controller: { row: boolean; column: boolean; cell: boolean }
  ) => {
    const { wtTable, wtViewport } = this.hot.view._wt;
    const isHeaderSelection = this.hot.selection.isSelectedByRowHeader();
    const selection = this.hot.getSelectedRangeActive();

    // A press an earlier listener claimed (the FormulaBuilder reference pick, which runs first with
    // order index `-1`) owns the gesture, so it arms no move. Neither does a selection of several
    // ranges (Ctrl/Cmd+click): there is no one place to put separate rows, and moving the active
    // range alone would ignore the others. The press then selects as any other press does.
    if (
      !selection || !isHeaderSelection || this.#isPressed() || event.button !== 0 ||
      isImmediatePropagationStopped(event) || this.hot.selection.isNonContiguous()
    ) {
      this.hot._getDragController().cancelOwner(this);
      this.#cancelDrag();

      return;
    }

    const guidelineIsNotReady = this.#guideline.isBuilt() && !this.#guideline.isAppended();
    const backlightIsNotReady = this.#backlight.isBuilt() && !this.#backlight.isAppended();

    if (guidelineIsNotReady && backlightIsNotReady) {
      this.#guideline.appendTo(wtTable.hider);
      this.#backlight.appendTo(wtTable.hider);
    }

    const { from, to } = selection;
    const start = Math.min(from.row ?? 0, to.row ?? 0);
    const end = Math.max(from.row ?? 0, to.row ?? 0);

    if (coords.col < 0 && (coords.row >= start && coords.row <= end)) {
      controller.row = true;
      this.hot._getDragController().press(event, {
        owner: this,
        threshold: isPastPointerDragTolerance,
        onPressMove: this.#onDragMove,
        onMove: this.#onDragMove,
        onRelease: () => this.#onMouseUp(true),
        onClick: () => this.#onMouseUp(false),
        onCancel: () => this.#cancelDrag(),
      });

      this.#target.eventPageY = event.pageY;
      this.#target.eventClientY = event.clientY;
      this.#target.coords = coords;
      this.#target.TD = TD;
      this.#rowsToMove = this.prepareRowsToMoving();

      const leftPos = wtTable.holder.scrollLeft + wtViewport.getRowHeaderWidth();
      const topOffset = this.getRowsHeight(start, coords.row - 1) + (event.clientY - TD.getBoundingClientRect().top);

      this.#backlight.setPosition(null, leftPos);
      this.#backlight.setSize(wtTable.hider.offsetWidth - leftPos, this.getRowsHeight(start, end));
      this.#backlight.setOffset(-topOffset, null);

      addClass(this.hot.rootElement, CSS_ON_MOVING);

      this.refreshPositions();

    } else {
      removeClass(this.hot.rootElement, CSS_AFTER_SELECTION);
      this.#rowsToMove.length = 0;
    }
  };

  /**
   * Tells whether the drag controller holds a header press of this plugin, before or after its threshold.
   *
   * @returns {boolean}
   */
  #isPressed(): boolean {
    return this.hot._getDragController().isPressed(this);
  }

  /**
   * The drag controller's move callback, before the drag tolerance (`onPressMove`) and after it (`onMove`).
   * The guideline follows the pointer from the press; only a release past the tolerance moves the rows, so a
   * pointer that jitters a pixel or two during a click fires no move hook.
   *
   * @param {MouseEvent} event `mousemove` event properties.
   */
  #onDragMove = (event: Event) => {
    this.#target.eventPageY = (event as MouseEvent).pageY;
    this.#target.eventClientY = (event as MouseEvent).clientY;
    this.refreshPositions();
  };

  /**
   * A `mouseup` on the document element. It runs after the drag controller's release listener, which core
   * adds before the plugins are enabled, so a press this plugin holds has already ended through `onRelease`
   * or `onClick`. It only sets the grab cursor class for a release that no drag of this plugin held (a click
   * that selected row headers).
   */
  #onDocumentMouseUp = () => {
    this.#syncSelectionClass();
  };

  /**
   * Sets the grab cursor class on the selected row headers. It stays off while the selection holds several
   * ranges, which arm no drag.
   */
  #syncSelectionClass() {
    removeClass(this.hot.rootElement, CSS_AFTER_SELECTION);

    if (this.hot.selection.isSelectedByRowHeader() && !this.hot.selection.isNonContiguous()) {
      addClass(this.hot.rootElement, CSS_AFTER_SELECTION);
    }
  }

  /**
   * 'beforeOnCellMouseOver' hook callback. Fired when pointer was over cell.
   *
   * @param {MouseEvent} event `mouseover` event properties.
   * @param {CellCoords} coords Visual cell coordinates where was fired event.
   * @param {HTMLElement} TD Cell represented as HTMLElement.
   * @param {object} controller An object with properties `row`, `column` and `cell`. Each property contains
   *                            a boolean value that allows or disallows changing the selection for that particular area.
   */
  #onBeforeOnCellMouseOver = (
    _event: MouseEvent, coords: { row: number; col: number }, TD: HTMLTableCellElement,
    controller: { row: boolean; column: boolean; cell: boolean }
  ) => {
    const selectedRange = this.hot.getSelectedRangeActive();

    if (!selectedRange || !this.#isPressed()) {
      return;
    }

    if (this.#rowsToMove.indexOf(coords.row) > -1) {
      removeClass(this.hot.rootElement, CSS_SHOW_UI);

    } else {
      addClass(this.hot.rootElement, CSS_SHOW_UI);
    }

    controller.row = true;
    controller.column = true;
    controller.cell = true;
    this.#target.coords = coords;
    this.#target.TD = TD;
  };

  /**
   * Suppresses selection changes during a row move drag when the mouse
   * is outside the data viewport (e.g. over row headers during scroll).
   *
   * @param {object} controller The controller object.
   */
  #onBeforeOnCellMouseOverOutside(controller: Record<string, unknown>) {
    if (!this.#isPressed()) {
      return;
    }

    controller.row = true;
    controller.column = true;
    controller.cell = true;
  }

  /**
   * Ends a header press on release.
   *
   * @param {boolean} wasDragged `true` when the press passed the drag tolerance, `false` for a click.
   */
  #onMouseUp(wasDragged: boolean) {
    const target = this.#target.row;
    const rowsLen = this.#rowsToMove.length;

    this.#endDrag();
    this.#syncSelectionClass();

    // A press that never traveled is a click, not a move, so it fires no move hook.
    if (!wasDragged || rowsLen < 1 || target === undefined) {
      this.#rowsToMove.length = 0;

      return;
    }

    const firstMovedVisualRow = this.#rowsToMove[0];
    const firstMovedPhysicalRow = this.hot.toPhysicalRow(firstMovedVisualRow);
    const movePerformed = this.dragRows(this.#rowsToMove, target);

    this.#rowsToMove.length = 0;

    if (movePerformed === true) {
      this.hot.render();

      const selectionStart = this.hot.toVisualRow(firstMovedPhysicalRow);
      const selectionEnd = selectionStart + rowsLen - 1;

      this.hot.selectRows(selectionStart, selectionEnd);
    }
  }

  /**
   * `afterScrollHorizontally` hook callback. Fired the table was scrolled horizontally.
   */
  #onAfterScrollHorizontally = () => {
    const wtTable = this.hot.view._wt.wtTable;
    const headerWidth = this.hot.view._wt.wtViewport.getRowHeaderWidth();
    const scrollLeft = wtTable.holder.scrollLeft;
    const posLeft = headerWidth + scrollLeft;

    this.#backlight.setPosition(null, posLeft);
    this.#backlight.setSize(wtTable.hider.offsetWidth - posLeft);
  };

  /**
   * Builds the plugin's UI.
   *
   * @private
   */
  buildPluginUI() {
    this.#backlight.build();
    this.#guideline.build();
  }

  /**
   * Hides the drag's UI and puts the guideline back into the master table.
   */
  #endDrag() {
    this.#attachGuideline(this.hot.view._wt.wtTable.hider);

    removeClass(this.hot.rootElement, [CSS_ON_MOVING, CSS_SHOW_UI]);
  }

  /**
   * Ends a row drag without a move: forgets the rows it holds and removes the moving classes. The drag
   * controller calls it for every cancel, a data replace (`loadData()`, a sheet switch) included: the rows
   * a drag holds are indexes of the data it started on, and the release would move the rows of the data
   * that replaced it.
   */
  #cancelDrag() {
    this.#rowsToMove.length = 0;
    this.#endDrag();
  }

  /**
   * Callback for the `beforeLoadData` hook. Ends a keyboard move: it holds visual indexes of the data it
   * started on, as a drag does. The drag controller cancels a pointer drag on the same hook, but the keyboard
   * move is not a drag controller session.
   */
  #onBeforeLoadData = () => {
    this.#mover.cancel();
  };

  /**
   * Callback for the `afterLoadData` hook.
   */
  #onAfterLoadData = () => {
    this.moveBySettingsOrLoad();
  };

  /**
   * Destroys the plugin instance.
   */
  destroy() {
    this.#mover.dispose();
    this.#mover.unregisterShortcuts();
    this.hot._getDragController().cancelOwner(this);
    this.#backlight.destroy();
    this.#guideline.destroy();

    super.destroy();
  }
}
