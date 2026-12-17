# Pivot plugin

Read this before touching `src/plugins/pivot/`. The plugin summarizes the rows of the grid in a pivot
table that takes the place of the source rows inside the same grid. It has five parts with hard borders
between them: a pure engine, a controller, a view builder, a view host, and the fields UI.

```
pivot.ts          the plugin: lifecycle, hooks of the source grid, settings, the two core hooks
types.ts          PivotSettings and the public type re-exports
engine/           pure computation: no Handsontable, no DOM, no globals
controller/       PivotController (config, recompute, filters, drill-through), the filters bridge,
                  source.ts (PivotSource: where the rows are read and written), sheetFilters.ts
grid/             viewModel.ts (engine result → { data, settings }), host.ts (the host interface),
                  nestedGridHost.ts (the host of this step), pivotView.ts (controller ↔ host adapter),
                  nestedGrid.ts (createNestedGrid(), applyNestedGridTheme(): shared with the drill dialog)
ui/               the fields UI; talks to the controller only
  context.ts      PivotUiContext: what every UI part gets from the plugin
  fieldsUi.ts     mountFieldsUi(): mounts the sidebar or the toolbar by the `fieldsUi` option
  common/         labels, config actions, menu builders, the menu glue over core Menu, controls, the pill,
                  the switch, the start prompt, the value filter popup, describeChange() for announcements,
                  dialog.ts (the Dialog plugin of the source grid: shared by the drill-through and the wizard)
  drag/           the pointer gesture over core's DragController, the drop slot, FLIP, the drag feedback
  fieldList/      the field list editor (fields, zones, pills, its drag) and the field pane around it
  sidebar/        the field pane in the `end` layout slot
  toolbar/        the zone bar in the `top` layout slot, its chip drag
  contextMenu.ts  the "Create pivot table" entry of the source grid's context menu
  headerMenu/     items.ts (pure item builders per header role), headerMenu.ts (the "Pivot" entry of the
                  source column menu, and the column menu of the pivot view)
  drillThrough/   draft.ts (pure: the draft rows and their diff), drillDialog.ts (the dialog content and
                  the draft grid), drillThrough.ts (double-click and Enter on the pivot view)
  wizard/         the "Create a pivot table" dialog: wizard.ts (mountWizard(): open, the done toast, the
                  focus after close), wizardDialog.ts (the dialog content: render, focus, announcements),
                  model.ts (pure: the steps and the draft config), suggest.ts (pure: suggested fields),
                  draft.ts (DraftSession: apply or cancel, the filters snapshot), words.ts (the phrases),
                  sketch.ts, smallPreview.ts, asideTable.ts (the plain tables of the aside), screens/
```

## What this plugin owns

- The `pivot` option (`true` or a `PivotSettings` object) and its validators and defaults.
- `PivotController`, returned by `getController()`: the one API a pivot UI uses. It throws while the
  plugin is disabled.
- The hooks `afterPivotConfigChange(config)` and `afterPivotToggle(isShown)`.
- The pivot view: a nested, read-only Handsontable instance with `nestedRows`, `nestedHeaders`,
  `collapsibleColumns`, and `columnSorting` (indicator only), plus the empty message.
- The grid replacement it registers with the layout manager under the key `pivot` (with sheet tabs
  one per pivot table, under `pivot:<sheet id>`).
- The fields UI (`ui/`): the field pane (`fieldsUi: 'sidebar'`, the default) or the zone bar
  (`fieldsUi: 'toolbar'`), with their menus, the value filter popup, and the drag of fields and pills.
  `#mountFieldsUi()` in `pivot.ts` reads `fieldsUi` and `wizard` in `onGridReady()`. `wizard` (default `true`)
  makes an empty layout show the start prompt in place of the empty zones.
- The wizard (`ui/wizard/`, option `wizard`, default `true`): "Guide me" of the start prompt opens the
  "Create a pivot table" dialog in the source grid's Dialog plugin. Finish applies the draft through the
  controller, shows the view, and shows a "done" toast through the Notification plugin when it is
  enabled. `wizard: false` removes the start prompt and the wizard.
- The styles `styles/components/plugins/_pivot*.scss`: `_pivot.scss` (the view), `_pivot-controls.scss`,
  `_pivot-drag.scss`, `_pivot-field-list.scss`, `_pivot-field-pane.scss`, `_pivot-toolbar.scss`,
  `_pivot-drill-through.scss`, `_pivot-wizard.scss`.
- The header menu (`headerMenu`, default `true`): a "Pivot" submenu at the end of the source grid's
  column menu, and a column menu on each header of the pivot view that has commands.
- The "Create pivot table" entry of the source grid's context menu, and the public methods behind it:
  `showPivot(options?)`, `hidePivot()`, `isPivotShown()`. The entry is in the default items
  (`inDefaults: true`) and hidden while the view is shown. `showPivot()` takes
  `{ destination, config }`: `'current'` (the default) or `'newSheet'` (needs the SheetsBar plugin;
  without it the call warns once and does nothing). Any other value does nothing. `getPivots()` lists
  the pivot tables. See [With the SheetsBar plugin](#with-the-sheetsbar-plugin).
- The drill-through (`drillThrough`, default `true`): the source rows of a pivot cell as an editable
  draft in a dialog of the source grid's Dialog plugin; Save goes through
  `controller.commitSourceChanges()`.
- The focus scope `pivot` (`FOCUS_SCOPE_ID` in `grid/nestedGridHost.ts`) around the pivot view (with
  sheet tabs one per pivot table, with the id of its grid replacement).

## What this plugin does not own

- **No dialog of its own.** The drill-through and the wizard use the Dialog plugin of the source grid
  through `ui/common/dialog.ts` (`requireDialogPlugin()`, `showPivotDialog()`, `hidePivotDialog()`).
  With `dialog` off each warns once: the drill-through opens nothing, and the start prompt hides "Guide
  me" (`ctx.guide` is false) and keeps "Start from scratch".
- **No notification of its own.** The wizard's "done" toast is `getPlugin('notification').showMessage()`;
  with `notification` off there is no toast.
- **The wizard opens only from "Guide me"** (and the private `_startWizard()`). The context menu entry
  and `showPivot()` show the view without it. There is no bar with Create, Edit, and Delete buttons.
- **No menu plugin of its own.** The source entries go through `registerMenuEntries()`; the pivot view
  uses the DropdownMenu plugin of the nested grid.
- **No header drag.** Dragging a source column header onto a zone is dropped, not postponed. Do not add
  hooks for it.
- **No filtering of its own.** Filters are the Filters plugin of the source grid; `controller/filtersBridge.ts`
  reads and writes them through `getPlugin('filters')` and answers empty while that plugin is not
  `enabled`. Never enable `filters` on the nested grid: `nestedRows` splices `__children`.
- **No sorting in the nested grid.** The engine sorts. `beforeColumnSort` always returns `false` and
  forwards the request; the indicator is put back with `setSortConfig()` after every reload.
- **No layout slot for the view.** The view is a grid replacement
  (`../../core/layout/layoutManager.ts`), not a slot. Only the fields UI sits in a slot.

## The host design

- **The plugin never touches a grid directly.** It builds a `PivotViewHost` (`grid/host.ts`) in
  `createViewHost()` and a `PivotGridView` that turns each engine result into a `PivotViewModel`
  (`grid/viewModel.ts`, pure) and calls `host.update(model)`. With sheet tabs every pivot table has a
  `NestedGridHost` of its own (`createViewHost(key)`), so its collapsed groups, selection, and scroll
  survive a tab change with no capture and restore.
- **`NestedGridHost` replaces the table area, not the root.** It builds the nested grid the way core
  builds its own (`new hot.constructor(element, settings)` + `init()`), inside an element it registers
  with `hot.getLayoutManager().registerGridReplacement('pivot', element)`. `showGridReplacement()` puts
  `ht-grid-replaced` on `.ht-grid`, and `base/_base.scss` hides every other child of the grid area. The
  root wrapper and the four layout slots stay, so there is one root and one set of slots.
- **The nested grid is not a root instance.** It has no layout manager, Dialog, EmptyDataState,
  Notification, or Loading, and it is never license-checked. The host draws the empty message itself
  (`.ht-pivot-view__empty`, `role="status"`), with three phrases: `PIVOT_EMPTY_SOURCE_REMOVED` when
  the source sheet of a pivot tab is gone, `PIVOT_EMPTY_LAYOUT` when the layout has
  no row field and no value, `PIVOT_EMPTY_FILTERS` when the filters leave no row.
- **What the nested grid follows from the source grid:** the theme (`getCurrentThemeName()`, then
  `afterSetTheme` → `useTheme()`), `layoutDirection`, `language`, `locale`, and the box. The box is the
  inline `width` and `height` core wrote on `hot.rootElement` (the slots are already taken off there),
  read on every `show()` and after an `updateSettings()` that carries `width` or `height`.
- The plugin is off in a non-root instance (`isEnabled()` checks `isRootInstance()`), because only a root
  has a grid area and a layout manager.

## The fields UI

- **One `PivotUiContext` per pivot table and options update** (`ui/context.ts`): the source grid, the controller, the plugin's
  event manager, the `utils/ui` context, the labels, `announce()`, `createId()`, `startWizard()`. Every
  UI part takes it, so `ui/` has no module-level mutable state; ids come from `ctx.createId()`.
- **Mounted in `onGridReady()` through `ui/fieldsUi.ts`** (`#bindFieldsUi()`), and destroyed when the
  plugin releases its controllers (`#release()`). The grid has one fields UI; with sheet tabs it is
  mounted again for the pivot table of each tab the user opens. The
  sidebar registers its root once in the `end` slot, the toolbar in the `top` slot, both under the key
  `pivot`, and unregisters with the same side. The root never moves on a source ↔ pivot switch: the
  slots stay while the view replaces the table area. Skip `unregister()` when the grid is destroyed.
- **`FieldsUiState` survives `updateSettings({ pivot })`.** That call builds a new controller, a new
  context, and a new UI; the plugin keeps one state object (the collapsed pane) for its whole life.
- **`updateSettings({ pivot })` keeps the layout and the shown view** unless the payload names them.
  `updatePlugin()` builds a new controller only when the payload holds a controller key
  (`CONTROLLER_KEYS` in `pivot.ts`), and then carries the config and the shown state to it; otherwise
  it keeps the controller and mounts the UI parts again. Layout keys in the payload replace those
  parts of the layout, and `enabled` decides the view. So `{ pivot: { fieldsUi: 'toolbar' } }` only
  swaps the UI.
- **The UI talks to the controller only**: `getConfig()`, `getFields()`, its events (`configChange`,
  `toggle`, `filterChange`), and `applyChange()` (`ui/common/applyChange.ts`), which turns the pivot on
  with the first change. Import engine things from the `engine` barrel or `types` only, never from the
  nested grid or another plugin's folder.
- **Labels are data.** Code reads `ctx.labels` (`ui/common/labels.ts`, getters over
  `hot.getTranslatedPhrase()`), so a language change shows on the next render. Every string is a
  `PIVOT_*` constant with a phrase in every file of `src/i18n/languages/`.
- **Menus go through `ui/common/menu.ts`** over core `Menu` in standalone mode (a press inside a submenu is inside: `Menu#containsElement()`): one menu per grid, in
  the grid's portal, the focus back to the opener or to `resolveFocusTarget()`. The builders
  (`menus.ts`, `totalsMenus.ts`) return items with a `callback`; at open time each key is rewritten to
  its `parent:child` path (two submenus may hold the same key) and each name is written as text
  (field labels are user data).
- **The value filter is a `utils/ui` popup** (`ui/common/valueFilter.ts`) around the shared value list.
  One is open per grid. Other filters open the Filters plugin's menu through the controller.
- **The drag gesture runs on core's `DragController`** (`ui/drag/gesture.ts`: threshold, pointer
  capture, cancel triggers, the click after a drag). The drop slot (`dropSlot.ts`), FLIP (`flip.ts`),
  and every visual (`dragFeedback.ts`: the ghost in the portal, the insertion line, zone states, the
  flash) are plugin code, shared by the field list and the toolbar. A new drag builds on them and adds
  no visuals of its own.
- **State is in attributes**, not classes: `data-ht-*` (`data-ht-collapsed`, `data-ht-start`,
  `data-ht-pivot-*` for the drag), `aria-*`, `hidden`. `data-zone`, `data-chip`, `data-field`,
  `data-drag`, and `data-focus-id` are what the drag code and the tests select by.
- **An empty zone shows the hint "Drag fields here"** (`PIVOT_DROP_HINT`, `ctx.labels.dropHint`) in both
  UIs: a `span.ht-pivot-drop-hint` as the only child of the zone's pill list, with the host's own class
  for its box (`ht-pivot-field-list__hint`, `ht-pivot-toolbar__hint`). The color and the font size are
  the shared rule's in `_pivot-drag.scss`. The hint is as tall as a pill, so a zone keeps its height
  when its first field lands. In the bar it is one line with an ellipsis and takes no pointer event,
  and the insertion line of an empty zone stays under the header (the add button holds
  `data-drop-end`); in the pane the hint itself holds `data-drop-end`.
- **The UI root carries the `handsontable` class** and sets its own surface, text color, and font. The
  `ht-button`, `ht-switch`, and `ht-checkbox` rules are scoped to that class, and a plain slot element
  is unstyled (white in dark mode).

## Accessibility plan of the fields UI

- Surface: the field pane (`aside`) in the `end` layout slot, or the zone bar in the `top` slot, of the
  source grid's root wrapper; menus and the value filter popup in `rootPortalElement`; the drag ghost
  in `rootPortalElement`.
- Pattern: native controls in a named container: the pane is an `aside` (complementary), the bar a
  `role="group"`, both named "Pivot fields". In the pane, field rows are a `ul` of native checkboxes
  with one tab stop (a grouped date is a heading checkbox, checked, unchecked, or mixed, over a nested
  `ul` of its fields). In both, zones are named groups (`role="group"`) whose pills are a `role="list"`
  of `listitem`s, each with native `button`s (label, remove). The bar has no field list: each zone
  header has an add [+] button that opens a menu of fields. A drag grip is an icon, hidden from
  assistive technology. The hint of an empty zone ("Drag fields here") is plain text inside the zone's
  group in both UIs: readable, not a control, not a tab stop, and not hidden. It is no part of a
  name: the zone keeps its `aria-label` and the add button its own. It is not announced.
  The source/pivot switch is a `button role="switch"`. Menus are the menu library's (`menu`,
  `menuitem`, `menuitemcheckbox`). The value filter is a popup with a focus layer around the shared
  value list of checkboxes. The start prompt is `role="group"` named by its heading.
- Names: every phrase is a `PIVOT_*` constant. Pane and bar: "Pivot fields"; switch: "Pivot"; search
  (pane): "Search fields"; Reset; "More options"; collapse and expand (pane); zone names (Filters,
  Columns, Rows, Values); pill label = the field or value label; remove = "Remove <label>"; add (bar)
  = "Add rows field" (one phrase per zone); swap = "Swap rows and columns"; a menu = the name of its opener.
- Keyboard: Tab order follows the DOM (pane: header, search, fields, zones; bar: switch, the zones
  with their swap and add buttons and pills, Reset, More). In the field pane the list of fields is one
  tab stop: the arrows, Home, and End move between the checkboxes, and ArrowDown in the search box
  enters the list. Space checks a field; Enter on a field opens its "Add to" menu. In both UIs Enter
  or Space on a pill label opens its menu (Values: aggregation and show values as; Rows and Columns:
  subtotals and group by; a filter pill opens its filter), and each menu of a Rows, Columns, or Values
  pill ends with "Move" (`moveSubmenu()` in `ui/common/menus.ts`: up, down, to beginning, to end, to
  another zone). A pill is removed with its remove button in both UIs. Delete on a pill label removes
  the pill in the bar only; the field pane has no Delete key and no add buttons. Menus use the menu
  library's keys in their own shortcuts context. The drag has a no-drag path for every drop (WCAG
  2.5.7): in the pane the checkbox and the "Add to" menu, in the bar the add [+] menus, in both the
  "Move" items of a pill menu. A filter is opened from "Add to" (pane), the Filters add menu (bar), or
  its pill.
- Focus: the pane and the bar are plain content of the root wrapper (no focus scope of their own; the
  grid's shortcuts do not run while the focus is in them). A menu or the value filter returns the
  focus to its opener; after a re-render the focus goes back to the element with the same
  `data-focus-id`. A pill's id is `chip:<zone>:<field>` on an axis and `chip:values:<index>` in Values,
  so a "Move" pick or a drop changes it, and the focus follows the pill's label to its new place
  (`movedFocusId()` in `ui/toolbar/moveFocus.ts` for the bar). After a removal in the bar the focus
  goes to the add button of the zone. The UI never takes the focus on `updateSettings()` or on a
  source/pivot switch unless it held it.
- Announcements (polite, one per action): field added to a zone, removed, moved (with its position),
  rows and columns swapped, layout reset, filter cleared. Both hosts announce after they applied the
  change. A menu pick and every edit of the field list are described from the difference of the two
  configs by the one `describeChange()` (`ui/common/announceChange.ts`); the field list editor itself
  is silent. The bar names a drop, a removal, a swap, and a reset directly. A change made outside the
  UI is not announced, and neither is one that moves no field (an aggregation, subtotals, a total).
- Theme: `--ht-*` tokens only; the pill reuses the `--ht-chip-*` tokens; icon buttons keep the 24px
  target (`--ht-icon-button-hit-area-size`). The hint text is `--ht-foreground-color` at
  `--ht-font-size-small`, in the pane and in the bar.
- Proof: `tests/e2e/pivot-fields-ui.spec.ts` (keyboard path with accessible names; the hint of the bar
  with the names of the zones and the add buttons, and a drop on it). The `pivot` entry
  of `tests/a11y/coverage.mjs` names the axe pages `pivot-sidebar` and `pivot-toolbar`.

## Accessibility plan of the header menu, the context menu entry, and the drill-through

- Surface: menus of the menu library in `rootPortalElement` (the source column menu, the context menu,
  and the nested grid's column menu, which takes `uiContainer: hot.rootPortalElement`); the drill
  dialog in the overlays layer of the source grid (the Dialog plugin).
- Pattern: `menu` with `menuitem` and `menuitemcheckbox`. An aggregation or a calculation is a
  `menuitemcheckbox` with `aria-checked`. A submenu parent is a plain `menuitem`: `toMenuEntries()`
  drops `checked` from a parent, and the renderer still draws the check mark as decoration (for
  example on "Show values as" while a calculation is set). The dialog is the Dialog plugin's
  `role="dialog"`, labeled by its `h2` title (the value label and the row and column path); inside it
  a count line, the draft grid, and the buttons Close (icon), Add row, Cancel, Save.
- Names: `PIVOT_*` constants: "Pivot", "Add to Rows/Columns/Values", "Remove", "Create pivot table"
  (with sheet tabs a submenu parent over the `menuitem`s "In this sheet" and "In a new sheet"),
  "Source rows: N", "Add row", "Save", "Cancel", "Close". Field and value labels are data, written as
  text.
- Keyboard: the menus open with the grid's own keys (Shift+Alt+ArrowDown on a cell of the column,
  Shift+F10 for the context menu) and use the menu library's keys. Enter or a double-click on a value
  or row label cell of the pivot view opens the dialog. In the dialog Tab cycles the draft grid and
  the enabled buttons (the Dialog plugin's containment); Escape closes an open cell editor first, then
  the dialog (a shortcut in the draft grid's `grid` context plus the Dialog plugin's own). The draft
  grid's context menu holds Insert row above/below and Remove row.
- Focus: a menu returns the focus to the cell it opened from. The dialog puts the focus in the draft
  grid's first cell; on close the focus and the keyboard go back to the pivot cell, also after Save
  reloaded the view. The pivot view is one focus scope: Tab from above enters on the kept selection or
  the first cell, Tab from below on the last cell, and Tab out of the last cell reaches the field pane.
- Announcements (polite): a field added or removed from a menu (`describeChange()`), and "Changes
  saved to the source data" after Save. With sheet tabs: "Pivot table created in sheet <name>" after
  a pivot tab was added, and "Pivot table shown" or "Source rows shown" from the Pivot switch. Cancel and Escape announce nothing.
- Theme: `--ht-*` tokens only; the dialog size is a scoped override on `.ht-dialog.ht-pivot-drill-dialog`.
- Proof: `tests/e2e/pivot-header-menu.spec.ts`, `tests/e2e/pivot-drill-through.spec.ts`, and the Tab
  cases of `tests/e2e/pivot-fields-ui.spec.ts`. The drag of a pill has a proven alternative in
  `tests/a11y/checks/drag-operations.mjs` (`pivot-field-move`). The screen reader coverage entries
  (`tests/screenreader/coverage.mjs`) are a declared `gap`.

## Accessibility plan of the wizard

- Surface: one dialog of the source grid's Dialog plugin, in the overlays layer. The "done" toast is
  the Notification plugin's (its own region and announcement).
- Pattern: the Dialog plugin's `role="dialog"`, named by its `h2` title ("Create a pivot table"). The
  steps are not tabs: one step shows at a time, with a progress line ("Step 1 of 3 · Down the side")
  and an `ol` of step dots. On a first run the dots are decoration (`aria-hidden`); when the wizard
  edits a layout each dot is a `button` named by its step ("Numbers, done"), and the current one has
  `aria-current="step"`. Each step has an `h3` question. Field choices are `button`s with
  `aria-pressed` in a named `role="group"`; "More fields" is a disclosure button (`aria-expanded`,
  `aria-controls`). "How should we add it up?" and "Show it as" are the shared radio group (a
  `fieldset` of native radios). Date units are toggle buttons (`aria-pressed`) in a named group. The
  filter checklists and the Totals boxes are the shared checkbox; the checklist search is the shared
  search field. The sketch and the preview are a plain `table` (`th scope`) in a `section` named
  "Sketch" or "Preview".
- Names: `PIVOT_WIZARD_*` constants, plus the shared ones (Cancel, Close, Remove, "Remove <name>", the
  zone names as the pivot terms). Field labels and values are data, written as text.
- Keyboard: Tab order follows the DOM (close, the choices, the swap button, Cancel, Back, Next,
  Finish). The Dialog plugin keeps Tab inside the dialog and closes on Escape. Escape in a filled
  checklist search clears the search first. Enter or Space activates every control; the arrows move
  inside a radio group (native). The wizard has no drag.
- Focus: on open the focus goes to Start (Welcome) or to the question (`tabindex="-1"`). A step change
  moves the focus to the new question. A pick re-renders the step and keeps the focus on the control
  with the same `data-focus` key; when that control is gone (Split it further, Add another number, a
  Remove), the focus goes to the first card of the new level, the new checklist, or the question, never
  to `body`. On Finish the focus goes to the fields UI's switch; on Cancel, Close, or Escape back to
  "Guide me".
- Announcements (polite): the progress line on each step change (the focus move reads only the
  question), and "Pick a number to show, or put something down the side." when Finish becomes
  blocked (one message with the progress line when a step change blocks it: a second polite message
  would replace the first). The hint is visible text beside the buttons and the `aria-describedby` of
  the blocked Next and Finish, which are natively `disabled` and so out of the Tab order.
- Theme: `--ht-*` tokens only (`_pivot-wizard.scss`); the dialog size is a scoped rule on
  `.ht-dialog.ht-pivot-wizard-dialog` in the same file.
- Proof: `tests/e2e/pivot-wizard.spec.ts` (a mouse run, a keyboard-only run with accessible names,
  Escape and Cancel with the focus return, RTL). The axe page `pivot-wizard` scans the Numbers step
  (state `pivot-wizard` in `tests/a11y/harness.ts`, reached with the keyboard). The screen reader
  entry `pivot-wizard` of `tests/screenreader/coverage.mjs` is a declared `gap`.

## Accessibility plan of the pivot tab icon

- Surface: a sheet tab of the SheetsBar plugin (the bar's `button`), drawn by the bar.
- Pattern: unchanged. The tab is the bar's native `button` in its roving tab stop; the icon is an
  `aria-hidden` `i.ht-icon` inside it.
- Names: the tab's name stays the sheet name (no suffix: a suffix would change the name the user gave
  and every lookup by name). The icon is the only thing that tells a renamed pivot tab from a data
  sheet, so it has a text alternative: the tab's accessible description is `PIVOT_LABEL` ("Pivot"),
  through `aria-description` on the tab (every browser of `browser-targets.js` maps it; an element
  inside the tab for `aria-describedby` would add its text to the tab's `textContent`). A data tab has
  no description.
- Keyboard and focus: unchanged, the bar's.
- Announcements: none for the icon. "Pivot table created in sheet <name>" still follows a new pivot tab.
- Theme: the theme's icon through `syncIcon()`, `--ht-icon-size`, painted with the tab's text color, so
  its contrast is the name's in `main` and `horizon`, in every tab state. No new token.
- Proof: "the tab of a pivot table shows the pivot icon" in `tests/e2e/pivot-sheets.spec.ts` (the icon,
  its place, `aria-hidden`, the accessible description, a rename, a tab switch).

## With the SheetsBar plugin

Without `sheetsBar` nothing changes: one pivot table, shown in place of the rows. With it, each sheet
tab has its own pivot table, and the user picks where a new one goes.

**The model: a session per tab, an owned empty sheet for a pivot tab.** `pivot.ts` keeps
`#sessions: Map<sheetId, PivotSession>` (the key is `null` without sheet tabs). A session is one pivot
table: its `PivotController`, its `NestedGridHost`, its filters port, and its `PivotSource`. There are
two kinds:

| `destination` | Tab | Source (`controller/source.ts`) | Filters port |
|---|---|---|---|
| `'current'` | a normal sheet; the view replaces its rows, the switch gives them back | `GridSource`: the grid, valid while the grid holds that sheet | `FiltersBridge` (the Filters plugin) |
| `'newSheet'` | a sheet the plugin added with `addSheet(name, [])`; it holds **no rows**, the view always covers it, there is no switch (`ctx.ownTab`) | `SheetSource`: `getSheetData(sourceId)` plus the snapshot | `SheetFilters` (by value only, kept by the pivot) |

A pivot tab is a real sheet of the bar, so tab order, rename, duplicate, remove, and the tab menu are
the bar's. The pivot view is still the grid replacement: one rendering path, and no `nestedRows` or
`nestedHeaders` settings on a sheet of the host grid. The price is that the sheet under the view is
empty (see the limits).

**A pivot tab shows the pivot icon before its name; a `'current'` tab stays plain.** `#markTab()` calls
the bar's `@private` `_setSheetTabMark(sheetId, { icon, description })` (see `../sheetsBar/AGENTS.md`)
from `#createSession()` for a `'newSheet'` session and clears it in `#destroySession()`, so the mark has
the life of the session: a copy of a pivot tab is marked (its session is built in `afterSheetTabAdd`), an
update that rebuilds the sessions marks again, and disabling the plugin or turning the bar off clears it
(the tab stays, as the plain empty sheet it then is). The bar keeps the mark by sheet id and draws it,
so a rename, a move, a tab switch, a theme or color scheme change, and RTL need nothing here. The plugin
never touches the bar's DOM and imports nothing from its folder. The icon is `pivotRows`
(`PIVOT_TAB_ICON`): the themes have no icon of a pivot table as a whole, icons are generated from Figma,
and of the four zone icons it is the table outline (the POC drew a table glyph in the accent color from
the demo's own CSS). Replace the key when Figma has a pivot table icon. A `'current'` tab is not marked
on purpose: it is a data sheet whose rows the Pivot switch gives back, and the POC had only owned pivot
tabs.

**Storage is a private map, not `sheets[].settings.pivot`.** A write-through with
`updateSheetSettings()` runs a settings cycle on every layout change, a `PivotConfig` may hold the
`BLANK` symbol, and the source sheet id is runtime state. `getPivots()` reads the map
(`sheetId`, `sourceSheetId`, `destination`, `isShown`, `config`); `showPivot({ destination, config })`
writes it. A layout cannot be declared per sheet yet.

**Which tab has a pivot table.** Every normal tab the user opens gets a `'current'` session that is
off, so the fields UI stays in its slot with the switch off (no layout jump between tabs). A session
is a pivot table the user has once it is shown or laid out (`touched`, set by the controller's
`onConfigChange` and `onToggle`), or when it has its own tab (`#isKept()`). An untouched session is
destroyed when its tab is left, and `getPivots()` leaves it out.

| Event | What the plugin does |
|---|---|
| ready step, first time the bar is on (`#syncSheetsMode()`) | the session of the grid becomes the one of the active sheet; the grid-level layout and `enabled` apply to that sheet only |
| `beforeSheetTabChange(old)` | while the grid still holds `old`: takes its `SourceSnapshot` (surviving physical rows, row count, locale, date displays, columns) when a pivot tab reads it; a changed set of rows marks those pivots dirty |
| `afterSheetTabChange` (`#syncActiveSession()`) | hides the other views (`controller.setActive(false)`), drops untouched sessions, mounts the fields UI for the session of the active tab, shows its view when it is on |
| `afterSheetTabAdd` with `duplicateOfId` | the copy of a tab that has a pivot table gets a copy of it: same layout, same shown state; a pivot tab keeps the same source and its filters; a `'current'` copy reads its own rows. The copy of a source sheet gets no pivot tabs |
| `afterSheetTabRemove` | the session of the removed tab is destroyed. A pivot tab that read the removed sheet **stays**, with the message `PIVOT_EMPTY_SOURCE_REMOVED` (`PivotEmptyReason` `'source'`) and its layout: removing a tab never removes another tab |
| rename, move | nothing: sessions are keyed by sheet id, and the bar keeps the tab's pivot icon by sheet id |
| `updateSettings({ pivot })` | applies to the session of the active tab; `fields` or `defaults` rebuild every kept session (`#carry()`, `#restoreSession()`) |
| a sheet's own `pivot` object (a switch, `updateSheetSettings()`) | only `fieldsUi`, `wizard`, `headerMenu`, `drillThrough` apply (`_getObjectSettingDefaults()`); `updatePlugin()` ignores layout keys and `enabled` while `isDataWorkDeferred()` |

**Freshness.** A session recomputes when it is shown and dirty, never on every tab change (a reload
drops the collapsed row groups). The data hooks of the grid mark every session whose `sourceId` is the
loaded sheet (`#sessionsOfLoadedSheet()`), so an edit, an added or removed row, and a sort of the
source reach its pivot tabs. A filter of the source sheet reaches a pivot tab through the snapshot
taken when the user leaves the sheet.

**Drill-through from a pivot tab** writes with a round trip (`#writeToSheet()`): the bar has no write
to a sheet that is not loaded, so the plugin calls `setActiveSheet(sourceId, 'Pivot.drillThrough')`,
applies the changes through the grid's API (`applySourceChanges()`: validators, hooks, formulas),
and switches back. The pivot view stays on screen the whole time (`#isWritingToSheet` keeps the
session bound). A refused first switch writes nothing and warns.

### Limits

- **The sheet under a pivot tab is empty.** `exportFile`, an XLSX export, and a formula that refers to
  the pivot sheet see no values. Copy works from the pivot view (the nested grid) only.
- **Undo.** The bar clears the undo stack on every tab change, so a drill-through write from a pivot
  tab cannot be undone, and it clears the stack of the source sheet. Layout changes were never undo steps.
- **A drill-through write from a pivot tab fires the sheet hooks twice** (`beforeSheetTabChange`,
  `afterSheetTabChange`, and the load hooks, with the source `Pivot.drillThrough`), and a listener
  that cancels the switch cancels the write.
- **A pivot tab has by-value filters only.** `SheetFilters.openFilter()` opens nothing: the Filters
  plugin holds the conditions of the loaded sheet. Its filters combine with the source sheet's
  filters as of the last time the user left that sheet. Rows added to the source after the snapshot
  are kept.
- **An in-place change of a hidden sheet's array** (through `getSheetData()`, with no hook) is not
  seen until something else marks the pivot dirty.
- **`afterPivotToggle` does not fire on a tab change.** Read `isPivotShown()` in `afterSheetTabChange`.
- **`getController()` returns the controller of the active tab.** Call it again after a tab change.
- **A source column removed or renamed after a pivot tab was created** leaves its fields in the
  pivot tab (they aggregate to blanks). The fields of a pivot tab are read once, at creation.
- **The bar turned on or off at runtime** is followed at the next ready step or sheet hook
  (`#syncSheetsMode()`); turning it off keeps only the pivot table of the loaded sheet.

### Traps

- **Pivot is enabled before SheetsBar** (priority 420 against 910). `enablePlugin()` cannot ask the
  bar anything: it builds the session under the key `null`, and the ready step moves it.
- **During a switch the bar's active sheet is already the arriving one** while the grid's hooks
  report the load. `#isSwitchingSheets()` compares it with `#loadedSheetId` (set in
  `afterSheetTabChange`), and every data hook returns early; a load whose source ends with `.switch`
  is skipped too. Without it each tab change marked the leaving tab's pivots dirty.
- **`onGridReady()` runs inside a switch** when a sheet declares `pivot` options. It marks the data
  ready and returns; `afterSheetTabChange` binds the session.
- **Never call `addSheet()`, `setActiveSheet()`, or `removeSheet()` from a before-hook**: the bar
  refuses them there. `#showInNewSheet()` returns while a switch runs.
- **A hidden view must hide through its controller** (`setActive(false)`), not only through the
  layout manager: `showGridReplacement()` of another key hides the element, and the host still
  believes it is shown.
- **A UI part reads the source through the controller** (`getSourceRow()`, `getSourceColumn()`,
  `exportFilters()`, `importFilters()`), never through `hot`: under a pivot tab the grid holds the
  empty sheet. The drill dialog and the wizard draft were moved for that reason.
- **The Pivot switch announces the view** (`togglePivotView()` in `ui/common/toggleView.ts`), not the
  controller: a field added while the pivot is off also turns it on, and a second polite message
  would replace "added to Rows".
- **A pick of the context menu entry moves the focus to the fields UI** only with sheet tabs
  (`#showFromMenu()`), in a later task: the menu puts the focus back on the cell when it closes, and
  under a pivot tab that cell is not on screen.
- **The context menu entry is a submenu with sheet tabs** (`In this sheet`, `In a new sheet`; keys
  `pivot_create:current` and `pivot_create:new_sheet`). Do not add `sheetsBar` to `requires` of
  `feature.json`: the plugin works without it.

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
- **The top and bottom slots carry no inline width while the view is shown.** Core sizes them from the
  table on the source grid's `afterRender`, and a hidden table measures zero, so `syncEdgeSlotsWidth`
  (`core.ts`) clears the width under a shown grid replacement and the slots follow the wrapper's
  layout. The layout manager calls it on show and hide (`onGridReplacementChange`).
- **The overlays of the source grid size against the grid area while the view is shown.** The Dialog
  and the lock screen take `getOverlayLayerWidth()` and the toasts fit `getGridBoxElement()`
  (`core/layout/`), which both read `hot.rootGridElement` under a shown grid replacement: the hidden
  table measures zero. The engine's container observer sits inside the hidden table, so core watches
  the grid area itself then (`observeReplacedGridArea` in `core.ts`) and calls `refreshDimensions()`;
  Dialog and Notification listen to `afterRefreshDimensions`. Before, a toast shown over the pivot
  view covered the field pane, and a dialog kept its width when the container resized. Pinned by the
  "Overlays of the source grid" cases of `tests/e2e/pivot-layout.spec.ts`.
- **The nested grid follows the source root's inline size on the source grid's `afterRender`**
  (`NestedGridHost#followSize`). Core writes a new size there when a slot fills, empties, or resizes
  (a toolbar in `top`, a panel beside a grid with a `width`), then renders the hidden source grid; no
  `updateSettings()` reports it. Without it the wrapper grows by the height of a bar that mounts.
- **`NestedGridHost#useTheme()` puts the theme class AND the theme engine's scope class on the nested
  root** (`applyUiContainerTheme`), before `grid.useTheme()`. `useTheme()` adds the theme class to the
  nested root; alone, it matches the theme's base rules and drops the `colorScheme` and `density` of
  the source grid, which the engine writes under `.ht-theme-x.ht-scope-y`.
- **Font weights 600 and 700 in `_pivot.scss` are literal.** No design token holds a semibold or bold
  weight.
- **The license tiers in `feature.json` (`professional`) are a placeholder** copied from SheetsBar. A
  token, once merged, is never removed or renamed, so settle it before the first release.
- **Engine labels and the controller's filter summaries are English.** Only the two empty messages and
  "Grand total" of `getCellSource()` go through `src/i18n`.

### Traps of the header menu, the context menu entry, and the drill-through

- **`registerMenuEntries()` appends after a separator at the end of the default items**, so "Pivot"
  is the last item of the source column menu (the POC put it first). It shows only with the default
  item pattern or when the key is listed in a custom `dropdownMenu` array.
- **The source entry finds its field by the data prop of the column** (`colToProp`), then
  `fieldColumn()`. A grouped date keeps its key and its entry; do not filter on `descriptor.group`.
- **The nested grid's column menu is filled in `afterDropdownMenuDefaultOptions`**, which replaces the
  items per open. A header without items loses its menu button in `afterGetColHeader` (the plugin
  draws the button on every header; there is no per-column option). A new header role adds its items
  in `ui/headerMenu/items.ts`, or its button goes away.
- **A menu of a nested grid needs `uiContainer: hot.rootPortalElement`**, or it renders inside the
  replaced grid area and is clipped.
- **Item keys are `parent:child` paths** (`toMenuEntries()`); submenus nest to any depth. A submenu
  parent never carries `checked` or `radio`.
- **A press inside a focus scope makes the ROOT grid `listen()`** (the scope manager's click listener),
  which takes the keyboard from the nested grid. `NestedGridHost` re-listens the nested grid on scope
  activation and in a document `click` listener that checks the deep active element, not the click
  target (the Save button of the drill dialog is outside the view, and the focus returns inside it).
- **The focus scope runs only while the view is shown and has rows.** It is unregistered in
  `destroy()`, and skipped when the source grid is already destroyed.
- **The drill-through needs `dialog: true` on the source grid.** The draft grid is built with
  `createNestedGrid()` and themed with `applyNestedGridTheme()`, as the pivot view is.
- **The root of a nested grid takes no side margin.** Core writes the `width: '100%'` option inline
  on the root, so a margin adds to it and the grid ends past its container (the draft grid was 24px
  wider than the dialog, and its last column was cut). The inset is the padding of a wrapper
  (`.ht-pivot-drill__body`).
- **`DrillDialog` removes its content when the dialog hides.** The Dialog plugin keeps the last
  content in its hidden element, and that content holds destroyed buttons and a destroyed grid.
- **Opening the dialog closes the pivot view's column menu.** Core keeps a menu open on an outside
  press after Escape closed its submenu, and it would stay over the dialog.
- **Row label cells open the drill-through too** (the row path over all columns), as in the POC.
  Headers and collapse buttons do not.
- **`dialog.hide()` is synchronous in jsdom** (no `getAnimations()`); in a browser with `animation` on
  it is not. Unit tests of the drill-through reach the handle through a `jest.mock` of
  `mountDrillThrough`.

### Traps of the wizard

- **Every pick renders the whole step again.** `#render` builds new nodes, so it puts the focus back on
  the control with the same `data-focus` key, and `#focusAfter` picks a target when that control is
  gone (the first card of a new level, the new checklist, or the question). Without it the focus falls
  to `body` and the Dialog plugin's Escape and Tab stop working. Give every new control a `data-focus`.
- **Escape and the Tab containment are the Dialog plugin's.** The wizard listens for Escape only in a
  filled checklist search (it clears the search and stops the event). Do not add a key trap.
- **`afterDialogHide` is the one exit.** Cancel, Close, Escape, Finish, and a `dialog.hide()` from
  outside all end in `#onHide`, which removes the content, then applies or cancels the draft. The hide
  animates in a browser; `#hide()` runs `#onHide` right away, so Finish does not wait for the fade.
- **`open()` does nothing while the Dialog plugin shows another dialog** (the drill-through). One
  dialog per grid.
- **The draft changes the filters at once** (the preview needs them); Cancel puts the snapshot of the
  conditions back through `DraftSession`. `structuredClone` is fine there (filter conditions, not a
  `PivotConfig`); jsdom has none, so the tests set a stand-in.
- **The small preview is computed in a later task** (`hot._registerTimeout(fn, 0)`), once per burst of
  changes, and never after the dialog closed. A unit test awaits one timer tick before it reads it.
- **The sketch and the preview are plain tables**, not grids: `grid/nestedGrid.ts` is not used.
- **The done toast shows only when the wizard created the layout** (rows, columns, and values were
  empty at open). Opening the wizard hides a toast that still shows: it would cover the footer.
- **A pivot grid without `dialog` logs one wizard warning at UI mount** unless `wizard: false`.
- **"Next →", "← Back", and "Start →" carry their arrows in the phrase**, also in RTL languages.
- **`compactNumber()` formats with `en-US`** (the POC's short numbers, "20.7K"); it does not follow
  the grid's locale yet.

### Traps of the fields UI

- **The UMD bundle injects its own copy of the core CSS.** An SCSS change shows in the Playwright
  fixture only after `npm run build:umd` (from `handsontable/`); the theme files need
  `build:themes-css`.
- **Jest needs `BABEL_ENV=commonjs`**: `BABEL_ENV=commonjs npx env-cmd -f ../hot.config.js jest
  src/plugins/pivot/ui` (add `NODE_OPTIONS=--expose-gc` as `test:unit` does).
- **`getTranslatedPhrase()` empties an unknown `[placeholder]`.** Pass variables through its second
  argument (`translate(key, { field })`); never replace them in the returned string.
- **A lost pointer capture cancels a drag.** Never move or re-insert the pressed element during a
  drag: the browser drops the capture with it. A preview marks elements with attributes and moves
  nothing. For the same reason a re-render cancels the drag first (`Toolbar#render`).
- **A drag source must be `.ht-pivot-pill`, `[data-chip]`, or `[data-drag]`**, with `touch-action: none`
  and `user-select: none` in SCSS. Without them a touch scrolls and a mouse selects text.
- **`cancel` of the gesture may run while the grid has no data** (a data load and the grid's destroy
  are cancel triggers). Read nothing from the controller there that needs rows.
- **A touch pointer is captured by its start element**, so the event target does not follow the
  finger. Hit-test with `elementFromPoint` (jsdom has none; tests use the event target).
- **The ghost and the insertion line are placed with physical offsets** (`left`, `transform`) in LTR
  and RTL: the numbers come from client rects. Only the drop slot knows the direction
  (`SlotZone.rtl`, set from `hot.isRtl()`).
- **The ghost lives in `hot.rootPortalElement`**, outside the UI root's font rules. Its font comes from
  the `font-family` mixin (`styles/utils/_mixins.scss`); `var(--ht-font-family)` alone has no fallback
  stack and renders in serif where the theme font is not loaded.
- **FLIP and the snap back force a reflow between two style writes**, or the browser merges them and
  nothing animates. `flashPill()` does the same to restart its animation on the same pill.
- **Enter on a field checkbox must stop propagation.** The menu listens for keys on the document, so
  the same Enter that opens "Add to" would run its first item.
- **A remove button acts on `event.detail <= 1` only.** The pills reflow after a removal, so the second
  click of a double-click lands on the next pill's remove button. A key press sends `detail` 0.
- **Every render of the toolbar destroys the control handles of the previous render** (`#disposeRender`)
  and builds new elements. Keep no element across a config change: look a control up by its
  `data-focus-id`. A menu resolves its focus target when it closes, for the same reason.
- **A filter that applied re-rendered the host and detached the anchor** the filters bridge hands the
  focus to. Both hosts listen to `afterDropdownMenuHide` after the bridge and focus the control with
  the anchor's focus id.
- **The value filter differs from the POC on purpose:** Enter on a value checks it, and a press outside
  the popup gets no focus restore (that press decides where the focus goes).
- **Values may repeat a field and an aggregation.** Find a moved value by its slot (`droppedAt()`,
  `movedFocusId()`), never by field and aggregation.
- **`describeChange()` takes the fields of both configs** (`[...fieldsAfter, ...fieldsBefore]`): a date
  grouping adds and removes fields, and a label missing from the list falls back to the key.
- **The switch shows what the host set last**, not what the click asked for: the controller decides
  whether the pivot turns on.
- **TO REPLACE: the nine pivot icons are placeholders.** `grip`, `edit`, `delete`, `swap`, `more`,
  `pivotFilters`, `pivotColumns`, `pivotRows`, and `pivotValues` (`src/themes/types.ts`) have shapes
  that are not in Figma. They were written by hand into the generated files
  `src/themes/static/variables/icons/{main,horizon}.ts` and
  `src/themes/static/css/icons/ht-icons-{main,horizon}.css`, so a regeneration from `tokens.json`
  drops them. The pivot redesign brings the final shapes: design adds them in Figma, then a normal
  regeneration replaces the files. Do not polish the current shapes. The pivot tab icon in the
  sheets bar uses `pivotRows` for lack of a "pivot table" icon; the redesign may give it its own key.
  Remove this trap and the two `TO REPLACE` comments (`src/themes/types.ts`,
  `src/themes/engine/utils/icons.ts`) when the Figma icons land.

## Where to look next

- Plugin contract and the `PLUGIN_PRIORITY` table (Pivot is 420): `../base/AGENTS.md`.
- Layout manager, slots, and grid replacements: `../../core/layout/`.
- Plugins the nested grid uses: `../nestedRows/AGENTS.md`, `../nestedHeaders/AGENTS.md`,
  `../collapsibleColumns/AGENTS.md`, `../columnSorting/AGENTS.md`.
- Feature manifest and license tokens: `../../featureManifest/AGENTS.md`.

## Testing

- `npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pivot'` runs the engine tests
  (`engine/__tests__/`), the plugin tests (`__tests__/`), and the fields UI tests
  (`ui/common/__tests__/`, `ui/drag/__tests__/`, `ui/fieldList/__tests__/`, `ui/sidebar/__tests__/`,
  `ui/toolbar/__tests__/`), the header menu and drill-through tests (`ui/headerMenu/__tests__/`,
  `ui/drillThrough/__tests__/`), the wizard tests (`ui/wizard/__tests__/`: the pure parts, and
  `wizard.unit.ts` over a mounted grid; `helpers/words.ts` gives the English phrases), and
  `grid/__tests__/`. Tests never sit beside the source.
- UI test helpers: `ui/common/__tests__/testContext.ts` (`createTestPivotContext()`, a context without
  a mounted plugin), `ui/common/__tests__/helpers/labels.ts` (`englishLabels()`),
  `ui/drag/__tests__/helpers/dragEnv.ts` (rects and reduced motion for jsdom),
  `ui/toolbar/__tests__/helpers/toolbar.ts` (mount, menus, picks). Assert labels through
  `englishLabels()`, and announcements by mocking `utils/a11yAnnouncer`.
- The sheet tabs: `__tests__/sheets.unit.ts` (destinations, naming, lifecycle, options that stay on
  their sheet, the write to a source sheet), `__tests__/source.unit.ts`, `__tests__/sheetFilters.unit.ts`,
  `__tests__/contextMenuEntry.unit.ts`, and `tests/e2e/pivot-sheets.spec.ts` (the fixture takes
  `sheetsBar=1`).
- Plugin tests mount through `__tests__/helpers/mount.ts` (the deterministic sales data of
  `engine/__tests__/fixtures`). Tests with identical settings share one grid per `describe`.
- Assert through the Handsontable API (`getData()`, `countRows()`, the controller), not DOM row counts:
  jsdom has no layout, so the nested grid renders only the first rows. A test that reads rendered cells
  sets `viewportRowRenderingOffset` on the nested grid.
- jsdom cannot prove the layout of the replaced grid area, the focus, or the keyboard path. The layout
  (the view against the grid area and the slots, container and panel resizes, RTL, color scheme and
  density) is in `tests/e2e/pivot-layout.spec.ts`, over `tests/fixtures/demo/pivot.html` and
  `tests/fixtures/pages/PivotPage.ts`. The fields UI in a browser (both UIs, the keyboard path with
  accessible names) is in `tests/e2e/pivot-fields-ui.spec.ts`, over the same fixture (`fieldsUi=sidebar|toolbar`, `wizard`,
  `layout`, `rtl`, `theme`, `colorScheme`, `contextMenu`, `dialog`, `headerMenu`, `drillThrough`). The menus are in
  `tests/e2e/pivot-header-menu.spec.ts` (read through `MenuPage`), the dialog in
  `tests/e2e/pivot-drill-through.spec.ts`, the wizard in `tests/e2e/pivot-wizard.spec.ts` (the fixture
  takes `notification=1` for the done toast).
