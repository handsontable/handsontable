import type { HotInstance } from '../../core/types';
import { createRecordTracker, type RecordTracker, type TrackedRecord } from '../../core/recordTracker';
import { INSERTED, REMOVED, hasFlag, type StructureAxis, type StructureState } from './structure';

/**
 * Both axes.
 */
const AXES: readonly StructureAxis[] = ['row', 'column'];

/**
 * The rows and columns a session handed over to the next one with their flag: marked ones a commit could
 * not remove, inserted ones a discard could not remove. No undo step holds such a flag, so a restore
 * UndoRedo makes knows nothing about it and writes the flag maps of another moment over it. This list is
 * what the plugin puts back afterwards.
 *
 * Each row or column is followed by its physical index on the index mapper's insert and removal hooks,
 * which fire for a replay UndoRedo makes too, so a row that an undone commit brings back above a carried
 * one moves it down here as it does in the data.
 */
export class CarriedFlags {
  /**
   * The followers of the two axes. A follower listens to its mapper only while it follows something.
   */
  #trackers: Record<StructureAxis, RecordTracker>;
  /**
   * The flags of each followed row and column.
   */
  #flags: Record<StructureAxis, Map<TrackedRecord, number>> = { row: new Map(), column: new Map() };

  /**
   * @param {Core} hot The grid.
   */
  constructor(hot: HotInstance) {
    this.#trackers = {
      row: createRecordTracker(() => hot.rowIndexMapper),
      column: createRecordTracker(() => hot.columnIndexMapper),
    };
  }

  /**
   * Whether nothing is carried.
   *
   * @returns {boolean}
   */
  get isEmpty(): boolean {
    return this.#flags.row.size === 0 && this.#flags.column.size === 0;
  }

  /**
   * Takes the list from the flags the structure holds now: what a session left when it ended.
   *
   * @param {StructureState|null} structure The structure state, or `null` for none.
   */
  replace(structure: StructureState | null) {
    this.clear();

    if (structure === null || structure.isEmpty) {
      return;
    }

    AXES.forEach((axis) => {
      const physicalIndexes = new Set(
        [...structure.indexesWith(axis, INSERTED), ...structure.indexesWith(axis, REMOVED)]);

      physicalIndexes.forEach((physicalIndex) => {
        this.#flags[axis].set(this.#trackers[axis].track(physicalIndex), structure.flagsOf(axis, physicalIndex));
      });
    });
  }

  /**
   * Lists the carried rows and columns as `[physicalIndex, flags]` per axis, the removed ones left out: what a
   * sheet the sheets bar hides keeps until it is shown again.
   *
   * @returns {object}
   */
  export(): Record<StructureAxis, Array<[number, number]>> {
    const entries: Record<StructureAxis, Array<[number, number]>> = { row: [], column: [] };

    AXES.forEach((axis) => {
      this.#flags[axis].forEach((flags, record) => {
        if (record.physicalRow !== null) {
          entries[axis].push([record.physicalRow, flags]);
        }
      });
    });

    return entries;
  }

  /**
   * Replaces the list with rows and columns `export()` listed, on data of the same layout.
   *
   * @param {object} entries The carried rows and columns as `[physicalIndex, flags]` per axis.
   */
  import(entries: Record<StructureAxis, Array<[number, number]>>) {
    this.clear();

    AXES.forEach((axis) => {
      entries[axis].forEach(([physicalIndex, flags]) => {
        this.#flags[axis].set(this.#trackers[axis].track(physicalIndex), flags);
      });
    });
  }

  /**
   * Forgets every carried row and column.
   */
  clear() {
    AXES.forEach((axis) => {
      this.#flags[axis].forEach((flags, record) => this.#trackers[axis].release(record));
      this.#flags[axis].clear();
    });
  }

  /**
   * Takes a flag off carried rows or columns, and forgets the ones left with no flag: a restore took their mark
   * off, so no later restore UndoRedo makes may put it back.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number[]} physicalIndexes The physical indexes.
   * @param {number} flag `INSERTED` or `REMOVED`.
   */
  removeFlag(axis: StructureAxis, physicalIndexes: number[], flag: number) {
    const indexes = new Set(physicalIndexes);

    this.#flags[axis].forEach((flags, record) => {
      if (record.physicalRow === null || !indexes.has(record.physicalRow) || !hasFlag(flags, flag)) {
        return;
      }

      if (flags === flag) {
        this.#flags[axis].delete(record);
        this.#trackers[axis].release(record);
      } else {
        this.#flags[axis].set(record, flags - flag);
      }
    });
  }

  /**
   * Tells whether the structure holds the carried flags and no other: nothing was inserted or marked since
   * the session that handed them over ended.
   *
   * @param {StructureState} structure The structure state.
   * @returns {boolean}
   */
  covers(structure: StructureState): boolean {
    let carriedCount = 0;

    const isFlagged = AXES.every(axis => Array.from(this.#flags[axis]).every(([record, flags]) => {
      if (record.physicalRow === null) {
        return true;
      }

      carriedCount += 1;

      return structure.flagsOf(axis, record.physicalRow) === flags;
    }));

    return isFlagged && carriedCount === structure.flaggedCount;
  }

  /**
   * Returns the physical indexes that carry a flag now, the removed ones left out.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number} flag `INSERTED` or `REMOVED`.
   * @returns {number[]}
   */
  indexesWith(axis: StructureAxis, flag: number): number[] {
    const physicalIndexes: number[] = [];

    this.#flags[axis].forEach((flags, record) => {
      if (flags === flag && record.physicalRow !== null) {
        physicalIndexes.push(record.physicalRow);
      }
    });

    return physicalIndexes;
  }
}
