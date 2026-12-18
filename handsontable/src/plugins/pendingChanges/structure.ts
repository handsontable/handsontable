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
 * The name of the row map that holds the record (the row object of the data source) each row the session
 * describes had when it joined the session. The mapper shifts it with the rows, as it shifts the flags.
 */
const RECORD_MAP_NAME = 'pendingChanges.records';

/**
 * What the record map keeps for a row: the row object it held when it joined the session, and the id the
 * `rowId` option read from it (`null` when the option reads none).
 */
export interface NotedRecord {
  record: unknown;
  id: unknown;
}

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
 * How many physical indexes of an axis carry each flag.
 */
interface FlagCounts {
  flagged: number;
  inserted: number;
  removed: number;
}

/**
 * The structure of a session, held in registered index maps so the index mapper shifts it on every insert and
 * removal and UndoRedo snapshots it: a `physicalIndexToValue` map of flags and a `HidingMap` per axis. The
 * hiding map is the `removed: 'hide'` view of the `REMOVED` flags and stays all `false` in `'strike'`.
 *
 * The counts of flagged indexes are kept incrementally, so "is anything flagged" costs nothing per cell and
 * nothing per insert or removal. They are counted again (one pass over the axis) only after a write this class
 * did not make: a restore UndoRedo makes, or a load. Such a write replaces the map's value array, which is how
 * it is told from the class's own writes (in place) and from a shift the mapper made (announced by its hooks).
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
   * The record of each row that holds a pending cell or carries a flag, by physical row, `null` for the others.
   * A data update that brings the same array back compares them (`hasMovedRecords()`).
   */
  #records: PhysicalIndexToValueMap;
  /**
   * The flagged indexes of each axis, counted.
   */
  #counts: Record<StructureAxis, FlagCounts> = {
    row: { flagged: 0, inserted: 0, removed: 0 },
    column: { flagged: 0, inserted: 0, removed: 0 },
  };
  /**
   * The value array of each flag map the counts describe. A map holding another array was written by someone
   * else since.
   */
  #countedValues: Record<StructureAxis, unknown[] | null> = { row: null, column: null };
  /**
   * Whether the mapper inserted or removed indexes of an axis since its counts were last checked, with the
   * counts already adjusted for it: the map's new value array is then no foreign write.
   */
  #shifted: Record<StructureAxis, boolean> = { row: false, column: false };
  /**
   * The flags an axis held when its map was written by someone else, kept while any was set, so a restart of
   * the index mapper that keeps the data (`restoreReplacedFlags()`) can put them back.
   */
  #replaced: Record<StructureAxis, number[] | null> = { row: null, column: null };
  /**
   * Whether the class is writing the maps itself right now, which `reconcile()` must not take for a foreign
   * write (a map tells its observers during the write).
   */
  #isWriting = false;
  /**
   * Whether `reconcile()` found a foreign write that `takeForeignWrite()` has not reported yet.
   */
  #foundForeignWrite = false;
  /**
   * Raised on every change of the flags or of the indexes they sit on. `read()` caches by it.
   */
  #version = 0;
  /**
   * What `read()` answered last, and the version it was built for.
   */
  #snapshot: { version: number, value: StructureSnapshot } | null = null;
  /**
   * What `indexesWith()` answered, by axis and flag, and the version it was built for: the context menu asks on
   * every open and every selection change.
   */
  #indexesWith = new Map<string, { version: number, value: readonly number[] }>();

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
    this.#records = hot.rowIndexMapper.createAndRegisterIndexMap(RECORD_MAP_NAME, 'physicalIndexToValue', null);
    AXES.forEach(axis => this.#recount(axis));
  }

  /**
   * Whether no row and no column carries a flag. Costs two reference checks.
   *
   * @returns {boolean}
   */
  get isEmpty(): boolean {
    this.reconcile();

    return this.#counts.row.flagged === 0 && this.#counts.column.flagged === 0;
  }

  /**
   * A number that changes whenever a flag is set or taken off, an index is inserted or removed, or the maps
   * are replaced.
   *
   * @returns {number}
   */
  get version(): number {
    this.reconcile();

    return this.#version;
  }

  /**
   * How many rows and columns carry a flag. Costs two reference checks.
   *
   * @returns {number}
   */
  get flaggedCount(): number {
    this.reconcile();

    return this.#counts.row.flagged + this.#counts.column.flagged;
  }

  /**
   * How many rows carry the removal mark, the ones inserted and then marked too. Costs two reference checks.
   *
   * @returns {number}
   */
  get markedRowCount(): number {
    this.reconcile();

    return this.#counts.row.removed;
  }

  /**
   * Notes the record a row has now, for a row that holds a pending cell or carries a flag. A row past the
   * data source's end has none.
   *
   * @param {number} physicalRow The physical row index.
   * @param {*} record The row object the data source holds at that index.
   * @param {*} [id] The id the `rowId` option reads from the record, `null` when it reads none.
   */
  noteRecord(physicalRow: number, record: unknown, id: unknown = null) {
    if (typeof record !== 'object' || record === null) {
      return;
    }

    const noted = this.#records.getValueAtIndex(physicalRow) as NotedRecord | null;

    if (noted?.record !== record || !Object.is(noted.id, id)) {
      this.#records.setValueAtIndex(physicalRow, { record, id });
    }
  }

  /**
   * Forgets every noted record: the session ended.
   */
  clearRecords() {
    this.#records.clear();
  }

  /**
   * Tells whether a noted row holds another record than it did: the data source was changed in place (rows
   * spliced off ahead of it, or the array reordered) behind the grid's back. The same row object is the same
   * record. Another object is the same record only when the row had an id and has that id still: an
   * application that replaces a row object in place (a server response) keeps its record there.
   *
   * @param {Function} readRecord Returns the row object the data source holds at a physical index now.
   * @param {Function} readId Returns the id the `rowId` option reads from that row now, `null` for none.
   * @returns {boolean}
   */
  hasMovedRecords(
    readRecord: (physicalRow: number) => unknown, readId: (physicalRow: number) => unknown,
  ): boolean {
    const records = this.#records.getValues() as Array<NotedRecord | null | undefined>;

    for (let physicalRow = 0; physicalRow < records.length; physicalRow += 1) {
      const noted = records[physicalRow];

      if (noted !== null && noted !== undefined && readRecord(physicalRow) !== noted.record &&
          (noted.id === null || noted.id === undefined || !Object.is(readId(physicalRow), noted.id))) {
        return true;
      }
    }

    return false;
  }

  /**
   * Returns the noted records by physical row, as they are now. Taken before a data update rebuilds the index
   * maps: an update that brings fewer rows trims the map, and the notes of the rows past the new end with it.
   *
   * @returns {Array} The noted record of each physical row, `null` for a row with none.
   */
  takeNotedRecords(): ReadonlyArray<NotedRecord | null | undefined> {
    return (this.#records.getValues() as Array<NotedRecord | null | undefined>).slice();
  }

  /**
   * Tells whether a noted row the data update cut off the end lives on at a lower index: rows were spliced
   * off ahead of it in place, so its record moved up and its index is gone. `hasMovedRecords()` cannot see
   * it, since the map lost the note with the index. A record that is not in the data source anymore was
   * removed with its row, and takes its pending cells and its flag with it.
   *
   * @param {Array} notedBefore The noted records before the update (`takeNotedRecords()`).
   * @param {Array} rows The rows the data source holds now.
   * @param {Function} readId Returns the id the `rowId` option reads from a row now, `null` for none.
   * @returns {boolean}
   */
  hasCutOffMovedRecords(
    notedBefore: ReadonlyArray<NotedRecord | null | undefined>, rows: readonly unknown[],
    readId: (physicalRow: number) => unknown,
  ): boolean {
    let records: Set<unknown> | null = null;
    let ids: Set<unknown> | null = null;

    for (let physicalRow = rows.length; physicalRow < notedBefore.length; physicalRow += 1) {
      const noted = notedBefore[physicalRow];

      if (noted !== null && noted !== undefined) {
        records ??= new Set(rows);

        if (records.has(noted.record)) {
          return true;
        }

        if (noted.id !== null && noted.id !== undefined) {
          ids ??= new Set(rows.map((row, index) => readId(index)));

          if (ids.has(noted.id)) {
            return true;
          }
        }
      }
    }

    return false;
  }

  /**
   * Unregisters the maps.
   */
  destroy() {
    this.#hot.rowIndexMapper.unregisterMap(RECORD_MAP_NAME);
    this.#hot.rowIndexMapper.unregisterMap(STATE_MAP_NAME);
    this.#hot.rowIndexMapper.unregisterMap(HIDING_MAP_NAME);
    this.#hot.columnIndexMapper.unregisterMap(STATE_MAP_NAME);
    this.#hot.columnIndexMapper.unregisterMap(HIDING_MAP_NAME);
    this.#snapshot = null;
  }

  /**
   * Checks whether a flag map was written by someone else since its counts were taken, and counts it again
   * if so. Every read of the counts calls it.
   */
  reconcile() {
    if (this.#isWriting) {
      return;
    }

    AXES.forEach((axis) => {
      if (this.#states[axis].getValues() === this.#countedValues[axis]) {
        return;
      }

      if (this.#shifted[axis]) {
        // The mapper's own insert or removal: `noteInserted()` and `noteRemoved()` kept the counts right.
        this.#countedValues[axis] = this.#states[axis].getValues();
        this.#shifted[axis] = false;

      } else {
        if (this.#counts[axis].flagged > 0 && this.#replaced[axis] === null) {
          this.#replaced[axis] = this.#toFlags(this.#countedValues[axis] ?? []);
        }

        this.#recount(axis);
        this.#foundForeignWrite = true;
      }
    });
  }

  /**
   * Forgets the flags a foreign write replaced: they are those of another moment (a restore UndoRedo made), or
   * of other data (a load).
   */
  dropReplacedFlags() {
    this.#replaced = { row: null, column: null };
  }

  /**
   * Puts back the flags a foreign write replaced, for a restart of the index mapper that kept the data: a
   * settings update that changes `columns` or `dataSchema` resets every index map, while the rows and columns
   * the flags sit on are the same. An axis whose length changed cannot be put back: its flags are physical
   * indexes of an axis that is laid out another way now. The hiding maps are left to `syncHiding()`.
   *
   * @returns {boolean} `false` when the flags of an axis could not be put back.
   */
  restoreReplacedFlags(): boolean {
    const replaced = this.#replaced;
    let isComplete = true;

    this.dropReplacedFlags();
    this.#isWriting = true;

    try {
      this.#hot.batchExecution(() => {
        AXES.forEach((axis) => {
          const flags = replaced[axis];

          if (flags === null) {
            return;
          }

          if (flags.length !== this.#states[axis].getLength()) {
            isComplete = false;

            return;
          }

          this.#states[axis].setValues(flags);
          this.#recount(axis);
        });
      }, true);
    } finally {
      this.#isWriting = false;
    }

    return isComplete;
  }

  /**
   * Tells, once, whether a flag map was written by someone else since the last call: the flags may then be
   * those of another moment, and what was drawn from them is stale.
   *
   * @returns {boolean}
   */
  takeForeignWrite(): boolean {
    this.reconcile();

    const found = this.#foundForeignWrite;

    this.#foundForeignWrite = false;

    return found;
  }

  /**
   * Notes that the mapper is about to insert indexes on an axis: the flagged indexes after them move.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {boolean} isPlainShift `false` inside a restore UndoRedo makes, or a data load: the maps are
   *   written back as well then, so the counts are taken again.
   */
  noteInserted(axis: StructureAxis, isPlainShift: boolean) {
    this.reconcile();
    this.#noteShift(axis, isPlainShift);
  }

  /**
   * Notes that the mapper is about to remove indexes of an axis: their flags leave the counts, and the
   * flagged indexes after them move. Called before the maps lose the indexes.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number[]} physicalIndexes The physical indexes being removed.
   * @param {boolean} isPlainShift `false` inside a restore UndoRedo makes, or a data load: the maps are
   *   written back as well then, so the counts are taken again.
   */
  noteRemoved(axis: StructureAxis, physicalIndexes: number[], isPlainShift: boolean) {
    this.reconcile();

    if (this.#counts[axis].flagged > 0) {
      physicalIndexes.forEach(physicalIndex => this.#count(axis, this.flagsOf(axis, physicalIndex), -1));
    }

    this.#noteShift(axis, isPlainShift);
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

    // The mapper's batch is a switch, not a counter: resuming here would end the batch of the insert or the
    // removal this runs in, and every map write after it would rebuild the caches on its own.
    const opensBatch = !mapper.isBatched;

    this.reconcile();

    // The axis's own mapper, not `batchExecution()`: one cache update for the flags and the hiding map, with
    // no execution hooks and no render of its own (the insert, or the plugin after a mark, paints).
    if (opensBatch) {
      mapper.suspendOperations();
    }

    try {
      physicalIndexes.forEach((physicalIndex) => {
        const flags = this.flagsOf(axis, physicalIndex);

        // In place, so the map keeps its value array and the write is told from a foreign one.
        if (!hasFlag(flags, flag) && this.#states[axis].setValueAtIndex(physicalIndex, flags + flag)) {
          this.#count(axis, flags, -1);
          this.#count(axis, flags + flag, 1);
        }

        if (flag === REMOVED && hide) {
          this.#hiding[axis].setValueAtIndex(physicalIndex, true);
        }
      });
    } finally {
      this.#version += 1;

      if (opensBatch) {
        mapper.resumeOperations();
      }
    }
  }

  /**
   * Takes a flag off physical indexes, and in `'hide'` shows the ones whose mark goes. An index that does not
   * carry the flag, or that the map does not cover, is left alone.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number[]} physicalIndexes The physical indexes.
   * @param {number} flag `INSERTED` or `REMOVED`.
   * @returns {number[]} The indexes that carried the flag.
   */
  removeFlag(axis: StructureAxis, physicalIndexes: number[], flag: number): number[] {
    this.reconcile();

    const flagged = [...new Set(physicalIndexes)]
      .filter(physicalIndex => hasFlag(this.flagsOf(axis, physicalIndex), flag));

    if (flagged.length === 0) {
      return flagged;
    }

    const mapper = axis === 'row' ? this.#hot.rowIndexMapper : this.#hot.columnIndexMapper;
    // The mapper's batch is a switch (see `addFlag()`).
    const opensBatch = !mapper.isBatched;

    if (opensBatch) {
      mapper.suspendOperations();
    }

    try {
      flagged.forEach((physicalIndex) => {
        const flags = this.flagsOf(axis, physicalIndex);

        // In place, so the map keeps its value array and the write is told from a foreign one.
        if (this.#states[axis].setValueAtIndex(physicalIndex, flags - flag)) {
          this.#count(axis, flags, -1);
          this.#count(axis, flags - flag, 1);
        }

        if (flag === REMOVED) {
          this.#hiding[axis].setValueAtIndex(physicalIndex, false);
        }
      });
    } finally {
      this.#version += 1;

      if (opensBatch) {
        mapper.resumeOperations();
      }
    }

    return flagged;
  }

  /**
   * Clears the flags of every row and column, or of every one but those in `keep`, and shows every hidden
   * index whose mark is gone. Writes nothing when no flag is set.
   *
   * @param {boolean} hide Whether `removed: 'hide'` is in force.
   * @param {Function} [keep] Maps the flags of an index to the flags it keeps. With none, every flag goes.
   */
  reset(hide: boolean, keep: (flags: number) => number = () => 0) {
    const isEmpty = this.isEmpty;

    // The session ends: what a foreign write replaced belongs to it.
    this.dropReplacedFlags();

    if (isEmpty) {
      return;
    }

    this.#isWriting = true;

    try {
      this.#hot.batchExecution(() => {
        AXES.forEach((axis) => {
          const flags = this.#flags(axis).map(keep);

          this.#states[axis].setValues(flags);
          this.#hiding[axis].setValues(flags.map(value => hide && hasFlag(value, REMOVED)));
          this.#recount(axis);
        });
      }, true);
    } finally {
      this.#isWriting = false;
    }
  }

  /**
   * Sets the hiding maps from the `REMOVED` flags: after a switch of the `removed` option, and after a
   * restore put other marks back. Writes only an axis whose hiding map differs.
   *
   * @param {boolean} hide Whether `removed: 'hide'` is in force.
   */
  syncHiding(hide: boolean) {
    this.reconcile();

    const stale = AXES.filter((axis) => {
      // Nothing marked and nothing hidden: the usual state, answered without building an array per axis.
      if (this.#hiding[axis].isAllDefault() && (!hide || this.#counts[axis].removed === 0)) {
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
   * Checks whether any index of either axis carries a flag, whatever other flag it carries. Costs nothing.
   *
   * @param {number} flag `INSERTED` or `REMOVED`.
   * @returns {boolean}
   */
  hasAny(flag: number): boolean {
    this.reconcile();

    const key = flag === INSERTED ? 'inserted' : 'removed';

    return this.#counts.row[key] > 0 || this.#counts.column[key] > 0;
  }

  /**
   * Returns the physical indexes that carry a flag, ascending, whatever other flag they carry. Nothing when no
   * index carries it; otherwise one pass over the axis, cached until the flags or the indexes they sit on
   * change, so a repeated read costs nothing. The array is shared: do not change it.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number} flag `INSERTED` or `REMOVED`.
   * @returns {number[]}
   */
  indexesWith(axis: StructureAxis, flag: number): readonly number[] {
    this.reconcile();

    if (this.#counts[axis][flag === INSERTED ? 'inserted' : 'removed'] === 0) {
      return [];
    }

    const key = `${axis}.${flag}`;
    const cached = this.#indexesWith.get(key);

    if (cached !== undefined && cached.version === this.#version) {
      return cached.value;
    }

    const result: number[] = [];

    this.#states[axis].getValues().forEach((flags, physicalIndex) => {
      if (typeof flags === 'number' && hasFlag(flags, flag)) {
        result.push(physicalIndex);
      }
    });
    this.#indexesWith.set(key, { version: this.#version, value: result });

    return result;
  }

  /**
   * Returns the rows and columns of the session as lists. One pass over each axis that has a flag, cached until
   * the flags or the indexes they sit on change. Not for a per-cell path: use `isEmpty` and `flagsOf()` there.
   *
   * @returns {object}
   */
  read(): StructureSnapshot {
    if (this.isEmpty) {
      return EMPTY_STRUCTURE;
    }

    if (this.#snapshot === null || this.#snapshot.version !== this.#version) {
      const rows = this.#scan('row');
      const columns = this.#scan('column');

      this.#snapshot = {
        version: this.#version,
        value: {
          insertedRows: rows.inserted,
          removedRows: rows.removed,
          insertedColumns: columns.inserted,
          removedColumns: columns.removed,
          keptRows: new Set(rows.everyInserted),
          isEmpty: false,
        },
      };
    }

    return this.#snapshot.value;
  }

  /**
   * Observes the flag maps, so the plugin learns of a restore UndoRedo makes.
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
   * Adds the flags of one index to the counts of its axis, or takes them out.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {number} flags The flags of the index.
   * @param {number} delta `1` or `-1`.
   */
  #count(axis: StructureAxis, flags: number, delta: number) {
    if (flags === 0) {
      return;
    }

    const counts = this.#counts[axis];

    counts.flagged += delta;
    counts.inserted += hasFlag(flags, INSERTED) ? delta : 0;
    counts.removed += hasFlag(flags, REMOVED) ? delta : 0;
  }

  /**
   * Counts the flagged indexes of an axis from its map: one pass.
   *
   * @param {string} axis `'row'` or `'column'`.
   */
  #recount(axis: StructureAxis) {
    const values = this.#states[axis].getValues();

    this.#counts[axis] = { flagged: 0, inserted: 0, removed: 0 };
    values.forEach((flags) => {
      if (typeof flags === 'number') {
        this.#count(axis, flags, 1);
      }
    });
    this.#countedValues[axis] = values;
    this.#shifted[axis] = false;
    this.#version += 1;
  }

  /**
   * Notes a shift the mapper is about to make on an axis. A plain shift keeps the counts right (the callers
   * adjusted them), so the map's new value array is no foreign write. A shift made inside a restore UndoRedo
   * makes, or a data load, comes with the maps written back, so the counts are not trusted then: the new
   * value array reads as a foreign write and is counted again.
   *
   * The caller tells the two apart, by the hooks around a restore and a load. Not by whether recording is
   * suppressed: a settings update that gives `minSpareRows` rows back, an `updateData()` with the same array
   * made shorter and the plugin's own discard all shift with recording suppressed, and taken for a restore
   * they ended the session.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @param {boolean} isPlainShift Whether nothing writes the maps back around the shift.
   */
  #noteShift(axis: StructureAxis, isPlainShift: boolean) {
    this.#shifted[axis] = isPlainShift;
    this.#version += 1;
  }

  /**
   * Returns the flags of every physical index of an axis.
   *
   * @param {string} axis `'row'` or `'column'`.
   * @returns {number[]}
   */
  #flags(axis: StructureAxis): number[] {
    return this.#toFlags(this.#states[axis].getValues());
  }

  /**
   * Reads the values of a flag map as numbers.
   *
   * @param {Array} values The values of a flag map.
   * @returns {number[]}
   */
  #toFlags(values: unknown[]): number[] {
    return values.map(value => (typeof value === 'number' ? value : 0));
  }

  /**
   * Sorts the flagged physical indexes of an axis in one pass, ascending: the ones only inserted, the ones only
   * marked, and every inserted one (marked or not).
   *
   * @param {string} axis `'row'` or `'column'`.
   * @returns {object}
   */
  #scan(axis: StructureAxis): { inserted: number[], removed: number[], everyInserted: number[] } {
    const inserted: number[] = [];
    const removed: number[] = [];
    const everyInserted: number[] = [];

    if (this.#counts[axis].flagged === 0) {
      return { inserted, removed, everyInserted };
    }

    this.#states[axis].getValues().forEach((flags, physicalIndex) => {
      if (typeof flags !== 'number' || flags === 0) {
        return;
      }

      if (hasFlag(flags, INSERTED)) {
        everyInserted.push(physicalIndex);
      }

      if (flags === INSERTED) {
        inserted.push(physicalIndex);

      } else if (flags === REMOVED) {
        removed.push(physicalIndex);
      }
    });

    return { inserted, removed, everyInserted };
  }
}
