# Pagination plugin — showing one page of rows at a time

The `pagination` plugin limits the grid to one page of rows and renders a pager below it. Read this before
touching `pagination.ts`, `ui.ts` or anything in `strategies/`.

**This plugin is the lifecycle gold standard** — the core-package `../../../AGENTS.md` names
`pagination.ts` as the file to copy when writing a new plugin. Keep it that way: if you shortcut the
lifecycle here, you teach every future plugin the shortcut.

## Pagination HIDES rows; it does not trim them

```js
this.#pagedRowsMap = this.hot.rowIndexMapper.createAndRegisterIndexMap(this.pluginName, 'hiding', false);
```

A `'hiding'` map affects the **renderable** tier, so paginated-away rows keep their visual indexes and
`countRows()` does not shrink. Filters, by contrast, registers a *trimming* map and affects the visual tier.
(The DeepWiki page groups filtering with hiding and pagination; it is wrong. See
`../../../.ai/INDEX-MAPPING.md`.)

## A page change writes the hiding map once

`#computeAndApplyState()` builds the map's values in `#buildPagedRowsValues()` and writes them with one
`setValues()` call. Do not go back to a `setValueAtIndex()` per hidden row. Each write fires a `change`
hook through the hiding collection and the index mapper, even inside a batch. At 100,000 rows that was
about 99,950 hooks per page change, plus the `clear()` one, and doubled its cost (about 22 ms against 11 ms per page change,
measured on a 100,000 x 20 grid with `pageSize: 50`). `performance-tests/scenarios/pagination-next-page/`
guards it. Size the array from the map's own `getLength()`:
`BooleanMap#setValues()` resizes the map to the array it gets. Two traps come with it:

- **The `clear()` at the top is load-bearing.** Outside a batch, its `change` rebuilds the index mapper's
  cache. That rebuild is why the `getRenderableIndexes()` read that follows includes the rows this
  plugin hid for the previous page. Without the clear, the next page is cut out of the previous page's
  rows.
- **`getRenderableIndexes()` returns the mapper's cache array by reference.** Read it, never modify it.
  The old code `splice()`d the page out of it, which changed the mapper's own cache until the next rebuild.

## The per-render recompute fires no execution hooks (DEV-4193)

`#computeAndApplyState()` stores the map inside `batchExecution(…, true)`, which fires the four execution
hooks, as a page change should. With `pageSize: 'auto'` the same method also runs from `afterViewRender` on
every render, and there the write goes through core's private `_batchExecutionWithoutHooks()`: a
`batch()` that writes a cell otherwise fired a second cycle on its closing render, and a plain `render()`
fired one. `#onAfterViewRender` asks for that path with `#computeAndApplyState(false)`, an argument of that
one call. Do not turn it into a flag held around the `hot.render()` that follows, and do not key it on
`#internalRenderCall`: listeners run inside that render, and `#internalRenderCall` stays set until the next
`afterViewRender`, so a `setPage()` made there would go silent. Pinned by the Pagination cases in
`src/__tests__/core/executionSuspendHooks.unit.js`.

## Hard conflicts, declared at module scope in this file

```js
registerConflict('pagination', ['nestedRows', 'mergeCells', 'fixedRowsTop', 'fixedRowsBottom']);
```

While any of those top-level settings is truthy, **this plugin stays disabled** and warns to the console.
Note `fixedRowsTop` / `fixedRowsBottom` are plain options no plugin owns — a hard conflict is against a
*setting*, not a plugin. The mechanism is in `../base/AGENTS.md`.

## `initialPage` is applied on first enable and when its value changes (DEV-1140)

`enablePlugin()` used to copy `initialPage` onto `#currentPage` whenever the raw
settings object declared the key. `updatePlugin()` is always
`disablePlugin(); enablePlugin()`, and the React wrapper re-sends the full
`pagination` object on every render, so next/prev snapped back to `initialPage`.
`#appliedInitialPage` records the last applied declared value; the same number
on a later enable is a no-op. `updatePlugin()` sets `#isUpdatingPlugin` around
its disable/enable cycle so the tracker survives that path. A real disable
(`pagination: false`) clears the tracker, and the next enable applies
`initialPage` again. An `updateSettings` payload whose `pagination` object omits
`initialPage` (or declares a non-number) also clears the tracker, so declaring
that same number later is applied again — from the settings side the value went
N, then absent, then N. Changing `initialPage` to a different number via
`updateSettings` still jumps, which `__tests__/options/initialPage.spec.js`
pins. To force the declared page after the user has navigated, call `setPage()`
or `resetPage()`.

Copy `#currentPage` from the raw `hot.getSettings().pagination.initialPage`, not
from `getSetting('initialPage')`. `onUpdateSettings` branch 2 (disabled →
enabled) used to call `enablePlugin()` before `updatePluginSettings()`, so
`#pluginSettings` held the previous value; it now refreshes the settings first
(`../base/AGENTS.md`), but the raw value keeps this plugin independent of that
order. Stamping the tracker from the new declared number while applying a stale
`getSetting()` result would skip the later `updatePlugin()` pass and leave the
wrong page. The grid settings object is already merged when `enablePlugin()` runs.

## `PLUGIN_PRIORITY = 900`, and the first page is applied in the ready step

Priority 900 puts it after every ordinary plugin. The first page state is computed in the ready step
(`onGridReady()`, `../base/AGENTS.md`), which core runs before the `init` hook, so the page is applied to
the index mapper *before* AutoColumnSize and AutoRowSize measure from their `init` listeners. That used to
take an `init` listener at order index `-1`; the step keeps the same order without one. The two auto-size
plugins stay on `init` on purpose: a ready step of theirs would run at priority 10 and 40, before this one
and before NestedHeaders builds its labels.

The step computes the state only when nothing else did (`#stateOwed`): `updatePlugin()` and `onDataReady()`
compute it themselves, so after them it does nothing. At init it does not render and leaves an `'auto'`
page size to the first render, as the listener did. On a grid already drawn (a direct `enablePlugin()`
call) it computes and renders; before, that enable showed every row until the next index cache update.
Pinned by `__tests__/readyStep.unit.js`.

## The layout manager owns the pager's placement, unless `uiContainer` is set

- **Default**: the UI registers its container with `hot.getLayoutManager()` and the manager appends it into
  the **bottom slot**. **The element stays detached until then** — do not `appendChild` it yourself.
- **With a custom `uiContainer`**: the UI installs itself there and the slot registration is skipped.
  Outside the root wrapper it takes the theme from `applyUiContainerTheme()` (`src/utils/uiContainerTheme.ts`,
  shared with the sheets bar): the theme class plus the theme engine's scope class. The engine writes
  `colorScheme` and `density` under `.<theme>.<scope>` and stamps the scope class on the wrapper and portal
  only, so with the theme class alone the pager stayed light under a dark grid.
- **This plugin no longer reserves its own height.** Its `beforeHeightChange` `calc(height - bar)` hook
  moved into core (`reserveEdgeSlotsHeight` in `core/rootSize.ts`), which subtracts EVERY bottom- and top-slot
  bar from a pixel `height` — the sheets bar and the license notification too, so both bars behave
  the same. Inside a scrollable ancestor or a CSS-sized container the engine reserves the slots'
  height instead (`layoutReservedHeight`). Do not add a reservation back here: it would stack on
  core's and shrink the grid twice (DEV-2848).

- **An empty grid with a free height keeps its body open itself (DEV-1103).** With no renderable rows and a root
  height that is unset or `'auto'`, the holder has no content, so the root collapsed to its column headers and the
  pager touched them. `#onAfterRender` keeps one `ht-pagination-placeholder` block (150 px, the same as the
  `emptyDataState` placeholder) in `wtTable.holder` through `PaginationUI#syncEmptyBodyReserve()`; the UI keeps
  the request and re-applies it from `#updateContainerVisibility()`, so `hide*Section()`/`show*Section()` (which do not
  render) move the block at once; `destroy()` removes it. "Free" means the table HOLDER has no inline pixel height (`''` or `'auto'`), which is what the engine leaves for a free
  root height and for a root sized by CSS in a window-scrolled layout. Inside a sized scroll parent the engine gives the
  holder a pixel height, so the block would only add a scrollbar and is skipped. "No rows" is `view.countRenderableRows()`,
  not `getRenderableIndexesLength()`: `maxRows: 0` draws nothing while the mapper still holds rows. It stays off
  with a sized holder (a pixel, percentage or viewport `height`, or a sized scroll parent), with a custom `uiContainer`
  (the pager is not under the grid), while every pager section is hidden, and while `emptyDataState` is enabled,
  which holds the same space open, so the two never stack to 300 px. The 150 is a copy of `MIN_HEIGHT` in
  `../emptyDataState/ui.ts`: change both together, or the pager jumps when that plugin is toggled. Pinned by `tests/e2e/pagination-all-filtered-gap.spec.ts`. The
  `auto-height` variant of the bottom-slot fixture fixes the grid's CSS box at 400 px, so its pager never
  collapses: use `inline-block-host` to reproduce it.

The manager exists only on the root instance. `isEnabled()` is already gated on `isRootInstance`, so by
the time `enablePlugin()` reaches that guard **the `isRootInstance` half is always true and its else-branch
is unreachable**; it stays as a statement of the requirement, **not** as support for a nested grid. (The
source comment at `pagination.ts:312` says "always false in practice", meaning the non-root *case* never
arises — read it that way, it is easy to take backwards.) A direct `enablePlugin()` call on a non-root
instance dies earlier, in the UI, which reads `rootGridElement`. The same guard is mirrored later in the
file with a comment pointing back — keep both, and keep the comments.

## `PaginationUI#destroy()` takes `htPagination` off the root wrapper

Without a custom `uiContainer`, the UI marks the root wrapper with `htPagination` while a section is
visible (the bar's corner styling). `destroy()`, which `disablePlugin()` runs, removes it, or the class
stayed after `pagination: false` and on a later sheet without pagination. Pinned by `__tests__/ui.unit.js`
and `tests/e2e/plugin-ui-teardown.spec.ts`.

## Two page-size strategies

| `pageSize` | Strategy | Behavior |
|---|---|---|
| a number | `strategies/fixedPageSize.ts` | fixed count per page |
| `'auto'` | `strategies/autoPageSize.ts` | computes how many rows fit, **per page** |

`'auto'` **requires AutoRowSize** and warns when it is missing (`AUTO_PAGE_SIZE_WARNING`). The check appears
twice — at enable and on a page-size change — because either path can introduce `'auto'`.

Because the auto strategy computes a size *per page*, page boundaries are not uniform: never assume
`page * pageSize` arithmetic works. Go through the strategy.

## Undo and redo

`setPage()` (`'set_page'`), `setPageSize()` (`'set_page_size'`) and `resetPagination()`
(`'reset_pagination'`) each run as one operation, so every page change is one undo step - the pager
buttons and the page-size select included, since they call the same methods.

The page's hiding map is **not** part of the undo snapshot. It is listed in
`DERIVED_INDEX_MAP_NAMES` (`../../translations/indexMapperSnapshot.ts`) as `'Pagination'` - the map is
registered under `this.pluginName`, the capitalized registry name, not the `pagination` settings key,
and a lowercase entry silently matches nothing (`gridState.unit.js` pins it). Like the size plugins' maps,
because the plugin rebuilds it from the page, the page size and the other maps - and with
`pageSize: 'auto'` it rebuilds it on every render. `captureState()` records the page and the page
size instead, and `restoreState()` puts them back and runs `#computeAndApplyState()`. Two traps:

- **Restoring the map from a snapshot would fight the plugin.** The plugin recomputes on every index
  cache update (`#onIndexCacheUpdate`), which a restore of the other maps triggers, so a restored
  page map would be overwritten with one computed from the page the grid was on before the undo.
- **A grid paged by a data provider records nothing.** Its pages come from the server, so undoing a
  page change would need a fetch. `captureState()` returns `undefined` there.

## Selection hooks it must intercept

`beforeSelectAll`, `beforeSelectColumns`, `beforeSetRangeEnd`, `beforeSelectionHighlightSet`,
`beforePaste` — all so a selection or a paste cannot reach rows that are off-page. Adding a new
selection entry point means adding it here too.

**These hooks scope the *selection*, not the data.** They only reach a data method that routes
through the selection, and that coupling is a trap in both directions. `Core#clear()` used to call
`selectAll()` and then empty the selection, so `#onBeforeSelectAllRows` silently narrowed it to the
current page and `clear()` left every other page filled. It now empties the data set directly
(DEV-121), so it crosses page boundaries **on purpose** — do not "restore" the page scoping. The
rule to carry over: a method that changes *data* must not borrow the selection to decide its range,
because every selection constraint — this plugin's page window, and `selectionMode: 'single'`, which
collapses any range to the highlighted cell — then silently becomes a data constraint.

**A row on another page is shown only on request, through core's row revealer seam.** `enablePlugin()`
registers `#prepareRowReveal` with the `@private` `Core#_addRowRevealer()` (`disablePlugin()` removes it).
Core calls it from `_prepareRowReveal()`, which an editor runs when it starts to wait for its validator; it
records the current page and returns the function that reveals a row later. Today one caller uses it: an
editor that reopens on the record a rejected value was typed into, after a sort moved that record to another
page (`BaseEditor#discardEditor()`). **The reveal refuses when a page was chosen after the start of the wait.**
The user changed the page during the wait, and switching back would undo their navigation, so the editor closes
with nothing written. The plugin counts the choices (`#pageNavigations`, raised by `#setCurrentPage()` when the
page changes: `setPage()`, `resetPage()`, an undo, a DataProvider fetch) and the reveal compares the count, not
the page: the clamp in `#computeAndApplyState()` also moves `#currentPage` when a filter leaves fewer pages, and a
page compare refused the reveal then, closing the editor and losing the typed text. A choice that comes back to
the same page (3 → 4 → 3) still counts. A check made only when the validator answers cannot
tell the two apart: the record is off the current page either way. The refusal is pinned by
`src/__tests__/core/validateChangesRecordTracking.unit.js`, the reveal itself by
`tests/e2e/pending-edit-follows-record.spec.ts`. **The editor runs a reveal of a row that is not rendered through
core's `@private` `_runAfterValidatorAnswer()`, in the same task, right after the validator's answer released its
hold on the change's transaction** (`operationScope.hold()`):
run inside it, `setPage()`'s `runOperation('set_page')` joined the change, and UndoRedo recorded an empty
`change` step instead of `set_page` (pinned by the `undo step of its own` case of the same unit file).
`#getPageOfRow()` counts the row's position among the rows no other hiding map hides (one pass over the
visual rows) and finds the page whose `getState()` window holds it; a row another feature hides, a
`dataProvider` grid (the rows are one page), or a row already on the current page answers `false`, and
nothing changes. `setPage()` then announces the new page as any page change does, and the editor takes the
focus right after. Do not make a plain `selectCell()` or a scroll call it: a selection of a row on another
page keeps doing what it did.

It also reacts to `afterSetTheme` (a theme changes row heights, and `useTheme()` does not go through
`updateSettings`), `afterLanguageChange` (the pager's labels) and `afterDataProviderFetch`.

## `beforePaste` keeps the clipboard prefix when it overflows the page

`#onBeforePaste` truncates `pastedData` to the remaining rows on the current page
(`pastedData.length = remainingRowCount`). **Do not `splice(0, n)`.** That removes the head
and keeps the last *n* rows, so a mid-page paste of a long clipboard writes the suffix
(DEV-1119 / private #2861). The unique-value case in `__tests__/plugins/copyPaste.spec.js`
is the regression pin; the older case used identical letters and could not catch it.

**The paste start row is the selection, not `copyableRanges` (DEV-2935).** The hook's second argument
is the copy SOURCE, and `CopyPaste#onAfterSelectionEnd` stops refreshing it when `fragmentSelection: true`,
so it can point at the rows that were copied while the paste writes elsewhere. Clamping from it let a paste
near the end of a page spill onto the next one. `#onBeforePaste` reads
`getSelectedRangeActive().getTopStartCorner().row`, the cell `CopyPaste#populateValues` writes at, and
ignores the argument. Every existing pagination paste spec selects the destination right before pasting,
which refreshes the ranges, so none of them can tell the two sources apart; the pin is
`tests/e2e/pagination-paste-fragment-selection.spec.ts`, which copies, moves the selection and then pastes.

## Styling: the page-size select is the shared layer's native select

The page-size select is built by `createNativeSelect()` (`../../utils/ui/select/nativeSelect.ts`) from the
context `pagination.ts` passes in (`createUiContext()` on the plugin's event manager, and an id from
`createControlId()`, so `ui.ts` keeps no `hot` reference). Its fill, radius, hover and focus fills and the
arrow are the layer's rules on `.ht-field__control--select` and `.ht-select`
(`../../styles/components/ui/_select.scss`); `_pagination.scss` no longer styles the select or its box.
**Do not move the fill back onto the `<select>`.** A native `<select>` clips its own `background-color` to a
radius smaller than its `border-radius`, so its rounded corners stay unfilled (DEV-42); the box is a `<div>`
and fills them. The select fills the box exactly (asserted in `tests/e2e/pagination-select-background.spec.ts`).
Four things ride along:

- **The name comes from a visually hidden `<label>`** (`hideLabel: true`, the translated page-size phrase),
  not from `aria-label`. The visible `span.ht-page-size-section__label` stays as it was, because the host guard
  and the bar's text metrics rules address it. A language change rewrites the hidden label's text through the
  handle's `label`. The visible span carries `aria-hidden="true"` while `ariaTags` is on: the hidden label is
  exposed as text too, so without it a screen reader reading the page heard the phrase twice before the
  combobox (the `pagination` tree golden shows one text node, as before the move).
- **The box keeps `ht-page-size-section__select-wrapper` as a legacy alias**, and the arrow keeps
  `ht-page-icon` beside the layer's `SELECT_ARROW_ICON_CLASS_NAME`: `refreshIcons()` still calls
  `syncIcon(controlBox, 'ht-page-icon', 'arrowDown')`, which reuses the layer's element (one arrow after a
  `useTheme()`, pinned in `tests/e2e/icon-elements.spec.ts`). The box now sits inside a `div.ht-field`, so a
  host selector with a child combinator from `.ht-page-size-section` to the wrapper no longer matches (a
  migration step of 20.0).
- **`setDisabled()` is called only while the section is hidden** (`setPageSizeSectionVisibility`), so a
  disabled select is never rendered. That coupling is pinned by `__tests__/ui.unit.js` – keep it.
- **The `change` listener sits on the plugin's event manager** (the handle's `onChange()`), and the options are
  written with `setOptions()` and `setValue()`, never a `textContent = ''` rebuild.

## Icons are built once, not per render

`ui.ts`'s next/prev/first/last buttons and the page-size select arrow are real `<i class="ht-icon
ht-icon-<name>">` elements kept through an injected `syncIcon()` (bound to the grid in `pagination.ts`)
with the `ht-page-icon` slot class, built when the UI is constructed, not rebuilt on every draw. A theme
change doesn't go through `updateSettings()` (`useTheme()` bypasses it), so `#onAfterSetTheme` explicitly
calls `this.#ui?.refreshIcons()` — forgetting that hook leaves the pager showing the previous theme's icons
after a `useTheme()` switch. The refresh updates the same elements in place and does nothing unless the
theme's icons revision moved, so a color-scheme or density switch rebuilds nothing.

**Do not center the button icon with flexbox.** `_pagination.scss` makes the `.ht-icon` inside a
navigation button `display: block`, which sizes the button's content box to the icon exactly (what the
18.1 `::before { display: block }` glyph did) with no line box adding strut height. A
`display: inline-flex` button gives the same box, but under `forced-colors: active` Chromium kept
painting the disabled `GrayText` border on first/prev after they were re-enabled - the computed
`border-color` was already right, only the paint was stale. `tests/e2e/icon-elements-misc.spec.ts`
compares the button's paint after a page change with a fresh paint of it.

**The navigation button has a 24 px floor, and the icon is centered by auto margins.** The classic theme
draws a 12 px icon, so icon plus padding plus border came to 22 px, under the 24 px target WCAG 2.2 2.5.8
asks for. `_pagination.scss` sets `min-width` and `min-height` to `--ht-icon-button-hit-area-size` (24 px in
every theme; do not add a token for it). A block icon sits at the inline start of a wider button, so the
`.ht-icon` carries `margin-inline: auto`, which centers it in both directions of text without making the
button flex. The sheets bar buttons have the same floor (`_sheets-bar.scss`). Pinned by
`tests/e2e/bar-button-target-size.spec.ts`: first and previous are disabled on page 1, so the spec pages
forward first, as axe skips disabled buttons.

## The navigation buttons are shared ghost buttons with the bar's own look

First, previous, next, and last are built by `createButton()` (`../../utils/ui/controls/button.ts`) as ghost
icon-only buttons (`NAVIGATION_BUTTONS` in `ui.ts`), with the legacy `ht-page-navigation-section__button` and
`ht-page-<name>` classes passed as `className` and the slot class as `iconClassName`. Clicks go through the handle's
`onActivate()`, which skips a disabled button, so `updateState()` sets the native disabled flag with `setDisabled()`
and still writes the `--disabled` class and `aria-disabled` itself. The look stays the bar's: the
`&__button` rules in `_pagination.scss` set the colors, border, padding, and radius, and they reset two things
the ghost button imposes with no other rule to override it. `inline-size` and `block-size` go back to `auto`
(the ghost icon-only box is a fixed square of the hit-area token, which dropped the border box to 24 px), and
`:focus` sets `outline: none !important` (the ghost focus outline is `!important`; the pager marks the focus with
its border). Drop either reset and the buttons change size or draw a second focus ring. `refreshIcons()` passes
`BUTTON_ICON_CLASS` as the icon's `className`, because a re-sync rewrites the icon's classes. Pinned by
`tests/e2e/bar-icon-buttons-shared-control.spec.ts` and `__tests__/ui.unit.js`.

## Styling: the label spans declare their own text metrics

`ht-page-size-section__label` and `ht-page-navigation-section__label` are `<span>`s. They declare
`font-size`, `line-height`, `font-weight`, `letter-spacing`, and `font-family` as `inherit` in
`_pagination.scss`, through `@include mixins.inherit-text-metrics` (`src/styles/utils/_mixins.scss`).
Without a declaration of their own they only inherit from `.ht-pagination`,
and a host page rule as plain as `span { font-size: 20px }` beats inheritance – the labels grew while the
rest of the bar kept the theme token (the buttons and the select are not spans, and they declare
`font-size: inherit` for a different reason: resetting native control fonts). `inherit` rather than the
token keeps a user's own override on the bar working – one that beats the bar's
`.handsontable.ht-pagination` (0,2,0), for example `div.handsontable.ht-pagination`. The trade: the guard
sits at (0,3,0), so a user rule on the label class itself (`.ht-page-navigation-section__label` or
`.handsontable .ht-page-navigation-section__label`) that used to apply now loses. Their box (padding,
margin, border, height) is guarded separately, at element level (0,0,4), in
`src/styles/base/_host-guards.scss`, so a host `span { padding: 12px }` cannot make the bar taller while a
user's `.ht-page-size-section__label { padding: 2px }` still applies. Any new text-bearing span added to the bar needs the
mixin and an entry in that guard list; `tests/e2e/host-span-styles.spec.ts` pins the existing ones.

## Server-backed paging is read live, not updated

`#isDataProviderActive()` calls `hasExternalDataSource` on every check rather than being cached, because `updateSettings({ dataProvider })` never carries `pagination` in the payload, so it never reaches this plugin's own `updatePlugin()` — a view switch between a server-backed view and a local one is the everyday case.

For the same reason, `#computeAndApplyState()` drops `#serverSideTotalCount` whenever it finds no DataProvider backing the grid. Without that, a `dataProvider` removed and added again through `updateSettings()` pages by the old server's total until the new `fetchRows` lands, and keeps it if that fetch fails.

That drop happens only when the compute runs, and removing `dataProvider` without new `data` triggers none of its triggers (no Pagination update, no index cache update). DataProvider therefore calls the internal `_syncDataProviderRemoval()` (`@private`) once no complete `dataProvider` backs the grid (a real disable, or an update to an incomplete config), which runs the compute without rendering, so the pager counts the rows the grid holds and a page past the last one clamps. It does nothing while this plugin is disabled (a compute there runs a batch with its execution hooks), before the grid is built (`hot.view`: a `beforeInit` listener has no data map to count), and while `isDataLoadPending()` answers `true` (the configure step of `_applySettingsAndData()`): that load recomputes the pages against the new rows, and clamping against the rows being replaced first put a grid on page 1 where `updateSettings({ dataProvider: null, data })` keeps page 3 of 25 rows. Not `isDataWorkDeferred()`, which stays `true` after the load, so a removal from an `afterLoadData` listener kept the server total. Pinned by `../dataProvider/__tests__/dataProviderDisablePagination.unit.js`.

## The server total belongs to the view it came from

DataProvider calls the internal `_resetDataProviderTotal()` (`@private`, not API; a no-op while this plugin is disabled) before its owner changes the view the grid shows, which drops `#serverSideTotalCount`. It has to happen before the change, not after: the change itself renders, and the pager must not show the previous view's total for that frame. A view shown again replays its own total through `afterDataProviderFetch`; one fetching for the first time, or showing a failed first fetch, has no response yet and would otherwise page by the previous view's total. This plugin never listens to an owner plugin's hooks; `test/__tests__/releasedPluginsViewAgnostic.unit.js` fails if its source names the owner plugin or its hooks.

`revertPageSizeTo(previousPageSize, previousPage?)` puts the page back too when the caller passes one, without firing `afterPageChange`: the attempted size moved `#currentPage` through the silent clamp in `#computeAndApplyState()`, which fired no page hook and counted no page choice, so the restore assigns `#currentPage` directly rather than through `#setCurrentPage()`. DataProvider passes the page of the rows still shown after a failed page-size fetch (`../dataProvider/AGENTS.md`).

The page and page size describe a view too. After a view change to a view that has no response yet, DataProvider calls the internal `_resetDataProviderPage()` (`@private`, a no-op while disabled), which puts `#currentPage` and `#pageSize` back on the configured `initialPage` and `pageSize` so the view's first fetch asks for those. It fires no page hook (`afterPageChange`/`afterPageSizeChange` would make DataProvider fetch at once with the query of the view that was left), and it recomputes the pages: `#setPageSizeValue()` replaces the strategy, and an uncalculated one reports 0 pages. The recompute clamps the page against the rows the grid holds before the response (none, so page 1 of 1), which is why it returns the configured `initialPage` and DataProvider puts that page into the query itself, the same split a plain grid's first fetch has (its query is derived before Pagination's `init` recompute clamps the pager). The response then brings the page, page size, and total in through `afterDataProviderFetch`.

## The pager announces a page change, not a recompute

`#computeAndApplyState()` runs on load, on every index cache update (a filter, a hidden row), on every render
with `pageSize: 'auto'` (so on every edit), on a language change and on every `updatePlugin()` (any
`updateSettings()` that carries `pagination`). It used to announce "Page X of Y" every time, so a screen reader
heard the page after actions that did not change it, and the announcer's 100 ms debounce let that message
replace the one the grid had just announced. Now `#recordPageState()` compares the page and the page count
(numbers, not the translated label, so a language change stays silent) with the pair stored in
`#announcedPageState`, and the UI announces only when `updateState()` gets `announcePage: true`. Five rules:

- **The pair lives in the plugin, not in `PaginationUI`.** `updatePlugin()` destroys the UI and builds a new one,
  so a memory in the UI would start over on every update and miss a real change that arrives through settings
  (a React app changing its `pageSize` prop). The pair survives `updatePlugin()` and is cleared on a real disable
  (`!#isUpdatingPlugin`, the same split as `#appliedInitialPage`) and in `destroy()`.
- **The first state after enable is recorded silently**, so the rows present when the plugin is enabled announce
  nothing (the tree goldens of `pagination`, `select-editor` and `data-provider-sheets-bar` hold an empty live
  region at rest). Data loaded later that changes the page count is a change, and announces once.
- **With a DataProvider and no row total yet, the state is not recorded.** The pages are counted from the rows the
  grid holds until the response brings the total, so that count is provisional: the load stays silent and the
  response's state is recorded as the first one. While the total is known, a page turn announces once, on the
  `setPage()`, and the response that confirms it adds nothing. `enablePlugin()` drops the total on every
  `updatePlugin()` too, so until the next response the pages are counted from the rows held. Most turns are then
  clamped back to the page shown (the rows held fill one page), so no fetch starts and nothing is announced. Only
  an update that lowers `pageSize` below the rows held leaves another page to turn to, and that turn is announced
  when its response lands, still once. A view change
  drops the total (`_resetDataProviderTotal()`), so the states before the new view's response are skipped too,
  and the response is compared with the pair the previous view left: one announcement when the page or the count
  differs, none when they match. The sheets bar announces the switch in the same polite region, so when both
  land within the announcer's 100 ms, the one written last is read.
- **With `pageSize: 'auto'`, a count taken before the first render is not recorded either.** An index cache
  update at init (an initial `columnSorting` config) recomputes against a viewport nobody measured, and the
  first render counts the pages again; recorded, the first count made the load announce on `horizon`. The test
  is `!view._wt.drawn`, except in the recompute `#onAfterViewRender` makes: Walkontable fires
  `afterViewRender` before it sets `drawn`, so that recompute is told apart by `#internalRenderCall`, which is
  set right before it.
- **The first state stays open to layout recounts for 100 ms.** A measured first count can still move with nobody
  acting: a grid built hidden (a closed tab, a collapsed panel) and shown later renders first against the root height
  core wrote while the bar measured 0px, counts the pages, and core's slot observer subtracts the bar in the same
  frame and renders again with one page more. So recording the first state opens a window
  (`#firstStateSettling`, `FIRST_STATE_SETTLE_DELAY`, the announcer's own delay), and a recompute that only follows
  the layout inside it (the render-driven recount of an `'auto'` page size, an index cache update that changed no
  index; both pass `followsLayout`) replaces the first state silently. The window closes on its timer or on any
  recompute with a cause of its own (a page or page size change, a settings update, a filter, sort, hide or trim, a
  data load, a DataProvider response). After that, every recount compares: a height change, a window resize, or an
  edit that wraps text announces the new count once. Do not widen it into "silent until the first user action": that
  version kept a visible grid silent on every one of those changes. The timer checks a token, so a timer left by an
  earlier enable cannot close a later window. The cost: a recount that lands more than 100 ms after the first state
  with nobody acting (a slow AutoRowSize pass on a large grid) still announces once.

**The page goes to the polite live region** (`announce(…, 'polite')` in the UI's `a11yAnnouncer` closure): it is a
status message, and an assertive one cut off whatever the screen reader was saying. The polite region is shared
with every other status message, and a later write inside the announcer's 100 ms replaces the earlier one. So when
the page message and another status message land in one window, only the later one is read. The known cases (in
the first two the page message is the one lost):

- A DataProvider response that ends a loading state EmptyDataState announced. This plugin's
  `afterDataProviderFetch` listener runs first (`orderIndex` -1) and announces the page; EmptyDataState's runs
  after it and writes "Data loaded".
- With `pageSize: 'auto'`, a keyboard row resize (`utils/manualResize/resizeGesture.ts`, the new size), a sort
  made by the user (ColumnSorting's sort order) or a column group collapse that rewraps rows
  (CollapsibleColumns). Each renders first, `#onAfterViewRender` recounts and announces the page, and the
  feature then announces its own result. Only a change of row heights that moves the page count makes the
  page message at all, so the sort and the collapse cases are rare.
- A page turn written within 100 ms after core's selection announcer (`core/selectionAnnouncer/`) wrote a
  selection: here the page message comes second and replaces the selection message. It needs a pager the user
  reaches without moving the selection (another grid's, or one in a `uiContainer`), so it is rare.

That is accepted (one message per window, and the pager's label and the selected cells still show what was not
read). Do not move the page back to the assertive region to keep both.

Pinned by `tests/e2e/pagination-announcements.spec.ts` (every case also asserts the assertive region stays empty),
`__tests__/announcePoliteness.unit.js` (the politeness the plugin passes to `announce()`) and the announcement
cases in `__tests__/ui.unit.js`.

## Where to look next

- The plugins it hard-conflicts with: `../nestedRows/AGENTS.md`, `../mergeCells/AGENTS.md`.
- The plugin `'auto'` depends on: `../autoRowSize/AGENTS.md`.
- Server-backed paging: `../dataProvider/AGENTS.md`.
- Trimming rather than hiding: `../trimRows/AGENTS.md`; tiers: `../../../.ai/INDEX-MAPPING.md`.
- Layout slots: `../../core/layout/`.
- Plugin contract, lifecycle, priorities: `../base/AGENTS.md`.

## Testing

- `npm run test:e2e --prefix handsontable -- --testPathPattern='pagination'`
- `npm run test:unit --prefix handsontable -- --testPathPattern='pagination'`
- `npm --prefix tests run test:e2e -- e2e/pagination-pager-states.spec.ts`: the pager on the visual
  suite's `/pagination-demo` data, on every theme and bundle: the buttons, the counter, the disabled
  states and the focus hand-off, the RTL mirror, a page size changed on a filtered, sorted grid, and the
  auto page size filling each page of a 450 px grid and of a grid the window scrolls.

`__tests__/conflictingOptions.spec.js` pins the hard-conflict behavior, and `__tests__/strategies/`
covers the two page-size strategies. There are also `hooks/`, `methods/`, `options/`,
`keyboardShortcuts/`, `plugins/`, `selection.spec.js` and `ui.spec.js`.

**Measure "the next row would not fit" on the next page, not with `getRowHeight()`.** The auto strategy
starts a new page once a row's height would bring the page's total to the viewport's height
(`autoPageSize.ts`). Read back after paging, `hot.getRowHeight()` of a row the plugin hides reports the
theme's default row height (29 px on `main`) rather than the height the strategy used, so a "page is
full" check built on it passes or fails by accident. The Playwright spec pages forward and takes the
first rendered row's height instead.

## Page state applied ahead of its data waits for `onDataReady()`

While core's `_applySettingsAndData()` applies settings ahead of their data (`isDataWorkDeferred()`,
`../base/AGENTS.md`), `updatePlugin()` leaves `#refreshUI()` to `onDataReady()`. Run before, it clamped the
declared `initialPage` against the rows the grid still held (or none, before the first load) and rendered
them under the new configuration.

## `PaginationSettings` lists the keys `validateSettings()` accepts

`src/settingsSchema` reads the exported `PaginationSettings` interface in `pagination.ts` as the full key list of the
`pagination` object, and reports any other key as `unknownOption`. The plugin itself does not use the interface for
anything else. A key the plugin starts to read must be added there in the same change, with a type that accepts every
value the plugin tolerates, or a valid configuration is flagged.
