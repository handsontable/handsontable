# Surfaces and their ARIA patterns

Each Handsontable surface follows one pattern from the WAI-ARIA Authoring Practices Guide (APG,
<https://www.w3.org/WAI/ARIA/apg/patterns/>). Pick the pattern before writing the markup, and keep
every role's required parents and children. The "Known issue" column names the
`tests/a11y/axe-baseline.json` issue where the code does not meet the pattern yet, the cluster of
`tests/a11y/issues.json` for a gap the weekly audit found, or the task that tracks a gap no check
sees: do not copy that code as a model, and do not add to the issue's node count. "None known" means nobody has filed one, not that the code was audited.

| Surface | Pattern | Structure and states | Known issue |
|---|---|---|---|
| The grid: cells, headers | Data grid (`treegrid` with nested rows) | `gridcell`, `rowheader`, `columnheader` in `row`s inside the grid; `aria-rowindex`/`aria-colindex` on cells, `aria-rowcount`/`aria-colcount` on the root; `aria-selected` on selected cells; `aria-sort` on a sorted header; `aria-expanded` on a collapsible header or a parent row; a nested row's level as the focused cell's description, not a live message (`plugins/nestedRows/AGENTS.md`); a table section is a `rowgroup` only while it holds rows | `grid-roles` |
| Context menu, dropdown menu, submenus, sheets bar menus | Menu | `menu` around `menuitem`, `menuitemcheckbox` (with `aria-checked`) and `separator`; every item has `aria-posinset` and `aria-setsize`, counted over the items the menu draws (separators and the rows Filters hides left out, disabled items counted: `getMenuItemPosition()`); a submenu item has `aria-expanded`; the table markup between them is `presentation`; the highlighted item is shown by focus or `aria-activedescendant`, never `aria-selected`; Escape closes and returns focus to the cell | none in the axe baseline; not in the scan: a submenu item writes no `aria-haspopup`, and Escape leaves the focus on the document (the `focus-not-returned-after-escape` cluster in `tests/a11y/issues.json`) |
| Autocomplete and dropdown lists | Combobox with a listbox popup | the field is an `<input type="text">` (never a `<textarea>`: ARIA in HTML does not allow `combobox` on one) with `combobox`, `aria-haspopup="listbox"`, `aria-autocomplete`, `aria-expanded`, `aria-controls` written only while the list is shown, and `aria-activedescendant` on the highlighted option (`pointFieldAtListCell()`); the popup is a `listbox` named by `setCellInputName()` after the edited cell, whose children are `option`s: the nested grid's tables, in its master and every overlay clone, are `presentation` (`markOwnTablesAsPresentational()`), each row too (`markRowAsPresentational()`), so are the wrapper `div`s between the root and each table (`markOwnWrappersAsPresentational()`: the list is built with its own `ariaTags` off, so its engine does not mark them, and VoiceOver with Chromium counted an exposed wrapper as the list's one item), the selection borders' holder is `aria-hidden` after every render (`hideOwnSelectionBorders()`), and the `tabindex` its engine writes on its scroll holders is removed after every render and scroll (`HandsontableEditor`'s shared pass, the same as for the grid popup), so the listbox holds no child it does not allow; each option's `aria-posinset` and `aria-setsize` count the choices the list shows, never the `source`; a list that typing narrows drops an arrow pick the typing superseded (Enter commits the typed text then) and says how many choices are left, and the first, through the polite announcer | not in the axe scan: the option text is cut off under the WCAG text-spacing override and at 320 px (the `reflow` check, `reflow-and-motion` cluster), a known gap; on open VoiceOver with Chromium reads the list, not the field (`voiceover-chromium-reads-list-not-field`), and the narrowed list is silent on some readers (`editor-choice-not-announced`) |
| Multiselect list, the Filters condition select | Combobox with a listbox popup | the input is `combobox` with `aria-expanded`, `aria-controls` and `aria-activedescendant`; the popup is a named `listbox` whose children are `option`s (a table-built list puts `presentation` on the table markup between them) | `filters-listbox` (the Filters condition select) |
| `handsontable` editor list | Combobox with a grid popup | the input is `combobox` with `aria-haspopup="grid"`, `aria-expanded`, `aria-controls` and `aria-activedescendant` (written by `HandsontableEditor`; `pointFieldAtListCell()` is the shared active-descendant code the autocomplete listbox uses too); the popup is the nested grid, a real `grid` (its `treegrid` root role is rewritten to `grid`, the only one of the two a combobox may control, and `aria-multiselectable` removed) named by `setCellInputName()` after the edited cell, with `row`s of `gridcell`s whose `aria-selected` comes from the nested grid's own selection; the field is an `<input type="text">`; the nested grid's `ariaTags` follows the main grid's (the cell's `handsontable` settings can turn it off), and the `tabindex="-1"` its engine puts on cells and on its scroll holders is removed after every render and scroll, since the focus stays in the input (a focusable holder under `role="presentation"` fails `aria-required-children`; the autocomplete listbox runs the same pass); the field is pointed at the highlighted cell again after every render and scroll, because the list draws other rows in the cells it has; ArrowLeft and ArrowRight move across the list's columns while a row is highlighted | not in the axe scan: the cell text is cut off under the WCAG text-spacing override and at 320 px (the `reflow` check, `reflow-and-motion` cluster), a known gap |
| Cell editors: text, numeric, password, date, time, select | Native field | an `<input>`, `<textarea>` or `<select>` with an accessible name that says which cell it edits (column header plus row); the hidden editor input stays in the DOM, so it needs the name while hidden too. Name it with `setCellInputName()` (`src/utils/cellInputName.ts`) in `prepare()`, which runs on every selection change: it reads the column and row labels with `getColumnLabel()` and `getRowLabel()` (`src/utils/headerLabel.ts`), uses `EDITOR_INPUT_LABEL` for a numbered row and `EDITOR_INPUT_LABEL_ROW_HEADER` for a custom row header, and leaves a name the editor wrote itself | none known |
| Comment editor | Native field | a named `<textarea>`; Ctrl+Alt+M opens and focuses it, Escape closes it and returns focus to the cell; named by `setCellInputName()` with `COMMENTS_EDITOR_LABEL` when it opens | none known |
| Filters "Filter by value" list | Group of checkboxes | a named group (`role="group"` with `aria-labelledby` on the "Filter by value" heading) of native checkboxes, each named by its value, with no grid or table semantics in between (the nested list grid is built with `ariaTags: false` and its tables are `presentation`) and the focus on the checkbox, not its cell; "Select all" and "Select none" are one button each, never a button inside a button: the role sits on the focusable link, and its wrapper has none | `filter-by-value-name` |
| Checkbox cells, the header checkbox, row selection | Checkbox | a native checkbox named by its column header and row; the header checkbox shows a partial selection with the native `indeterminate` state, never `aria-checked` on an `<input>`; a row selection change is announced politely (row selection announces assertively today, through `announce()`'s default) | not in the scan, tracked by DEV-2947: the cell checkbox is named by its state ("Checked"/"Unchecked") and puts `role="checkbox"` and `aria-checked` on the native input, while the header and row-selection checkboxes put only `aria-checked` on it |
| Dialog | Dialog (modal) | `dialog`, or `alertdialog` for a confirmation, with `aria-modal="true"` and `aria-labelledby` on its title; focus moves inside on open, stays inside (a focus scope with focus catchers), and returns to where it came from on close | `classic-contrast`, `horizon-contrast` (its primary button) |
| Notification toast | Status message | `status` with `aria-live="polite"`, or `alert` with `assertive` for an error, as `notification/ui.ts` does; its actions are `<button>`s a keyboard reaches | contrast, as above |
| Pagination, sheets bar | Bars of buttons | named `<button>`s (`aria-label` from i18n for icon-only ones), `aria-disabled` on a disabled one, a page or sheet change announced politely (both announce assertively today, through `announce()`'s default); each sheet tab is a button with one Tab stop and Arrow, Home and End inside the strip, by design (`plugins/sheetsBar/AGENTS.md`), so moving it to the APG tabs pattern is a design change, not a fix | none known |
| Loading | Alert dialog | the loading screen is an `alertdialog` (built on the dialog plugin) that takes focus while data loads, named by its title and described by its message; the default spinner's `<i>` is `aria-hidden="true"`, a custom icon keeps its own semantics | none known |
| Empty data state | Busy region and status | `aria-busy="true"` on the region while a fetch is in flight. The element that takes the focus (the message, when it has no buttons) is a `group` named by its title and description through `aria-labelledby` (both ids, per grid, so a reader that skips descriptions still speaks the whole message) | `empty-data-state-without-role`, until the reader goldens are re-recorded |
| Freeze bars | Window splitter | the drawn bar is `aria-hidden`; a visually hidden, focusable `separator` beside the grid (never inside the `treegrid`, which may own only rows) carries `aria-orientation`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax`, a name per edge from i18n, and the keys; F6 reaches it. `aria-valuetext` holds the drawn count in digits, written with `aria-valuenow`, because VoiceOver reads `aria-valuenow` over a range as a percentage; digits, not a phrase, which would need a plural form per language (`plugins/freezeBar/AGENTS.md`) | `freeze-bar-count-not-read` (no VoiceOver run has proved the value text yet) |

## Traps the scan has found

- **A Handsontable inside a widget.** Menus, the Filters lists and the editor lists are nested
  Handsontable grids, so their items sit in `table` > `tbody` > `tr` > `td`. Giving the `td` a
  widget role is not enough: every element between it and the widget root needs
  `role="presentation"`, or the role's required parent is missing (`aria-required-parent`) and
  the root holds children it does not allow (`aria-required-children`). The scroll container
  between them must not carry a `tabindex` either: a focusable child is not allowed, whatever its
  role. The menus are the model (`handsontable/src/utils/menu/AGENTS.md`).
- **A decorative separator is not an item.** A separator row carries `role="separator"` (or is
  hidden from assistive technology), never `menuitem` with an `aria-label` of dashes.
- **A label that does not contain the visible text.** When `aria-label` differs from the text on
  screen, speech users cannot say what they see (`label-content-name-mismatch`, 2.5.3). Use the
  visible text as the name, or make it the start of the name.
- **A theme color that passes on one theme.** Contrast and target size are theme results: horizon
  fails on its green accent, and classic on its blues (classic is a legacy theme whose findings are
  accepted, so they never turn a check red). Check every token pair you touch in `main` and `horizon`,
  and add the theme to the PR's proof.
- **Positional selectors in a name.** Never build a name from DOM position or a random id; build
  it from the column header and the row, the way the cell itself is announced.
- **A combobox on a `textarea`.** ARIA in HTML does not allow `role="combobox"` on a `textarea`.
  The list editors shipped it until they moved to an `<input type="text">`, and the formula builder's
  editor still does (`formula-editor-combobox-markup`): a screen reader reads the typed text and
  nothing of the suggestions. Use an `<input>`, as the list editors now do, or keep the `textarea` a
  textbox that points at its `listbox` with `aria-controls` and `aria-activedescendant`.
- **A focus stop with no role.** The empty data state (`empty-data-state-without-role`) and the formula
  help panel (`formula-help-panel-focus-stop`) took the focus as a bare `div`, so a screen reader read
  `section`, or a title alone. A surface that takes focus gets a role and a name; one that only tells
  something is a live region and never takes the focus. The focus catchers are the exception: bare
  `div`s by design, out of the Tab order while a menu holds the focus (`handsontable/AGENTS.md`), so
  never give one a role to quiet `focusable-without-role`.
- **A container role with nothing in it.** A `rowgroup` with no `row` breaks the required children as
  surely as a missing parent: every empty table section of an overlay clone carried one. The grid now
  writes the role only while the section holds rows, and a row's only while it holds a cell
  (`src/3rdparty/walkontable/AGENTS.md`); a widget built from table markup does the same.
- **A state drawn by a class alone.** A commented cell, a summary cell, a merged span and a link in a
  cell read as plain cells, because only a class and a color said what they are. Write the state as
  an attribute or hidden text in the renderer that draws the class.

## Core building blocks

| Need | Use | Where |
|---|---|---|
| A role or ARIA attribute | `A11Y_*` tuple helpers with `setAttribute(element, [...])` | `src/helpers/a11y.ts`, `src/helpers/dom/element.ts` |
| A translated name or message | an i18n constant and `hot.getTranslatedPhrase()` | `src/i18n/constants.ts`, the `i18n-translations` skill |
| Keys | `hot.getShortcutManager().getContext(...)` and `addShortcut` | `src/shortcuts/`, the shortcut context of the surface's focus scope |
| Focus in and out of a surface | `hot.getFocusScopeManager().registerScope(id, container, options)` | `src/focusManager/scopeManager.ts`; examples in `plugins/dialog/dialog.ts`, `plugins/pagination/pagination.ts` |
| A message without a focus move | `announce(message, politeness)` | `src/utils/a11yAnnouncer.ts`; it writes to live regions in the instance's portal |
| A nested grid used as a list or a menu (an editor's listbox, a menu) | `markOwnTablesAsPresentational(nestedHot)` after the grid is built (master and every overlay clone), `markRowAsPresentational(td)` from its renderer, `removeOwnHoldersTabIndex(nestedHot)` and `removeOwnCellsTabIndex(nestedHot)` for the `tabindex` the engine writes; all walk the grid's own tables, never a descendant query, so a grid rendered inside a cell is left alone | `src/utils/a11yNestedGrid.ts`; used by `AutocompleteEditor#open()`, `HandsontableEditor`, and `Menu#onAfterInit` |
| Turning grid ARIA off | the `ariaTags` option | `src/dataMap/metaManager/metaSchema.ts`; check it where the surface already does |
