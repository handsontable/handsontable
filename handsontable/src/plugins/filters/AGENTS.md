# Filters plugin — landmines

This subsystem mixes physical and visual column indexes across an API boundary. Get the boundary wrong and filters silently corrupt themselves after a column move. Read this before touching `filters.ts`, `conditionCollection.ts`, or the components under `component/`, `condition/`, and `menu/`.

## Index-coordinate contract (the core trap)

- **The panel's class names are one BEM block, `ht-filters-panel`, beside the legacy 19.x names, and `classNames.ts` is their one source.** The section is `fieldset.ht-menu__section.ht-filters-panel`, its parts are `__condition` (`--bordered`), `__operators`, `__values` and `__actions`, and the controls are `__label`, `__select`, `__input`, `__input-icon`, `__operator-option`, `__operator-icon`, `__value-filter`, `__search`, `__selection`, `__select-all`, `__select-none`, `__button` (with `--ok` and `--cancel`). The list of conditions is `ht-filters-condition-list`. Every element keeps its 19.x name too (`LEGACY_*`: `htFiltersMenuCondition`, `htUISelect`, `htUIInput`, `htUIRadio`, `htUIButton`, `htFiltersConditionsMenu`, ...): legacy names, kept for good with no warning (no removal date). A button's wrapper is `__button` and carries the 19.x `htUIInput` only, never `__input`. **The form-control styles read both names** (`:is(.htUIRadio, .ht-filters-panel__operator-option)` in `form-elements/_radio.scss`, and the same in `_input.scss`, `_button.scss`, `_select.scss`, `_filters.scss` and the host guard): the 19.x names also style markup an application builds with them, and a stylesheet that read the new names only left that markup unstyled. The layout rules of the panel's parts (`_filters.scss`: label, condition, values, operators, selection, select all and none, actions) read both names the same way, for the same reason. A new part or control adds both names in `classNames.ts`. The table of names is in the 20.0 migration guide. Pinned by the class-name case of `__tests__/panelSection.unit.js` and `tests/e2e/legacy-control-classes.spec.ts`.
- **Public `Filters` methods take VISUAL column indexes.** `addCondition()`, `removeConditions()`, `clearConditions()`, and `getSelectedColumn()` accept visual indexes and convert internally with `this.hot.toPhysicalColumn()` before touching state. Keep that conversion — do not pass a visual index straight through.
- **`conditionCollection` stores PHYSICAL column indexes.** `filteringStates` (a `LinkedPhysicalIndexToValueMap`) is keyed by physical column. Every `conditionCollection` method (`addCondition`, `getConditions`, `removeConditions`, `hasConditions`, `getFilteredColumns`) expects a **physical** index. Never call it with a visual index — under active `manualColumnMove` the two diverge and the filter attaches to the wrong column with no error.
- **`getDataMapAtColumn(physicalColumn)` takes PHYSICAL, then converts back to visual** (`toVisualColumn`) for source-data access. Honor the parameter's stated space; do not feed it a visual index.
- When in doubt, convert at the public boundary and treat everything inside `conditionCollection` as physical.
- **The applied conditions (`#previousConditionStack`) are physical too, and nothing shifts them for free.** The
  live conditions move with their index map on a column insert or removal; this plain copy does not, and it is
  what `captureState()` records for UndoRedo. `#onAfterCreateCol` / `#onAfterRemoveCol` rewrite its `column`
  fields (dropping the removed columns' entries) and give it a new array, so the next capture sees the change.
  Without it an undo re-imported a filter onto the column that had taken the old number. Pinned in
  `../undoRedo/__tests__/indexTransformations.unit.js` ("a filter recorded before a column was inserted or
  removed").

## IndexMap lifecycle

- `conditionCollection` registers its own column map `'ConditionCollection.filteringStates'` on `this.hot.columnIndexMapper` in its constructor and **unregisters it in `destroy()`**. Do not register a second map under that name.
- The plugin registers a row `TrimmingMap` (`filtersRowsMap`) via `this.hot.rowIndexMapper.registerMap()` in `enablePlugin()` and unregisters it in `disablePlugin()`. Filtered-out rows are trimmed (removed from the DataMap), not hidden — account for that when reading row state.
- **`disablePlugin()` must tear down every instance it rebuilds behind an `if (!this.…)` guard, not just the collection.** Two fields form this family — `conditionCollection` and `conditionUpdateObserver` — and each is recreated in `enablePlugin()` only when the guard finds it empty. A disable that leaves any of them set strands it across the disable/enable cycle, because the guard then skips the rebuild while the components, collection and menu it referenced were all destroyed and recreated. The observer is the dangerous one: it holds its own reference to the collection (set at construction, plus the local hooks it subscribed to that instance), so a surviving observer bound to a `destroy()`-nulled collection drives `exportAllConditions()` into `filteringStates.getEntries()` on `null` → `Cannot read properties of null (reading 'getEntries')`. `disablePlugin()` therefore destroys+nulls the observer and destroys+nulls the collection, the way `destroy()` tears them down. This whole family is reachable whenever `updateSettings` carries the `filters` key (so `updatePlugin` runs disable+enable) — which the React and Angular wrappers do on every update, while the Vue 3 wrapper diffs each key against the current settings (`wrappers/vue3/src/helpers.ts`) and skips unchanged ones — followed by a data change (`afterUpdateData` on a second replace, or `afterChange` on a filtered cell) or a keyboard menu open. Do NOT "fix" the crash by null-guarding `exportAllConditions()` instead: that turns a loud crash into silent staleness (the value list stops refreshing) and hides the next occurrence. Coverage: `tests/e2e/filters-data-replace-cycle.spec.ts` (DEV-2889).
- Follow the standard plugin lifecycle: `super.enablePlugin()` last, `super.disablePlugin()` first. See the `handsontable-plugin-dev` skill.

- **The matched rows go through `modifyFiltersMatchedRows` once per pass, before the map is written (DEV-512).** `#writeTrimmedRows()` passes the rows `DataFilter#filter()` returned (all columns' conditions applied) through `#modifyMatchedRows()`, and the has-conditions branch of `_getValueListDataAtColumn()` does the same with `survivingRows`. A by-value column's list does NOT come from there: `ValueComponent.updateState()` builds its `itemsSnapshot` from `ConditionUpdateObserver`'s `visibleDataFactory`, which runs its own `DataFilter`. Filters therefore injects the same `#modifyMatchedRows` as the observer's fourth constructor argument (`matchedRowsModifier`, identity by default), applied to that fresh `DataFilter` result; miss it and a kept ancestor's value is missing from the list of a column filtered by value (pinned in `nestedRows/__tests__/filtering.unit.js`). Never widen per column: a row a later column's condition rejects must not come back because an earlier column kept its parent. The hook is public (`@since 19.0.0`) and skipped entirely while no listener is attached (`hasHook`), so a grid without NestedRows runs exactly the old path - including the blank test below, which reads no cell then. **Its second argument is `blankMatchedRows`**: the matches whose every column with a condition in the collection used AT THAT CALL SITE reads empty (`#getBlankMatchedRows()`, through `_readColumn(column, rows)`, so `valueGetter`/`modifyData` parity holds and blank means `toEmptyString(value) === ''`, the by-value notion). The collection differs per site: the full stack in `#writeTrimmedRows()`, the `conditionsBefore` split in `_getValueListDataAtColumn()`, and the observer's own split collection, which `matchedRowsModifier` now receives as its second argument. Judging blankness on the full stack at a value-list site is wrong: a column's own condition is not part of its list's scope. A listener's answer is normalized (integers in `0..countSourceRows()-1`, ascending, unique); a non-array answer keeps the matches. NestedRows is the in-tree listener (it adds ancestors and descendants, `nestedRows/AGENTS.md`); this file never names it. The pinned rows are re-added after the hook, as before.

## "Filter by value" list scope

- **A column's own conditions must never narrow down its own value list.** The list is built from the rows that survive the conditions of the columns **before** this one in the stack — that is exactly what `ConditionUpdateObserver`'s `filteredRowsFactory` (the curried `visibleDataFactory`) returns, and it deliberately excludes the edited column's own conditions. A column with no conditions of its own falls back to `ValueComponent.reset()`, which reads the rows the other columns' filters left — correct there, because nothing of its own is trimming them (the exact row rule is under the no-conditions bullet below).
- **Never rebuild the list from `getDataAtCol()` for a column that has conditions.** That reads post-filter visible rows, so the column's own condition hides its own values and the user cannot check them back on (issue #12226).
- **A selected value the list cannot show must survive.** The list is scoped to the rows passing the *other* columns' conditions, so a selected value can have no checkbox to read. `MultipleSelectUI.getValue()` therefore returns the checked listed values **plus** the selected values missing from the list (`#getUnlistedValue()`, read from `options.value`, which `setValue` keeps whole). Without that union, confirming a narrowed menu rewrites the column's condition to whatever is on screen and silently drops the rest — permanently, since clearing the other column does not bring them back. **A value leaves the list for two different reasons and they must not be conflated:** another column's filter hides its rows (it has to survive), or it was edited out of the column entirely (it has to go). `ValueComponent.#pruneToExistingValues()` drops the second kind against the column's full value set, read through the `update` payload's `columnValuesFactory` — the same memo `filteredRowsFactory` already uses for this column, so it is a memo hit, not a second scan. Keeping a value that exists nowhere is worse than losing it: the list can never show it again, so `isSelectedAllValues()` can never be true, **Select all** can never release the column, the header keeps `htFiltersActive`, and `exportConditions()` publishes a value that matches no row. Only the column's own values go through `unifyColumnValues`/`toEmptyString`; the stored selection is compared as written, on purpose. `getDataMapAtColumn()` normalizes every cell value the same way, so a selection naming a blank as a raw `null` — which only the public `addCondition()` can produce, never the dropdown — already matched no row and checked no item, so dropping it removes dead weight rather than a filter. Do not "fix" the asymmetry by normalizing the selection too: that would keep a value the user can never see or untick, which is the exact thing this function exists to prevent.

Three invariants ride along. `isSelectedAllValues()` compares the item list against **the whole selection, unlisted values included** — ticking every value the list can show does *not* mean the column filters nothing, and answering `true` there makes `getState()` report `CONDITION_NONE`, which deletes the condition and the unlisted values with it. For the same reason `getState()` must not treat an **empty item list** as `CONDITION_NONE` on its own: `isSelectedAllValues()` already returns `true` for an empty list with an empty selection (`0 === 0`), and a separate emptiness test would fire while unlisted values are still excluding rows. Finally, every path that rewrites the selection wholesale must reset `options.value` **and** invalidate the `#unlistedValue` cache: `#onClearAllClick` (**Select none** means every value, so it also sets `#cleared`, which forces `CONDITION_BY_VALUE` — an empty list cannot otherwise say whether the column filters nothing or excludes everything), `#onSelectAllClick` (**Select all** releases the column, so the unlisted values go too — forgetting the cache here makes the reset inert), and the `searchMode: 'apply'` branch of `#onInput` (the search term owns the selection outright, so confirming must not silently widen it). **`#cleared` is restored in `ValueComponent.setState()`, never derived inside `MultipleSelectUI.setValue()`.** An empty `args[0]` on a restored `by_value` state is the record that the user emptied the box on purpose, and `setState()` runs only when a condition exists. `setValue()` is also called from `reset()`, which runs for a column carrying **no** condition — and that column's selection is empty whenever another column's filter leaves it with nothing to list. Deriving the flag there turns opening and confirming an untouched menu into a `by_value [[]]` condition that hides every row for good. `#cleared` also only decides anything while the selection is still empty (`isSelectedAllValues()` checks both), so ticking a box hands control back to the ordinary comparison. `ValueComponent` stores the **whole** condition in `state.args` (copied, not aliased — the collection returns live condition objects and `exportAllConditions()` only shallow-copies) because `itemsSnapshot` already carries the per-item checked flags, so narrowing `args` would only lose information.
- **A data change refreshes the list, never the selection.** `#onAfterChange` → `updateValueComponentCondition()` only asks `ConditionUpdateObserver` to recompute the column's state; it passes no value set. The list then picks up newly typed values (it is built from the rows surviving the *other* columns' conditions), while the checked set stays the user's own, narrowed to the values that still exist. Do not reintroduce a "here are the current values, treat them as selected" argument: that is what added a typed value to the condition behind the user's back, and — once every listed value ended up checked — made `ValueComponent.getState()` report `CONDITION_NONE`, so the next OK silently dropped the whole filter (issue #6471). It also read the column through `getDataAtCol()`, violating the rule above. The columns filtered *after* the edited one are refreshed as usual, so their lists follow the new data — their selections survive because of the unlisted-value rule above, not because the refresh is skipped. Do not "protect" them by skipping the refresh: that only freezes their `itemsSnapshot`, and a value that comes into scope then has no checkbox to tick until some condition changes.
- **The list for a condition-only column is rebuilt on menu open, never stored.** `ValueComponent.reset()` reads it through `Filters._getValueListDataAtColumn()`, which picks the source: a column in the condition stack gets the rows surviving the conditions *before* it, a column outside the stack gets the rows in `#getRowsInValueListScope()` (next bullet). Do not move that work into the component state map — `ValueComponent.getState()` returns an `itemsSnapshot` on *every* OK click (including `CONDITION_NONE`), `saveState()` writes it for the confirmed column, and nothing ever clears it. A `setState()` that restored a `CONDITION_NONE` snapshot would freeze that column's list at whatever it held when the menu was last confirmed, so it would stop following the other columns' filters. Only a `CONDITION_BY_VALUE` state's snapshot is safe to restore, because `updateState()` rewrites it on every condition change.
- **The no-conditions list reads physical rows, so a collapsed nested parent's children are listed (DEV-512).** A collapse TRIMS the children (`nestedRows/AGENTS.md`), so `getDataAtCol()` cannot reach them, yet the filter still evaluates them — the list used to hide values that were still filtering. `#getRowsInValueListScope()` walks `rowIndexMapper.getIndexesSequence()` (visual order, sort and moves included) and drops a row when ANY trimming map trims it, except a map created with `keepsRowsInFilterScope: true` (the internal, `@private` fourth argument of `createAndRegisterIndexMap()`; NestedRows' `collapsedRowsMap` is the only one), and drops the pinned rows (`#getPinnedRows()`). This plugin's own `filtersRowsMap` COUNTS as trimming on purpose: it holds the other columns' result, and the rows they filtered out must stay off this column's list. Never name the NestedRows plugin from here — the flag on the map is the whole contract. `#getUnconditionedValueList()` then reads the two kinds of row differently, on purpose: a row that HAS a visual index is read exactly as before DEV-512 — the value from `getDataAtCol()`, the meta from `getCellMetaTransient(visualRow, column)`, which runs the `cells` function and the get-meta hooks — so a per-row `type`, `valueFormatter` or `filterValueComparator` still reaches the list's formatter, comparator and the `modifyFiltersMultiSelectValue` meta. Only a row with NO visual index (folded away by a `keepsRowsInFilterScope` map) is read physically, through `_readColumn(physicalColumn, rows)`, which gives it stored meta or a transient COLUMN meta and so no `cells`/`afterGetCellMeta` value — there is no visual coordinate to ask those with. Do not "simplify" the whole branch onto `getDataMapAtColumn()`: that silently drops the `cells`/hook meta of every visible row on every grid (pinned in `columnReadParity.unit.js`). Every entry stays `{value, meta}`. A grid with no rows lists nothing: the `countRows() === 0` guard keeps `getDataAtCol()`'s phantom `[null]` out, and the sequence is empty anyway. **The physical walk runs only while a `keepsRowsInFilterScope` map actually trims a row** (`#hasRowsFoldedInFilterScope()`); otherwise the rows in scope are exactly the visible ones, so `#getVisibleValueList()` runs the pre-DEV-512 loop unchanged (`getDataAtCol()` over `countRows()`, pinned rows skipped by `toPhysicalRow`) and a plain grid allocates nothing extra. That path is also why `maxRows` stays correct: `maxRows` trims nothing in the index mapper, so a row past the cap keeps a visual index in `getIndexesSequence()` while `getDataAtCol()` stops at `countRows()` — walked naively it reads `undefined` and lists a phantom "(Blank cells)". The folded path therefore skips every visual row `>= visibleValues.length` too (both pinned in `columnReadParity.unit.js`). `#getRowsInValueListScope()` and `#resolvePinnedRows()` share one walk, `#getRowSequenceUntrimmedBy(predicate)`, which reads the trimming maps once per call.
- **The link's label and the names behind it differ on purpose.** The default label reads "Select none", while the `Filters:buttons.clear` dictionary key, the `htUIClearAll` class and `#onClearAllClick` keep "clear". The key and the class are public, so renaming either is a breaking change: do not align them to the label. Find the link by its class in tests, never by its text, which follows the language. Like "Select all", it acts only on the values the list shows, so with a search term typed in, the values the search hides keep their state.
- **A wrapped UI element's `role` goes on the inner element, never on its wrapper.** `BaseUI#build()` with `wrapIt` builds a `div` around the element it copies the options onto, so a `role` set on both made the two links a button inside a button (axe `nested-interactive`). The wrapper takes no role. "Select all" and "Select none" need none now: `ButtonUI` builds them with the shared button's `link` variant (`ui/button.ts`, a native `button`, a Tab stop), and `ButtonUI#focus()` focuses that inner `button`. The one role written on a wrapper on purpose is `search` on `.htUIMultipleSelectSearch` (`MultipleSelectUI#build()`, only while `ariaTags` is on): the wrapper is no control, and the input inside keeps its own role. Coverage: `tests/e2e/filters-value-list-link-roles.spec.ts`, `tests/e2e/filters-value-list-semantics.spec.ts`.
- **The two links wrap, so a long translation is not clipped.** The menu is `white-space: nowrap` and `.htUISelectionControls` inherits it, so before the row reset it to `normal` a label longer than the room beside the other link was cut off at the menu's right edge (`es-MX`, `pl-PL` and `de-DE` ran 58 to 82 px over on `main` and `horizon`) and the second link could not move to a new line. Keep that declaration when restyling the row. The English labels fit on one line, so a screenshot cannot show it: `tests/e2e/filters-value-list-link-labels.spec.ts` checks it with long labels on every theme.

- **`saveState()` REPLACES the column's state entry, so only `getState()` can decide what the state holds — `updateState()` must never be the sole writer of a key.** `BaseComponent.saveState()` calls `state.setValueAtIndex(physicalColumn, this.getState())`; it does not merge, and `getState()` receives no column index to work from. `Filters.#onActionBarSubmit()` runs the two in this order: `conditionUpdateObserver.flush()`, which invokes `updateState()`, and only afterwards `components.forEach(c => c.saveState(physicalIndex))`. So a key only `updateState()` writes is set and then immediately overwritten with `undefined` on every OK click, and the loss surfaces one menu opening later, in `setState()`. That is DEV-2666, where `state.locale` was dropped and the by-value search box fell back to the host's default locale — visible only where lowercasing is tailored, as with Turkish `İ`.
- **Anything the value list derives from the column is read at restore time, not carried in the component state.** The locale is the worked example: `#applyColumnLocale()` reads it from the open column's cell meta, and both restore paths (`reset()` and `setState()`'s `by_value` branch) call it. Storing it in the state map cannot work in either direction. Left to `updateState()` alone it is erased by `saveState()` on every OK, per the rule above; re-supplied from `getState()` it goes stale instead, because the select is `getState()`'s only source and `setState()` had just loaded the select from the stored value — a closed loop that pins the column to whatever locale it carried when the filter was first confirmed. Nothing breaks that loop later: `locale` is not one of the plugin's `SETTING_KEYS` (Filters inherits the default `[PLUGIN_KEY]`), so `updateSettings({ locale })` never reaches `updatePlugin()` and the state map survives it untouched. `setState()` is only ever reached from `restoreComponents()` via `#onAfterDropdownMenuShow`, which does **not** guarantee a selected column — it passes `getSelectedColumn()?.physicalIndex ?? -1`, and `DropdownMenu#open()` is public with no pre-selection enforced. The read falls through safely when there is none: `#applyColumnLocale()` no-ops, and `getValueAtIndex(-1)` returns `undefined`, so the `by_value` branch that needs the locale is never reached and the component resets instead. Coverage: `tests/e2e/filters-value-list-locale.spec.ts`, whose third case changes the locale under an applied filter.

- **The by-value list owns its highlight, and drops it when the focus lands anywhere else.** The list (`ui/valueList.ts`, a `ul` of checkboxes on the shared windowed view) marks the value the keyboard is on with `data-ht-active`. It clears the mark from a `focusin` listener on its document when the focus lands outside the list, and `Filters#onAfterDropdownMenuHide` calls `MultipleSelectUI#deselect()` for a menu that hides with the focus still inside. Do not move the clearing to `focusout`: a press on a field of the menu reports no element the focus goes to (`relatedTarget` is `null`), exactly as a window that loses the focus does, and that one must keep the mark. Test it with the menu opened by keyboard (`FiltersValueListPage#openMenuWithKeyboard`).
- **The by-value part is the named group itself.** `ValueComponent#renderInto()` writes `role="group"` and `aria-labelledby` on the part's element (`div.htFiltersMenuValue`), pointing at its heading (`<guid>-filters-by-value-label`). Until 20.0 the part was a row of the menu, a `menuitem` that could not be the group, and the group sat on a wrapper inside it. The search input takes the same `aria-labelledby` through `MultipleSelectUI`'s `searchLabelledBy` option (`InputUI`'s `labelledBy`), because its "Search" placeholder is not a name. All of it is written only while `ariaTags` is on. Pinned by `tests/e2e/filters-value-list-name.spec.ts`.
- **Inside that group the value list is a `ul` of native checkboxes, not a grid.** `createValueList()` (`ui/valueList.ts`) draws one `li.ht-filters-value-list__item` per value with a `createCheckbox()` label of the shared UI layer, so each checkbox is named by its value and the list writes no ARIA of its own. The item objects (`checked`, `value`, `visualValue`) are the ones `MultipleSelectUI` holds: a toggle writes `checked` on the object, and "Select all" changes the objects and redraws. The list is one Tab stop, a roving one: the checkbox of the current value, or with none the first value the list shows, carries `tabindex="0"` and the others `-1` (`getTabStopIndex()`, written in `afterDraw`), so 19.x users keep reaching the list with Tab; the focused value is pinned, so it stays drawn and focused while the list scrolls away from it. The native input is hidden under the theme's icon, so a test clicks the label text, never the input. Keys are answered by one `keydown` listener on the `ul`, which stops the keys it uses so the menu around it does not answer them: ArrowDown and ArrowUp, Home, End, Page Up and Page Down move; ArrowUp on the first value hands the focus back to the search input; Enter clicks the checkbox and Space is the native toggle; Escape and Tab go to the owner. The owner's Tab handler must not drop the current value before the menu moves the focus (`MultipleSelectUI`'s `onTab`): the redraw takes a value the list scrolled away from out of the document, and the menu then reads the focus from the body. The list's document `focusin` listener drops it once the focus has moved. It matches `event.key` exactly (`ArrowDown`), which the Jasmine key helpers do not send (`arrowdown`), so key tests of the list are Playwright. The search in `searchMode: 'apply'` shows the matches only and checks exactly those; "first" is the first value shown. After each search `#onInput` announces `Filters:announcement.valuesShown` ("2 of 5 values shown") politely, because the list changes while the focus stays in the search input. Pinned by `tests/e2e/filters-value-list-semantics.spec.ts`, `tests/e2e/filters-value-list-announcement.spec.ts`, and `ui/__tests__/valueList.unit.ts`.
- **The list is a 110px box that never scrolls sideways.** `LIST_HEIGHT` in `ui/multipleSelect.ts` and `block-size` in `_filters.scss` hold the same height. A label too long for the box is cut with an ellipsis, and the label text's `title` holds the whole of it. The `title` is on the text, not on the `li`: a title names a list item, and a reader would say the value twice. The room above the first value is the list's top border, not padding, because the windowed view counts rows from the top of the scroll content. A click on a value below the fold toggles it without moving the list; do not dodge the fold in a test with another value or `force: true`. Coverage: `tests/e2e/filters-value-list.spec.ts`, `tests/e2e/filters-value-list-width.spec.ts`, `tests/e2e/filters-value-list-scroll-range.spec.ts`.

## Rows and columns the filter is not allowed to touch (DEV-2524)

Two options carve pieces out of the filter's scope, on two different axes. Both are read live, never
captured when the plugin is enabled.

- **`filters: { filterFixedRows: false }` takes the rows pinned by `fixedRowsTop` /
  `fixedRowsBottom` out of the filter.** Default is `true` (they are filtered), which is what the
  plugin always did — flipping that default is a breaking change, and it deliberately disagrees with
  `columnSorting`'s `sortFixedRows`, which defaults to keeping pinned rows out because 18.0.0 shipped
  that behavior before the option existed.
- **The pinned set is resolved from the rows the grid SHOWS, not from the raw index sequence.** The
  two overlays freeze the first and last VISIBLE rows, so `#getPinnedRows()` walks
  `getIndexesSequence()` (which carries the sort permutation) and drops whatever ANOTHER trimming map
  removed — `trimRows`, a collapsed `nestedRows` parent. Reading the sequence alone names rows that
  are already invisible and misses the ones actually frozen, so on such a grid the option silently
  does nothing. This plugin's own map is excluded from that test on purpose: it is the thing being
  recomputed, and counting it would let the pinned set drift with every pass.
- **`slice(-0)` returns the WHOLE array**, and `push(...arr)` overflows the stack past ~10k elements.
  `getPinnedPhysicalRows()` therefore walks index ranges and adds rows one at a time. Both traps fail
  silently — the first pins every row so nothing ever filters, the second throws only on a large
  `fixedRowsBottom`. `pinnedRows.unit.ts` pins both, plus the overlap on a dataset shorter than the
  two counts (hence a `Set`).
- **`_readColumn()` — the read `getDataMapAtColumn()` wraps — is the ONE exclusion point, and that is
  on purpose.** Dropping the pinned rows from its full read covers `DataFilter`, the `ConditionUpdateObserver` memo, and the
  has-conditions branch of `_getValueListDataAtColumn()` at once. Do **not** instead pass the wanted
  rows as its `physicalRows` argument: subset reads intentionally bypass the memo, so that would
  re-scan the column on every condition (the DEV-2088 55 s freeze). A caller that already passes
  `physicalRows` has chosen its rows and is left alone.
- **Resolving the set is memoized for one trimming pass, and ONLY inside it.** Every filtered
  column asks again, plus the trimmed-state pass, so the memo earns its place there. It is written
  only while `#isFilterPassActive`, because nothing clears it otherwise: the value list resolves the
  same set on each menu opening, and with no condition applied there is no `filter()` to run — so a
  memo written from a list read would answer every later opening from the row order of the first
  one, across `fixedRows*` changes and row moves. `#runTrimmingPass()` opens the scope and
  RESTORES the outer one in a `finally` (not resets it): `filter()` renders while its own pass is
  open, and a quiet pass started from that render must not close it. The hooks `filter()` fires are
  host code that can throw, hence the `finally`.
- **"Is the exemption on" and "how many rows are pinned right now" are different questions.** The
  counts are zero both when the grid never opted in and when the last overlay was just cleared, so
  `#reapplyPinnedRowExemption()` gates on `#isFixedRowExemptionActive()` (the option, and not under a
  data provider) rather than on the counts. Gating on the counts skips the pass that puts the
  no-longer-pinned rows back under the conditions, so setting `fixedRowsTop: 0` leaves a row on
  screen that nothing pins any more.
- **The exclusion means `filter()` has to put the pinned rows back.** They never reached the
  conditions, so they are absent from `rowIndexesToShow` and the trimmed-state pass marks them as
  "did not match". `filter()` forces them to `false` before `setValues()`.
- **The exemption goes stale on its own, so it is marked by hook and re-applied at render
  (DEV-2941).** It is written while trimming, and nothing re-runs that when the rows move
  underneath: `fixedRows*` changing, an insert or remove at either end, a row move, a sort. Left
  alone a frozen pane shows a row the filter should have hidden while the record that is really
  pinned stays trimmed. The two change hooks (`afterRowSequenceChange`, and `afterUpdateSettings`
  for `fixedRows*`) only call `#markPinnedRowsStale()`; `#onBeforeRender` runs the check once, on the
  next FULL render. **Never re-apply from the change hooks themselves — every one of them fires too
  early.** `insertIndexes()`/`removeIndexes()` fire the sequence hook before they update the
  trimming maps, and `DataMap#createRow` before it splices the data, so a pass there writes a result
  the map then shifts by the rows being added. `alter()` lowers `fixedRowsTop`/`fixedRowsBottom`
  only AFTER `afterRemoveRow`, so a pass there exempts rows by the old count — and, by rewriting the
  trimming map between Core's `totalRowsBefore` and `totalRows` reads, it even stopped Core from
  lowering `fixedRowsBottom` (DEV-2551's count). A re-sort fires the sequence hook on the restored
  unsorted order before the new one. The render that ends each of those operations is where all of
  it has settled, and it is always a full render because every index change sets
  `forceFullRender`. Only a full render may act: `TableView#render()` reads the flag before
  `beforeRender`, so a trim written during a fast draw is not drawn — the check stays pending.
  Consequences: a direct `rowIndexMapper.moveIndexes()` (no render of its own) is re-applied only
  when something renders, and inside `batch()` a read sees the previous frozen rows until the batch
  renders. `updateData()` and a `NestedRows` resize go through `fitToLength()` and raise no row
  hooks, which is why the row-count hooks were the wrong anchor and the render is the right one.
- **The re-apply is a QUIET pass, not `filter()`.** `#reapplyPinnedRowExemption()` rewrites the
  trimming map from the current conditions through `#writeTrimmedRows()` and nothing else: no
  `beforeFilter`/`afterFilter` (so UndoRedo records no `FiltersAction` and DataProvider does not
  fetch), and no `selectCell()` (which `filter()` does, and which made every insert jump the
  selection to row 0). Running `filter()` from `beforeRender` would also nest a render, since
  `filter()` renders at its end. The pending flag is cleared FIRST, so a render started from inside
  the pass finds nothing to do. A trim that strands the selected record is handled by the Core,
  which drops the selection.
- **The check skips an unchanged set of pinned PHYSICAL rows, and must compare the right things.**
  A sort fires `afterRowSequenceChange` twice, and each firing used to cost a full `filter()`. Every
  trimming pass records the set it exempted (`#appliedPinnedRows`), and the check skips when
  `#resolvePinnedRows()` still returns it. Four rules keep that sound. (1) **Compare against what
  the last pass APPLIED, not against the set at the previous hook** — a `trimRows` change fires no
  sequence hook, and only the applied set notices it on the next check. (2) **Never compare across an
  insert, a remove, or a reload.** They renumber the physical rows: after `insert_row_above` at 0
  with only a top frozen row the set reads `{0}` before and after, while the row behind it changed.
  Any source other than `'move'`/`'update'` resets the record to `undefined`, which forces the
  pass. A `fixedRows*` change never renumbers, so an unchanged value (which the wrappers re-send)
  compares equal. (3) **Resolve afresh, never through the memo** — `filter()` renders while its pass
  is open, and the memo there IS the applied set, so a move made from `afterFilter` compared equal to
  itself. (4) **The comparison runs after the cheap gates**, because resolving the set walks the whole
  row sequence. The pending flag is cleared only where the map is WRITTEN (`#writeTrimmedRows()`),
  never on entry to `filter()`: a `filter()` that `beforeFilter` vetoes leaves the map as it was, so
  clearing on entry lost a check a row change had queued. A check queued after the write, such as
  that `afterFilter` move, stays pending for the render that ends `filter()`. Observable
  consequence: on an opted-in grid a sort used to re-apply the conditions to rows edited since the
  last `filter()`; now only a change of frozen rows re-evaluates them, which is still more than a
  grid without the option ever does.
- **`columnSorting` sorts only the rows the filter shows; trimmed rows keep their UNSORTED slots.**
  So after a re-sort the row order can put a trimmed row at either end, and that row becomes the
  frozen one — `Header` is frozen again after desc then asc, because the order returns to the
  identity. A test that expects a full sort of every row there is wrong, not the code.
- **The exemption is POSITIONAL — the visual span, not the rows that get painted.** It covers visual
  rows `[0, fixedRowsTop-1]` and the last `fixedRowsBottom`, which is exactly the span
  `countNotHiddenFixedRowsTop()` measures; that span never stretches to make up for a hidden row
  inside it. So a row hidden by `HiddenRows` within the span is exempt although nothing renders it.
  That is deliberate, and it is the stable choice: un-hiding such a row needs no re-filter, because
  it was already exempt. Exempting only the painted rows would trim a row that is about to reappear
  inside the frozen pane, so it would need a `HiddenRows` hook to stay correct.
- **The deselect guard is no longer "did anything match".** `!rowIndexesToShow.length` used to mean
  "the grid is empty"; with pinned rows exempt, the visible rows are the matches **plus** the pinned
  ones, and deselecting on an empty match list would drop the selection while rows are on screen. A
  test for this must select a cell first and assert on the selection — reading the data alone passes
  either way.
- **Both branches of `_getValueListDataAtColumn()` must resolve pinned rows the SAME way** — through
  the physical set (`#getPinnedRows()`), which the no-conditions branch tests per physical row. Dropping by visual position
  there instead made the two disagree the moment another plugin trimmed a row, so a column's value
  list changed as soon as it got a condition of its own. The two branches still read different row
  SOURCES by design (visible rows versus the whole column, so a column's own filter cannot narrow its
  own list); that asymmetry is deliberate and is not the same thing.
- **`filterFixedRows` is inert under DataProvider.** Filtering happens server-side and the request
  carries no notion of a pinned row, so `#getPinnedRowCounts()` returns zeros rather than letting the
  local reads disagree with the server's own result.
- **The option's types are closed since 19.0 (DEV-2941), and that is a breaking type change.** The
  grid-level object is `FiltersSettings` (`searchMode`, `filterFixedRows`, `availableConditions`;
  public as `Handsontable.plugins.Filters.Settings`), and `ColumnSettings['filters']` is
  `boolean | FiltersColumnSettings`, an object with `availableConditions` only (public as
  `Handsontable.plugins.Filters.ColumnSettings`). Before, both were `boolean | object`, so no
  sub-option was ever type-checked. **Writing and reading differ:**
  `CellMeta` (and so `CellProperties` and `getCellMeta()`) re-declares `filters` with the GRID type,
  because cell meta inherits the grid-level object through the prototype chain — narrowing it there
  made `typeof meta.filters === 'object'` narrow to `never`. It is built on
  `Omit<RemoveIndexSignature<ColumnSettings>, 'filters'>`, since an extending interface cannot widen
  a property. A new grid-level sub-option
  must be added to `FiltersSettings` as well as to `DEFAULT_SETTINGS` and `SETTINGS_VALIDATORS`, or
  TypeScript users cannot write it. `filters.types.ts` pins each rule with `@ts-expect-error`, which
  fails the run by itself when the error it expects goes away.
- **`columns: [{ filters: false }]` turns the filter UI off for one column.** Read through
  `hot.getColumnMeta(visualColumn)`. Of the boolean values only `false` is honored (an object is
  read for `availableConditions`, see below); the effect is UI-only — `addCondition()`
  still filters such a column, mirroring `columnSorting`'s `headerAction: false`, which leaves
  `sort()` working. Hiding the UI does NOT clear an existing condition, so such a column keeps
  filtering with no way to see it in its own menu; `clearConditions()` is the way out.
- **That read MUST test `hasOwnProperty` first, and the legacy suite is what catches it.** Column meta
  inherits from grid meta through the prototype chain, so a plain `columnMeta.filters` also returns
  the **grid-level** value. On a grid built with `filters: false` whose plugin is then switched on by
  hand — `getPlugin('filters').enablePlugin()`, which `filters.spec.js` does — every column reads
  `false` and the whole filter menu renders blank. Whether the plugin runs at all is `BasePlugin`'s
  question (`isEnabled()`); this one answers only "did *this column* opt out", and only an own
  property is a per-column answer.
- **A column `filters` OBJECT is read for `availableConditions` only (DEV-3056).** Every other key
  in it (`searchMode`, `filterFixedRows`, anything unknown), and an EMPTY object, still warns, the
  way `columnSorting` warns for `sortFixedRows` only. `_getAvailableConditionsSetting(visualColumn)`
  resolves the value: a VALID own column value wins and REPLACES the grid-level one (no merging); an
  own `undefined` (a wrapper prop left unset) and an invalid value both fall back to
  `getSetting('availableConditions')`. The list itself is built in one place, `_getConditionOptions(visualColumn)`
  (`getOptionsList()` over `_getColumnDataType()`, which reads `getDataType()` across every row that is NOT
  TRIMMED as the menu always did, so a row a filter hides does not count), and it is silent. `ConditionComponent#reset()`
  (both condition selects, passing the type it already read so the column is scanned once) and the public
  `getAvailableConditions()` read it, so the menu and the API cannot disagree; do not give either a type
  lookup of its own. The restore check below is the one deliberate exception. `getAvailableConditions()` drops the
  separators and `none`, and hands out new `{ name, inputsCount }` objects, never the registry's
  descriptors. Its name is the public one, which is why the setting reader carries the `Setting` suffix.
  Five rules ride along. (1) `none` is always kept FIRST, because `reset()` selects `items[0]`, and
  the no-selection branch passes a COPY of its descriptor, because `SelectUI#setItems()` translates
  names in place and the registry's descriptor is shared. (2) An allow-list may only pick names from
  the column type's STOCK list; any other name is dropped. (3) A per-type key matches the LIST type
  after the `text` fallback (`getConditionListType()`), so `dropdown`, `checkbox`, custom types and
  `mixed` follow the `text` entry. The STOCK list is a separate question from the key: a `checkbox`
  column follows the `text` key but its stock list is the `text` list plus `checked`/`unchecked`
  (inserted before `eq`). `getStockConditionNames(type)` (`constants.ts`) is the only place that adds
  them: `getOptionsList()` and the off-list warning call it per column, and `KNOWN_CONDITION_NAMES` is
  built from it over every type plus `checkbox` (passed to `findAvailableConditionsProblems()` as its
  `extraNames`, since the two names are in no `TYPES` list). A new reader of a column's stock list calls
  it too, never `TYPES[...]`. While a DataProvider backs the grid, `#getStockListType()` maps `checkbox`
  to `text` at the three per-column call sites (menu and `getAvailableConditions()`, the restore scanner,
  the off-list warning): the server evaluates the conditions, and a backend written before the two names
  existed would ignore them and return every row under a filter the header shows as active. Read live,
  like every other DataProvider check here. Do not give `checkbox` its own `TYPES` entry: the `text` list would
  then stop applying to checkbox columns, a `text` rule would stop reaching them, and a saved view state
  carrying a text condition on such a column would lose its filter on restore - a breaking change the
  additive design avoids. An unknown key does NOT invalidate the setting - rejecting it
  dropped the valid entries next to it - it is ignored and warned. (4) Every warning comes from the
  column scan (`#warnAboutPerColumnSettingsObjects`), never from a menu opening: names no type
  offers (typos, in `exclude` too), off-list names in a column's allow-list (named with the column's
  meta `type` and its list type - the scan reads column meta, not `getDataType()`, which walks every
  cell), and unknown per-type keys. An excluded name some OTHER type offers is not reported, so one
  grid-level `{ exclude }` can cover columns of every type. The scan runs in the ready step
  (`onGridReady()`, `../base/AGENTS.md`), which core runs once after every enable or update: at init,
  a later `enablePlugin()` call, and `updateSettings({ filters })`, which goes through `updatePlugin()`'s
  disable and enable. It used to wait for `afterInit` on the first enable only, which made a direct
  `enablePlugin()` call on a grid built with `filters: false` skip it. Scanning from
  `#onAfterUpdateSettings` instead cannot work for a `filters` payload, because the disable removes that
  listener for the round that carries it.
  (5) The setting shapes the list, never the filter: a condition added through
  `addCondition()` still filters, and `setState()` still names it in the caption (the caption reads
  `value.name`, not the item list). `false` is rejected on purpose, so it stays free to mean "hide
  the section" later. Coverage: `availableConditions.unit.ts` (the pure helpers),
  `perColumnFilters.unit.js` (the read and the warnings), `tests/e2e/filters-available-conditions.spec.ts`
  (the menu).
- **The ignored-object warning is raised by scanning every column, never from a visibility check.**
  A predicate is the wrong place for a side effect, and raising it there means a grid with no dropdown
  menu — or a column whose menu is never opened — is never warned, while the docs promise once per
  grid. It runs in `onGridReady()`, NOT inline in `enablePlugin()`: the first enable runs on
  `afterPluginsInitialized`, where the column meta layer is not resolvable yet and every column reads
  as carrying nothing. At init the step runs before the `init` hook, so the warning is out before the
  first render. `#onAfterUpdateSettings` scans again when the payload carries `columns`.
- **The option's `@configScope` is `grid columns`, and it cannot be widened.** `getColumnMeta()` reads
  the COLUMN meta layer, which the `cells` function and the `cell` option never reach — they write on
  the cell layer below it. `optionLevels.unit.js` enforces that listing `cells` also lists `cell`, so
  claiming either one turns the suite red rather than silently shipping a scope the code does not
  honor.
- **`isHidden()` and `isHiddenInMenu()` are two different questions, and merging them regresses
  DataProvider.** `isHidden()` answers the `hide()`/`show()` flag only, and is what
  `restoreComponents()` tests; `isHiddenInMenu()` adds the `hiddenWhen` predicate and is read only by
  the menu item descriptor. Folding the predicate into `isHidden()` makes `restoreComponents()` skip
  the by-value component instead of resetting it — permanently under a data provider, which hides
  that component for the whole session, so `saveState()` then stores whatever the stale component
  returned.
- **Writing a test here: `updateSettings({ filters: ... })` CLEARS the conditions**, because the
  payload carries the plugin key so `updatePlugin()` runs disable+enable. `updateSettings({ columns })`
  clears them too, for a different reason: restating `columns` re-initializes the column index maps
  the conditions live in. Both are pre-existing Core behavior. To prove an option is read per filter,
  change `fixedRowsTop`/`fixedRowsBottom` instead — they are not in `SETTING_KEYS`, so conditions
  survive.
- **A sort cannot move the pinned set unless `columnSorting.sortFixedRows` is `true`.** Under its
  default the sorting plugin holds the frozen rows in place too, so a test that sorts to change which
  rows are pinned passes with the re-filter deleted. Two more shapes fail the same way and were caught
  by a negative control: removing a row whose replacement at the end matched the filter anyway, and
  asserting only on rows that were already hidden.

## Data-map row correlation (the memoization trap)

- **Never correlate rows between two reads through the coordinate stamps on cell meta** (`meta.visualRow`, `meta.visualCol`, `meta.row`, `meta.col`). Stored cell-meta objects are shared, and EVERY meta read anywhere re-stamps those fields — `getCellMeta`, `getCellMetaTransient`, and `getCellMetaUncached` all write them on each call. A single unrelated read (for example, the `locale` lookup `getCellMetaTransient(0, column)` in `ValueComponent`, which translates visual→physical on a filtered grid) silently changes the stamps on rows you are still holding. This surfaced as lost `by_value` checkbox entries the moment `ConditionUpdateObserver` started memoizing column reads (DEV-2088): the cached rows' stamps were overwritten between the memo write and the memo hit.
- **Correlate through the entry's own `row` property instead.** `getDataMapAtColumn` returns `{row, meta, value}` objects where `row` is the immutable physical row index, and `DataFilter.filter()` / `filterByColumn()` return those indexes directly. `Filters.filter()`, `DataFilter`, `ConditionUpdateObserver`'s `visibleDataFactory`, and `ValueComponent` all match rows that way — keep any new consumer on it.
- **The read is columnar; `getDataMapAtColumn()` is `_readColumn()` plus `toArray()`.** `Filters#_readColumn()` returns a `ColumnDataMap` (`columnDataMap.ts`, internal — deliberately not on the `plugins/filters` barrel): `rows` and `values` as parallel arrays, cell meta resolved per entry on demand. **What the shape buys is object lifetime, not fewer metas.** `DataFilter.filterByColumn()` still resolves a meta for every row it scans (every condition gets one), but it builds each row's `{row, meta, value}` inside its loop and drops it once that row's condition call returns, so the objects die young. `toArray()` builds all of them up front and keeps them alive for the whole scan. DEV-2999 measured the same indexed scan over the materialized array at −4.4% against develop and the columnar one at −10.4% (100k rows, ~60 ms filter hook). That gap mixes two things the materialized read cannot have, and they were never measured apart: the per-row objects dying young, and no per-row `getValueGetterValue` call on a column without a `valueGetter`. So **never call `toArray()` inside the scan**, and route new internal consumers through `_readColumn()`. It is `_`-prefixed rather than `#private` because `conditionUpdateObserver.spec.js` spies on it to count full-column reads.
- **The filter does not go through `getDataMapAtColumn()`, and cannot without losing that win.** `filter()`, `DataFilter`, and the `ConditionUpdateObserver` memo read through `_readColumn()`; only the has-conditions branch of `_getValueListDataAtColumn()` still calls the public method (the no-conditions branch reads its folded rows through `_readColumn()`). A subclass or patch that overrides `getDataMapAtColumn()` therefore changes the value list but not what gets filtered. Any design that scans without materializing the public array has this property.
- **A condition may keep the `dataRow` it was handed, so never hand two rows the same object.** A condition registered through `registerCondition()` is user code; nothing stops it from storing `dataRow`, or `dataRow.meta`, past its synchronous call. `DataFilter.filterByColumn()` therefore builds a fresh `{row, meta, value}` object per row, and `_readColumn()`'s resolver hands every row a cell meta of its own — the stored object for a cell that has one, otherwise a fresh transient. A reused cursor or a shared re-stamped meta would make such a condition read another row *silently*: the filter result stays correct, so only `conditionDataRow.unit.js` catches it. Both breaks are pinned there with a distinct-identity assertion per row.
- **`getDataMapAtColumn`/`_readColumn` stamp `visualRow`/`visualCol` with PHYSICAL indexes** (a historical quirk — they pass physical coordinates as the visual options). `stampPhysicalCoordinates()` in `columnDataMap.ts` is the one place that writes them, and `ColumnDataMap#getMeta()` calls it on **every** call — memoized reads included, because any other meta reader may have re-stamped a stored object between two passes. Do not "fix" this by passing true visual indexes, and do not read those stamps expecting visual coordinates.
- **A checkbox column resolves a row without stored meta through the cell's own transient meta, not the column's.** The `checked`/`unchecked` conditions decide their whole result from `checkedTemplate`/`uncheckedTemplate`, and a `cells()` function can set those per row, which `createTransientColumnMeta()` never runs. With the column meta alone the result followed the viewport: only rendered rows had stored meta, so a 500-row column with `cells()` templates kept 4 rows instead of 250. `_readColumn()` therefore hands such rows `getCheckboxCellMeta()` (`utils/checkboxColumn.ts`), which also covers rows another filter trimmed. It is gated on the COLUMN meta's `type`, so a checkbox type set through `cells()` alone still reads the column meta; other conditions keep the column-meta read (their `locale`/`dateFormat` have the same gap, deliberately left). Pinned by `checkboxConditions.unit.js` and `tests/e2e/filters-checkbox-conditions.spec.ts`.
- **The read resolves no cell meta for a row that stores none; `getMeta()` does, one fresh transient per call.** A row with stored meta is found with a two-lookup `getCellMetaIfExists` probe during the read; every other row gets `createTransientColumnMeta()` at resolve time, which skips the stored-meta lookup the read already did. The column-level `valueGetter` probe is hoisted out of the loop and reads `getColumnMeta(physicalColumn).valueGetter` (the column layer a transient inherits from, so no throwaway meta), and a row whose value went through one keeps the very object the getter was handed. A read with no rows returns `ColumnDataMap.empty()` before touching the column at all, so an index that names no column still yields `[]`, as it always did. A guard on "this column stores no meta at all" would be the wrong shape: rendering stores meta for the rows in the eviction band, so on any painted grid it never fires.
- **With `applyCellsToDataReads` on for the column, the read calls the `cells` function for every row (DEV-4109).** A `valueGetter` that `cells()` sets (directly or through a key/value `dropdown`/`autocomplete` type) otherwise reaches only the rows with stored meta, which are the rendered rows, so the filter result followed the scroll position while `getDataAtCell()` (fixed by DEV-4093) read every row through the getter. `_readColumn()` builds one `CellsFunctionReader` per read (`#createCellsReader()`, `dataMap/metaManager/cellsFunctionRead.ts`), the class `DataMap` reads through, so the two reads cannot drift: never give Filters its own copy of that logic. Five rules ride along. (1) The option is probed once per read, on the COLUMN meta, and a stored row can turn it off for itself through its own meta. Unlike `DataMap`, a cell-level opt-in in a column with the option off is not honored, which the option's `@configScope grid columns` already excludes. With the option off the loop runs exactly as before plus one hoisted probe; the per-row choice lives in `#resolveReadMeta()`. (2) A row whose value went through a getter keeps that meta in `resolvedMetas`, so the condition gets the object the getter got; for a stored row that is a child of the stored meta (`Object.create`), not the stored object. (3) The reader reuses ONE scratch meta for the rows the `cells` function wrote nothing to and returns `undefined` for them, so that object never reaches `resolvedMetas`: those rows still resolve a fresh transient lazily, and a condition never shares a meta with another row (`conditionDataRow.unit.js`). (4) The reader is skipped while `isExtendingCellMeta()` answers `true` (a `cells` function that reads the column) and for a column without a visual index. (5) The reader stamps the read's PHYSICAL indexes as `visualRow`/`visualCol` (the quirk above), while `DataMap` stamps visual ones, so a `cells` function or `valueGetter` that reads `this.visualRow` gets other input than in `getDataAtCell()` once rows are sorted, moved or trimmed. Stamping visual indexes cannot cover rows another filter trimmed, which have none; the arguments `cells` receives are physical in both reads. A checkbox column without a `valueGetter` calls `cells()` twice per row with the option on: once in the reader, which finds no getter, and once in `getCheckboxCellMeta()`. Measured on the UMD build in headless Chromium, `filter()` with one `eq` condition over 100,000 rows: option off 19 ms, a column-level `valueGetter` 25 ms, a `cells()` getter with the option on 41 ms (median of 5). The lazily resolved meta of a row without a getter still skips `cells()`, so other condition inputs set per row through `cells()` (`locale`, `dateFormat`) keep the gap the checkbox bullet above describes. Pinned by `cellsValueGetterReads.unit.js` and `tests/e2e/cells-value-getter-unrendered-rows.spec.ts`.
- **`hasHook('modifyData')` is probed once per column read, not per row.** `_readColumn()` hoists it above the loop, so a `modifyData` listener registered from inside that read — by a `valueGetter`, or by any handler the read itself triggers — is not consulted for the rest of that read. It takes effect on the next one. Register the listener before the filter runs.
- **`ConditionUpdateObserver` memoizes the column read twice, per state update / per `flush()` batch.** `#withColumnDataCache` opens one scope for both. `#columnDataCache` holds one `ColumnDataMap` per physical column, stored as `withMemoizedMeta()`, so a column's meta resolves at most once per row for the whole scope however many `DataFilter` passes ask for it — without that, the resolver would build a new transient on every pass and hand the same row two different objects. `#columnEntriesCache` holds that read's `toArray()` result, so `visibleDataFactory` and `columnValuesFactory` share ONE `{row, meta, value}` array per column, as they did before the read went columnar; calling `toArray()` per factory call instead builds a full-column array for every consumer on every update. `visibleDataFactory` still returns a copy (its empty-stack branch slices, its filtering branch filters), so no consumer ever holds the memoized array itself. The memo is only sound because source data cannot change inside one update and rows correlate via `entry.row`. If you add a code path that mutates source data during an update cascade, it must not run inside an active memo scope. Subset reads (`physicalRows` argument) intentionally bypass the memo.
- **A canceled `filter()` falls back to the conditions of the last pass, not to what was imported.** The veto branch re-imports `#previousConditionStack`, and `importConditions()` does not touch it. A caller that swaps the dataset along with its filter state (SheetsBar) sets that fallback through the `@private` `importBaselineConditions()`, or a listener returning `false` lands the previous dataset's conditions on the new one. The same stack is the `previousConditionsStack` argument `beforeFilter` receives, so write it after a canceled pass rather than before a pass, or the listener sees two equal stacks. With DataProvider active, a canceled pass keeps the imported conditions instead, and the fallback is unused.
- **Batch, don't loop, the update cascade.** `#onAfterChange` dedups changed columns per batch, and `importConditions` wraps its loop in `conditionUpdateObserver.groupChanges()`/`flush()` — the same pattern as the action-bar submit. Any new code path that adds/removes several conditions programmatically must group the same way, or every condition pays a full-dataset component update (this was a 55 s freeze for a 1,000-cell paste before DEV-2088).

## Filter-by-value display formatting

- **The list formats through `meta.valueFormatter` only.** `ValueComponent#onModifyDisplayedValue` calls the cell-meta formatter when it is present and otherwise shows the source value. Filter-by-value builds those labels from data-map meta and does not resolve the paint-path renderer, so do not route the list through `formatCellValue` (`renderCell.ts`). That helper also falls back to `renderer.valueFormatter`; wiring it into `ValueComponent` would couple Filters to the render layer and change the list for every renderer-only `valueFormatter`, which is wider than DEV-1021. For password (and similar display masking), the list needs `type: 'password'` — or another cell type that exports `valueFormatter` so `extendByMetaType` copies it onto cell meta (same pattern as numeric #10756). A column with only `renderer: 'password'` still paints hashes in the grid (`formatCellValue` falls back to `renderer.valueFormatter`) but shows source plaintext in the value list until a type/`valueFormatter` lands on cell meta. That renderer-only case is intentionally out of scope for the list. `modifyFiltersMultiSelectValue` remains the app-level escape hatch.
- **Skip formatters in `#onModifyDisplayedValue` when `item.value === ''`.** `intersectValues` / `toVisualValue` swap the empty bucket for the translated `(Blank cells)` label before the hook. Password `valueFormatter` hashes that label (thirteen `*` by default, or `####` when `hashLength` is 4); date/time formatters turn it into `#bad-value#`. The skip belongs in the handler, not the password formatter, so date/time keep the same path. The trigger still fires `modifyFiltersMultiSelectValue` (app handlers can still rewrite the blank label) and passes source `item.value` as a third argument the two-parameter public signature ignores. Do not match the translated label string (it follows `FILTERS_VALUES_BLANK_CELLS`). After `toEmptyString`, blanks are always `''`.
- **A component that registers a listener on the grid must remove it in `destroy()`.** `enablePlugin()` builds a new `ValueComponent` every time (`disablePlugin()` destroys the old one), and its `modifyFiltersMultiSelectValue` listener sits on `this.hot`, not on the component, so `clearLocalHooks()` never reaches it. A leftover listener ran the date formatter on a label the next one had already formatted: a formatted date is not ISO, so the list read `#bad-value#` after any `updateSettings()` that carried `filters`, which the React and Angular wrappers send on every update (DEV-3383). Keep the listener as a class field so `removeHook()` gets the same reference. Register it with order index `-1`: the component is rebuilt on every enable, so a plain `addHook()` lands after the application's own `modifyFiltersMultiSelectValue` listeners, which expect the formatted label, and the formatter then runs on whatever they returned. Coverage: `tests/e2e/filters-date-value-list-rerender.spec.ts`.
- **The list's comparator comes from the FIRST ROW's cell meta, not from `getColumnMeta()`.** All three call sites in `component/value.ts` (`reset()`, `#buildItemsSnapshot()`, `#pruneToExistingValues()`) call `getSortComparatorForMeta(rows[0].meta)`. The first two decide the visible order (clean opening, and the rebuild after a confirmed selection); the third only feeds its sorted array into a membership check, so its order is unobservable. That is how `type` has always been read there, and `filterValueComparator` (DEV-2579) rides the same read, so a `cells()` callback that sets either key for the first listed row only would order the whole column — the public docs say so. **The two visible sites do not even read the same first row.** `reset()` sources `_getColumnVisibleValues()`, which for a column with no conditions reads in VISUAL row order (`getIndexesSequence()`), so it follows the sort; `#buildItemsSnapshot()` sources `getDataMapAtColumn()`, which is PHYSICAL and sort-independent. Under an active row sort `rowEntries[0]` and `filteredRows[0]` are therefore different records. That is inert for the supported `grid` and `columns` scope, where every row resolves the same function reference — which is exactly why the option's scope stops there. It stops being inert the moment a per-row `cells()` value enters the picture, and then the list order changes between the first opening and a reopen after OK. So do not read column meta at one site only, and do not assume the two sites agree on which row they sampled. Ordering can never change the filter's result: `unifyColumnValues()` dedupes with a `Set` BEFORE it sorts, so a comparator cannot add or drop a value. Keep it that way; a hook that hands the built array to user code (PR #11126) was rejected for exactly that reason. `filterValueComparator` is declared `@configScope grid columns` with a `NOTES` entry in `handsontable/scripts/utils/option-levels.js` — change either and regenerate the option-levels page (`npm run generate:option-levels --prefix handsontable`).

## Condition inputs and date/time parsing

- Date and time conditions parse BOTH the cell value and the user input with `parseToLocalDate()`/`parseToLocalTime()` (`helpers/dateTime.ts`), which accept **only strict ISO strings** (`YYYY-MM-DD` / `HH:mm[:ss]`) and return `null` otherwise — a `null` makes the condition reject every row. Never feed these parsers locale-formatted text.
- A condition descriptor's `inputType` (`'date'` / `'time'`) controls the native input type rendered in the menu: `ConditionComponent` applies it via `InputUI.setType()` on condition select and on saved-state restore. A condition with inputs that expects ISO date/time values MUST declare `inputType`, or users get a free-text field whose locale-formatted input never matches. A condition key **shared across column types** (`between` serves `numeric` and `date`; `eq` and `neq` serve every type) cannot declare one `inputType`: it declares `inputTypeByColumnType` (`{ date: 'date' }`, and `eq`/`neq` add `'intl-date'`), and `ConditionComponent#getInputType()` resolves it from the selected column's data type. Both the select path (`#onConditionSelect`) and the restore path (`setState`) call it. `updateState()` hands `setState` the raw registry descriptor, so patching only `getOptionsList()` fixes the first pick and reopens the menu with text inputs. Never fix this by registering a second key: `availableConditions` lists, `exportConditions()`, and API-set conditions all match on `between`. `eq`/`neq` stay on text for `intl-time` and `intl-datetime`: a time input yields `HH:mm` while those cells can hold seconds, so an equality match would never hit.
- `InputUI` syncs its value on `keyup`, `input`, AND `change`. A value picked from the native date/time calendar fires no `keyup` — do not remove the `input`/`change` hooks.

## Server-backed filtering is read live, not updated

`#isDataProviderActive()` calls `hasExternalDataSource` on every check rather than being cached, because `updateSettings({ dataProvider })` never carries `filters` in the payload, so it never reaches this plugin's own `updatePlugin()` — a view switch between a server-backed view and a local one is the everyday case.

## A failed server fetch rolls back only the view on screen

`#onAfterDataProviderFetchError` skips the rollback when the hook's third argument, `isVisible`, is `false`: that failure belongs to a view the grid does not show, and importing `#dataProviderFilterRollbackStack` would replace the visible view's conditions while its rows stay filtered. When DataProvider's owner changes the view, DataProvider calls the internal `_resetDataProviderRollback()` (`@private`, not API; a no-op while this plugin is disabled) — after the change and again after replaying the arriving view's response — so the stack holds the arriving view's own conditions. Otherwise it is left by the last server filter action in ANY view, and a page-change failure on the arriving view imported the previous view's conditions. The reset sets `#previousConditionStack` to the conditions on screen too, because `#filterInternal` rebuilds the rollback stack from it at the start of every filter pass, and a switch between two unfiltered views runs no pass at all — without it, the first failed server filter on the arriving view rolled back to the previous view's conditions. This plugin never listens to an owner plugin's hooks; `test/__tests__/releasedPluginsViewAgnostic.unit.js` fails if its source names the owner plugin or its hooks.

## `_findInvalidConditions()` guards a restore, not the user's own calls

`importConditions()` empties the collection first and throws on an entry it cannot take (an unregistered
operation or condition name, two entries for one column with different operations, arguments an input
decorator rejects such as `by_value` with a non-array), which leaves the grid with no conditions. A caller
that holds input it did not build (the `ViewState` plugin's restore) asks the `@private`
`_findInvalidConditions()` first. It answers with the path (`[2].conditions[0].args`) and the reason of the first
entry it cannot take, or `null`. It binds every condition with `getCondition()` inside a `try`, because
the decorator is where wrong arguments throw.

A condition the column does not offer is a SEPARATE question, `_findUnavailableConditions()`, asked only
after `_findInvalidConditions()` passed. It answers one problem per entry, and the restore leaves those
columns out and restores the rest, instead of skipping the whole part: an app that narrows
`availableConditions` in a later release, or changes a column's type, must not lose every saved filter.
Do not fold it back into `_findInvalidConditions()`, whose first problem skips the part. It must NOT ask
`getAvailableConditions()`: that reads the type from the
untrimmed rows, so a state captured while a filter hid every text row of a mixed column names `gt`, and
the same grid refused it once the filter was cleared. `#createOfferableConditionsScanner()` reads the type of
every PHYSICAL row (trimmed ones included) and accepts the union of the lists of every type present, plus
the `text` list when there are several, which covers any row subset the menu could have seen (a type
that a get-meta hook derives from the visual row is the one thing it cannot see). The scan is lazy and
kept per column for one call: it stops as soon as the asked name is covered (a uniform column after its
first row), and only proving a name unavailable walks the whole column. A trimmed row is read with a
visual index at least TWO past the last visual row (`countRows + 1 + physicalRow`), never with its
physical index, because HiddenRows reads `row - 1` and one past the end named the real last row: that index usually names another visible row, and
MergeCells or SheetsBar then wrote that row's `hidden`/`copyable` or tracked keys onto the trimmed
record's stored meta, from a check documented to apply nothing. Only the names of the stock lists are checked (`KNOWN_CONDITION_NAMES` minus `none`):
`by_value` is in no list, and refusing it would make every captured value filter invalid on its own
grid. A condition added through `addCondition()` outside its column's list (`gt` on a text column) still
filters; a view state that carries it restores without that column's filter. The check lives here, not
in `importConditions()`, which keeps taking such conditions. The restore must ask the plugin rather than import
`conditionRegisterer`/`logicalOperationRegisterer`: the engine is shared with SheetsBar, and a caller outside
the Filters folder reading the registries is how a rename there breaks it silently.

## The header listener outlives `disablePlugin()`, not `destroy()` (DEV-775)

The constructor binds `afterGetColHeader` straight on the grid (`this.hot.addHook`), so the
`htFiltersActive` marker keeps updating while the plugin is disabled. `destroy()` must remove it itself,
first, while `hot` still exists: the callback starts with `this.hot.toPhysicalColumn()`, so a Filters
instance destroyed ahead of the grid threw on the next header render. Pinned by
`tests/e2e/plugin-destroy-update-settings.spec.ts`.

## The condition select is a list select, and `ui/select.ts` is its adapter (20.0)

`SelectUI` keeps the API the components use (`setItems()`, `setValue()`, `getValue()`, `openOptions()`,
`closeOptions()`, the `select`, `afterClose` and `focus` local hooks) over `createListSelect()` of the shared UI
layer (`../../utils/ui/AGENTS.md`, `select/`). The value stays the condition's item object; the list select works
on its `key`. Rules that each had a defect behind them:

- **Names.** The select is named through its own visually hidden `label`: "Filter by condition" for the first
  (`FILTERS_DIVS_FILTER_BY_CONDITION`), "Second condition" for the second (`FILTERS_LABELS_SECOND_CONDITION`,
  passed by `filters.ts` as `selectLabel`). The visible section label (`.htFiltersMenuLabel`) is `aria-hidden`
  while `ariaTags` is on, or a reader hears the phrase twice. The part is a `div` of the panel since the panel
  became a section, so the `label-content-name-mismatch` findings of the menu row (`td.htFiltersMenuCondition`) are gone.
- **The button is a Tab stop and carries `data-hot-input`**: the column menu moves the focus between the panel's
  controls, and the flag keeps the grid listening on a press.
- **`update()` writes the value only when it changed.** `BaseUI#element` runs `update()` on every read, which a
  menu render does, and `setValue()` draws the open list again. The adapter keeps the key it wrote last
  (`#writtenKey`, reset by `setItems()`): the list select reports `''` for a key it does not offer, so comparing
  with its value wrote a stale condition again on every render. `update()` also re-applies the translated name
  through `setLabel()`, because the controls outlive a language change.
- **A condition the list does not offer stays shown.** After `availableConditions` narrowed, the applied
  condition is no option; `update()` writes its name into `.ht-select__value` itself.
- **Choosing the chosen condition again is a choice.** The adapter listens on the list select's `onChoose`, not
  `onChange`, so the `select` hook runs and the focus moves to the condition's value input, as with the menu grid
  of 19.x. `onChange` stays silent for an unchanged value, as a native `select` does.
- **A separator is no option.** `#toOptions()` turns a `SEPARATOR` item into `separated: true` on the option that
  follows it (`ht-listbox__option--separated`).
- **Placement is the 19.x one, computed by the menu library's `Positioner(false, true)`**: under the select, at
  the old offsets (5px before the inline start in LTR, 31px in RTL, 1px above), moved up to end inside the
  viewport, never flipped (DEV-3994). A list taller than the viewport is capped on the POPUP (`max-height`), whose
  stylesheet lets the list shrink inside it: the listbox rewrites its own `max-height` on every render. The capped
  list takes `overscroll-behavior: contain`.
- **The open list follows its select by keeping its offset** (the list select's `followButton()`), on a scroll and on a reflow of the page. The column menu moves first and the select with it; the list never asks its profile again, so the lift from the open stays (`tests/e2e/popup-follow-reflow.spec.ts`).
- **The popup keeps the classes `htSelectUI htFiltersConditionsMenu`**, not `htMenu`. The column menu stays open
  on a press in it because the popup records its anchor (`isInsidePopupAnchoredIn()`, `../../utils/ui/AGENTS.md`).
- **A press on the select must not run the menu's highlighted command.** The button focuses itself on
  `mousedown`, the engine then drops that press, and the menu's selection stays where the keyboard left it
  (`../../utils/menu/AGENTS.md`, "A release on a focused control the grid built runs no command"). The guard
  reads the button's `data-hot-input`, so keep it: without the mark the press runs the command again.
- **`uiContainer` in another document:** the select is built by the grid's document and sits in the container's.
  The popup tells its anchor by node type for that reason. Covered by the `ui-container` host of
  `tests/e2e/ui-hosts.spec.ts`.
- **The arrow icon follows the theme through the UI context's `iconHost`**, so `SelectUI` overrides no
  `refreshIcons()`. `tests/e2e/icon-elements.spec.ts` pins a runtime remap.

Pinned by `ui/__tests__/select.unit.ts`, `tests/e2e/filters-condition-select.spec.ts` (names, roles, keys,
`ariaTags` off), `tests/e2e/filters-condition-list-viewport.spec.ts`, and the `filters-condition-list` placement
fixtures.

## Where to look next

- Coordinate translation rules and `IndexMapper` usage: `coordinate-systems` skill and `handsontable/.ai/ARCHITECTURE.md`.
- Plugin contract, hooks, settings validation, IndexMapper integration: `handsontable-plugin-dev` skill.

## The panel's controls are the shared controls of the UI layer (20.0)

Every control of the panel comes from `utils/ui/controls/`, through a thin adapter that keeps the `BaseUI` API the
components use (local hooks, `focus()`, `element`, `refreshIcons()`): OK and Cancel are `ButtonUI` over
`createButton()` (`primary` and `secondary`), "Select all" and "Select none" are `ButtonUI` with the `link`
variant, the search field and the two condition values are `InputUI` over `createSearchInput()` and
`createTextInput()`, each named by a hidden `label` (the placeholder is never the name), and the And/Or
operators are one `RadioGroupUI` over `createRadioGroup()`, a `fieldset` named by a hidden legend
(`Filters:labels.operator`, "Combine conditions") with one Tab stop and the arrow keys between And and Or.
No element is wrapped around a control: each adapter makes the shared control its `element` and puts its `ht-filters-panel__*` name and its 19.x
class names on it (legacy names): `button.htUIButton.htUIButtonOK` (never `htUIInput`, which would pull the
19.x text field rules onto a button), `button.htUISelectAll` / `.htUIClearAll`, `div.ht-field.htUIInput` (so
`.htUIInput input` still matches), `div.ht-field.htUISelect`, the search field `div.ht-field.htUIInput
.htUIMultipleSelectSearch` with the `search` role, and the radio group `fieldset` directly in the operators part, its
radios and dots keeping `ht-filters-panel__operator-option` / `ht-filters-panel__operator-icon` and `htUIRadio` /
`htUIRadioIcon`. `SelectUI` and `MultipleSelectUI` do not run
`BaseUI#build()`: with `wrapIt` it built an empty `div` and listeners on it that no one read, and `MultipleSelectUI`
must not listen on its root (its `keydown` hook is the list's Escape and Tab, which a root listener would fire twice).
An adapter that replaces `_element` does it in `build()`, before the element reaches the document. The look is the shared controls' own: the 19.x look
rules in `_filters.scss` and `form-elements/` (which read both names) are scoped with `:not(.ht-button)`,
`:not(.ht-input)` and `:not(.ht-radio)`, so they reach markup an application builds with the 19.x names and never
a shared control. Do not draw a control's look in this plugin's stylesheet: a missing look is a variant of the
shared control. `refreshIcons()` re-applies the theme's icon mapping to the radio dots and the search icon on
every menu show, because the controls are built once and live as long as the plugin; `syncIcon()` re-applies only
when the theme's icons revision moved.

**The "Filter by value" list draws its ticks through the grid's own theme.** It is plain DOM built
with the grid's `UiContext` (`createUiContext(hot, eventManager)`), whose `iconHost` is the root instance,
so a class-list or renderer mapping reaches the ticks and a later theme switch is followed. Nothing links
an icon source by hand: core no longer calls `linkIconSource()` (`themes/engine/icons.ts`), which stays
as a working legacy export because 19.0 shipped it with a declaration file.

## The panel is a section of the column menu, not rows of it

Until 20.0 the five components were five menu items (`filter_by_condition`, `filter_operators`, `filter_by_condition2`, `filter_by_value`, `filter_action_bar`), each drawn in a cell of the menu grid, so form controls sat inside `role="menu"`. They are one panel now: a section of the column menu (`fieldset.ht-menu__section.ht-filters-panel`, key `filters`), drawn below the items.

- **The plugin adds the section in `afterDropdownMenuDefaultOptions`**, as an entry with a `render` function and no `name`, `callback` or `renderer` (`../dropdownMenu/AGENTS.md`, "A plugin adds a section through the default-options hook"). It always pushes the entry and answers `hidden()` for a column with nothing to show (`filters: false`, an empty `panel`, every part hidden). Never skip the push: the menu would then report the `'filters'` key of the user's list as one that names nothing.
- **`#getPanelComponents()` decides what is drawn**, for the column the menu is built for: the parts of `panel` in order, `byCondition` as the first condition alone or with the operators and the second condition (`conditions`), each component left out while `isHiddenInMenu()` answers `true`. Both settings are read per column first (`#getPanelSetting()`), then from the grid level. The components themselves always exist, with their state maps, whatever the panel shows.
- **OK and Cancel are sized under `.htFiltersMenuActionBar`** (`_filters.scss`), half of the bar each, less the gap. The 19.x rule sat under the menu's `table tbody tr td` and no longer reaches the `div`. Pinned by `tests/e2e/filters-action-bar-buttons.spec.ts`.
- **`panel: undefined` and `conditions: undefined` reset to the default**, at the grid level (the validators accept `undefined`, as `availableConditions` does) and per column (an own `undefined` falls back to the grid-level value without a warning): a wrapper prop left unset sends it.
- **A component draws itself with `renderInto(element)`** into a `div` the base class makes in `mount()`, and `unmount()` removes it when the menu closes (the section's cleanup). The parts keep their class names (`htFiltersMenuCondition`, `htFiltersMenuOperators`, `htFiltersMenuValue`, `htFiltersMenuActionBar`) on those `div` elements. `getMenuItemDescriptor()` is gone.
- **A hidden second condition and hidden operators are out of the document** (`setShownInPanel()`), as a hidden row of the menu grid was: a comment node keeps each part's place, and the part is put back before it when a condition that takes operators is chosen. Do not switch to the `hidden` attribute: selectors such as `.htFiltersMenuCondition .htUISelect` then match two elements where 19.x matched one, which broke three specs here and would break an application's.
- **The menu owns Tab.** `menu/focusController.ts` and `menu/focusNavigator.ts` are deleted, with the `menu:filters` shortcut context. The panel's controls are plain Tab stops (no `tabindex="-1"`), and the menu's sections code moves the focus (`../../utils/menu/AGENTS.md`, "Sections"). Three consequences: the And/Or radios are one stop; the list of values is one stop (Tab from "Select none" lands on it, ArrowDown from the search field enters it too, and Tab on a value goes on to the control after the list, which is why `ui/valueList.ts` lets Tab travel on); in the menu of a column with `filters: false` Tab closes the menu, as in a grid without Filters.
- **OK changes only the drawn parts.** `#getPanelComponentIds()` names the components `panel` and `conditions` pick for the column; restore and `saveState()` use only those. On OK, `#onActionBarSubmit` reads a drawn part from its component and a part not drawn from the collection (`#getStoredPartStates()`: the first and second non-by-value condition and the `by_value` condition). So a condition set through the API that the panel cannot show (a second condition with `conditions: 1`, any condition under `panel: ['byValue', 'buttons']`, a by-value condition without `'byValue'`) survives OK, as in 19.0.0. Do not submit `none` for an undrawn part: a values-only panel then wiped the API condition on an OK with no edit. The operator is NOT read from the collection: with the operators not drawn, OK joins the conditions with AND, so `a OR b` with `conditions: 1` becomes `x AND b` after an edit. That matches 19.0.0 (measured on its CDN build) and is kept on purpose. Conditions past the second non-by-value one have no part and are dropped on OK, as in 19.x. Which keys the user set is kept in `#userSetPanelKeys` (filled by `updatePluginSettings()`), because `getSettings().filters` holds only the last object passed and the plugin's merged copy starts from the defaults. Pinned by `__tests__/panelSection.unit.js`.
- **`#onComponentChange` measures the menu only while it is open.** A condition can be chosen as the menu closes, and a closed menu has no grid to measure (`updateMenuDimensions()` threw there and aborted the legacy suite).
- **The keys of 19.x are deprecated, not removed, until 21.0.** A `dropdownMenu` list the setting declares (the array form, or the keys and string values of the object form of `items`) that names `filter_by_condition`, `filter_operators`, `filter_by_condition2`, `filter_by_value`, or `filter_action_bar` still shows the panel: the section entry carries the keys as `retiredKeys`, so the menu reads each as the section's own key (it places the panel, with no unknown-key warning), and `#getDeprecatedPanelSettings()` turns them into the `panel` and `conditions` they meant (a part where its first key is listed; `conditions: 2` with `filter_operators` or `filter_by_condition2`). A `panel` or `conditions` the grid sets wins, and a column's own value wins over both. Three combinations have no exact 20.0 form: `filter_operators` without `filter_by_condition2` and `filter_by_condition2` without `filter_by_condition` both give two conditions with the operators, and `filter_by_condition` with `filter_by_condition2` but no `filter_operators` (no And/Or choice in 19.x) gives `conditions: 2`, which draws the operators. One warning (`#warnAboutRemovedMenuKeys()`, from `onGridReady()`) names the keys and the 21.0 removal. An object entry with such a `key` is an item of its own, never one of these keys. An item stored under such a key in the object form of `items` keeps only the placement: its own properties (a 19.x `hidden()` per column, a `name`) are ignored, and the menu warns once per key (`#warnAboutItemsUnderSectionKeys()` in `dropdownMenu.ts`). A list given as a function is not read: there the menu reports the key as one that names no item, on the first open (function lists are new in 20.0). The default-options hook gets no entry for these keys, so a 19.x listener that set `hidden` on one finds nothing to change.
- Enter in a condition's text field does not apply the filter, as before; Enter in the search field of the values does (`component/value.ts`).

Pinned by `tests/e2e/filters-menu-focus-order.spec.ts`, `tests/e2e/filters-panel-section.spec.ts`, `__tests__/panelSection.unit.js`, and the legacy `__tests__/plugins/dropdownMenu.spec.js`.

