# PendingChanges plugin – a pending layer over the data source

Covers `pendingChanges.ts` (the plugin), `pendingStore.ts` (the store) and the core seam it registers
(`../../dataMap/valueOverlay.ts`). Read this before touching any of them, or the overlay checks in
`DataMap` and `DataSource`.

## What it owns and what it does not

- It owns the pending values and the session. It never writes the data source except in `commit()`,
  through `Core#_runWithoutValueOverlay()`.
- It does not own reading or writing: core asks the overlay at the raw primitives (`DataMap#readCell`,
  `DataMap#setAtPhysicalRow`, `DataSource#getAtPhysicalCell`, `DataSource#getRawAtCellByProp`,
  `DataSource#setAtCell`), turns off the fast paths of `DataMap#getAtColumnForRows` and
  `DataSource#getData` while an overlay is registered, and normalises every prop with `toOverlayProp()`.
  A new raw read or write path in core must ask it too, or that path sees committed values while the
  grid shows pending ones.

## The traps

- **Keys are physical rows.** A sort, a filter, a row move or a hidden row must not move a pending value
  to another record. Translate visual rows with `toPhysicalRow()` at the API edge only.
- **`holdChanges()` answers `true` exactly while a session is open.** With no session `write()` declines
  every write, so the source was written and core must fire `afterChange` as usual. Holding it back then
  would lose the call for good, since the store has nothing to replay on commit.
- **The undo journal reads through the overlay.** `writeChange()` in `core.ts` reads old and new values
  with `getRawAtCellByProp()`, so during a session it journals pending values. That is what makes an undo
  inside a session update the overlay. Do not route the journal around the overlay.
- **`commit()` flushes with the overlay suspended.** Without `_runWithoutValueOverlay()` the flush writes
  go straight back into the store.
- **`commit()` writes the stored values raw, never through `setSourceDataAtCell()`.** `setDataAtCell()`
  ran the column's `valueSetter` before the value reached the store, and `setSourceDataAtCell()` would run
  it again (a setter that appends stores the suffix twice) and would also run the `sourceDataValidator`,
  which an edit never runs (a value the grid accepted could be refused at commit). `#writeSourceCell()`
  calls `DataSource#setAtCell(…, byProp = true)`, which still runs `modifySourceData`, and journals the
  write with `recordCellChange()` the way core's `writeSourceChange()` does, so with UndoRedo on the
  commit is one `commitChanges` step (stage 6 decides how it relates to the session; no stage-1 test
  enables UndoRedo around a commit). A commit fires `afterChange` once and `afterCommitChanges`; it does not
  fire `afterSetSourceDataAtCell`.
- **`commit()` builds `afterChange` from the store, not from the held calls.** One tuple per cell, from
  its committed value to its last pending value, with the visual row and the prop a plain `setDataAtCell()`
  reports (the property, or the physical column index for array data). A cell whose record has no visual
  row (trimmed) is written but left out of the call.
- **`afterChange` is held, the other change hooks are not.** `beforeChange` and the validators run per
  edit, so an app can still reject a single edit. `afterSetDataAtCell` and `afterSetSourceDataAtCell` still
  fire per write; only `afterChange` is the "data changed" signal apps save on.
- **A load ends the session silently.** `afterLoadData` drops the store: the data it described is gone.
- **`updatePlugin()` must not reset the session.** The React and Vue wrappers send `pendingChanges` again
  on every render, so the usual `disablePlugin()` + `enablePlugin()` update would drop the user's edits on
  every re-render. It re-reads the settings in place: the store and the overlay stay, `autoStart` turned on
  opens a session, and `autoStart` turned off closes it only when nothing is pending (otherwise it stays
  open until `commit()` or `discard()`). It still calls `super.updatePlugin()` for the ready-step bookkeeping.
- **Only `pendingChanges: false` drops the pending values** (`disablePlugin()`, base branch 1), with one
  warning per grid.

## Before release: the theme tokens are not in Figma yet

The four tokens (`pendingCellBackgroundColor`, `pendingCellForegroundColor`, `pendingCellMarkerColor`,
`pendingRemovedForegroundColor`) were added in code only (Marek's decision, 2026-12-08), and no `tokens.json`
export held them. Before release, add `component/pending-changes/*` to the Handsontable Design System in
Figma (file `LGHQ25fTQMJouoO4qSdZJV`, `themes` collection), export `tokens.json` and run
`npm run generate:themes`: the run must leave `src/themes/static` unchanged. The background is the design
system's `cell-warning-background` (#FBE952 at 20%, 30% in horizon, the same in light and dark); alias it to
`cellWarningBackgroundColor` once that token reaches code. The text aliases `foreground-color`, the bar
`accent-color`, and the removed text `foreground-secondary-color`.

## Where to look next

- `../base/AGENTS.md` for the plugin contract.
- `../undoRedo/AGENTS.md` for the journal (stage 6 merges a session into one step).
- The design: `.ai/specs/2026-12-08-pending-changes-design.md`.
- The `handsontable-plugin-dev` skill for the workflow.

## Testing

- Unit: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'`
- The core seam: `npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'`
- The runner does not take a `|` alternation in the pattern, so run one pattern at a time.
- Types (`__tests__/pendingChanges.types.ts`, plus the option and hooks in
  `src/__tests__/core/settings.types.ts`): `npm run test:types --prefix handsontable`, which builds the
  declarations first.
- E2E (Playwright, real key presses on the built bundle): `tests/e2e/pending-changes.spec.ts`, page object
  `tests/fixtures/pages/PendingChangesPage.ts`, fixture `tests/fixtures/demo/pending-changes.html`. Rebuild
  first (`npm run build --prefix handsontable`), then
  `cd tests && npx playwright test --project=e2e-main e2e/pending-changes.spec.ts`. The spec declares no leg
  tags, so it runs on `e2e-main` only. A `numeric` cell has a validator, so its edit reaches the pending
  layer a task after the key: poll `getChanges()`, never read it right after typing.
