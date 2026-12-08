import type { HotInstance } from '../../core/types';
import type { HidingMap, PhysicalIndexToValueMap } from '../../translations';

/**
 * The flag of a row or column inserted during the session.
 */
export const INSERTED = 1;

/**
 * The flag of a row or column marked for removal during the session.
 */
export const REMOVED = 2;

/**
 * Checks whether a flags value carries a flag. Arithmetic, not a bitwise operator: the flags are the two lowest
 * bits of a small integer.
 *
 * @param {number} flags The flags of a row or column.
 * @param {number} flag `INSERTED` or `REMOVED`.
 * @returns {boolean}
 */
export function hasFlag(flags: number, flag: number): boolean {
  return Math.floor(flags / flag) % 2 === 1;
}

/**
 * The name the plugin registers its flag maps under, one on each axis's index mapper.
 */
const STATE_MAP_NAME = 'pendingChanges.structure';

/**
 * The name the plugin registers its hiding maps under, one on each axis's index mapper.
 */
const HIDING_MAP_NAME = 'pendingChanges.removed';

/**
 * An axis of the grid.
 */
export type StructureAxis = 'row' | 'column';

/**
 * Both axes, in the order every pass over them takes.
 */
const AXES: readonly StructureAxis[] = ['row', 'column'];

/**
 * What the session did to the structure: physical indexes, ascending. A row or column both inserted and
 * marked is in neither list.
 */
export interface StructureSnapshot {
  insertedRows: number[];
  removedRows: number[];
  insertedColumns: number[];
  removedColumns: number[];
  /**
   * Every inserted row (marked or not), for the sort and the filter.
   */
  keptRows: ReadonlySet<number>;
  /**
   * Whether no flag is set on either axis.
   */
  isEmpty: boolean;
}

/**
 * The structure of a session that inserted and marked nothing.
 */
export const EMPTY_STRUCTURE: Readonly<StructureSnapshot> = Object.freeze({
  insertedRows: [],
  removedRows: [],
  insertedColumns: [],
  removedColumns: [],
  keptRows: new Set<number>(),
  isEmpty: true,
});

/**
 * The structure of a session, held in registered index maps so the index mapper shifts it on every insert and
 * removal and UndoRedo snapshots it: a `physicalIndexToValue` map of flags and a `HidingMap` per axis. The
 * hiding map is the `removed: 'hide'` view of the `REMOVED` flags and stays all `false` in `'strike'`.
 */
export class StructureState {
  /**
   * The grid.
   */
  #hot: HotInstance;
  /**
   * The flag maps: `INSERTED` and `REMOVED` bits by physical index.
   */
  #states: Record<StructureAxis, PhysicalIndexToValueMap>;
  /**
   * The hiding maps: `true` for an index marked while `removed: 'hide'` is in force.
   */
  #hiding: Record<StructureAxis, HidingMap>;
  /**
   * What `read()` answered last, or `null` after a change.
   */
  #snapshot: StructureSnapshot | null = null;

  /**
   * Registers the four maps. Registering a map drops the undo history, so the plugin builds this in
   * `enablePlugin()`, never on the first insert or mark.
   *
   * @param {Core} hot The grid.
   */
  constructor(hot: HotInstance) {
    this.#hot = hot;
    this.#states = {
      row: hot.rowIndexMapper.createAndRegisterIndexMap(STATE_MAP_NAME, 'physicalIndexToValue', 0),
      column: hot.columnIndexMapper.createAndRegisterIndexMap(STATE_MAP_NAME, 'physicalIndexToValue', 0),
    };
    this.#hiding = {
      row: hot.rowIndexMapper.createAndRegisterIndexMap(HIDING_MAP_NAME, 'hiding', false),
      column: hot.columnIndexMapper.createAndRegisterIndexMap(HIDING_MAP_NAME, 'hiding', false),
    };
  }

  /**
   * Unregisters the maps.
   */
  destroy() {
    this.#hot.rowIndexMapper.unregisterMap(STATE_MAP_NAME);
    this.#hot.rowIndexMapper.unregisterMap(HIDING_MAP_NAME);
    this.#hot.columnIndexMapper.unregisterMap(STATE_MAP_NAME);
    this.#hot.columnIndexMapper.unregisterMap(HIDING_MAP_NAME);
    this.#snapshot = null;
  }

  /**
   * Drops the cached snapshot. Called after every map change this class makes and from the mapper hooks; the
   * map observers (`observe()`) cover a restore UndoRedo makes.
   */
  invalidate() {
    this.#snapshot = null;
  }

  /**
   * Returns the flags of a physical index.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number} physicalIndex The physical index.
   * @returns {number} The flags, `0` for an index the map does not cover.
   */
  flagsOf(axis: StructureAxis, physicalIndex: number): number {
    return this.#states[axis].getValueAtIndex<number>(physicalIndex) ?? 0;
  }

  /**
   * Adds a flag to physical indexes, and in `'hide'` hides the ones marked.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number[]} physicalIndexes The physical indexes.
   * @param {number} flag `INSERTED` or `REMOVED`.
   * @param {boolean} hide Whether `removed: 'hide'` is in force.
   */
  addFlag(axis: StructureAxis, physicalIndexes: number[], flag: number, hide: boolean) {
    const mapper = axis === 'row' ? this.#hot.rowIndexMapper : this.#hot.columnIndexMapper;

    // The axis's own mapper, not `batchExecution()`: one cache update for the flags and the hiding map, with
    // no execution hooks and no render of its own (the insert, or the plugin after a mark, paints).
    mapper.suspendOperations();

    try {
      physicalIndexes.forEach((physicalIndex) => {
        const flags = this.flagsOf(axis, physicalIndex);

        if (!hasFlag(flags, flag)) {
          this.#states[axis].setValueAtIndex(physicalIndex, flags + flag);
        }

        if (flag === REMOVED && hide) {
          this.#hiding[axis].setValueAtIndex(physicalIndex, true);
        }
      });
    } finally {
      mapper.resumeOperations();
    }
    this.invalidate();
  }

  /**
   * Clears every flag, or every flag but `REMOVED` (a mark the commit could not carry out), and shows every
   * hidden index whose mark is gone. Writes nothing when no flag is set.
   *
   * @param {boolean} keepRemoved Whether `REMOVED` flags stay.
   * @param {boolean} hide Whether `removed: 'hide'` is in force.
   */
  reset(keepRemoved: boolean, hide: boolean) {
    this.invalidate();

    if (this.read().isEmpty) {
      return;
    }

    this.#hot.batchExecution(() => {
      AXES.forEach((axis) => {
        const marked = this.#flags(axis).map(flags => keepRemoved && hasFlag(flags, REMOVED));

        this.#states[axis].setValues(marked.map(isMarked => (isMarked ? REMOVED : 0)));
        this.#hiding[axis].setValues(marked.map(isMarked => hide && isMarked));
      });
    }, true);
    this.invalidate();
  }

  /**
   * Sets the hiding maps from the `REMOVED` flags: after a switch of the `removed` option, and after a
   * restore put other marks back. Writes only an axis whose hiding map differs.
   *
   * @param {boolean} hide Whether `removed: 'hide'` is in force.
   */
  syncHiding(hide: boolean) {
    const stale = AXES.filter((axis) => {
      // Nothing marked and nothing hidden: the usual state, answered without building an array per axis.
      if (this.#hiding[axis].isAllDefault() && (!hide || this.read().isEmpty)) {
        return false;
      }

      const hidden = this.#hiding[axis].getValues();

      return this.#flags(axis).some((flags, physicalIndex) => {
        return (hide && hasFlag(flags, REMOVED)) !== hidden[physicalIndex];
      });
    });

    if (stale.length === 0) {
      return;
    }

    this.#hot.batchExecution(() => {
      stale.forEach((axis) => {
        this.#hiding[axis].setValues(this.#flags(axis).map(flags => hide && hasFlag(flags, REMOVED)));
      });
    }, true);
  }

  /**
   * Returns the physical indexes that carry a flag, ascending, whatever other flag they carry.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number} flag `INSERTED` or `REMOVED`.
   * @returns {number[]}
   */
  indexesWith(axis: StructureAxis, flag: number): number[] {
    const result: number[] = [];

    this.#states[axis].getValues().forEach((flags, physicalIndex) => {
      if (typeof flags === 'number' && hasFlag(flags, flag)) {
        result.push(physicalIndex);
      }
    });

    return result;
  }

  /**
   * Returns the structure of the session, cached until the next change.
   *
   * @returns {object}
   */
  read(): StructureSnapshot {
    if (this.#snapshot === null) {
      const rows = this.#scan('row');
      const columns = this.#scan('column');

      this.#snapshot = {
        insertedRows: rows.inserted,
        removedRows: rows.removed,
        insertedColumns: columns.inserted,
        removedColumns: columns.removed,
        keptRows: new Set(rows.everyInserted),
        isEmpty: rows.flagged === 0 && columns.flagged === 0,
      };
    }

    return this.#snapshot;
  }

  /**
   * Observes the flag maps, so a restore UndoRedo makes drops the cached snapshot.
   *
   * @param {Function} onChange Called after a change.
   * @returns {Function} The function that stops observing.
   */
  observe(onChange: () => void): () => void {
    const disposers = [
      this.#hot.rowIndexMapper.observeMapChange(this.#states.row, onChange),
      this.#hot.columnIndexMapper.observeMapChange(this.#states.column, onChange),
    ];

    return () => disposers.forEach(dispose => dispose());
  }

  /**
   * Returns the flags of every physical index of an axis.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @returns {number[]}
   */
  #flags(axis: StructureAxis): number[] {
    return this.#states[axis].getValues().map(value => (typeof value === 'number' ? value : 0));
  }

  /**
   * Sorts the flagged physical indexes of an axis in one pass, ascending: the ones only inserted, the ones only
   * marked, every inserted one (marked or not), and how many carry any flag.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @returns {object}
   */
  #scan(axis: StructureAxis): { inserted: number[], removed: number[], everyInserted: number[], flagged: number } {
    const inserted: number[] = [];
    const removed: number[] = [];
    const everyInserted: number[] = [];
    let flagged = 0;

    this.#states[axis].getValues().forEach((flags, physicalIndex) => {
      if (typeof flags !== 'number' || flags === 0) {
        return;
      }

      flagged += 1;

      if (hasFlag(flags, INSERTED)) {
        everyInserted.push(physicalIndex);
      }

      if (flags === INSERTED) {
        inserted.push(physicalIndex);

      } else if (flags === REMOVED) {
        removed.push(physicalIndex);
      }
    });

    return { inserted, removed, everyInserted, flagged };
  }
}
