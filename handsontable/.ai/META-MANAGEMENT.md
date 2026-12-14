# Metadata-management subsystem

Deep reference for `handsontable/src/dataMap/metaManager/`. This subsystem resolves the configuration of every grid element through a cascade of meta layers. It answers one question: "what are the effective settings for this cell, column, table, or the grid as a whole?" Read this when you add a configuration option, work with `getCellMeta`/`setCellMeta`, write a plugin that reads or writes meta, or debug a bug where a setting does not apply at the level you expect.

For the lean landmines, see `handsontable/src/dataMap/metaManager/AGENTS.md`. For the broader system context, see `handsontable/.ai/ARCHITECTURE.md` ("Metadata Layer (MetaManager)").

## The four meta layers

Handsontable stores configuration in four layers. Each layer is a class in `metaLayers/`.

| Layer | Class | File | Holds |
|---|---|---|---|
| Global | `GlobalMeta` | `metaLayers/globalMeta.ts` | All built-in defaults from `metaSchema`, plus runtime instance settings. |
| Table | `TableMeta` | `metaLayers/tableMeta.ts` | Instance-level settings snapshot. Returned by `getSettings()`. |
| Column | `ColumnMeta` | `metaLayers/columnMeta.ts` | Per-physical-column settings. |
| Cell | `CellMeta` | `metaLayers/cellMeta.ts` | Per-physical-cell settings. |

`MetaManager` (`index.ts`) owns one instance of each layer and exposes the public API over them.

## How the cascade works — the prototype chain

The cascade is a JavaScript prototype chain, not a runtime merge. The mechanism, verified from the code:

1. `GlobalMeta` builds an internal empty class through `metaCtor = createTableMetaEmptyClass()`. It then sets `this.meta = this.metaCtor.prototype` and copies every default into it with `extend(this.meta, metaSchemaFactory())`. So the global defaults live on the **prototype** of an internal constructor.
2. `TableMeta` constructs `new MetaCtor()`, where `MetaCtor` comes from `globalMeta.getMetaConstructor()`. So `TableMeta.meta` is a direct instance whose prototype is the global meta object.
3. `ColumnMeta` builds its constructor through `columnFactory(globalMeta.getMetaConstructor(), ['data', 'width'])`. `columnFactory` calls `inherit(ColumnMeta, GlobalMeta's constructor)`, so each column meta object's prototype chains to the global meta object. Each physical column gets its own column meta object, created on demand by a `LazyFactoryMap`.
4. `CellMeta` constructs each cell meta object as `new ColumnMeta()`, where `ColumnMeta` is the constructor of the relevant column meta object (`this.columnMeta.getMetaConstructor(physicalColumn)`). So a cell meta object's prototype is its column meta object, whose prototype is the global meta object.

The resulting chain for a cell read:

```
CellMeta instance ──proto──► ColumnMeta object ──proto──► GlobalMeta object (schema defaults + instance settings)
```

A property read on a cell meta object walks this chain. The first layer that has the property wins. So a cell-level value overrides a column-level value, which overrides the global value.

```
+-------------+
│ GlobalMeta  │  prototype root: metaSchema defaults + instance settings
│ (prototype) │
+-------------+
   │      \
   │       \  (each branch inherits the global prototype)
   ▼        ▼
+-----------+   +-------------+
│ TableMeta │   │ ColumnMeta  │  one object per physical column (LazyFactoryMap)
│ (instance)│   │ (prototype) │
+-----------+   +-------------+
   sibling           │
   snapshot          ▼
                +-------------+
                │  CellMeta   │  one object per physical cell (grid of LazyFactoryMaps)
                │ (instance)  │
                +-------------+
```

(This diagram reproduces the ASCII diagram embedded in the `metaLayers/` source files.)

### Where TableMeta sits — and why instance settings still reach cells

`TableMeta` is a **sibling** of the column branch, not a link in the cell prototype chain. A cell read never consults `TableMeta`. This raises a fair question: how do settings passed to the Handsontable constructor reach a cell?

The answer is that instance-level settings are written onto `GlobalMeta`, which is the prototype root of the cell chain.

- At construction, `MetaManager`'s constructor runs `this.globalMeta.updateMeta(customSettings)` (`index.ts`). The constructor settings merge into the global meta object.
- At runtime, `core.ts` `updateSettings` writes each changed option directly onto the global meta object (`globalMeta[i] = settings[i]`). It does not call `updateTableMeta`. Hook functions are the exception — those are written onto `tableMeta`.

So instance settings cascade to cells **through GlobalMeta**, not through TableMeta. `getTableMeta()` / `getSettings()` returns the `TableMeta` snapshot for read access; it is not a cascade link.

The loose phrase "cell overrides column overrides table overrides global" (used in some summaries) is imprecise. The precise cell cascade is **cell → column → global**. Table is a parallel snapshot.

## `metaSchema.ts` — the single declaration point

`metaSchema.ts` exports a factory (`export default (): Record<string, unknown> => ({ ... })`) that returns an object with every built-in option set to its default value, each documented with a Typedoc block. `GlobalMeta` copies this object into the prototype root.

Rules for this file:

- **Add a new built-in option here.** Give it a default value and a Typedoc comment (the public Options API reference is generated from these comments). An option that is not in the schema has no default and does not appear in the prototype chain.
- **Never change an existing default.** Changing a default is a forbidden breaking change (see `handsontable/AGENTS.md`, "Breaking changes policy").
- The schema is also the declaration of the `Options` Typedoc class.

## `MetaManager` public API

All `MetaManager` methods take **physical** coordinates. The class JSDoc states it directly: "All coordinates used to fetch, updating, removing, or creating rows or columns have to be passed as physical values." The visual-to-physical conversion happens one level up, in `core.ts` (see "Indexing landmine" below). Do not confuse `MetaManager.getCellMeta` with `Core`'s `hot.getCellMeta`.

Verified method names and signatures (`index.ts`):

| Method | Signature | Returns |
|---|---|---|
| `getGlobalMeta()` | — | The global meta object (defaults plus instance settings). |
| `updateGlobalMeta(settings)` | `(Record<string, unknown>)` | void. Merges `settings` into the global layer. |
| `getTableMeta()` | — | The `TableMeta` instance (the `getSettings()` object). |
| `updateTableMeta(settings)` | `(Record<string, unknown>)` | void. Merges into the table layer only. |
| `getColumnMeta(physicalColumn)` | `(number)` | The column meta object for that physical column. |
| `updateColumnMeta(physicalColumn, settings)` | `(number, Record<string, unknown>)` | void. |
| `getCellMeta(physicalRow, physicalColumn, options)` | `(number, number, { visualRow, visualColumn, skipMetaExtension? })` | The cell meta object, with `row`, `col`, `visualRow`, and `visualCol` stamped on it. Fires the `afterGetCellMeta` local hook unless `skipMetaExtension` is `true`. **Permanently materializes the cell** — viewport/render use only; bulk scans use one of the two no-retention reads below. |
| `getCellMetaUncached(physicalRow, physicalColumn, options)` | `(number, number, { visualRow, visualColumn })` | The stored meta object when the cell has one, otherwise a transient object inheriting from the column layer — nothing is stored and NO dynamic extension runs. The cheapest bulk read; used by `dataMap.get`. |
| `createTransientColumnMeta(physicalColumn)` | `(number)` | A transient cell meta object inheriting from the column layer, with no coordinate stamps and nothing stored. For a bulk read that has already established, with `getCellMetaIfExists`, that the cell stores no meta — it skips the stored-meta lookup `getCellMetaUncached` would repeat. Used by the `Filters` column read (`Filters#_readColumn`), which stamps the object itself. |
| `getCellMetaTransient(physicalRow, physicalColumn, options)` | `(number, number, { visualRow, visualColumn })` | Like `getCellMetaUncached`, but the full dynamic extension DOES run (hooks + `cells`, applied via the `extendTransientCellMeta` local hook directly on the transient object), so hook-driven properties (`readOnly`, `hidden`, `spanned`) resolve. Cells with stored meta fall back to the memoized `getCellMeta` path. Exposed publicly as `Core.getCellMetaTransient(visualRow, visualColumn)` (since 18.1.0) — internal consumers (`autoColumnSize`/`autoRowSize` samplers, the copy path, `exportFile`, bulk validation) go through the Core wrapper, which does the visual-to-physical conversion. Hook mutations on transients do not persist. |
| `getCellMetaKeyValue(physicalRow, physicalColumn, key)` | `(number, number, string)` | The value of one key from the cell meta object. Throws if `key` is not a string. |
| `setCellMeta(physicalRow, physicalColumn, key, value)` | `(number, number, string, unknown)` | void. Writes `key` onto the cell meta object and removes `key` from its `_automaticallyAssignedMetaProps` set. |
| `updateCellMeta(physicalRow, physicalColumn, settings)` | `(number, number, Record<string, unknown>)` | void. Merges `settings` into the cell meta object. |
| `removeCellMeta(physicalRow, physicalColumn, key)` | `(number, number, string)` | void. `delete`s the key from the cell meta object. |
| `getCellsMeta()` | — | Array of every cell meta object created so far (lazy — see storage). |
| `getCellsMetaAtRow(physicalRow)` | `(number)` | Array of cell meta objects for one physical row. |
| `createRow(physicalRow, amount = 1)` | `(number, number)` | void. Inserts row slots into the cell-meta storage. |
| `removeRow(physicalRow, amount = 1)` | `(number, number)` | void. |
| `createColumn(physicalColumn, amount = 1)` | `(number, number)` | void. Inserts into both cell-meta and column-meta storage. |
| `removeColumn(physicalColumn, amount = 1)` | `(number, number)` | void. Removes from both cell-meta and column-meta storage. |
| `clearCellsCache()` | — | void. Drops all cell meta objects. Keeps column, table, and global meta. |
| `clearCache()` | — | void. Drops all cell and column meta objects. |
| `getUserDefinedCellMetas()` | — | Flat snapshot of every property set imperatively through `setCellMeta`, by physical coordinates. |
| `getCellOptionCellMetas()` | — | Flat snapshot of every property applied from the declarative `cell` option, by physical coordinates. |
| `getCellMetaIfExists(physicalRow, physicalColumn)` | `(number, number)` | The stored cell meta object, or `undefined` when the cell has none. Creates nothing — a peek for paths that must not materialize meta (the validation flow uses it to find a cell's current meta object after a cache clear detached the one it was given). |
| `getStructureVersion()` | — | A counter that changes whenever a captured cell coordinate pair stops meaning what it meant: a row/column insert or remove (`LazyFactoryMap` re-keys stored metas, but the `row`/`col` stamped on them are not rewritten) **and** `clearCellsCache()` (`loadData` replaces the data behind those coordinates). `clearCache()` deliberately does not bump it — that is the `updateSettings` path, where rows and data stay put. The async validation flow captures it at the start and drops a result whose coordinates can no longer be trusted. |
| `getInvalidCellMetas()` | — | Physical coordinates of every cell whose own last validation failed, as `{ physicalRow, physicalColumn }`. The validation flow writes `valid` directly, so `getUserDefinedCellMetas()` cannot see it. Own-property read, `valid === false` only — the same predicate `evictRow()` uses. |
| `restoreInvalidCellMetas(invalidCellMetas)` | `({ physicalRow, physicalColumn }[])` | void. Re-applies the failures captured by `getInvalidCellMetas()`, by direct property write — never through `setCellMeta`, which would record `valid` as user-defined and replay a stale `false` onto a corrected cell (GitHub issue #7553). |
| `startCellOptionMetaRecording()` / `endCellOptionMetaRecording()` | — | void. Opens/closes a scope in which `setCellMeta` writes are filed as applied from the `cell` option. Nests. |
| `enableUserDefinedMetaRecording()` / `disableUserDefinedMetaRecording()` | — | void. Resumes/suspends filing `setCellMeta` writes as imperative. Nests. |

### What survives an `updateSettings` cache clear

`updateSettings` calls `clearCache()` whenever `columns`, `cells`, or `cell` is passed, then replays part of what it dropped. Which part depends on the recording scope that was open when the value was written — every `setMeta` write belongs to exactly one origin, and the newest write for a key decides which:

| Origin | Scope open at write time | Bookkeeping set | Survives the clear |
|---|---|---|---|
| Imperative `setCellMeta` | none | `_userDefinedMetaProps` | yes — replayed |
| Declarative `cell` option | `startCellOptionMetaRecording()` | `_cellOptionMetaProps` | yes — replayed, unless the call restates `cell` |
| Plugin-declarative (`Core#_setCellMetaDeclarative`) | `disableUserDefinedMetaRecording()` | none | no — dropped, and the plugin re-applies it |
| Failed validation (`valid === false`) | not a `setMeta` write at all | none | yes — its own snapshot pair |

The first two replays run before the `columns` and `cell` re-application, and use the physical coordinates read from the storage keys — so a value returns to the record it was resolved to, not to whatever record now sits at the same visual position. Restating `cell` replaces every previously declared entry (`cell: []` removes them all), which is why its bucket is skipped on those calls.

The last row is the odd one out and the reason a fourth mechanism exists. The validation flow writes `valid` **straight onto the meta object**, never through `setMeta`, so it lands in no bookkeeping set and neither snapshot above can see it — it needs `getInvalidCellMetas()` / `restoreInvalidCellMetas()` (GitHub issue #7553). That restore runs last and is itself a direct write, so it neither files `valid` under an origin nor competes with the two replays. Any future state written directly onto a cell meta object needs the same treatment, plus its own keep condition in `evictRow()`.

`MetaManager` mixes in `localHooks` (`mixin(MetaManager, localHooks)`), so it exposes `addLocalHook`, `removeLocalHook`, `runLocalHooks`, and `clearLocalHooks`. The dynamic-meta modifier uses these.

## Dynamic meta — the `cells` and `columns` config functions and mods

Built-in defaults and explicit per-cell writes are static. On top of them sit two dynamic mechanisms, both applied by modifiers in `mods/`. `core.ts` registers two mods on construction (`new MetaManager(instance, settings, [DynamicCellMetaMod, ExtendMetaPropertiesMod])`).

### Mods

A mod is a class constructed with the `MetaManager` instance. `MetaManager`'s constructor runs `metaMods.forEach(ModifierClass => new ModifierClass(this))`. A mod extends behavior by registering local hooks or by defining property watchers on the meta layers.

| Mod | File | Role |
|---|---|---|
| `DynamicCellMetaMod` | `mods/dynamicCellMeta.ts` | Extends each cell meta object with the result of the `cells` function and the `beforeGetCellMeta`/`afterGetCellMeta` hooks. |
| `ExtendMetaPropertiesMod` | `mods/extendMetaProperties.ts` | Installs property watchers on global meta for aliased and init-only options (for example `fixedColumnsLeft` → `fixedColumnsStart`). |

### The `cells` function

`cells` is a grid-level function `cells(physicalRow, physicalColumn, prop)` that returns an overrides object for one cell. `DynamicCellMetaMod.extendCellMeta` calls it and, if it returns settings, runs `updateCellMeta(physicalRow, physicalColumn, cellSettings)`. It also runs the `beforeGetCellMeta` and `afterGetCellMeta` hooks and resolves the column property (`prop`) for the cell. So `cells` layers on top of the static cascade — its result is merged into the cell meta object.

### The `columns` config

`columns` is a grid-level array or function of per-column settings. It is applied through `updateColumnMeta` (called from `core.ts`), so it lands on the column layer of the cascade. It sits between global and cell.

### Performance — memoization, not per-call recompute

`DynamicCellMetaMod` does not run the `cells` function and the meta hooks on every `getCellMeta` call. It memoizes through `metaSyncMemo`, a `Map` of physical row to a `Set` of physical columns. `extendCellMeta` returns early when the cell is already in the memo. The memo is cleared on the `beforeRender` hook when `forceFullRender` is truthy. So the dynamic extension runs **once per cell per full (slow) render cycle**, not once per call.

Implication: keep the `cells` function and the `columns` function cheap. They run for many cells during a full render, and heavy work there scales with the visible grid.

## Indexing landmine — cell meta is keyed by physical index

Cell metadata is tied to the **physical** index. The class JSDoc on `MetaManager` says "All coordinates … have to be passed as physical values." `CellMeta` stores objects in a grid of `LazyFactoryMap`s keyed by physical row, then physical column. So a cell's meta follows that physical row and column through moves and sorts — it is bound to the data, not to the screen position.

The public `Core` method `hot.getCellMeta(visualRow, visualColumn)` takes **visual** coordinates. `core.ts` converts them to physical (`toPhysicalRow` / `toPhysicalColumn`) before calling `MetaManager.getCellMeta(physicalRow, physicalColumn, { visualRow, visualColumn })`. The visual indexes are passed only so the dynamic mod can resolve `prop` and run the hooks; they are not used to key storage.

Consequences:

- Never store or look up cell meta by visual index. Convert to physical first, or call the `Core` API and let it convert.
- Two `getCellMeta` methods exist with different coordinate spaces. `MetaManager.getCellMeta` = physical plus an options bag. `Core.getCellMeta` = visual. This doc describes the `MetaManager` one.

## Storage internals — `LazyFactoryMap`

`lazyFactoryMap.ts` defines `LazyFactoryMap`, the storage used by `ColumnMeta` and `CellMeta`. Meta objects are created lazily: the map only builds an object when `obtain(key)` is first called for that key. Keys are zero-based physical indexes.

- `ColumnMeta` holds one `LazyFactoryMap` of column meta objects, keyed by physical column.
- `CellMeta` holds a `LazyFactoryMap` of rows, where each row is itself a `LazyFactoryMap` of cell meta objects keyed by physical column. So storage is a grid of maps.

The map stores materialized values in a single native `Map<number, V>` keyed by the CURRENT volatile key, plus a private logical-length counter that backs the nullish-key `insert`/`remove` ("append"/"remove at end") semantics. A native Map is always a hash table, so far-apart keys (for example, physical row 999990 on a million-row grid) cannot degrade lookups or leave memory residue — do not swap the storage for an array keyed by index, which V8 turns into slow dictionary mode once it goes sparse. The key under which an item was created is volatile — `insert` and `remove` shift it, but lazily: each call only buffers a key-shift operation (contiguous runs — such as `DataMap.removeRow`'s descending per-row calls — merge into one buffered entry, and calls that start at/above every stored key skip buffering entirely). Single-key reads (`obtain`/`has`/`getIfExists`/`evict`) resolve through the buffer by mapping the requested key back to its stored key in O(buffered shifts); only full-view reads (`size`/`values`/`entries`) apply the buffer, in one O(materialized) pass that rebuilds the Map in its original iteration order. So a loop of single-row alters costs one re-key pass per batch, not one per call — do not "fix" the buffering by flushing eagerly. `evict()` is a true `Map.delete` — memory is freed, and `size()` returns the exact materialized count. Iteration (`values()`/`entries()`) yields native lazy iterators in initialization order; deleting the currently visited key mid-iteration (as `evictRow` does) is spec-safe.

### Lifecycle on row and column insert/remove

| Operation | Cell-meta storage | Column-meta storage |
|---|---|---|
| `createRow(physicalRow, amount)` | `cellMeta.createRow` → `metas.insert(physicalRow, amount)` inserts empty row slots. | unchanged |
| `removeRow(physicalRow, amount)` | `cellMeta.removeRow` → `metas.remove(physicalRow, amount)` (removed values are dropped; higher keys shift down). | unchanged |
| `createColumn(physicalColumn, amount)` | `cellMeta.createColumn` inserts a column slot into every existing row map. | `columnMeta.createColumn` → `metas.insert(physicalColumn, amount)`. |
| `removeColumn(physicalColumn, amount)` | `cellMeta.removeColumn` removes the column slot from every row map. | `columnMeta.removeColumn` → `metas.remove(physicalColumn, amount)`. |

Because keys are physical and the maps shift on insert and remove, meta stays aligned with the data through structural changes. This is the same reason cell meta survives moves and sorts: those reorder index translations, not the physical-keyed storage.

## Type expansion — `extendByMetaType` and `_automaticallyAssignedMetaProps`

`utils.ts` `extendByMetaType` implements the `type` option. Setting `type: 'numeric'` expands to the `renderer`, `editor`, and `validator` (and other) properties of that registered cell type. The function records which properties it set automatically in the meta object's `_automaticallyAssignedMetaProps` `Set`. A property in that set can be overwritten later by an explicit user value or by a different `type`. An explicit user write through `setCellMeta` removes the key from that set, marking the value as user-owned.

On the column and cell layers, the expansion also resets the keys that a type on a higher layer declares and the new type does not (`resetInheritedTypeKeys`). A `text` cell in a `date` column then gets no date `valueFormatter`, `validator` or `sourceDataValidator`; each such key takes the value it resolves to with every type-supplied value skipped. `editor` and `renderer` are never reset. Rules: `src/dataMap/metaManager/AGENTS.md`.

This is why direct mutation of a returned meta object is unsafe: it bypasses the `_automaticallyAssignedMetaProps` bookkeeping. A value written by direct mutation can be overwritten by dynamic re-extension (the `cells` function or `type` expansion) on the next render. Use `setCellMeta` (or `updateCellMeta`) so the bookkeeping stays correct.

## Cross-references

- `handsontable/.ai/ARCHITECTURE.md` — "Metadata Layer (MetaManager)" places this subsystem in the wider system and confirms the prototype-chain mechanism.
- `handsontable/.ai/INDEX-MAPPING.md` — physical, visual, and renderable coordinate spaces, and the `IndexMapper` that converts between them.
- Skill: `coordinate-systems` — translating between physical, visual, and renderable indexes.
- `handsontable/AGENTS.md` — "Breaking changes policy" (never change a default in `metaSchema.ts`).
