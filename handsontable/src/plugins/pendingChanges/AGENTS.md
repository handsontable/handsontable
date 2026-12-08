# PendingChanges plugin – a pending layer over the data source

Covers `pendingChanges.ts` (the plugin), `pendingStore.ts` (the store), `decoration.ts` (how a pending cell
is drawn), the stylesheet `../../styles/components/plugins/_pending-changes.scss`, and the core seam it
registers (`../../dataMap/valueOverlay.ts`). Read this before touching any of them, or the overlay checks in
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
- **The object settings merge on update.** A key the update leaves out keeps its value, `undefined` means
  "use the default", an invalid value warns and keeps the previous one, and `pendingChanges: true` resets
  every key to its default (`__tests__/settingsValidation.unit.js`). `undefined` must stay valid in every
  `SETTINGS_VALIDATORS` entry: a wrapper re-sends a prop the app left unset as `undefined` on every render,
  and a validator that refused it would warn on each one.

## Drawing a pending cell (`decoration.ts`)

- **The decoration runs last: `afterRenderer` at orderIndex 3**, after AutoLink (default order 0) and the
  Formulas listeners (the show-formulas paint at 1, its description at 2). Run earlier, AutoLink linked the
  old value and the hidden message, and the formula paint emptied the decoration. The description part
  still lands, because `cellPainter` composes the description after the last listener. A new listener that
  rewrites a cell's content needs an order below 3.
- **`renderMode: 'onChange'` cannot see plugin state.** `commit()` leaves every value on screen as it was,
  so it must mark the cells of the change set (`#markCellsChanged()`), or the decoration stays on cells
  that are no longer pending; a mutation test pins it (`tests/e2e/pending-changes-decoration.spec.ts`,
  the commit test, and the unit `rendering` suite). Discard, an edit and a revert change the value and
  repaint the cell on their own (`discard()` marks its cells anyway). Enabling the plugin, a `showPrevious`
  toggle, a load and disabling mark every cell (`markAllCellsChanged()`).
- **`disablePlugin()` sweeps `td[data-ht-pending]`.** With the `afterRenderer` listener gone, the next
  paint takes off the class and the description only, and a renderer that keeps its DOM (one that does not
  empty the cell) would keep the marker. `DECORATED_CELL_SELECTOR` finds every decorated cell and
  `undecoratePendingCell()` takes the elements off before every cell is marked for a repaint.
- **Find the value host before appending the marker.** `findValueHost()` reads the cell's content root,
  and the `.htCellClip` wrapper of an exact-height row counts as the root only while it is the cell's one
  child; the marker appended first made the cell itself the host. `undecoratePendingCell()` searches
  descendants, not children, for the same reason: an exact row moves the cell's nodes into `.htCellClip`
  after the paint.
- **The `.htPendingValue` / `.htPendingNew` box.** With `showPrevious` the old and new values sit in one
  flex box (`span.htPendingValue > del.htPendingPrevious + span.htPendingNew > <the renderer's nodes>`).
  It exists because, laid out inline, `wordWrap` (`pre-wrap`) broke the line between the old and the new
  value, and an exact-height row then clipped the new value on its second line. The `<del>` is the one
  item that shrinks (ellipsis, at most half the cell); the new value keeps its width. The box is
  `width: 100%`, so its items are placed by the cell's `htLeft` / `htCenter` / `htRight` class only; a
  custom class that sets `text-align` does not move them.
- **The old value only in `TEXT_LIKE_RENDERER_TYPES`** (`text`, `numeric`, `date`, `time`, `intl-date`,
  `intl-time`, `intl-datetime`): these write one text node that their next paint replaces. Checkbox,
  dropdown arrow, chips, `html`, `handsontable` and custom renderers build their own DOM, so they get the
  background, the marker and the description only. **Never `password`**: its old value must not show.
- **The old value is on the name channel, not the description.** The description holds the constant
  "unsaved change" (rank `PENDING_CHANGE`). "changed from <old>" differs per cell, and the description
  channel keeps one element per distinct text for the grid's life, so it is visually hidden text in the
  cell (`span.htPendingPreviousMessage`, starting with a space, `white-space: pre`), and the `<del>` is
  `aria-hidden`. The accessible name reads "<new> changed from <old>".
- **Performance.** With nothing pending a painted cell costs one `hasAttribute` (in
  `undecoratePendingCell()`) and one `size` check (`#store.size === 0`) before the listener returns.
  Keep that path free of DOM reads and phrase lookups.
- **Announcements.** `commit()` ("1 change saved" / "[count] changes saved") and `discard()` ("Changes
  discarded") announce politely, before `afterChange` / `afterDiscardChanges`, only with `ariaTags` on and
  only when the call returns `true`. A later polite announcement within 100 ms replaces it (an app's toast
  in `afterChange` wins, which is why the plugin goes first). One and many are two phrases: the phrase
  formatters cannot pluralize and substitute in one call. Cell phrases are lowercase, announcements
  sentence case.
- **Known limits.**
  - AutoColumnSize measures through the ghost table, which runs no `afterRenderer`, so it does not count
    the `<del>`: a column is not widened for the old value.
  - A merged block that crosses a freeze line puts the `<del>` on its own line.
  - With formulas shown, the `<del>` holds the formatted old value, not the old formula.
  - In RTL the ellipsis of a Latin old value shows the end of the value, not its start.
  - `justify-content: left` / `right` (the `htLeft` / `htRight` placement) has been verified in Chromium
    only.

## Before release

- **Figma.** The four tokens (`pendingCellBackgroundColor`, `pendingCellForegroundColor`,
  `pendingCellMarkerColor`, `pendingRemovedForegroundColor`) were added in code only (Marek's decision,
  2026-12-08). There is no `tokens.json` in the repo: the generated files came from a script that reuses
  the generator's own write functions. Before release, add `component/pending-changes/*` to the
  Handsontable Design System in Figma (file `LGHQ25fTQMJouoO4qSdZJV`, `themes` collection), export a real
  `tokens.json` and run `npm run generate:themes`: the run must leave `src/themes/static` unchanged. The
  background is the design system's `cell-warning-background` (#FBE952 at 20%, 30% in horizon, the same
  in light and dark); alias it to `cellWarningBackgroundColor` once that token reaches code. The text
  aliases `foreground-color`, the bar `accent-color`, and the removed text `foreground-secondary-color`.
- **Contrast, awaiting the designer.** WCAG ratios against the pending background. The bar needs 3:1, the
  old value (`foregroundSecondaryColor`) 4.5:1; the failing ones are in bold. Do not change the colors
  and do not assert a contrast in a test until the designer decides.

  | Theme | Bar (`accentColor`) | Old value (`foregroundSecondaryColor`) |
  |---|---|---|
  | main light | 6.70 | 5.23 |
  | main dark | **2.82** | 5.09 |
  | horizon light | **2.28** | **4.48** |
  | horizon dark | 5.02 | **4.04** |
  | classic light | **2.94** | **4.27** |
  | classic dark | 5.02 | **4.00** |

- **The axe page** (plan Task 10): a `pending-changes` page in `tests/a11y/pages.mjs`, and the
  `pendingChanges` entry in `tests/a11y/coverage.mjs` turned from `none` to `pages: ['pending-changes']`.
  Blocked on the color decision above.
- **The visual test** (plan Task 11): done, owned by DEV-4370. Route `/pending-changes-demo`
  (`examples/next/visual-tests/js/demo/src/demos/pendingChanges/`), spec
  `visual-tests/tests/js-only/pending-changes/pending-changes-show-previous.spec.ts`, on every js variant.
  Its goldens come from the develop seed after the merge, and the pull request raises
  `visual-tests/visual-budget.json` by five, so its description needs `[visual budget: N – reason]`.
  The colors it photographs are the provisional ones above: a color decision updates the goldens.
- **The new value has priority and never breaks inside a word or a number** (Marek, 2026-12-08). The old
  value gives way first: the `<del>` shrinks down to its ellipsis and disappears when there is no room
  (`min-width: 0`, nothing reserved for it). `.htPendingNew` does not shrink (`flex: 0 0 auto`), takes at
  most the cell's width (`max-width: 100%`) and has no `overflow-wrap: anywhere`: with `wordWrap` it wraps
  at the usual break points only (between words), without it it is cut with an ellipsis like a plain cell,
  and on an exact-height row a short value is always whole. Why: an earlier rule kept `3em` back for the
  old value and allowed breaks anywhere, and the visual test caught it breaking numbers when the content
  box was not much wider than 3em (`horizon`, wider padding: `15` as `1` over `5` in an 80px column,
  `$99.00` as `$99.0` over `0` at 110px, `$260.00` clipped to `$260.` on an exact-height row; `main-dark`
  the same). Before that, a shrinking new value next to a `<del>` held at its `max-width` broke `$165.00`
  after `$165.0`: the flex algorithm freezes an item clamped by `max-width` and shrinks the others. Pinned by
  the 80px cases of `tests/e2e/pending-changes-decoration.spec.ts` on every theme leg. When the new value
  fills the cell, the old value's margin can push it into the cell's padding by that margin (still
  visible). The `<del>`'s margin is at least `0.35em`: `classic`'s 2px gap made a struck `4` before `5`
  read as `45`.
- **Translations.** The five phrases in the 21 non-English language files are machine translations and
  need a native review.

## Where to look next

- `../base/AGENTS.md` for the plugin contract.
- `../undoRedo/AGENTS.md` for the journal (stage 6 merges a session into one step).
- The design: `.ai/specs/2026-12-08-pending-changes-design.md`.
- The `handsontable-plugin-dev` skill for the workflow.

## Testing

- Unit: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges'` (store, editing,
  commit and discard, settings, `decoration`, `rendering`, `announcements`).
- The core seam: `npm run test:unit --prefix handsontable -- --testPathPattern='core/valueOverlay'`
- The runner does not take a `|` alternation in the pattern, so run one pattern at a time.
- Types (`__tests__/pendingChanges.types.ts`, `showPrevious` included, plus the option and hooks in
  `src/__tests__/core/settings.types.ts`): `npm run test:types --prefix handsontable`, which builds the
  declarations first.
- E2E (Playwright, real key presses on the built bundle), one fixture for both specs,
  `tests/fixtures/demo/pending-changes.html` (params `showPrevious`, `renderMode`, `rows=exact`,
  `engine`, `scheme`):
  - `tests/e2e/pending-changes.spec.ts` (page object `PendingChangesPage`): the pending layer and
    `afterChange`. It declares no leg tags, so it runs on `e2e-main` only.
  - `tests/e2e/pending-changes-decoration.spec.ts` (page object `PendingChangesDecorationPage`, which
    extends it): the class and marker, the accessible name and description, the polite announcements, the
    `showPrevious` box in a narrow column and a short number that never breaks in the 80px one (auto and
    exact rows), the colors from the theme engine in light and dark, and forced colors. It declares `THEMES_TAG`, so it runs on `e2e-main`, `e2e-horizon` and
    `e2e-classic`.
  - Rebuild first (`npm run build --prefix handsontable`), then
    `cd tests && npx playwright test --project=e2e-main --project=e2e-horizon --project=e2e-classic e2e/pending-changes*.spec.ts`.
  - A `numeric` cell has a validator, so its edit reaches the pending layer a task after the key: poll
    `getChanges()` or wait on the cell's class, never read it right after typing.
  - The forced-colors test resets the emulation (`forcedColors: null`) in its `finally`: a browser left in
    forced colors colored later screenshots once.
