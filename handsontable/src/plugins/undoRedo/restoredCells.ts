import type { HotInstance } from '../../core/types';
import type { CellChange, ColumnDataGetterSetterFunction } from '../../settings';
import type {
  CellDelta,
  JournalOp,
  MetaRowsJournalOp,
  RemoveColumnsJournalOp,
  RemoveRowsJournalOp,
} from '../../dataMap/dataJournal';
import { isPlainObject } from '../../helpers/object';
import { isDataAccessorFn } from '../../dataMap/dataSource';
import type { StepRecord } from './entry';
import type { RestoreDirection } from './restore';

/**
 * One cell a restore wrote, addressed in the grid the restore leaves behind.
 */
export interface RestoredCell {
  physicalRow: number;
  prop: string | number | ColumnDataGetterSetterFunction;
  oldValue: unknown;
  newValue: unknown;
  /**
   * Set for a cell the restore put back in the cell value overlay, not in the data source.
   */
  inOverlay?: true;
}

/**
 * Tells whether a recorded cell change is replayed in the cell value overlay, not in the data source: the
 * overlay took the write, and it is either gone (the replay is skipped) or puts its own cells back
 * (`CellValueOverlay#restoreCell()`). An overlay without that method gets the replay as a source write.
 *
 * @param {HotInstance} hot The Handsontable instance.
 * @param {CellDelta} delta The recorded change.
 * @returns {boolean}
 */
export function replaysInOverlay(hot: HotInstance, delta: CellDelta): boolean {
  if (delta.overlay === undefined) {
    return false;
  }

  const overlay = hot._getValueOverlay();

  return overlay === null || overlay.restoreCell !== undefined;
}

/**
 * Tells whether the replay of a recorded cell change is skipped: the cell value overlay took the write, and
 * no overlay is registered anymore, so the layer the change describes is gone.
 *
 * @param {HotInstance} hot The Handsontable instance.
 * @param {CellDelta} delta The recorded change.
 * @returns {boolean}
 */
function isSkippedReplay(hot: HotInstance, delta: CellDelta): boolean {
  return delta.overlay !== undefined && hot._getValueOverlay() === null;
}

/**
 * A block of rows or columns a journal entry inserts.
 */
interface InsertedBlock {
  physicalIndex: number;
  amount: number;
}

/**
 * A half of a data rows move: a `metaRows` entry whose data rows moved with it.
 */
type DataRowsMoveJournalOp = MetaRowsJournalOp & { movesData: true };

/**
 * Tells whether a journal entry is one half of a data rows move (a NestedRows detach). The caller
 * reads `insert` for the direction.
 *
 * @param {JournalOp|undefined} op The journal entry.
 * @returns {boolean}
 */
function isDataRowsMove(op: JournalOp | undefined): op is DataRowsMoveJournalOp {
  return op?.type === 'metaRows' && op.movesData === true;
}

/**
 * Returns the insertion a journal entry makes on an axis, if it makes one.
 *
 * @param {JournalOp} op The journal entry.
 * @param {string} axis `row` or `column`.
 * @returns {object|null}
 */
function insertionOn(op: JournalOp, axis: 'row' | 'column'): InsertedBlock | null {
  if (op.type === 'insertRows') {
    return axis === 'row' ? op : null;
  }

  if (op.type === 'insertColumns') {
    return axis === 'column' ? op : null;
  }

  if (axis === 'row' && isDataRowsMove(op) && op.insert) {
    return { physicalIndex: op.physicalRow, amount: op.amount };
  }

  return null;
}

/**
 * Returns the indexes a journal entry removes on an axis, ascending, if it removes any.
 *
 * @param {JournalOp} op The journal entry.
 * @param {string} axis `row` or `column`.
 * @returns {number[]|null}
 */
function removalOn(op: JournalOp, axis: 'row' | 'column'): number[] | null {
  if (op.type === 'removeRows') {
    return axis === 'row' ? op.physicalIndexes : null;
  }

  if (op.type === 'removeColumns') {
    return axis === 'column' ? op.physicalIndexes : null;
  }

  if (axis === 'row' && isDataRowsMove(op) && !op.insert) {
    return Array.from({ length: op.amount }, (_, offset) => op.physicalRow + offset);
  }

  return null;
}

/**
 * Returns the other half of a data rows move, when the entry at `position` is one half of it and the
 * other half sits right next to it in the journal.
 *
 * @param {JournalOp[]} journal The step journal.
 * @param {number} position The position of the entry.
 * @returns {MetaRowsJournalOp|null} The removal for an insertion, the insertion for a removal.
 */
function pairedDataRowsMove(journal: JournalOp[], position: number): DataRowsMoveJournalOp | null {
  const op = journal[position];

  if (!isDataRowsMove(op)) {
    return null;
  }

  const other = journal[op.insert ? position - 1 : position + 1];

  return isDataRowsMove(other) && other.insert !== op.insert && other.amount === op.amount ? other : null;
}

/**
 * Returns an index a removal left behind as it was before the removal.
 *
 * @param {number} index The index after the removal.
 * @param {number[]} removedIndexes The removed indexes, ascending.
 * @returns {number}
 */
function moveIndexPastRemoved(index: number, removedIndexes: number[]): number {
  let result = index;

  removedIndexes.forEach((removedIndex) => {
    if (removedIndex <= result) {
      result += 1;
    }
  });

  return result;
}

/**
 * Maps an index recorded by a journal entry to the grid as it was before the step: the row and column
 * changes recorded before the entry are reversed, last one first. A row a data rows move brought in
 * maps to the same offset of the block the move took out. The walk then crosses the whole move as one
 * step: it moves `position` onto the paired removal, and the loop's own decrement steps past it, so
 * the removal is not reversed a second time.
 *
 * @param {JournalOp[]} journal The step journal.
 * @param {number} opIndex The position of the entry in the journal.
 * @param {number} index The index, as the entry recorded it.
 * @param {string} axis `row` or `column`.
 * @returns {number|null} The index, or `null` when the row or column did not exist then.
 */
function toIndexBeforeStep(
  journal: JournalOp[], opIndex: number, index: number, axis: 'row' | 'column',
): number | null {
  let result = index;

  for (let position = opIndex - 1; position >= 0; position--) {
    const insertion = insertionOn(journal[position], axis);
    const removed = removalOn(journal[position], axis);

    if (insertion !== null && result >= insertion.physicalIndex) {
      if (result < insertion.physicalIndex + insertion.amount) {
        const source = pairedDataRowsMove(journal, position);

        if (source === null) {
          return null;
        }

        result = source.physicalRow + (result - insertion.physicalIndex);
        position -= 1;

        continue;
      }

      result -= insertion.amount;
    }

    // Ascending, so the index moves past every removed one that sat at or before it.
    if (removed !== null) {
      result = moveIndexPastRemoved(result, removed);
    }
  }

  return result;
}

/**
 * Maps an index recorded by a journal entry to the grid as it was after the step: the row and column
 * changes recorded after the entry are applied, first one first. A row a data rows move takes out maps
 * to the same offset of the block the move puts back. The walk then crosses the whole move as one
 * step: it moves `position` onto the paired insertion, and the loop's own increment steps past it, so
 * the insertion is not applied a second time.
 *
 * @param {JournalOp[]} journal The step journal.
 * @param {number} opIndex The position of the entry in the journal.
 * @param {number} index The index, as the entry recorded it.
 * @param {string} axis `row` or `column`.
 * @returns {number|null} The index, or `null` when the row or column was removed later in the step.
 */
function toIndexAfterStep(
  journal: JournalOp[], opIndex: number, index: number, axis: 'row' | 'column',
): number | null {
  let result = index;

  for (let position = opIndex + 1; position < journal.length; position++) {
    const insertion = insertionOn(journal[position], axis);
    const removed = removalOn(journal[position], axis);

    if (insertion !== null && result >= insertion.physicalIndex) {
      result += insertion.amount;
    }

    if (removed !== null) {
      const current = result;

      if (removed.includes(current)) {
        const target = pairedDataRowsMove(journal, position);

        if (target === null) {
          return null;
        }

        result = target.physicalRow + (current - removed[0]!);
        position += 1;

        continue;
      }

      result -= removed.filter(removedIndex => removedIndex < current).length;
    }
  }

  return result;
}

/**
 * Maps an index to the grid a restore leaves behind. A journal entry addresses rows and columns as
 * they were when it was recorded, and the row and column changes recorded around it move them: an undo
 * leaves the grid as it was before the step, a redo as it was after it.
 *
 * @param {JournalOp[]} journal The step journal.
 * @param {number} opIndex The position of the entry in the journal.
 * @param {number} index The index, as the entry recorded it.
 * @param {string} axis `row` or `column`.
 * @param {RestoreDirection} direction The replay direction.
 * @returns {number|null} The index, or `null` when the row or column does not exist in that grid.
 */
export function toFinalIndex(
  journal: JournalOp[], opIndex: number, index: number, axis: 'row' | 'column', direction: RestoreDirection,
): number | null {
  return direction === 'undo' ?
    toIndexBeforeStep(journal, opIndex, index, axis) : toIndexAfterStep(journal, opIndex, index, axis);
}

/**
 * Maps a prop to the grid a restore leaves behind. A numeric prop is a physical column index (array
 * data), so it moves with the recorded column changes; a named prop and an accessor do not.
 *
 * @param {JournalOp[]} journal The step journal.
 * @param {number} opIndex The position of the entry in the journal.
 * @param {string|number|Function} prop The prop, as the entry recorded it.
 * @param {RestoreDirection} direction The replay direction.
 * @returns {string|number|Function|null}
 */
function toFinalProp(
  journal: JournalOp[], opIndex: number, prop: RestoredCell['prop'], direction: RestoreDirection,
): RestoredCell['prop'] | null {
  return typeof prop === 'number' ? toFinalIndex(journal, opIndex, prop, 'column', direction) : prop;
}

/**
 * Collects the cells an undo of a row removal filled back in.
 *
 * @param {HotInstance} hot The Handsontable instance.
 * @param {JournalOp[]} journal The step journal.
 * @param {number} opIndex The position of the removal in the journal.
 * @param {RemoveRowsJournalOp} op The removal.
 * @param {RestoredCell[]} cells The collected cells.
 */
function collectRestoredRows(
  hot: HotInstance, journal: JournalOp[], opIndex: number, op: RemoveRowsJournalOp, cells: RestoredCell[],
) {
  op.physicalIndexes.forEach((recordedRow, position) => {
    const physicalRow = toFinalIndex(journal, opIndex, recordedRow, 'row', 'undo');
    const row = op.rows[position];

    if (physicalRow === null) {
      return;
    }

    if (Array.isArray(row)) {
      row.forEach((newValue, column) => {
        const prop = toFinalProp(journal, opIndex, column, 'undo');

        if (prop !== null) {
          cells.push({ physicalRow, prop, oldValue: null, newValue });
        }
      });

    } else if (isPlainObject(row)) {
      Object.keys(row).forEach(prop => cells.push({ physicalRow, prop, oldValue: null, newValue: row[prop] }));
    }

    op.accessorValues[position]?.forEach(([physicalColumn, newValue]) => {
      const prop: unknown = hot.colToProp(hot.toVisualColumn(physicalColumn));

      if (isDataAccessorFn(prop)) {
        cells.push({ physicalRow, prop, oldValue: null, newValue });
      }
    });
  });
}

/**
 * Collects the cells an undo of a column removal filled back in.
 *
 * @param {JournalOp[]} journal The step journal.
 * @param {number} opIndex The position of the removal in the journal.
 * @param {RemoveColumnsJournalOp} op The removal.
 * @param {RestoredCell[]} cells The collected cells.
 */
function collectRestoredColumns(
  journal: JournalOp[], opIndex: number, op: RemoveColumnsJournalOp, cells: RestoredCell[],
) {
  op.physicalIndexes.forEach((recordedColumn, position) => {
    const prop = toFinalIndex(journal, opIndex, recordedColumn, 'column', 'undo');

    if (prop === null) {
      return;
    }

    op.values[position].forEach((newValue, recordedRow) => {
      const physicalRow = toFinalIndex(journal, opIndex, recordedRow, 'row', 'undo');

      if (physicalRow !== null) {
        cells.push({ physicalRow, prop, oldValue: null, newValue });
      }
    });
  });
}

/**
 * Returns the cells a restore wrote, in the order it wrote them, addressed in the grid it left
 * behind: the recorded cell changes, and for an undo, the content of the rows and columns a removal
 * took away.
 *
 * @param {HotInstance} hot The Handsontable instance.
 * @param {StepRecord} record The restored step.
 * @param {RestoreDirection} direction The replay direction.
 * @returns {RestoredCell[]}
 */
export function collectRestoredCells(
  hot: HotInstance, record: StepRecord, direction: RestoreDirection,
): RestoredCell[] {
  const { journal } = record;
  const cells: RestoredCell[] = [];

  for (let step = 0; step < journal.length; step++) {
    const opIndex = direction === 'undo' ? journal.length - 1 - step : step;
    const op = journal[opIndex];

    if (op.type === 'cells') {
      const deltas = direction === 'undo' ? op.changes.slice().reverse() : op.changes;

      deltas.forEach((delta) => {
        const physicalRow = toFinalIndex(journal, opIndex, delta.physicalRow, 'row', direction);
        const prop = toFinalProp(journal, opIndex, delta.prop, direction);

        // A change of an overlay that is gone was skipped: nothing was written, so nothing is reported and
        // nothing is validated again.
        if (physicalRow !== null && prop !== null && !isSkippedReplay(hot, delta)) {
          const [oldValue, newValue] = direction === 'undo' ?
            [delta.newValue, delta.oldValue] : [delta.oldValue, delta.newValue];

          cells.push(replaysInOverlay(hot, delta) ?
            { physicalRow, prop, oldValue, newValue, inOverlay: true } : { physicalRow, prop, oldValue, newValue });
        }
      });

    } else if (op.type === 'removeRows' && direction === 'undo') {
      collectRestoredRows(hot, journal, opIndex, op, cells);

    } else if (op.type === 'removeColumns' && direction === 'undo') {
      collectRestoredColumns(journal, opIndex, op, cells);
    }
  }

  return cells;
}

/**
 * Returns the visual row of a physical one, or `null` when the row has none (trimmed).
 *
 * @param {HotInstance} hot The Handsontable instance.
 * @param {number} physicalRow The physical row.
 * @returns {number|null}
 */
function toVisualRow(hot: HotInstance, physicalRow: number): number | null {
  const visualRow: number | null = hot.toVisualRow(physicalRow);

  return typeof visualRow === 'number' && Number.isInteger(visualRow) ? visualRow : null;
}

/**
 * Returns restored cells in the `afterChange` format – `[visualRow, prop, oldValue, newValue]`. A cell
 * with no visual row (trimmed) is left out, as it is for any write that bypasses the visual grid. So is a
 * cell restored in the cell value overlay: `afterChange` reports the data source, which it did not change.
 *
 * @param {HotInstance} hot The Handsontable instance.
 * @param {RestoredCell[]} cells The restored cells.
 * @returns {Array}
 */
export function toCellChanges(hot: HotInstance, cells: RestoredCell[]): CellChange[] {
  const changes: CellChange[] = [];

  cells.forEach(({ physicalRow, prop, oldValue, newValue, inOverlay }) => {
    const visualRow = toVisualRow(hot, physicalRow);

    if (visualRow !== null && inOverlay !== true) {
      changes.push([visualRow, prop, oldValue, newValue]);
    }
  });

  return changes;
}

/**
 * Returns the visual coordinates of the restored cells that are visible, each cell once. The cells restored
 * in the cell value overlay are among them: what they show changed, so their validation must run again.
 *
 * @param {HotInstance} hot The Handsontable instance.
 * @param {RestoredCell[]} cells The restored cells.
 * @returns {Array<Array<number>>}
 */
export function toVisibleCells(hot: HotInstance, cells: RestoredCell[]): Array<[number, number]> {
  const seen = new Set<string>();
  const visibleCells: Array<[number, number]> = [];

  cells.forEach(({ physicalRow, prop }) => {
    const visualRow = toVisualRow(hot, physicalRow);
    // The column cache is keyed by the `columns[].data` value itself, so an accessor function resolves
    // to its column too – and its cells are re-validated like any other.
    const visualColumn = hot.propToCol(prop as string | number);
    const key = `${visualRow}:${visualColumn}`;

    // `propToCol()` hands a number it has no column for back as a visual index. After a `columns`
    // update that no longer shows the prop, that index names another field's column.
    if (
      visualRow !== null && typeof visualColumn === 'number' && Number.isInteger(visualColumn) &&
      hot.colToProp(visualColumn) === prop && !seen.has(key)
    ) {
      seen.add(key);
      visibleCells.push([visualRow, visualColumn]);
    }
  });

  return visibleCells;
}
