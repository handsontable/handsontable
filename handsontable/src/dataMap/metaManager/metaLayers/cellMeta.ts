import {
  extendByMetaType,
  assert,
  normalizeEditorSetting,
  forgetTypeSuppliedKey,
  TYPE_EDITOR_REQUESTED_KEY,
} from '../utils';
import LazyFactoryMap from '../lazyFactoryMap';
import { extend, hasOwnProperty, objectEach } from '../../../helpers/object';
import { isDefined } from '../../../helpers/mixed';
import { isUnsignedNumber } from '../../../helpers/number';
import type ColumnMeta from './columnMeta';
import type { CellProperties } from '../../../settings';
import { markCellMetaChanged } from '../../../core/incrementalRender/renderChangeTracker';
import {
  adoptWrittenClassNames,
  stripRendererClassNames,
} from '../../../helpers/rendererClassNames';

/**
 * Tells whether the cell's own last validation failed. The validation flow writes `valid` straight
 * onto the meta object instead of going through `setMeta`, so this is the only marker such a cell
 * carries - both the viewport eviction and the `updateSettings` cache clear key their keep rules on
 * it, and they must agree.
 *
 * The read is `hasOwnProperty`-guarded: `valid` is an ordinary meta key, so a grid can inherit
 * `valid: false` from the column or global layer (`columns: [{ valid: false }]`, or any unrecognized
 * top-level setting). Reading through the prototype chain would report every materialized cell of
 * such a grid as invalid and let the restore stamp the flag on as an own property, which then
 * outlives the setting that produced it and pins the cell against eviction forever.
 *
 * Only `false` counts, never `true`: a passing result has no rendered state, and preserving every
 * validated-valid cell would defeat the memory bound on a fully validated grid. The trade-off is
 * that such a cell reads back as `undefined` rather than `true`; no core reader distinguishes the
 * two (all branch on `!== false`).
 *
 * @param {object} meta The cell meta object to test.
 * @returns {boolean}
 */
function isFlaggedInvalid(meta: CellProperties): boolean {
  return hasOwnProperty(meta, 'valid') && meta.valid === false;
}

/**
 * Removes the validation message and its title (`invalidReason`, `invalidReasonTitle`) from a cell
 * meta object. They describe a failed validation only, so a write that takes `valid` away from
 * `false` (`setCellMeta(row, col, 'valid', true)`, `removeCellMeta(row, col, 'valid')`) takes them
 * away as well, together with any bookkeeping entry a `setMeta` write of either key left.
 *
 * @param {object} cellMeta The cell meta object.
 */
function forgetInvalidReason(cellMeta: CellProperties) {
  ['invalidReason', 'invalidReasonTitle'].forEach((key) => {
    delete cellMeta[key];
    (cellMeta._userDefinedMetaProps as Set<string> | undefined)?.delete(key);
    (cellMeta._cellOptionMetaProps as Set<string> | undefined)?.delete(key);
    (cellMeta._persistedMetaProps as Set<string> | undefined)?.delete(key);
  });
}

/**
 * A cell whose last validation failed, captured for replay across a cache reset: its physical
 * coordinates and the message (`invalidReason`) and title (`invalidReasonTitle`) the validation flow
 * wrote next to `valid: false`, when it wrote them.
 */
export interface InvalidCellMetaEntry {
  physicalRow: number;
  physicalColumn: number;
  invalidReason?: string;
  invalidReasonTitle?: string;
}

/**
 * One cell meta property captured for replay across a cache reset, located by physical coordinates.
 */
export interface CellMetaSnapshotEntry {
  physicalRow: number;
  physicalColumn: number;
  key: string;
  value: unknown;
}

export interface CellMetaAtRowEntry {
  physicalColumn: number;
  meta: CellProperties;
}

/**
 * The origin bucket a cell meta key is filed in: `user` for an imperative `setCellMeta` write,
 * `cellOption` for a write applied from the declarative `cell` option, and `none` for a
 * plugin-declarative write (or a key that is not stored at all).
 */
export type CellMetaOrigin = 'user' | 'cellOption' | 'none';

/**
 * What one cell meta key holds at a moment: whether it is stored on the cell, its value, and the
 * origin bucket it is filed in. Captured before and after a write, so the write can be reverted
 * exactly – including the bucket, which decides whether an `updateSettings` call replays the value.
 */
export interface CellMetaKeyState {
  hadOwn: boolean;
  value: unknown;
  origin: CellMetaOrigin;
}

/**
 * A `CellMetaKeyState` located by physical coordinates.
 */
export interface CellMetaKeyStateEntry {
  physicalRow: number;
  physicalColumn: number;
  key: string;
  state: CellMetaKeyState;
}

/**
 * The state of a key a cell does not store.
 */
const ABSENT_KEY_STATE: CellMetaKeyState = Object.freeze({ hadOwn: false, value: undefined, origin: 'none' });

/**
 * Returns one of the key sets a cell meta object keeps for its bookkeeping, or `undefined` when the
 * cell has none.
 *
 * @param {object} meta The cell meta object.
 * @param {string} name The name of the set.
 * @returns {Set<string>|undefined}
 */
function getKeySet(
  meta: CellProperties,
  name: '_userDefinedMetaProps' | '_cellOptionMetaProps' | '_persistedMetaProps',
): Set<string> | undefined {
  const keys: unknown = meta[name];

  return keys instanceof Set ? keys : undefined;
}

/**
 * Reads a stored meta value for a snapshot (the replay after a cache reset, the undo journal). A
 * renderer appends its own class names to the stored `className` (`numericRenderer` adds
 * `htRight htNumeric`). Handed back, they would count as the user's own and stay on a cell that
 * stopped being numeric, so a `className` read leaves them out.
 *
 * @param {object} meta The cell meta object.
 * @param {string} key The key.
 * @returns {*} The stored value, without the class names a renderer appended.
 */
function readUserClassNames(meta: CellProperties, key: string): unknown {
  const value: unknown = meta[key];

  return key === 'className' ? stripRendererClassNames(meta, value) : value;
}

/**
 * Tells which origin bucket a stored key is filed in.
 *
 * @param {object} meta The cell meta object.
 * @param {string} key The key.
 * @returns {string}
 */
function getKeyOrigin(meta: CellProperties, key: string): CellMetaOrigin {
  if (getKeySet(meta, '_userDefinedMetaProps')?.has(key)) {
    return 'user';
  }

  if (getKeySet(meta, '_cellOptionMetaProps')?.has(key)) {
    return 'cellOption';
  }

  return 'none';
}

/**
 * @class CellMeta
 *
 * The cell meta object is a root of all settings defined for the specific cell rendered by the
 * Handsontable. Each cell meta inherits settings from higher layers. When a property doesn't
 * exist in that layer, it is looked up through a prototype to the highest layer. Starting
 * from CellMeta -> ColumnMeta and ending to GlobalMeta, which stores default settings. Adding,
 * removing, or changing property in that object has no direct reflection on any other layers.
 *
 * +-------------+
 * │ GlobalMeta  │
 * │ (prototype) │
 * +-------------+\
 *       │         \
 *       │          \
 *      \│/         _\|
 * +-------------+    +-------------+
 * │ TableMeta   │    │ ColumnMeta  │
 * │ (instance)  │    │ (prototype) │
 * +-------------+    +-------------+
 *                         │
 *                         │
 *                        \│/
 *                    +-------------+
 *                    │  CellMeta   │
 *                    │ (instance)  │
 *                    +-------------+
 */
export default class CellMeta {
  /**
   * Reference to the ColumnMeta layer. While creating new cell meta objects, all new objects
   * inherit properties from the ColumnMeta layer.
   *
   * @type {ColumnMeta}
   */
  declare columnMeta: ColumnMeta;
  /**
   * Holder for cell meta objects, organized as a grid of LazyFactoryMap of LazyFactoryMaps.
   * The access to the cell meta object is done through access to the row defined by the physical
   * row index and then by accessing the second LazyFactory Map under the physical column index.
   *
   * @type {LazyFactoryMap<number, LazyFactoryMap<number, object>>}
   */
  metas = new LazyFactoryMap(() => this._createRow());
  /**
   * Counts how many times user-defined meta recording has been suspended without a matching
   * resume. Recording is active only when the count is `0`. A counter (rather than a boolean) keeps
   * nested suspend/resume scopes correct - for example, when a re-entrant `updateSettings` runs from
   * a `setCellMeta` hook while the outer `cell` option loop is still applying declarative writes.
   *
   * @type {number}
   */
  #userDefinedMetaRecordingSuspendCount = 0;
  /**
   * Counts how many `cell`-option recording scopes are open. While the count is above `0`, and user-defined
   * recording is suspended, `setMeta` files its keys as written by the declarative `cell` option, so they
   * can be replayed across a cache reset. A counter (rather than a boolean) keeps nested scopes correct,
   * for the same re-entrancy reason as `#userDefinedMetaRecordingSuspendCount`.
   *
   * This distinguishes the `cell` option from the other declarative writer, `Core#_setCellMetaDeclarative`,
   * which suspends user-defined recording without opening this scope. Plugins using that method (for
   * example ColumnSummary) re-apply their meta from their own configuration after every update and rely on
   * a cache reset dropping it, so their keys must stay out of this bucket.
   *
   * @type {number}
   */
  #cellOptionMetaRecordingCount = 0;

  /**
   * Initializes the cell meta layer with a reference to the ColumnMeta layer used as the prototype source for new cell meta objects.
   */
  constructor(columnMeta: ColumnMeta) {
    this.columnMeta = columnMeta;
  }

  /**
   * Resumes tracking of user-defined cell meta properties by closing one suspension scope opened by
   * `disableUserDefinedMetaRecording`. Recording becomes active again only once every suspension has
   * been closed. Subsequent `setMeta` calls then mark their keys as user-defined, so they are
   * preserved across `updateSettings`.
   */
  enableUserDefinedMetaRecording() {
    if (this.#userDefinedMetaRecordingSuspendCount > 0) {
      this.#userDefinedMetaRecordingSuspendCount -= 1;
    }
  }

  /**
   * Suspends tracking of user-defined cell meta properties. While suspended, `setMeta` calls are
   * treated as declarative writes and de-mark their keys, so they are not preserved across
   * `updateSettings`. Suspensions nest - each call must be matched by an `enableUserDefinedMetaRecording`
   * call before recording resumes.
   */
  disableUserDefinedMetaRecording() {
    this.#userDefinedMetaRecordingSuspendCount += 1;
  }

  /**
   * Tells whether a `setMeta` call made now would be filed as a user-defined write – that is, no
   * `cell`-option scope and no plugin-declarative suspension is open.
   *
   * @returns {boolean}
   */
  isUserDefinedMetaRecording(): boolean {
    return this.#userDefinedMetaRecordingSuspendCount === 0;
  }

  /**
   * Opens a `cell`-option recording scope. Writes made inside it are filed as applied from the declarative
   * `cell` option, so they can be replayed across the cache reset that `updateSettings` performs. The scope
   * also suspends user-defined recording, because a declarative write must never be mistaken for an
   * imperative one. Scopes nest; each call must be matched by an `endCellOptionMetaRecording` call.
   *
   * Known limitation, shared with `disableUserDefinedMetaRecording`: an imperative `setCellMeta` made from a
   * hook that fires while this scope is open is filed as a `cell`-option write, so it is replayed but loses
   * to a restated `cell`. No built-in caller does that. A plugin-declarative write nested here is filed
   * correctly – see the bucket comment in `setMeta`.
   */
  startCellOptionMetaRecording() {
    this.#cellOptionMetaRecordingCount += 1;
    this.disableUserDefinedMetaRecording();
  }

  /**
   * Whether a `cell`-option recording scope is open, so the write being made comes from the declarative
   * `cell` option rather than from a `setCellMeta` call.
   *
   * @returns {boolean}
   */
  isRecordingCellOptionMeta(): boolean {
    return this.#cellOptionMetaRecordingCount > 0;
  }

  /**
   * Closes one `cell`-option recording scope opened by `startCellOptionMetaRecording`, and the user-defined
   * recording suspension that came with it.
   *
   * The two counters move together or not at all. An unbalanced call – one `end` too many, or one on an
   * error path – must not lift a suspension that a plain `disableUserDefinedMetaRecording()` caller owns:
   * that would make the next plugin-declarative write read as imperative and be replayed forever.
   */
  endCellOptionMetaRecording() {
    if (this.#cellOptionMetaRecordingCount === 0) {
      return;
    }

    this.#cellOptionMetaRecordingCount -= 1;
    this.enableUserDefinedMetaRecording();
  }

  /**
   * Updates cell meta object by merging settings with the current state.
   *
   * @param {number} physicalRow The physical row index which points what cell meta object is updated.
   * @param {number} physicalColumn The physical column index which points what cell meta object is updated.
   * @param {object} settings An object to merge with.
   */
  updateMeta(physicalRow: number, physicalColumn: number, settings: Record<string, unknown>) {
    const meta = this.extendMeta(physicalRow, physicalColumn, settings);

    markCellMetaChanged(meta);
  }

  /**
   * Merges settings into the cell meta object and marks the cell as changed for the render only when
   * a merged value differs from what the meta held (compared by identity). This is the path of the
   * per-render dynamic extension (`cells` function, `type` expansion), which re-applies its result on
   * every full render: counting an unchanged result as a change would make a `renderMode: 'onChange'`
   * cell paint on every draw, while a result that did change (a `cells` function reading state
   * outside the grid) has to be painted.
   *
   * @param {number} physicalRow The physical row index which points what cell meta object is updated.
   * @param {number} physicalColumn The physical column index which points what cell meta object is updated.
   * @param {object} settings An object to merge with.
   * @returns {object} The cell meta object.
   */
  extendMeta(physicalRow: number, physicalColumn: number, settings: Record<string, unknown>): CellProperties {
    const meta = this.getMeta(physicalRow, physicalColumn);
    const normalizedSettings = normalizeEditorSetting(settings);
    let changed = false;

    objectEach(normalizedSettings, (value: unknown, key: string) => {
      if ((meta as Record<string, unknown>)[key] !== value) {
        changed = true;
      }
    });

    // An `editor: true` is gone from `normalizedSettings`, yet it can still change the editor: it asks
    // the type expansion for the type's editor under a higher-level `editor: false`. A checkbox paints
    // from it (disabled or not), so that change has to count as well.
    const editorBefore = meta.editor;

    extend(meta, normalizedSettings);
    extendByMetaType(meta, normalizedSettings, meta, settings.editor === true);

    if (meta.editor !== editorBefore) {
      changed = true;
    }

    if (changed) {
      markCellMetaChanged(meta);
    }

    return meta;
  }

  /**
   * Creates one or more rows at specific position.
   *
   * @param {number} physicalRow The physical row index which points from what position the row is added.
   *   Pass `null` to append at the end.
   * @param {number} amount An amount of rows to add.
   */
  createRow(physicalRow: number | null, amount: number) {
    this.metas.insert(physicalRow, amount);
  }

  /**
   * Creates one or more columns at specific position.
   *
   * @param {number} physicalColumn The physical column index which points from what position the column is added.
   *   Pass `null` to append at the end.
   * @param {number} amount An amount of columns to add.
   */
  createColumn(physicalColumn: number | null, amount: number) {
    // Iterate only materialized rows. Evicted/unmaterialized rows hold no cell meta to shift, so
    // re-creating them here (the previous `obtain(i)` over `size()`) would needlessly re-inflate
    // memory and add O(total rows) work after a viewport eviction.
    for (const [, rowMeta] of this.metas) {
      rowMeta.insert(physicalColumn, amount);
    }
  }

  /**
   * Removes one or more rows from the collection.
   *
   * @param {number} physicalRow The physical row index which points from what position the row is removed.
   * @param {number} amount An amount of rows to remove.
   */
  removeRow(physicalRow: number, amount: number) {
    this.metas.remove(physicalRow, amount);
  }

  /**
   * Removes one or more columns from the collection.
   *
   * @param {number} physicalColumn The physical column index which points from what position the column is removed.
   * @param {number} amount An amount of columns to remove.
   */
  removeColumn(physicalColumn: number, amount: number) {
    // Iterate only materialized rows (see `createColumn`); evicted/unmaterialized rows have no cell
    // meta to shift, so skipping them avoids re-creating them after a viewport eviction.
    for (const [, rowMeta] of this.metas) {
      rowMeta.remove(physicalColumn, amount);
    }
  }

  /**
   * Gets settings object for this layer.
   *
   * @param {number} physicalRow The physical row index.
   * @param {number} physicalColumn The physical column index.
   * @param {string} [key] If the key exists its value will be returned, otherwise the whole cell meta object.
   * @returns {object}
   */
  getMeta(physicalRow: number, physicalColumn: number): CellProperties;
  /**
   * Returns the value of the specified property key from the cell meta object at the given physical row and column.
   */
  getMeta(physicalRow: number, physicalColumn: number, key: string): unknown;
  /**
   * Returns the cell meta object or a specific property value from it, depending on whether a key is provided.
   */
  getMeta(physicalRow: number, physicalColumn: number, key?: string): CellProperties | unknown {
    const cellMeta = this.metas.obtain(physicalRow).obtain(physicalColumn);

    if (key === undefined) {
      return cellMeta;
    }

    return cellMeta[key];
  }

  /**
   * Checks whether a cell meta object has already been created for the given coordinates, without
   * creating one. Used to decide whether a cell carries its own (user/declarative) meta that must be
   * reused, as opposed to deriving a fresh object from the column layer.
   *
   * @param {number} physicalRow The physical row index.
   * @param {number} physicalColumn The physical column index.
   * @returns {boolean}
   */
  hasMeta(physicalRow: number, physicalColumn: number): boolean {
    return this.metas.has(physicalRow) && this.metas.obtain(physicalRow).has(physicalColumn);
  }

  /**
   * Returns the stored cell meta object for the given coordinates, or `undefined` when the cell
   * has no materialized meta. Unlike `getMeta`, it never creates row or cell objects, so it is
   * safe for bulk scans; unlike `hasMeta` followed by `getMeta`, it resolves in two map lookups
   * instead of five, which matters on the per-cell read path.
   *
   * @param {number} physicalRow The physical row index.
   * @param {number} physicalColumn The physical column index.
   * @returns {object|undefined}
   */
  getMetaIfExists(physicalRow: number, physicalColumn: number): CellProperties | undefined {
    return this.metas.getIfExists(physicalRow)?.getIfExists(physicalColumn);
  }

  /**
   * Creates a cell meta object inheriting from the column layer without storing it in the map. The
   * returned object is transient (eligible for garbage collection) and carries no per-cell overrides,
   * so it must only be used for reads that do not need persisted per-cell meta.
   *
   * @param {number} physicalColumn The physical column index.
   * @returns {object}
   */
  createTransientMeta(physicalColumn: number): CellProperties {
    return this._createMeta(physicalColumn);
  }

  /**
   * Sets settings object for this layer defined by "key" property.
   *
   * @param {number} physicalRow The physical row index.
   * @param {number} physicalColumn The physical column index.
   * @param {string} key The property name to set.
   * @param {*} value Value to save.
   */
  setMeta(physicalRow: number, physicalColumn: number, key: string, value: unknown) {
    const cellMeta = this.metas.obtain(physicalRow).obtain(physicalColumn);

    markCellMetaChanged(cellMeta);

    // An `editor` of `true` names no editor, so it reads as "the setting was not passed". Dropping
    // the own property lets the cell keep the editor its `type` expands to, or the one inherited
    // from the column and grid layers. Storing the boolean instead would hand a bare `true` to
    // `getEditorInstance()` and, by clearing the key from `_automaticallyAssignedMetaProps`, would
    // also stop `extendByMetaType()` from supplying the type's editor. The bookkeeping entries are
    // cleared too, so an earlier real write does not keep the cell pinned against meta eviction.
    //
    // The request itself is kept, though, as a separate recorded key: it is what lets the cell's `type`
    // supply its editor under a higher-level `editor: false`, and the type is expanded later from
    // `{ type }` alone, after this `true` is gone. Written through `setMeta`, it lands in the same origin
    // bucket as this write, so a cache reset replays it.
    if (key === 'editor' && value === true) {
      delete cellMeta[key];
      (cellMeta._persistedMetaProps as Set<string> | undefined)?.delete(key);
      (cellMeta._userDefinedMetaProps as Set<string> | undefined)?.delete(key);
      (cellMeta._cellOptionMetaProps as Set<string> | undefined)?.delete(key);
      this.setMeta(physicalRow, physicalColumn, TYPE_EDITOR_REQUESTED_KEY, true);

      return;
    }

    // Any other `editor` value replaces an earlier `editor: true`, so its request goes with it.
    if (key === 'editor') {
      this.removeMeta(physicalRow, physicalColumn, TYPE_EDITOR_REQUESTED_KEY);
    }

    (cellMeta._automaticallyAssignedMetaProps as Set<string> | undefined)?.delete(key);
    forgetTypeSuppliedKey(cellMeta, key);
    cellMeta[key] = value;

    // Every class name the new `className` carries is the user's own. Without this the replay after a
    // cache reset would strip it as a class a renderer added.
    if (key === 'className') {
      adoptWrittenClassNames(cellMeta, value);
    }

    if (key === 'valid' && value !== false) {
      forgetInvalidReason(cellMeta);
    }

    // Every `setMeta` write - imperative or declarative (`cell` option) - is non-reconstructable by
    // `getCellMeta`, so record it; the viewport-eviction pass keeps cells whose set is non-empty.
    if (cellMeta._persistedMetaProps === undefined) {
      cellMeta._persistedMetaProps = new Set();
    }

    (cellMeta._persistedMetaProps as Set<string>).add(key);

    // A key belongs to exactly one origin bucket, and the newest write decides which. That is what makes an
    // imperative override of a `cell`-option value survive a cache reset: the key moves to the user-defined
    // bucket and leaves the `cell`-option one, so only the override is replayed.
    //
    // The `cell`-option test is an equality, not `> 0`. Every `cell`-option scope raises both counters, and a
    // plain `disableUserDefinedMetaRecording()` raises only the suspend one, so the counts differ exactly
    // when a plugin-declarative scope is open somewhere. Testing `> 0` would file a `_setCellMetaDeclarative`
    // write nested inside the `cell` loop - reachable, because applying the option fires
    // `beforeSetCellMeta`/`afterSetCellMeta` - as a `cell`-option write, and it would then be replayed on
    // every later update: the stranded stale value the third bucket exists to prevent. The reverse nesting
    // (a `cell` scope opened inside a plugin one) reads as plugin-declarative and is dropped, which is the
    // pre-fix behavior and therefore safe; it is also unreachable, since `_setCellMetaDeclarative` fires no
    // hooks and so runs nothing user-controlled inside its scope.
    const isCellOptionWrite = this.#cellOptionMetaRecordingCount > 0 &&
      this.#userDefinedMetaRecordingSuspendCount === this.#cellOptionMetaRecordingCount;

    if (this.#userDefinedMetaRecordingSuspendCount === 0) {
      if (cellMeta._userDefinedMetaProps === undefined) {
        cellMeta._userDefinedMetaProps = new Set();
      }

      (cellMeta._userDefinedMetaProps as Set<string>).add(key);
      (cellMeta._cellOptionMetaProps as Set<string> | undefined)?.delete(key);

    } else if (isCellOptionWrite) {
      if (cellMeta._cellOptionMetaProps === undefined) {
        cellMeta._cellOptionMetaProps = new Set();
      }

      (cellMeta._cellOptionMetaProps as Set<string>).add(key);
      (cellMeta._userDefinedMetaProps as Set<string> | undefined)?.delete(key);

    } else {
      // Declarative writes from a plugin (`Core#_setCellMetaDeclarative`). They belong to no bucket: the
      // plugin re-applies them from its own configuration after every update and relies on the reset.
      (cellMeta._userDefinedMetaProps as Set<string> | undefined)?.delete(key);
      (cellMeta._cellOptionMetaProps as Set<string> | undefined)?.delete(key);
    }
  }

  /**
   * Removes a property defined by the "key" argument from the cell meta object.
   *
   * @param {number} physicalRow The physical row index.
   * @param {number} physicalColumn The physical column index.
   * @param {string} key The property name to remove.
   */
  removeMeta(physicalRow: number, physicalColumn: number, key: string) {
    // Peek instead of `obtain`: removing a key from a cell with no materialized meta is a no-op,
    // and materializing one object per visited cell here would retain memory the viewport
    // eviction cannot sweep (bulk callers remove keys across whole regions).
    const cellMeta = this.metas.getIfExists(physicalRow)?.getIfExists(physicalColumn);

    if (cellMeta === undefined) {
      return;
    }

    delete cellMeta[key];
    (cellMeta._userDefinedMetaProps as Set<string> | undefined)?.delete(key);
    (cellMeta._cellOptionMetaProps as Set<string> | undefined)?.delete(key);
    (cellMeta._persistedMetaProps as Set<string> | undefined)?.delete(key);
    markCellMetaChanged(cellMeta);

    // Removing `editor` removes an `editor: true` request too (see `setMeta`). The editor the `type`
    // supplied because of it was deleted above, so the next read expands the type as if it was never
    // requested.
    if (key === 'editor') {
      this.removeMeta(physicalRow, physicalColumn, TYPE_EDITOR_REQUESTED_KEY);
    }

    if (key === 'valid') {
      forgetInvalidReason(cellMeta);
    }

    // Removing the request removes the editor the `type` supplied because of it (an undo of the
    // `editor: true` write lands here). That editor was not stored, so the next read expands the type
    // again and keeps a higher-level `editor: false`. An editor the user stored stays.
    if (
      key === TYPE_EDITOR_REQUESTED_KEY &&
      hasOwnProperty(cellMeta, 'editor') &&
      !getKeySet(cellMeta, '_persistedMetaProps')?.has('editor')
    ) {
      delete cellMeta.editor;
    }
  }

  /**
   * Returns what one key of a cell's meta holds. Nothing is created: a cell with no stored meta, or
   * one that does not store the key, reports the key as absent. A key only counts as stored when a
   * `setMeta` call wrote it – a value the `type` expansion or the `cells` function put on the object
   * is re-derived on every read, so it is reported as absent too.
   *
   * @param {number} physicalRow The physical row index.
   * @param {number} physicalColumn The physical column index.
   * @param {string} key The key.
   * @returns {CellMetaKeyState}
   */
  getMetaKeyState(physicalRow: number, physicalColumn: number, key: string): CellMetaKeyState {
    const cellMeta = this.metas.getIfExists(physicalRow)?.getIfExists(physicalColumn);

    if (
      cellMeta === undefined ||
      !getKeySet(cellMeta, '_persistedMetaProps')?.has(key) ||
      !hasOwnProperty(cellMeta, key)
    ) {
      return ABSENT_KEY_STATE;
    }

    return {
      hadOwn: true,
      value: readUserClassNames(cellMeta, key),
      origin: getKeyOrigin(cellMeta, key),
    };
  }

  /**
   * Puts one key of a cell's meta into a state captured by `getMetaKeyState()`: an absent key is
   * removed, a stored one is written back and filed in the origin bucket it came from, so a later
   * `updateSettings` call treats it exactly as it did before (#5661).
   *
   * @param {number} physicalRow The physical row index.
   * @param {number} physicalColumn The physical column index.
   * @param {string} key The key.
   * @param {CellMetaKeyState} state The state to apply.
   */
  applyMetaKeyState(physicalRow: number, physicalColumn: number, key: string, state: CellMetaKeyState) {
    if (!state.hadOwn) {
      this.removeMeta(physicalRow, physicalColumn, key);

      return;
    }

    if (state.origin === 'cellOption') {
      this.startCellOptionMetaRecording();

      try {
        this.setMeta(physicalRow, physicalColumn, key, state.value);
      } finally {
        this.endCellOptionMetaRecording();
      }

    } else if (state.origin === 'none') {
      this.disableUserDefinedMetaRecording();

      try {
        this.setMeta(physicalRow, physicalColumn, key, state.value);
      } finally {
        this.enableUserDefinedMetaRecording();
      }

    } else {
      this.setMeta(physicalRow, physicalColumn, key, state.value);
    }
  }

  /**
   * Appends the state of every user-defined and `cell`-option key stored in one row to `target`.
   * Plugin-declarative keys are left out: their plugin derives them again from its own state.
   *
   * @param {number} physicalRow The physical row index.
   * @param {CellMetaKeyStateEntry[]} target The list to append to.
   */
  captureRowMetaKeyStates(physicalRow: number, target: CellMetaKeyStateEntry[]) {
    const rowMap = this.metas.getIfExists(physicalRow);

    if (rowMap === undefined) {
      return;
    }

    for (const [physicalColumn, meta] of rowMap) {
      this.#collectOwnKeyStates(physicalRow, physicalColumn, meta, target);
    }
  }

  /**
   * Appends the state of every user-defined and `cell`-option key stored in one column to `target`.
   *
   * @param {number} physicalColumn The physical column index.
   * @param {CellMetaKeyStateEntry[]} target The list to append to.
   */
  captureColumnMetaKeyStates(physicalColumn: number, target: CellMetaKeyStateEntry[]) {
    for (const [physicalRow, rowMap] of this.metas) {
      const meta = rowMap.getIfExists(physicalColumn);

      if (meta !== undefined) {
        this.#collectOwnKeyStates(physicalRow, physicalColumn, meta, target);
      }
    }
  }

  /**
   * Returns all cell meta objects that were created during the Handsontable operation. As cell meta
   * objects are created lazy, the length of the returned collection depends on how and when the
   * table has asked for access to that meta objects.
   *
   * @returns {object[]}
   */
  getMetas(): CellProperties[] {
    const metas: CellProperties[] = [];
    const rows = Array.from(this.metas.values());

    for (let row = 0; row < rows.length; row++) {
      // Getting a meta for already added row (new row already exist - it has been added using `createRow` method).
      // However, is not ready until the first `getMeta` call (lazy loading).
      if (isDefined(rows[row])) {
        metas.push(...Array.from(rows[row].values()));
      }
    }

    return metas;
  }

  /**
   * Returns all cell meta objects that were created during the Handsontable operation but for
   * specific row index.
   *
   * @param {number} physicalRow The physical row index.
   * @returns {object[]}
   */
  getMetasAtRow(physicalRow: number) {
    assert(() => isUnsignedNumber(physicalRow), 'Expecting an unsigned number.');

    const rowMeta = this.metas.getIfExists(physicalRow);

    if (rowMeta === undefined) {
      return [];
    }

    return Array.from(rowMeta)
      .sort(([a], [b]) => a - b)
      .map(([, meta]) => meta);
  }

  /**
   * Returns the materialized cell metas for a physical row together with the physical column keys
   * that own them. The coordinate fields on a meta object are render-time values and can be stale
   * after a row or column map changes.
   *
   * @param {number} physicalRow The physical row index.
   * @returns {{physicalColumn: number, meta: object}[]}
   */
  getMetasAtRowWithPhysicalColumns(physicalRow: number): CellMetaAtRowEntry[] {
    assert(() => isUnsignedNumber(physicalRow), 'Expecting an unsigned number.');

    const rowMeta = this.metas.getIfExists(physicalRow);

    if (rowMeta === undefined) {
      return [];
    }

    return Array.from(rowMeta)
      .sort(([a], [b]) => a - b)
      .map(([physicalColumn, meta]) => ({ physicalColumn, meta }));
  }

  /**
   * Returns a flat snapshot of all cell meta properties that were set imperatively through
   * `setMeta` (tracked in each cell's `_userDefinedMetaProps`). The coordinates are read from the
   * map keys (physical indexes), not from the meta object's `row`/`col` properties, which are only
   * populated on `getCellMeta` and become stale after row or column shifts. Used to preserve
   * user-defined meta across a cache clear during `updateSettings`.
   *
   * @returns {{physicalRow: number, physicalColumn: number, key: string, value: *}[]}
   */
  getUserDefinedMetas(): CellMetaSnapshotEntry[] {
    return this.#getMetasByOrigin('_userDefinedMetaProps');
  }

  /**
   * Returns a flat snapshot of all cell meta properties that were applied from the declarative `cell` option
   * (tracked in each cell's `_cellOptionMetaProps`). Used to replay the option across a cache reset during
   * `updateSettings`, so cells keep it on a call that does not restate `cell`.
   *
   * The snapshot is keyed by physical coordinates, so the replay puts every value back on the record it was
   * resolved to, not on whatever record now sits at the option's visual coordinates.
   *
   * @returns {{physicalRow: number, physicalColumn: number, key: string, value: *}[]}
   */
  getCellOptionMetas(): CellMetaSnapshotEntry[] {
    return this.#getMetasByOrigin('_cellOptionMetaProps');
  }

  /**
   * Appends the state of every user-defined and `cell`-option key one cell stores to `target`.
   *
   * @param {number} physicalRow The physical row index.
   * @param {number} physicalColumn The physical column index.
   * @param {object} meta The cell meta object.
   * @param {CellMetaKeyStateEntry[]} target The list to append to.
   */
  #collectOwnKeyStates(
    physicalRow: number, physicalColumn: number, meta: CellProperties, target: CellMetaKeyStateEntry[]
  ) {
    const persistedProps = getKeySet(meta, '_persistedMetaProps');

    persistedProps?.forEach((key) => {
      const origin = getKeyOrigin(meta, key);

      if (origin !== 'none' && hasOwnProperty(meta, key)) {
        const value = readUserClassNames(meta, key);

        target.push({ physicalRow, physicalColumn, key, state: { hadOwn: true, value, origin } });
      }
    });
  }

  /**
   * Collects a flat snapshot of the cell meta properties filed under one origin bucket. The coordinates are
   * read from the map keys (physical indexes), not from the meta object's `row`/`col` properties, which are
   * only populated on `getCellMeta` and become stale after row or column shifts.
   *
   * @param {string} originProp Name of the bookkeeping set to read – `_userDefinedMetaProps` or `_cellOptionMetaProps`.
   * @returns {{physicalRow: number, physicalColumn: number, key: string, value: *}[]}
   */
  #getMetasByOrigin(originProp: '_userDefinedMetaProps' | '_cellOptionMetaProps'): CellMetaSnapshotEntry[] {
    const result: CellMetaSnapshotEntry[] = [];

    for (const [physicalRow, rowMap] of this.metas) {
      for (const [physicalColumn, meta] of rowMap) {
        const props = meta[originProp] as Set<string> | undefined;

        if (props === undefined) {
          continue; // eslint-disable-line no-continue
        }

        props.forEach((key) => {
          if (hasOwnProperty(meta, key)) {
            result.push({ physicalRow, physicalColumn, key, value: readUserClassNames(meta, key) });
          }
        });
      }
    }

    return result;
  }

  /**
   * Returns the physical coordinates of every cell whose last validation failed. Such a cell carries
   * no `_userDefinedMetaProps` entry, so `getUserDefinedMetas()` cannot see it - see
   * `isFlaggedInvalid()` for why, and for the own-property and `false`-only rules this shares with
   * `evictRow()`. Used together with `restoreInvalidMetas()` to keep the invalid-cell highlight
   * across the cache clear that `updateSettings` performs when its payload carries `cell`, `cells`
   * or `columns`. The validation flow writes the message and its title (`invalidReason`,
   * `invalidReasonTitle`) directly as well, so each entry carries them when the cell has them.
   *
   * @returns {InvalidCellMetaEntry[]}
   */
  getInvalidMetas(): InvalidCellMetaEntry[] {
    const result: InvalidCellMetaEntry[] = [];

    for (const [physicalRow, rowMap] of this.metas) {
      for (const [physicalColumn, meta] of rowMap) {
        if (isFlaggedInvalid(meta)) {
          const entry: InvalidCellMetaEntry = { physicalRow, physicalColumn };

          if (hasOwnProperty(meta, 'invalidReason')) {
            entry.invalidReason = meta.invalidReason;
          }

          if (hasOwnProperty(meta, 'invalidReasonTitle')) {
            entry.invalidReasonTitle = meta.invalidReasonTitle;
          }

          result.push(entry);
        }
      }
    }

    return result;
  }

  /**
   * Re-applies the failed validation results captured by `getInvalidMetas()`. The write is a direct
   * property assignment, matching how the validation flow itself records the result. It deliberately
   * does not go through `setMeta`: that would record `valid` as a user-defined property, and every
   * later cache clear would then replay a stale `false` onto a cell that has since been corrected.
   * The message and its title go back the same way, for the same reason.
   *
   * @param {InvalidCellMetaEntry[]} invalidMetas The cells to flag as invalid.
   */
  restoreInvalidMetas(invalidMetas: InvalidCellMetaEntry[]) {
    invalidMetas.forEach(({ physicalRow, physicalColumn, invalidReason, invalidReasonTitle }) => {
      const cellMeta = this.getMeta(physicalRow, physicalColumn);

      cellMeta.valid = false;

      if (invalidReason !== undefined) {
        cellMeta.invalidReason = invalidReason;
      }

      if (invalidReasonTitle !== undefined) {
        cellMeta.invalidReasonTitle = invalidReasonTitle;
      }

      markCellMetaChanged(cellMeta);
    });
  }

  /**
   * Releases render-derived cell meta objects for a single physical row, freeing memory for rows
   * scrolled out of the viewport. A cell is evicted only when it is purely render-derived: it carries
   * no persisted meta props (nothing set through `setMeta`/`setCellMeta`, whether imperatively or via
   * the declarative `cell` option) and is not flagged invalid (`valid === false`, written directly by
   * the validation flow and not rebuilt on render). Such cells are pure cascade/`cells`/`type`
   * derivations and are re-created lazily on the next `getMeta` call. Cells with persisted props or a
   * failed validation result are kept so those values survive scrolling. When the whole row is purely
   * render-derived, its inner map is dropped as well.
   *
   * @param {number} physicalRow The physical row index to evict.
   * @returns {number[]} The physical column indexes whose meta was evicted (empty when nothing was).
   */
  evictRow(physicalRow: number) {
    const rowMap = this.metas.getIfExists(physicalRow);

    if (rowMap === undefined) {
      return [];
    }

    let hasKeptCell = false;
    const evictedColumns: number[] = [];

    for (const [physicalColumn, meta] of rowMap) {
      const persistedProps = getKeySet(meta, '_persistedMetaProps');
      const hasPersistedProps = persistedProps !== undefined && persistedProps.size > 0;
      // A cell flagged invalid is not rebuilt on render, so it must survive eviction or the
      // invalid-cell highlight would disappear after scrolling away. Same rule, same predicate as
      // the `updateSettings` snapshot - see `isFlaggedInvalid()`.
      const isInvalid = isFlaggedInvalid(meta);

      if (hasPersistedProps || isInvalid) {
        hasKeptCell = true;
      } else {
        rowMap.evict(physicalColumn);
        evictedColumns.push(physicalColumn);
      }
    }

    if (!hasKeptCell) {
      this.metas.evict(physicalRow);
    }

    return evictedColumns;
  }

  /**
   * Clears all saved cell meta objects.
   */
  clearCache() {
    this.metas.clear();
  }

  /**
   * Creates and returns new structure for cell meta objects stored in columnar axis.
   *
   * @private
   * @returns {object}
   */
  _createRow() {
    return new LazyFactoryMap((physicalColumn: number) => this._createMeta(physicalColumn));
  }

  /**
   * Creates and returns new cell meta object with properties inherited from the column meta layer.
   *
   * @private
   * @param {number} physicalColumn The physical column index.
   * @returns {object}
   */
  _createMeta(physicalColumn: number) {
    // The constructor is produced by `columnFactory` through runtime prototype inheritance, which
    // TypeScript cannot follow - this single cast is where the meta object type enters the layer.
    // The prototype chain supplies every grid setting; the coordinate properties are stamped by
    // `MetaManager` on each read, completing the `CellProperties` shape.
    const ColumnMeta = this.columnMeta.getMetaConstructor(physicalColumn) as new () => CellProperties;

    return new ColumnMeta();
  }
}
