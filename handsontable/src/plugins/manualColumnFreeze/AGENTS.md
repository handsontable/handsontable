# ManualColumnFreeze plugin — freeze a column from the menu

The `manualColumnFreeze` plugin lets the user pin a column to the start of the grid. Read this before
touching `manualColumnFreeze.ts` or `contextMenuItem/`.

It owns **no state of its own**. Freezing is: move the column to the freeze line with
`columnIndexMapper.moveIndexes()`, then change `fixedColumnsStart` by one. `unfreezeColumn` does the
reverse, in the reverse order. Keep it stateless: undo restores a freeze from the column order and
`fixedColumnsStart` alone, which only works because nothing else describes a freeze.

## `_fixedColumnsStart` — writing the private key on purpose

```js
(settings as { _fixedColumnsStart: number })._fixedColumnsStart += 1;
```

Since 12.0.0 `fixedColumnsLeft` is replaced by `fixedColumnsStart`, and **the old name still works**. Using
both together throws, so the plugin writes the *private* `_fixedColumnsStart` key to bypass that validation
rather than touching the public option.

Both `freezeColumn()` and `unfreezeColumn()` do this, and the comment is repeated at both sites. **Do not
"clean it up" to the public key** — that breaks every grid still configured with `fixedColumnsLeft`, which
the breaking-changes policy forbids.

## `freezeColumn()` does not re-render

That is documented on the method. A caller freezing several columns should render once at the end.

## The menu items go to BOTH menus, both in their defaults

The entries are registered through `registerMenuEntries()` (see `../../utils/menu/AGENTS.md`) with both menus as targets and `inDefaults` left at `true`. Without the dropdown target the `freeze_column` / `unfreeze_column` keys do not resolve there (issue #5429). Keeping them in the dropdown defaults is deliberate: `dropdownMenu: true` has shown them since that fix.

The dropdown target passes `AFTER_FILTERS_ORDER_INDEX`, which runs its hook **after** the callbacks at the
default index — keeping the entries below the Filters interface, which registers at the default index and
makes up the bulk of the column menu.

## Freezing is positional: no move vetoes

The plugin does not listen to `beforeColumnMove`. A move across or inside the frozen area behaves exactly as
with a plain `fixedColumnsStart`: the first `fixedColumnsStart` columns are frozen, whichever columns they are.
A column dropped before the freeze line becomes frozen and pushes the last frozen column out; a frozen column
dragged out lets the next column slide in. The count never changes on a move.

The plugin used to veto both moves (before the freeze line, and of a frozen column), but only after its first
`freezeColumn()`/`unfreezeColumn()` call, so the same drag worked on a grid configured with `fixedColumnsStart`
and failed once a user had frozen a column from the menu. Do not bring a veto back: it would have to apply to
plain `fixedColumnsStart` too, which has always allowed these moves. The end band is a different matter, and
`ManualColumnMove` guards it itself (`#keepsEndBandIntact`).

## `restoreColumnPosition`: unfreeze back to data order, without state

`manualColumnFreeze: { restoreColumnPosition: true }` (default `false`, supplied by `DEFAULT_SETTINGS`, so a plain
`manualColumnFreeze: true` keeps the old placement) changes only where `unfreezeColumn()` moves the column.
`#getUnfrozenColumnIndex()` places it right after the last **scrollable** column whose physical index is lower than
its own, or first among the scrollable columns when there is none. Four rules:

- **Scan from the end, for the last LOWER index, not from the start for the first higher one.** Both give the same
  answer while the scrollable columns are in data order. Once they were reordered, "before the first higher" left the
  column at the front whenever a high-index column had been moved there (`FHABCDE...` unfroze to `FHABCDE...`, so
  nothing visibly moved); "after the last lower" puts `F` after `E`.
- **The scan stops at the current freeze line.** The other frozen columns sit before it until the column leaves.
  Reaching into them picked a still-frozen column as the neighbor, and the unfrozen column stayed in the frozen area
  (pinned by `__tests__/restoreColumnPosition.unit.js`, "should never pick a column that stays frozen").
- **The scan starts before the `fixedColumnsEnd` band.** A band column earlier in data order would otherwise pull the
  column into the band (pinned by the "even when the band holds columns before it" unit test).
- **It remembers nothing.** "Default position" is the data order, not the index the column had when it was frozen. A
  remembered index would need undo state (`captureState`/`restoreState`) and remapping on every insert, remove, move,
  and sort. The cost is that a column the user moved before freezing it goes back by data order.

The target is resolved BEFORE `beforeColumnUnfreeze` runs and passed to both unfreeze hooks as a third argument
(`finalIndex`). Formulas mirrors the move into the engine from that argument: it used to assume the freeze line, and
with the restore on, the engine then read and wrote the wrong columns
(`../formulas/__tests__/manualColumnFreezeRestore.unit.js`). A listener that mirrors the move must read the argument.

The default (`true` or no object) still puts the column right after the frozen columns, as the column-freezing
guide documents. Changing that default would be a breaking change.

## The menu items select the column they moved

A freeze or an unfreeze changes the column's visual index, and the selection holds visual coordinates, so it used to
stay at the old index and select whichever column landed there. With `restoreColumnPosition` the column almost
never lands at the old index, so this showed on nearly every unfreeze. The two menu callbacks run their action
through `followColumn()` (`contextMenuItem/followColumn.ts`): it remembers the column by its PHYSICAL index, and
after the action selects the column at its new visual index. A column selected through its header stays a whole
column selection, a cell selection keeps its rows, and both keep the focus where it was (the header with
`navigableHeaders`, the row inside a range): `selectColumns()` and `selectCells()` reset it to the first cell. The plugin API (`freezeColumn()`, `unfreezeColumn()`) does
not touch the selection: the caller owns it there.

`followColumn()` renders between the action and the selection. Since 20.0 the grid keeps listening while its menu
is open (the menu is a list and runs its keys in the grid's shortcut manager), so the selection's listeners run
during the command: the focus manager and CopyPaste's Safari workaround read the selected cell with `getCell()`,
and before a draw the table still holds the old columns, so the read threw `TD or TH was expected to be rendered
but is not`. The command stopped there and the menu stayed open, in WebKit only (the workaround is Safari's).
Until 20.0 the menu's own grid listened, and both listeners returned early. Pinned by the freeze case of
`tests/e2e/undo-gestures.spec.ts` on the WebKit engine leg.

## `fixedColumnsEnd`: the end band is not ours to move

Freezing moves a column with `columnIndexMapper.moveIndexes()` directly, so it never reaches the end-band guard of
`manualColumnMove` (`#keepsEndBandIntact`). The plugin therefore guards itself, through `endBand.ts` (it cannot import
`manualColumnMove`; both use `clampFixedColumnsEnd`, so the clamp is the one the overlay renders):

- `freezeColumn()` refuses a column of the end band. Freezing it would move it to the freeze line and slide the column
  before the band into the band. It takes the "not performed" path that a column which is already frozen takes: the
  `before`/`after` hooks fire with `freezePerformed === false`, nothing moves, and `fixedColumnsStart` stays.
- `unfreezeColumn()` refuses when `fixedColumnsStart + fixedColumnsEnd` exceeds the column count. The clamp is cutting
  the band down then, lowering `fixedColumnsStart` hands a column back to it, and the unfrozen column would slide in.
  Same "not performed" path.
- The two menu items hide for the same cases (`hidden()` uses the same helpers).
- Freezing a scrolling column is untouched, and the end band keeps its columns: the moved column always lands before
  the band. With `fixedColumnsEnd: 0` every guard is a no-op.
- Pinned by `__tests__/fixedColumnsEnd.unit.js` and `tests/e2e/fixed-columns-end-review-plugins.spec.ts`.

## Freezing beyond the viewport (#4259)

By default, a frozen area bigger than the grid is drawn in full and covers the master table, so the rest of the
grid is unreachable. The opt-in `limitFixedToViewport` option fixes it at render time: `TableView` resolves the
counts the grid can really draw (`countFixedColumnsStart()` and its siblings) and hands those to Walkontable.

With the option on and a configured count larger than what is drawn, **the user sees the drawn band, so unfreezing
works on it**: `getStartBandCount()` in `endBand.ts` is the one place that reads it. A column past the drawn band
scrolls, so the Unfreeze item hides for it and `unfreezeColumn()` does nothing, and the write is absolute
(`_fixedColumnsStart = drawn - 1`), which replaces the configured count, so after it the frozen area no longer
returns when the grid grows.

**Freezing counts from the CONFIGURED band, and asks the table view whether the column fits.** The drawn count is a
memo of the last render, so it is stale until the next one: two `freezeColumn()` calls before a `render()` (the
documented pattern) read the same drawn count, and the second was refused. `freezeColumn()` therefore moves the column
to the configured freeze line and writes `configured + 1`, which with the option off is the same number it always
wrote. Whether the column fits is `TableView#canFreezeStartColumn()` (through `canFreezeFit()` in `endBand.ts`): it
measures the first `configured` tracks plus the column, with the same helper the draw uses (`fitsFrozenBand`), and
never reads the memo. A band that is cut, or is exactly the most that fits, answers `false`, so `freezeColumn()` does
nothing and the Freeze item hides: the next render would cut the new column out of the band, and it would sit on the
freeze line and keep scrolling. FreezeBar caps a grow at what fits for the same reason.

`isInEndBand()` and `unfreezeWouldShiftEndBand()` both read the CONFIGURED end band (`getEndBandCount()`). The drawn
end band is already clamped against the drawn start band, so it would never differ between two start counts, and with
fewer end columns drawn than configured a freeze of a column inside the configured band would shift the columns in
front of it into the band. Without the option nothing changes.

Pinned by `tests/e2e/limit-fixed-to-viewport.spec.ts` ("ManualColumnFreeze does not unfreeze a column that scrolls").
Which readers use which count is in `handsontable/AGENTS.md`, under "Raw versus effective frozen counts".

## Where to look next

- The plugin that moves columns across the freeze line: `../manualColumnMove/AGENTS.md`.
- The two menus it registers into: `../contextMenu/AGENTS.md`, `../dropdownMenu/AGENTS.md`. The helper that registers: `../../utils/menu/AGENTS.md`.
- The overlay that renders the frozen area: `../../3rdparty/walkontable/AGENTS.md`.
- Plugin contract, lifecycle, priorities: `../base/AGENTS.md`.

## Testing

- `npm run test:e2e --prefix handsontable -- --testPathPattern='manualColumnFreeze'`
- `npm run test:unit --prefix handsontable -- --testPathPattern=manualColumnFreeze`
- Moves across the freeze line and `restoreColumnPosition` from the UI: `tests/e2e/manual-column-freeze-boundary.spec.ts`.
