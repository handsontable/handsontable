# EmptyDataState plugin — the "no data" placeholder

The `emptyDataState` plugin shows a message in place of the grid body when there is nothing to display.
Read this before touching `emptyDataState.ts` or `ui.ts`.

## Root instances only

`isEnabled()` is `isRootInstance(this.hot) && !!getSettings()[PLUGIN_KEY]`, like `../dialog/`,
`../notification/` and `../loading/`.

## It installs into `ht-grid`, and into the Walkontable holder

Two placements, for two purposes:

- The message container goes into the **`ht-grid` container**, which it overlays. That is a fixed internal
  element, not a user-orderable layout slot — see `../../../AGENTS.md` for the distinction.
- A placeholder element is appended into `view._wt.wtTable.holder`, so it scrolls with the table.

Because `ht-grid` holds the grid *and* the empty-data state, the two are siblings, not nested.

## The overlay is sized on show, not only after a render

`#updateLayout()` runs `updateSize()` and `updateClassNames()`, and it runs from `afterRender` and from
`#show()`. The second one matters because the loading overlay turns on from `beforeDataProviderFetch`,
outside any render. Sized only after a render, the overlay kept the size it had the last time it was on
screen until the fetch finished, so a grid resized in between got an overlay that spilled over the pager
and the sheets bar tabs (and swallowed their clicks) or covered only part of the grid. Pinned by
`tests/e2e/empty-data-state-loading-size.spec.ts`, which compares the size on show to the size a render
gives, so it holds on every theme.

Do **not** add a resize to the branch of `#toggleEmptyDataState()` that switches an overlay that is ALREADY
visible into loading. It cannot change the size: `updateSize()`'s `isLoading` flag only reaches the width
through the `cols === 0` case, and it is only ever true with `cols > 0`. It runs on every
`afterRow/ColumnSequenceCacheUpdate` during a fetch's `loadData()`, so a resize there only buys a forced
reflow per index update (measured: six per fetch) and a line no test can pin.

## Pagination keeps the same 150 px open when this plugin is off

`MIN_HEIGHT` (`ui.ts`) is the height of the placeholder this plugin appends into the holder. The pagination plugin
appends an identical one for a free-height grid with no rows (DEV-1103) and steps aside while this plugin is
enabled, so the pager sits at the same place either way. Change `MIN_HEIGHT` and `EMPTY_BODY_RESERVE_HEIGHT` in
`../pagination/ui.ts` together, or toggling this plugin moves the pager.

## The overlay height is capped at the root's own box

`computeEmptyDataStateHeight()` starts from `view.getWorkspaceHeight()` / `getViewportHeight()`, which the
engine measures on the trimming container. With `height: 'auto'` inside a container that clips its
overflow and holds more than the grid (a docs example: the padded preview, the `overflow: hidden`
wrapper, the toolbar), that container is taller than the grid, and the overlay used to take its height
and cover whatever sits below the grid.

The result is therefore capped at `hot.getTableHeight()` (the root's `offsetHeight`) minus the header row
the overlay starts under **and minus `scrollbarSize`**. The root's box includes a horizontal scrollbar, so
without that term the cap covers the scrollbar and the user cannot scroll the columns of an empty grid.
A fixed pixel height is unaffected, because the cap is not smaller than the value the engine returned
there. A root with no box (hidden) is left uncapped.

Pinned by `tests/e2e/empty-data-state-clipped-container.spec.ts`, which needs the clipping ancestor (a
plain page lets the window own the axis and never takes this path), and by
`empty-data-state-clipped-container-scrollbar.spec.ts`, which drops `--hide-scrollbars` because a
zero-width scrollbar cannot show the defect.

## The `message` option accepts three shapes

`string` | `function` | a record. `SETTINGS_VALIDATORS` accepts all three plus `undefined`, and the plugin
normalizes: a bare string becomes the title, an absent value becomes the default message object. After that
normalization the value is a record, which is why the later code reads it as one — the union is narrowed by
the checks above it, not by a cast.

## The element that takes the focus is a named group (DEV-4001)

With no buttons, `getFocusableElements()` returns the message wrapper (`emptyDataStateInner`), so a Tab
stop lands on a `div`. A bare `div` has no role in the accessibility tree, and NVDA with Firefox read it as
`section` with no text. With `ariaTags` on (read once, when the UI is built), `updateContent()` makes it
`role="group"` and names it with `aria-labelledby` pointing at the title and the description together.
Both ids go in the name, not the description in `aria-describedby`: a reader that skips descriptions on
arrival would speak half the message. The ids are `${hot.guid}-ht-empty-data-state-title` and `-description`,
so two grids on a page never share one; the reference to a part the message lacks is left out. The role and the name are written only while no button is rendered (`isLoading` or no `buttons`) and the message has a title or a description (`buttons: []` with neither leaves plain content, not an unnamed group): with buttons, `getFocusableElements()` returns the buttons, the wrapper is plain content, and a name on it would make a reader speak the message twice. The loading
message is the same element, so it keeps the role next to `aria-busy`. Pinned by
`tests/e2e/empty-data-state-focus-role.spec.ts` and `__tests__/ui.unit.js`.

## A slow fetch is announced, politely, when it starts and when it loads (DEV-4011)

`#setLoadingActive()` schedules the announcement (`#scheduleLoadingAnnouncement()`,
`LOADING_ANNOUNCEMENT_DELAY`, 500 ms, through `_registerTimeout`): the loading title, through
`htmlToPlainText()`, to the polite region of `utils/a11yAnnouncer.ts`. The overlay appears without a focus move (a sheet switch that
starts a fetch leaves the focus on the sheet tab), and the message group is not a live region, so no reader
said the grid was loading. Four conditions, read when the timer fires:

- **The same fetch still loads.** `#loadingStarts` counts the starts, and a timer runs only for the latest
  one while `#loadingActive` is set, so a fetch that ended before the delay, and the timer of a fetch that
  ended when the next one started, say nothing. A fast poll is quiet.
- **The overlay is visible.** `#toggleEmptyDataState()` can leave it hidden.
- **`ariaTags` is on.**
- **The grid listens** (`hot.isListening()`). A grid that loads while the user is elsewhere on the page
  stays quiet, and so does the first load of a page.

The delay is what keeps a polling application from announcing on every poll, and from making core's
selection announcer stand aside (an announcement drops the message of a selection made just before it). A
fetch made with `skipLoading: true` shows no overlay and announces nothing: DataProvider's own sort and save
refetches use it.

**The end is announced when the start was** (`#isLoadingAnnounced`), with `EMPTY_DATA_STATE_LOADED` ("Data
loaded"), from `#clearLoadingActive(…, true)`, which only `afterDataProviderFetch` passes. A sheet switch that
starts a fetch leaves the focus on the sheet tab, so no cell is read when the rows arrive. A failed fetch, an
abort, and a view change end the loading without it: the error has its own notification. `updatePlugin()`
keeps `#isLoadingAnnounced` with the loading flag.

The announcement reads the title `#update()` kept (`#loadingTitle`), so a `message` function is not called
again for it. Pinned by `__tests__/loadingAnnouncement.unit.js` and the keyboard case in
`tests/e2e/data-provider-sheets-bar.spec.ts`. Not proven locally: what each screen reader says, which
only the screen reader run shows.

## Button types go through `helpers/uiButton.ts`

`isButtonType()` / `resolveButtonType()` are used at the render site **and** in `SETTINGS_VALIDATORS` — same
rule as `../dialog/AGENTS.md`, which spells out why duplicating `['primary', 'secondary']` inline caused a
drift between the two.

The template leaves `emptyDataStateButtons` empty: `updateContent()` appends one `createButton()` handle per
button, wired with `onActivate()`, and destroys the handles it drops on every update and in `destroy()`: the
plugin's `EventManager` keeps each listener in its owner's `eventListeners` list until it is removed.

Titles go through `htmlToPlainText()` (`helpers/string.ts`) and are set as `text:` on a `TemplateSpec` in
`ui.ts` — DEV-2617 removed this plugin's HTML sinks. The helper is `stripTags()` plus character-reference
decoding, so the surface renders what it rendered when it still wrote through `innerHTML`, and it inherits
that limit (`'5 < 10 rows'` → `'5 '`). Acceptable for library-authored copy, never for a user's header or
cell value. `../dialog/` uses the same helper — keep the two together.

## The horizontal wheel handler exists because the body is replaced

With the placeholder overlaying the grid, the table's own scroll handling no longer receives the wheel, so
`#onMouseWheel` forwards horizontal deltas to `view.setTableScrollPosition()`.

Two details:

- **`wheelDeltaX` is non-standard** (Safari). It is the fallback when `event.deltaX` is `NaN`, and the sign
  is inverted (`-1 * wheelDeltaX`).
- **Only forward when the table actually has a horizontal scroll and is not window-scrollable**
  (`hasHorizontalScroll() && !isHorizontallyScrollableByWindow()`), then `preventDefault()`. Without those
  guards the page stops scrolling.

## It owns a shortcut context, and it INHERITS the grid's

`#show()` activates the plugin's focus scope, and the focus scope manager switches the shortcut manager to
`plugin:emptyDataState`. The manager runs the **active context only** — `handleEventWithScope()` in
`../../shortcuts/manager.ts` — and `runGlobalScopedShortcuts` is no escape hatch, because both this context
and `grid` are `table`-scoped. The plugin shipped with that context empty, so every grid shortcut was dead
for as long as the overlay was on screen. That is DEV-53: undo, redo and select all all died.

The scope therefore declares `fallbackShortcutsContextName: GRID_SCOPE`. The manager walks that chain when
it dispatches a key, so the overlay answers **everything the grid answers**, including shortcuts added to
the grid after this file was written. Listing keys here instead would rot silently — the first design did
exactly that, with two `forwardToContext` entries, and it was rejected for this reason.

Select all is the one shortcut this plugin still registers itself, and it is an **override**, not a gap:
the grid's own `Control/Meta+A` is guarded on `isDefined(getSelected())`, and the overlay starts with
nothing selected, so the inherited one is silently inert exactly when it is needed — with every column
hidden, where selecting the data is the only route back to a context menu.

Do **not** guard the override on `isVisible()`. The context being active is the guard; a second one only
adds another way for the shortcut to go dead.

It **is** guarded on `!hasRenderedCells()`, and that one is load-bearing. The override exists for the case
where the grid draws nothing, so the grid's own entry cannot work. While a DataProvider fetch covers a grid
whose cells are still DRAWN, the grid's entry is the right one to answer, and it refuses — selecting every
cell there would put the selection on cells the user cannot see, which is the very move the arrow keys are
refused under the same overlay (see `keepCoveredCellsUnselectable()` in `../../shortcuts/guards.ts`).
Measured before that guard: `Ctrl`+`A` during a fetch selected the whole 8×6 grid under the overlay.

**The safety half of this lives in `../../shortcuts/guards.ts`, not here.** Inheriting is only safe because
every grid shortcut that reads or writes cell CONTENT calls `canAccessCellContent()`, and that helper asks
two things: are cells drawn, and is anything covering them. **This plugin needs the second one**, which is
why the scope declares `coversGridBody: true`. The overlay is not only shown when the grid is empty - the
`#loadingActive` branch of `#toggleEmptyDataState()` shows it over a FULLY RENDERED grid while a
DataProvider fetch runs, and there the drawing check answers `yes` on its own. Measured: `Delete` wiped the
whole dataset under the loading overlay. Without it, the `Ctrl`+`A` above hands the user a selection over hidden data and
`Delete` blanks the whole dataset — measured, 40 cells, on a grid whose columns were all hidden. If you add
a destructive shortcut to the grid context, from anywhere, guard it with that helper; every inheriting
overlay depends on it. `Tab` carries the same guard for the opposite reason: the grid's tab-navigation pair
calls `preventDefault()` whenever a selection survives, which used to trap the user inside the overlay.
**A typed character is not a shortcut, and `EditorManager#onAfterDocumentKeyDown` checks `isGridBodyCovered()`
itself.** A printable key opens the editor from that document listener, which no shortcut guard reaches, so
before the check a key pressed under the loading overlay (cells drawn, selection laid by the API) opened an
editor on a covered cell. Pinned by `tests/e2e/empty-data-state-shortcuts.spec.ts` ("does not let a typed
character open an editor under the loading overlay").

## The shortcut context rolls back in the scope manager, not here

Calling `deactivateScope(PLUGIN_KEY)` (`../../focusManager/scopeManager.ts`) restores the shortcuts
context this scope displaced when it was activated — the name is captured on the scope itself, so nesting
unwinds in order, and the rollback is skipped when something else (an open editor) took the context over
meanwhile.

**Only that EXPLICIT call restores.** A deactivation driven by a focus event leaves the context alone, and
that asymmetry is load-bearing in both directions. `sheetsBar` needs it: it disables its own scope while
its menu is open, so rolling back there hands the keyboard to the grid and kills every command in that
menu (all six Playwright legs went red on this). And this plugin needs the other half: opening the context
menu already deactivated the scope by the time `#hide()` runs, so the explicit call restores even when the
scope is no longer the active one, and the implicit path keeps the displaced name for it to find.

Do **not** add a second rollback in `#hide()`. There used to be one, hardcoded to `grid`, and two rollbacks
that can disagree is worse than the bug it fixed. The bug is worth remembering: deactivation used to leave
the context alone, so only a later focus or click event reaching `processScopes()` rolled it back. Undoing
a full row removal from the context menu fires neither, so the grid came back full of data, looking
completely normal, with every shortcut dead until the user clicked a cell.

`disablePlugin()` is the same story through a different door: `unregisterScope()` deactivates an active
scope before destroying it, which is what rolls the context back when `updateSettings({ emptyDataState:
false })` turns the plugin off while the overlay is up.

`updatePlugin()` re-activates the scope only when it was the ACTIVE scope before the update. Doing it
whenever the overlay happens to be visible steals the keyboard from wherever the user really is - an open
modal dialog owns the active scope over an empty grid, and any `updateSettings` call took it away.

Two explanations for why only the context-menu path broke were measured and are **both wrong**, so do not
reach for either when changing this: it is not which branch `#hide()` takes (the `updateData` path takes
the `importSelection` branch too and recovers), and it is not where focus lands (in the broken path
`document.activeElement` is a `TD` inside the grid and the context is still stuck).

## Selection on hide

`#show()` captures the current selection through `selection.exportSelection()`. `#hide()` restores it with
`selection.importSelection()` and re-renders, so the selection the user had comes back when data arrives.

Only when nothing was captured — no ranges — does it fall back to selecting `(0, 0)`, and there **scrolling
is suppressed**. That is deliberate: a scroll-into-view on an arriving dataset would jump the viewport.
Either way, `afterEmptyDataStateHide` fires last.

**A `loadData()` drops the captured selection** (`#onBeforeLoadData`). The coordinates addressed the
replaced rows, and restoring them put a selection on unrelated cells of the new data; under the sheets bar
a sheet the user never visited opened with the departing sheet's selection. When a selection was captured,
the drop also sets `#isSelectionDataReplaced`, and the hide after it then leaves the selection alone, as
`#hide(false)` does for a view change: neither the old cells nor the first cell belong to the new data, and
a sheet switch opens a never-visited sheet with nothing selected. Only a hide with nothing captured (a grid
built empty) still takes the `(0, 0)` fallback. Two loads keep it, on purpose. One made while `hasExternalDataSource`
answers `true`: a server-backed grid replaces its rows with `loadData()` on every page, sort and filter,
and restoring the selection is how the user keeps it there. Ask the core hook, never the plugin behind it
(`releasedPluginsViewAgnostic.unit.js`). And `updateData()`, which keeps the dataset's state by design
(the wrappers send it on re-render), is not listened to at all.

**A sheet switch is a view change, not a load** (`_runViewChange()`, `@private`, which the sheets bar wraps
around its switch). A hide during it is `#hide(false)`, so it never takes the `(0, 0)` fallback: leaving an
empty sheet with its overlay up for a never-visited sheet selected A1 there, because the empty sheet had
captured nothing. When the switch ends with the overlay shown, the overlay keeps the arriving sheet's
selection for its own hide. Do not mark every load under a visible overlay as replaced instead: an empty
grid plus `loadData()` must still select A1 (`emptyDataStateLifecycle.unit.js`). Pinned by
`tests/e2e/sheets-bar-empty-data-state.spec.ts`.

**`disablePlugin()` forgets the overlay**: `#isVisible` goes to `false` and the captured selection to
`null`, like `destroy()`, and no hide hook fires. Left as they were, `isVisible()` answered `true` for a
disabled plugin, and the next enable over rows ran `#hide()`: a phantom `afterEmptyDataStateHide` and a
forced `selectCell(0, 0)`. `updatePlugin()` saves that state before its own disable and puts it back before
the enable, so an update of the options keeps a visible overlay visible without a hide or show hook.
**`#loadingActive` is part of that state.** `disablePlugin()` clears it, and an update that did not put it
back dropped the loading overlay mid-fetch: "No data" over 0 rows, nothing over rows, and the fetch's
`afterDataProviderFetch` then had no loading state left to clear. A sheet switch that re-sends an
`emptyDataState` object took the same path. A new piece of overlay state belongs in that save and restore.
Pinned by `__tests__/emptyDataStateLifecycle.unit.js` and `../dataProvider/__tests__/dataProviderLoadingSettle.unit.js`.

## Where to look next

- Sibling overlay surfaces and the shared button-type rule: `../dialog/AGENTS.md`,
  `../notification/AGENTS.md`, `../loading/AGENTS.md`.
- A failed DataProvider fetch hides the loading overlay only when the hook's third argument, `isVisible`, is not `false`. A request made for a view the grid no longer shows can fail while the view on screen still waits for its own fetch; clearing on that failure dropped the overlay mid-fetch.
- **A replayed DataProvider response does not hide the loading overlay.** `afterDataProviderFetch` hides it for a loaded response only; a payload with `isRestored: true` (`DataProvider#_restoreFetchResult()`) is left alone. A replay brings back rows the grid already shows, and it can run while a fetch of the same view is still loading (the owner replays the view's last response before it waits for that fetch), so hiding there took the overlay off a fetch still in flight. When no fetch runs, the view change has already hidden the overlay through `_syncDataProviderLoading()`. Pinned by `__tests__/dataProviderReplay.unit.js`.
- **This plugin knows nothing about the view that changed.** When DataProvider's owner changes the view the grid shows, no fetch hook fires, so DataProvider calls the internal `_syncDataProviderLoading(isLoading, isViewChange)` (`@private`, not API) with its own `isFetching()`, also after releasing a context (an aborted fetch fires no hook). It does nothing while this plugin is disabled — the default — because `#show()` activates a focus scope that only exists while the plugin is enabled. The call exists because a fetch left running for another view must not keep the overlay up, and a view whose fetch still runs must show it again. A view change (`isViewChange: true`) also re-homes the selection `#show()` stashed: while the overlay stays up, the stash becomes the arriving view's selection (the owner restored it before the sync runs), and when the change hides the overlay, `#hide(false)` restores nothing — no `importSelection()` and no `selectCell(0, 0)` fallback. The stash otherwise belonged to the view that was left, and hiding pasted that view's selection over the arriving one, or reset it to the first cell. Never listen to an owner plugin's hooks here; `test/__tests__/releasedPluginsViewAgnostic.unit.js` fails if this directory's source names the owner plugin or its hooks.
- Where the message usually comes from on a server-backed grid: `../dataProvider/AGENTS.md`.
- Layout slots vs fixed internal elements: `../../core/layout/`.
- Plugin contract, lifecycle, priorities: `../base/AGENTS.md`.

## Testing

- `npm run test:e2e --prefix handsontable -- --testPathPattern='emptyDataState'`
- `npm run test:unit --prefix handsontable -- --testPathPattern='emptyDataState'`
- `npm --prefix tests run test:e2e -- e2e/empty-data-state-shortcuts.spec.ts`
- `npm --prefix tests run test:e2e -- e2e/empty-data-state-layout.spec.ts`: where the panel sits against
  the headers and the root for a fixed height, `height: 'auto'`, no height, no columns and RTL, and the
  keyboard path to the no-results state. The buttons row is a sibling of `__content`, so the spec centers
  the title's text, the description's text and the Reset filters button one by one, and the panel's
  content vertically on the union of the two rows.

`__tests__/` splits into `hooks/`, `methods/`, `options/`, `keyboardShortcuts/`, `plugins/` plus
`ui.unit.js`.

The shortcut behavior is pinned by the Playwright spec, not by `__tests__/keyboardShortcuts/`: it needs a
real context menu and real key events, and the legacy suite is frozen.

## The overlay first appears in the ready step

At init `enablePlugin()` runs before the view exists, so its own toggle does nothing. `onGridReady()`
(`../base/AGENTS.md`) toggles once after each enable or update, before the next render, so at init the
overlay is shown before the `init` hook and drawn by the first render. It replaced an `afterInit` listener
that showed it after the first render and then rendered a second time. The step toggles only when the enable
ran without a view (`#toggleOwed`): on a live grid the enable toggles itself (or leaves it to `onDataReady()`),
and a second toggle there only read the view counts again on every settings update a wrapper sends. Pinned by
`__tests__/readyStep.unit.js`.

## The enable-time toggle waits for `onDataReady()` when settings arrive ahead of data

While core's `_applySettingsAndData()` applies settings ahead of their data (`isDataWorkDeferred()`,
`../base/AGENTS.md`), `enablePlugin()` leaves `#toggleEmptyDataState()` to `onDataReady()`. Run before, it
showed the overlay and took the keyboard for a grid about to receive rows.
