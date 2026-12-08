# Pivot plugin

Read this before touching `src/plugins/pivot/`. The plugin summarizes the rows of the grid in a pivot
table that takes the place of the source rows inside the same grid. It has four parts with hard borders
between them: a pure engine, a controller, a view builder, and a view host.

```
pivot.ts          the plugin: lifecycle, hooks of the source grid, settings, the two core hooks
types.ts          PivotSettings and the public type re-exports
engine/           pure computation: no Handsontable, no DOM, no globals
controller/       PivotController (config, recompute, filters, drill-through), the filters bridge
grid/             viewModel.ts (engine result → { data, settings }), host.ts (the host interface),
                  nestedGridHost.ts (the host of this step), pivotView.ts (controller ↔ host adapter)
```

## What this plugin owns

- The `pivot` option (`true` or a `PivotSettings` object) and its validators and defaults.
- `PivotController`, returned by `getController()`: the one API a pivot UI uses. It throws while the
  plugin is disabled.
- The hooks `afterPivotConfigChange(config)` and `afterPivotToggle(isShown)`.
- The pivot view: a nested, read-only Handsontable instance with `nestedRows`, `nestedHeaders`,
  `collapsibleColumns`, and `columnSorting` (indicator only), plus the empty message.
- The grid replacement it registers with the layout manager under the key `pivot`.

## What this plugin does not own

- **No pivot UI.** No fields pane, zone bar, wizard, header menu, or drill-through dialog. The option
  keys `fieldsUi`, `wizard`, `headerMenu`, and `drillThrough` are typed, validated, and defaulted, and
  nothing reads them yet. A UI talks to `PivotController` only and never reaches into `engine/` or
  the nested grid's internals.
- **No filtering of its own.** Filters are the Filters plugin of the source grid; `controller/filtersBridge.ts`
  reads and writes them through `getPlugin('filters')` and answers empty while that plugin is not
  `enabled`. Never enable `filters` on the nested grid: `nestedRows` splices `__children`.
- **No sorting in the nested grid.** The engine sorts. `beforeColumnSort` always returns `false` and
  forwards the request; the indicator is put back with `setSortConfig()` after every reload.
- **No layout slot.** The view is a grid replacement (`../../core/layout/layoutManager.ts`), not a slot.

## The host design

- **The plugin never touches a grid directly.** It builds a `PivotViewHost` (`grid/host.ts`) in
  `createViewHost()` and a `PivotGridView` that turns each engine result into a `PivotViewModel`
  (`grid/viewModel.ts`, pure) and calls `host.update(model)`. A second host (a sheet of the SheetsBar
  plugin) implements the same interface; nothing else changes.
- **`NestedGridHost` replaces the table area, not the root.** It builds the nested grid the way core
  builds its own (`new hot.constructor(element, settings)` + `init()`), inside an element it registers
  with `hot.getLayoutManager().registerGridReplacement('pivot', element)`. `showGridReplacement()` puts
  `ht-grid-replaced` on `.ht-grid`, and `base/_base.scss` hides every other child of the grid area. The
  root wrapper and the four layout slots stay, so there is one root and one set of slots.
- **The nested grid is not a root instance.** It has no layout manager, Dialog, EmptyDataState,
  Notification, or Loading, and it is never license-checked. The host draws the empty message itself
  (`.ht-pivot-view__empty`, `role="status"`), with two phrases: `PIVOT_EMPTY_LAYOUT` when the layout has
  no row field and no value, `PIVOT_EMPTY_FILTERS` when the filters leave no row.
- **What the nested grid follows from the source grid:** the theme (`getCurrentThemeName()`, then
  `afterSetTheme` → `useTheme()`), `layoutDirection`, `language`, `locale`, and the box. The box is the
  inline `width` and `height` core wrote on `hot.rootElement` (the slots are already taken off there),
  read on every `show()` and after an `updateSettings()` that carries `width` or `height`.
- The plugin is off in a non-root instance (`isEnabled()` checks `isRootInstance()`), because only a root
  has a grid area and a layout manager.

## Traps

- **Reload with `loadData(tree)`, never `updateData()`.** The positional collapse replay of `nestedRows`
  collapses the wrong groups after a shape change. Call `collapsibleColumns.expandAll()` before the
  nested headers are swapped.
- **The column settings are applied only when `layoutKey` changed.** A sort, a filter, or a data reload
  keeps the collapsed column groups. `loadData()` alone expands them all, so the host reads the collapsed
  sections first and collapses them again after the load. A collapsed header's settings move to its first
  visible column, so each section is looked up across its span (`origColspan`, read when the layout is
  applied). A section hidden by a collapsed ancestor comes back expanded.
- **One reload = one render.** `update()` holds rendering and execution for the whole reload and resumes
  both in a `finally`. Unheld, `expandAll()`, `updateSettings()`, and `loadData()` each render.
- **The `cells` callback caches `__kind` per physical row** and the cache is reset right after
  `loadData()`, not before: `cells` runs for the old rows during `updateSettings()`. It also runs while
  the nested grid is destroyed, so every callback returns early once `destroy()` started.
- **Totals that show only while a group is collapsed** (`__totalsWhen: 'collapsed'`): the value cells are
  emptied by an `afterRenderer` listener that is added only while the config has such rows, so other
  configs pay nothing per cell. `cells` returns `copyable` explicitly both ways for those rows, because
  stored cell meta keeps a property `cells` stopped returning. `getCellSource()` uses the same
  `showsRowValues()` check (`grid/rowTotals.ts`); keep them in step.
- **Header labels are data.** The nested grid sets a `sanitizer` that escapes the `'header'` source.
  Keep the engine's labels raw text.
- **`autoRowHeaderSize: true` on the nested grid.** The default width clips the indent, the button, and
  the row number of a four-level tree.
- **Value cells use the data props `c1..cN`.** Never use a `ColumnKey` as a data prop: column values may
  contain dots. Build and parse a `ColumnKey` only in `engine/columnKeys.ts`.
- **`enablePlugin()` reads no rows.** It runs before the data and the view exist. `onGridReady()` marks
  the data ready (`controller.markDataReady()`), builds the nested grid, seeds the default layout, and
  shows the view when `enabled` is set. The controller skips its label-key and grouped-field reads until
  then. Never guard on `hot.view`.
- **The `afterChange` of a data load is skipped** (`source` `loadData` or `updateData`). The load hook
  already marked the pivot dirty, and core fires the init `afterChange` after `onGridReady()`, so it
  would drop the row cache right after the first computation.
- **`disablePlugin()` calls `controller.disablePivot()` first**, so `afterPivotToggle(false)` fires when
  `updateSettings({ pivot })` replaces a shown view.
- **Source rows come only from `SourceRowCache`** (`controller/sourceRows.ts`). The data hooks in
  `enablePlugin()` call `markDirty()`; `afterColumnSort` and `afterRowMove` call
  `markRowOrderChanged()`; `afterFilter` calls `handleFilterChange()`. A new reader uses the cache, and a
  new hook that changes data or row order invalidates it. `setSourceDataAtCell()` fires
  `afterSetSourceDataAtCell`, not `afterChange`: the plugin listens to both.
- **The selection is already gone in a click handler outside the grid.** The plugin snapshots it in a
  capture-phase `pointerdown` listener on `rootDocument` (`FiltersBridge#snapshotSelection()`) and puts
  it back in `afterDropdownMenuHide`. The bridge registers no listener of its own: the plugin forwards
  the hooks, so `disablePlugin()` removes them.
- **By-value filters compare raw cell values strictly.** A `numeric` column needs `2023`, not `'2023'`.
  The UI speaks engine labels and the bridge maps them to raw values; `(blank)` becomes `''`.
- **A field key is a data prop, or a column index as a string on array rows.** Map a key to a column only
  through `fieldColumn()` (`controller/fieldColumn.ts`): `propToCol('0')` returns `'0'`.
- **Never `structuredClone` or `JSON.stringify`-compare a `PivotConfig`.** A base item key may be the
  `BLANK` symbol. Use `cloneConfig()` and `sameConfig()`.
- **`commitSourceChanges()` on a filtered or sorted grid:** `remove_row` takes visual indexes, so removals
  map physical to visual and go highest first; a filtered-out row is skipped with a warning.
  Handsontable does not re-run the filters after `alter()` or `setSourceDataAtCell()`.
- **Wide column sets are slow and accepted.** `nestedHeaders` scales badly with the column count. There
  is no column cap.
- **The top and bottom slots keep their last width while the view is shown.** Core syncs them on the
  source grid's `afterRender`, which does not run for a hidden table.
- **Font weights 600 and 700 in `_pivot.scss` are literal.** No design token holds a semibold or bold
  weight.
- **The license tiers in `feature.json` (`professional`) are a placeholder** copied from SheetsBar. A
  token, once merged, is never removed or renamed, so settle it before the first release.
- **Engine labels and the controller's filter summaries are English.** Only the two empty messages and
  "Grand total" of `getCellSource()` go through `src/i18n`.

## Where to look next

- Plugin contract and the `PLUGIN_PRIORITY` table (Pivot is 420): `../base/AGENTS.md`.
- Layout manager, slots, and grid replacements: `../../core/layout/`.
- Plugins the nested grid uses: `../nestedRows/AGENTS.md`, `../nestedHeaders/AGENTS.md`,
  `../collapsibleColumns/AGENTS.md`, `../columnSorting/AGENTS.md`.
- Feature manifest and license tokens: `../../featureManifest/AGENTS.md`.

## Testing

- `npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pivot'` runs the engine tests
  (`engine/__tests__/`) and the plugin tests (`__tests__/`).
- Plugin tests mount through `__tests__/helpers/mount.ts` (the deterministic sales data of
  `engine/__tests__/fixtures`). Tests with identical settings share one grid per `describe`.
- Assert through the Handsontable API (`getData()`, `countRows()`, the controller), not DOM row counts:
  jsdom has no layout, so the nested grid renders only the first rows. A test that reads rendered cells
  sets `viewportRowRenderingOffset` on the nested grid.
- jsdom cannot prove the layout of the replaced grid area, the focus, or the keyboard path. Those need
  Playwright specs in `tests/e2e/`, which this step does not have yet.
