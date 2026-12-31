# CopyPaste plugin — clipboard in and out

The `copyPaste` plugin owns copy, cut and paste. Read this before touching `copyPaste.ts`,
`copyableRanges.ts`, `clipboardData.ts`, `pasteEvent.ts` or anything in `contextMenuItem/`.

`SETTING_KEYS` is `[PLUGIN_KEY, 'fragmentSelection']` — the plugin reacts to a `fragmentSelection` change
too, because native text selection and clipboard handling compete for the same events. See
`../base/AGENTS.md` for what listing a foreign key implies.

## Three binding points, because a clipboard event arrives three ways

`copy`/`cut`/`paste` are bound on **all three** of these, through one `bindClipboardListeners()` helper:

| Target | Why it exists | Ticket |
|---|---|---|
| `rootDocument` | Events targeting `document.body` — outside the grid, so nothing bound below would see them — and Chrome 133 and lower needs it to copy/cut/paste at all | DEV-2277 |
| `rootElement` | Salesforce Lightning Web Security delivers clipboard events **only** to listeners bound at or below the element the grid owns | DEV-2795 / #13388 |
| the grid's shadow root, when it has one | Predates `rootElement` and is now a deliberate duplicate of it — see below | DEV-1619 |

**Never drop the document one** — do not "scope the listeners properly" to `rootElement`. The `rootElement`
one does not replace it: outside a sandbox it merely sees an in-grid event first.

**The shadow-root row no longer carries a case of its own.** `rootElement` is always a descendant of its own
shadow root and all three listeners are bubble-phase, so every event that reaches the shadow-root listener
already passed `rootElement` and was consumed by the registry. The only events it can see that `rootElement`
cannot are ones targeting a sibling inside the same shadow tree, and `isInternalElement()` rejects those in
`onCopy`/`onCut`/`onPaste`. It is kept because removing it is a behavior change in exactly the environment
nobody here can test — do not "clean it up" on the strength of this paragraph, and do not restore an
independent-sounding justification for it either.

`#processedClipboardEvents` is the registry that keeps the handler running once when several of these see
the same event — the same pattern the Comments plugin uses for hover. It is a `WeakSet` keyed on event
**identity**, which holds because `EventManager`'s `extendEvent()` mutates and returns the same event
object rather than wrapping it. A change there breaks dedupe silently, into double paste.

**Since DEV-2795 that registry is load-bearing for every grid, not just one in a shadow tree** — the
document and `rootElement` listeners both see every in-grid event. Under the default `overwrite` paste mode
a double paste writes the same values twice and looks identical, so no value assertion can catch it; the
`afterPaste` counter in the fixture below is what does. `pasteMode: 'shift_down'` is where it would actually
corrupt data, by inserting the rows twice.

Under LWS only one listener fires anyway, so dedupe is not what carries that case — but the membrane's
event identity is unverified, so do not lean on it there.

### The keyboard shortcuts are markers, and the plugin cancels the key when one is gone (DEV-763)

Copy, cut and paste run from the native events above, never from a keydown. So the grid context registers
Ctrl/Cmd+C, X and V in `shortcuts/contexts/grid.ts` as no-op, `preventDefault: false` entries in the
`gridClipboard` group (`GRID_CLIPBOARD_GROUP`, `GRID_CLIPBOARD_KEYS` in `shortcuts/contexts/constants.ts`).
Their presence means "the browser runs this key". `#onBeforeKeyDown` cancels the key's default when the
event is one of those three chords, the grid context no longer has a shortcut for it, and the key press is
the grid's own. That is what makes `removeShortcutsByKeys(['control/meta', 'c'])` stop keyboard copy.
It returns early without Ctrl or Meta, with an open editor (`isEditorOpened()`), and for a target
that `#isGridClipboardTarget()` rejects (the same predicate `onCopy`, `onCut` and `onPaste` use).

- **The registration lives in core, not in `enablePlugin()`.** `updatePlugin()` re-enables the plugin and would
  put back a shortcut the application removed.
- **The group is not `gridDefault`**, so `removeShortcutsByGroup('gridDefault')` keeps its old meaning.
- **Only the keydown is cancelled.** The context menu items, `copy()`, `cut()` and `paste()` never touch a
  keydown, so they keep working. `BaseEditor#beginEditing()` activates the `editor` context, so a custom
  editor keeps the `grid` context only when its `open()` activates it again (the documented opt-out) or it overrides
  `beginEditing()` without calling super. Such an editor is covered by the `isEditorOpened()` check, not by the context.
- **The active context follows the fallback chain.** `#isGridShortcutContextActive()` walks
  `getFallbackContext()` from the active context until it reaches `grid`, so the empty data state overlay
  (`plugin:emptyDataState`, which falls back to `grid`) is covered. Do not hardcode context names.
- **The chord match is exact, apart from the Ctrl/Meta folding.** `getEventKeyCombinations` folds both
  into `control/meta`, so Ctrl+Cmd+C/X/V on macOS and Ctrl+Win+C/X/V on Windows match too. Ctrl+Shift+V,
  Shift+Insert, Ctrl+Insert and Shift+Delete are not cancelled.
- Specs: `tests/e2e/clipboard-shortcuts-removal.spec.ts` (Playwright, real clipboard, includes a Mac emulation).

### Testing the LWS shape

`tests/e2e/shadow-dom.spec.ts` drives it through the `?delivery=lws-shape` mode of
`tests/fixtures/demo/shadow-dom.html`, which reproduces the two things LWS does that this plugin feels.
Both are needed — with only the first, the tests never exercise the branch that actually carries a paste in
an org:

1. **Delivery**, with `stopPropagation` on the container. That is the same reach LWS has, since listeners
   **on** the container still fire. It must not be `stopImmediatePropagation` (that would cut off the
   plugin's own container listener) and it must not sit on the shadow root (the plugin binds there too, so
   the test would pass without the fix).
2. **A collapsed `composedPath()`**, replaced in the capture phase with the shadow host chain. This is what
   sends `#resolveClipboardEventTarget` down its second branch, onto the retargeted `event.target`. With an
   intact path the first branch answers instead, and the LWS half of that method goes untested.

The fixture also records what reached the document — the tests assert that list is empty, and the
default-delivery test asserts it contains `paste`, so the empty list is not a claim about a recorder that
never worked.

**This reproduces the shape of LWS, not LWS.** A real org also runs the grid behind a sandbox membrane that
proxies the DOM itself, which no fixture here stands in for — the same caveat #13227 carried. Changes to
this area still want confirmation in an actual org.

The browser clipboard outlives a test (each test gets a fresh context, not a fresh clipboard), so **a
clipboard test must copy a value no other test in the file copies.** Otherwise a broken copy still pastes
the leftover from an earlier test and the assertion passes.

### A copy or a cut a menu command asked for fires on the menu item

Since 20.0 a menu is a list in the grid's portal, and the copy and cut items run `copy()` and `cut()` with the
focus on the menu's `li`, outside the grid's root, so `#isGridClipboardTarget()` rejects that target. `onCopy()`
and `onCut()` accept it while `#isTriggeredByCopy` or `#isTriggeredByCut` is set and the target is inside a
`.ht-menu` (`#isMenuItemTarget()`). A native copy with the focus in a menu is still left alone. Pinned by
`tests/e2e/clipboard.spec.ts` (copy and cut through the context menu).

### A popup with a focus layer keeps the native events off the cells

A popup of the shared UI layer that takes the keyboard makes the grid listen, with the cells out of the
keyboard's reach. `onCopy()`, `onCut()` and `onPaste()` therefore return while `hasOpenFocusLayer(hot)`
(`../../utils/ui/popup/focusLayer.ts`) answers `true`, before `preventDefault()`, so a field of the popup
keeps its own copy and paste. Exempt: a copy or a cut a command asked for (`#isTriggeredByCopy`,
`#isTriggeredByCut`: `copy()`, `cut()`, the context menu items), and `paste()` through the API (a
`PasteEvent`). Do not widen the guard to `isKeyboardInOtherScope()` or `isGridBodyCovered()`: both stop the
copy that works under the empty data state overlay. Pinned by `__tests__/openPopup.unit.ts`.

## Two Safari workarounds, both still needed

Tested on Safari 16.5.2:

- without one workaround, Safari **allows** copying/cutting from the browser menu when it should not;
- without the other, Safari **does not fire** the `copy` event at all.

Both are guarded on the instance listening — if it is not listening, the workaround is not needed.

**The `body` `mouseleave` one takes the focus, so it must skip a control the user is typing into
(DEV-4026).** `#addContentEditableToHighlightedCell()` makes the highlighted cell `contenteditable` and
selects its content with `Selection.addRange`, and that moves the focus off whatever had it. The listening
check does not help: the comment editor lives in the grid's portal, so the grid still listens while its text
area is focused. In Safari the `mouseleave` arrives a moment after a context menu item is clicked whenever
the pointer ends outside `<body>`'s box (a body as short as the grid), so "Add comment" and "Edit comment"
opened an editor that lost the focus at once; with `copyPaste: false`, or a body that fills the window, it
did not. `#isTypingIntoFormControl()` skips the workaround while a `textarea`, a `select` or an `input` that
takes text has the focus, read through `getDeepActiveElement()`. An open cell editor is covered by the same
test, so the `mouseleave` no longer takes the focus from the editor the user is typing into either.

- **The test is "not inside `.ht_editor_hidden`", never a plugin class such as `.htCommentTextArea`.** The
  holder of a closed cell editor carries that class (`textEditor.ts`), and a grid with `imeFastEdit` keeps
  the focus in that hidden input at rest, which is exactly where the browser-menu copy workaround must still
  run. The code never checks visibility: it relies on a hidden control not holding the focus, except in that
  one case. A class of another plugin would also be a cross-plugin dependency, and the next editor-like
  popup would need its own entry.
- **A checkbox, radio button, button or another input that takes no text does not count** (`NON_TEXT_INPUT_TYPES`).
  Focus on one is no reason to skip the workaround: the menu-bar copy would then copy nothing.
- **Pinned by** `__tests__/safariMouseLeave.unit.ts` (mocks `isSafari()`; each control type on both sides of
  the rule, a real open `TextEditor`, and a real closed one in an `imeFastEdit` grid, so a rename of the hidden
  class turns it red) and `tests/e2e/undo-gestures.spec.ts` (WebKit leg, sends the `mouseleave` itself because
  a real one lands on a frame the layout decides, which is why the old test passed on a race).

**The `mouseleave` workaround also stands aside while another focus scope holds the focus.**
`#addContentEditableToHighlightedCell()` returns while `#isFocusHeldByOtherScope()` answers `true`: another
scope is active (`isKeyboardInOtherScope()` in `shortcuts/guards.ts`) AND an element outside the grid's root
has the focus. F6 into the notification region calls `hot.listen()`, so the listening check passes, and a
toast's button is not a text control, so the check above passes too. The workaround then took the focus from
the toast, and a timed toast's countdown started again. Every other scope is covered the same way: the
pagination bar (a Tab or a click into it calls `hot.listen()`), the sheets bar, the Dialog, the empty data
state, the license bars and lock screen, and a scope an application registers. While a control in one of them
has the focus, Safari's Edit → Copy copies nothing from the grid, as a keyboard copy from there does not.

- **The scope id alone is not enough.** Nothing moves the active scope when its focused control drops the
  focus to the body: a pagination "Last page" button the press disabled, a control the scope removed. The
  scope stays active, the grid keeps listening, Cmd+C still copies the selection, and a scope-only check left
  Edit → Copy dead. So the workaround runs when the focus is on the body (there is nothing to take) or inside
  the grid's root, a control in a shadow root a cell hosts included: `contains()` stops at the shadow boundary,
  so the check also asks the hosts from `getShadowHostChain()`, as `scopeContains()` does.
- **Keep the text-control check beside it.** An open cell editor and the comment editor sit inside the grid
  scope, so the scope check alone would let the workaround take the focus from them again.
- **The button rule above still holds inside the grid scope.** Do not replace the scope check with "the focus
  is outside the grid's cells": a focused button that belongs to no other scope must keep the workaround.
- **Not covered, on purpose:** the workaround runs only on a `mouseleave`. When the keyboard goes back to the
  grid while the pointer is already outside the body (F6 into the region, pointer to the menu bar, Escape),
  Edit → Copy stays off until the pointer comes back and leaves again, the same as for the listening and
  text-control checks.
- **Pinned by** the "while another focus scope holds the keyboard" cases of `__tests__/safariMouseLeave.unit.ts`
  (a button in the scope and in a shadow root it hosts, the focus dropped to the body, a button inside the grid's root, a control in a cell's shadow root, the
  grid scope back) and the real-pointer case of
  `tests/e2e/notification-focus-pause.spec.ts` (WebKit leg: it moves the real pointer out of the body, waits for
  the body's `mouseleave`, and ends on a positive control that runs the workaround with the focus in the grid).

**The selection the `mouseleave` workaround makes must never show, and the cell's class cannot hide it
alone.** `makeElementContentEditableAndSelectItsContent()` adds the `invisibleSelection` class and the
`data-ht-invisible-selection` attribute, and `_base.scss` paints that selection transparent through either.
Two things defeat a rule keyed on the class and the cell's own text:

- **A render rewrites the cell's `className`** and drops the class, while the cell's other attributes and the
  selection stay. The pointer can stay outside the body for any length of time, so a render lands in between
  (the container's `ResizeObserver` after a filter shrank the grid is one). The same render also drops the
  `aria-hidden` the helper set; the plugin puts it back (below).
- **Text in a nested element is not covered by the cell's own `::selection`**: WebKit does not apply an
  ancestor's `::selection` to descendants. Every header label is a nested `span.colHeader` (the highlighted
  cell is a header after a header click with `navigableHeaders`, and after a column's dropdown menu closes),
  and so is any markup a renderer writes into a cell.

So the rule matches the marker attribute as well as the class, and every descendant of the cell as well as the
cell. **Never key it on `[contenteditable]`**, which survives a render too: a user's renderer can make a cell
editable for inline editing, and a selection the user makes there must show. Keep the selection itself:
Safari's Edit → Copy needs it. Pinned by `tests/e2e/clipboard-safari-invisible-selection.spec.ts` (the header
and nested-markup cases on the WebKit leg, the editable cell on every engine; a mutant of each part of the
rule fails one of them) and the helper's unit tests in `helpers/dom/__tests__/element.unit.ts`.

**A draw must not expose the editable cell to assistive technology (DEV-4132).** The helper sets
`aria-hidden="true"` with `contenteditable`, and a draw clears every `aria-*` attribute of a cell or a
header while `contenteditable` stays. Until the pointer came back into the body, the highlighted cell was
exposed as an editable region. `#addContentEditableToHighlightedCell()` keeps the element in
`#safariEditableElement`, and an `afterViewRender` listener, registered in Safari only, writes the attribute
back. Six rules, pinned in `__tests__/safariMouseLeave.unit.ts`:

- **`afterViewRender`, not `afterRender`.** A scroll draws the cells through Walkontable without a full
  render, and `afterRender` does not fire for it. The listener runs on every draw in Safari, so it returns
  before it reads the selection when no element is kept.
- **Only the element the workaround made editable.** A cell an application's renderer made editable is not
  the workaround's, and hiding it would hide a working control. The test highlights that cell without a
  `mouseleave`: a renderer-editable cell that is not highlighted is never reached, whatever the rule.
- **A kept element that is no longer the highlighted cell loses the workaround on the next draw**
  (`getCell(highlight) !== element`, or no highlight). The grid reuses its elements: after a scroll the
  kept `TD` draws a cell of another row (row 205 in a WebKit probe), which stayed `contenteditable`
  without `aria-hidden`. The draw removes `contenteditable`, the class and the marker attribute, and
  removes the selection of the document only while its anchor or focus still lies in the element
  (`#isSelectionInside()`). The reused `TD` keeps its text node (`fastInnerText` rewrites it in place), so
  the workaround's selection covers the new cell's text, and without the marker it shows. A selection
  the user made elsewhere on the page is kept. Until the next `mouseleave` Safari's own Copy command has
  no selection to copy for that cell.
- **Taking the workaround off cleans the kept element, not only the highlighted cell.**
  `afterSelection` runs after the highlight moved, so the lookup finds the new cell. The old one stayed
  editable, and the next draw exposed it.
- **Moving the workaround to another cell cleans the previous one first.** A selection change made while
  the grid does not listen leaves the workaround on the old cell, and the next `mouseleave` would
  overwrite the only reference to it.
- **`updatePlugin()` carries the kept element across its `disablePlugin()`, and a real disable takes the
  workaround off.** `updateSettings({ fragmentSelection })` or `({ copyPaste })` updates the plugin, and
  the draw that follows needs the element. The pointer is still outside the body, so no `mouseleave`
  would put the workaround back. When the plugin is disabled no listener is left to clean the cell.

A grid that does not listen leaves the workaround where it is until its next draw: `mouseenter` and a
selection change do nothing there. The WebKit cases are in
`tests/e2e/clipboard-safari-invisible-selection.spec.ts`.

## Ragged clipboard payloads (DEV-2615, #7389)

A clipboard whose rows have unequal length must **not** be narrowed to the first row's width, or cells past
that width are never written. **The widest row wins**, as in spreadsheet applications.

Then, for a row shorter than the widest one, write the **empty-cell value**, not `undefined` — `undefined`
deletes the property outright in an object data source.

## `getRangedData()` reads raw values, not `getCopyableData()` (DEV-2942)

`Core#getCopyableData()` returns a **string**, as its docs and type always said. `getRangedData()`
reads through the private `_getCopyableData()` instead, for two reasons:

- **The hooks.** `beforeCopy`, `afterCopy`, `beforeCut`, and `afterCut` all receive `getRangedData()`'s
  output, and hand consumers the values as they are stored.
- **The clipboard text.** `SheetClip.stringify()` builds the text with `str += value`, which reads an
  object through `valueOf()` first. `getCopyableData()` runs `helpers/mixed#stringify()`, which calls
  `toString()`. The two agree for primitives and `Date`, and differ for any object with its own
  `valueOf()`, such as a Moment instance: the clipboard gets `1789`, `getCopyableData()` returns
  `'2026-09-17'`.

`_getCopyableData()` is not on the public `HotInstance` type, so the call goes through the local
`HotInstanceInternal` type at the top of `copyPaste.ts`. `hooks/beforeCopy.spec.js` ("should be called
with the cell values as they are stored") pins both reasons in one case. The source-data branch keeps
`getCopyableSourceData()`, which still returns the stored object for the JSON serialization below.

## `SheetClip` and the trailing newline

Excel terminates every row, including the last, with a CRLF. For a single-cell copy that leaves a trailing
newline, which `SheetClip.parse` would read as a row separator and emit an extra empty row — blanking the
cell below the paste target. **A single trailing newline is a terminator, not a separator.**

## Two clipboard types, two sanitizer contexts

The plugin writes `text/html` and its own `SOURCE_DATA_HTML_MIME_TYPE`
(`application/ht-source-data-json-html`). Both are sanitized on the way in, and **each gets its own
context**:

- The private type is written by Handsontable's own copy handler, but **the clipboard is not a trusted
  channel** — any page can set the same type from its own `copy` handler. So it is sanitized like the
  `text/html` branch.
- It needs a *separate* context because the sink it feeds is inert (`htmlToGridSettings()` parses through
  `DOMParser`), so a sanitizer may legitimately pass that payload through without reopening an injection
  hole — and passing it through is what keeps object-based source data surviving a strict sanitizer. Sharing
  one context would force that choice on everyone, and would also run the sanitizer **twice over the same
  cells** on an internal paste, since both clipboard types carry a full table.

Clipboard markup is parsed with `DOMParser`, which has no browsing context, so nothing loads or runs while
the markup is read. **Never `importNode` those nodes into the live document** — that makes them live again.
Background in `../../../.ai/CONCERNS.md`.

**`parseFromString` is itself a Trusted Types sink, so *both* parses are wrapped in a `try`/`catch` that
degrades instead of failing** (DEV-2617). Under `require-trusted-types-for 'script'` it throws unless the
value came from a policy — which it did not when no `sanitizer` is configured, or when one is configured and
returns a plain string. Each catch warns through `#warnClipboardParseRefused`, then falls back differently:

- **The source-data parse** loses only object-key fidelity on an internal paste; the `text/html` branch
  carries the paste.
- **The `text/html` parse** falls back to `text/plain`, losing the cell types and styling the HTML flavor
  carried — but **only when there is something to fall back to.** An empty `text/plain` parses into
  `[['']]`, which the guard in `onPaste` does not stop, so assigning it would blank the target cell.
  Leaving `pastedData` as `undefined` makes the paste a no-op instead, which is the better outcome for a
  payload that was valid markup the parser simply refused.

Do not "tidy" either catch away.

## The source-data flavor follows what `beforeCopy` and `beforeCut` leave

`onCopy`/`onCut` build `rangedSourceData` before the hook runs, and the hooks only ever see `rangedData`.
`#reconcileSourceData()` therefore rebuilds the source rows after the hook, and **never drops the flavor**.

- A row the hook kept as the **same array** is matched to its source row by **identity**, so a `splice`, a
  `reverse` or a `sort` keeps the flavors aligned. In it a cell the hook did not change keeps its source
  value, and a changed or appended cell takes the hook's value (JSON for an object or array). An in-place
  edit of an object cell counts as a change: the snapshot holds each object cell's JSON, not its reference.
- **Any other row takes the hook's values for every cell** (`data[i] = row.map(...)`, a pushed row). Do not
  match it to a source row by position: after a reorder two rows can hold equal plain values, and a
  `valueGetter` makes the plain value differ from the stored one, so a position match hands a row another
  row's source value (an earlier version did, and swapped amounts between ids).
- A value `JSON.stringify` cannot serialize (a `BigInt`, a circular reference) reduces to a fresh symbol, so
  it counts as changed and is written as `String(value)`. The hook's value must never throw out of `onCopy`,
  which runs after `preventDefault()`: nothing would reach the clipboard.
- With no `beforeCopy`/`beforeCut` listener the snapshot is skipped and the source data is written as built.
  Formulas, NestedHeaders and AsyncValues register a listener, so in most grids the snapshot does run.

Do not pass `rangedSourceData` to the hooks instead: every existing listener would keep leaking, and
`beforeCut` has no `copiedHeadersCount`, so the argument position would differ.

## The private flavor is often absent, and that is not an error

`pastedSourceData` is `undefined` for every paste the grid did not write itself, so `populateValues()`
falls through to the plain string. Three routes reach that state and **only the first is obvious**:

- **<kbd>Cmd/Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>V</kbd>**, the browser's "paste as plain text" command
  (`IDC_CONTENT_CONTEXT_PASTE_AND_MATCH_STYLE`, bound to that combination on every desktop platform).
  It delivers a paste event carrying **`text/plain` only** — `text/html` is stripped along with the
  private flavor. Right-click → "Paste as plain text" is the same command.
- **A paste from any other application.** It usually carries `text/html`, so it takes the
  `htmlToGridSettings()` branch rather than `readPlainText()` — a different branch, the same outcome,
  because only Handsontable writes the private flavor.
- **`getPlugin('copyPaste').paste(text)`**, which sets `text/plain` and nothing else. This is the
  deterministic way to exercise all three from a test; simulating the key combination cannot work,
  because the accelerator is handled in the **browser process** and a synthetic key event never
  reaches this code at all.

**So a cell type whose stored shape differs from its displayed text cannot rely on this plugin to
restore it.** That is the cell type's `valueSetter`'s job — see `.claude/skills/handsontable-celltype-dev/SKILL.md`.
DEV-57 is the worked example: an `autocomplete`/`dropdown` column with a key/value `source` stored a
bare label on every one of the three routes above, and a `strict` column then marked the cell invalid.
The fix is in `cellTypes/autocompleteType/accessors/valueSetter.ts`, **not here** — do not add
cell-type knowledge to `populateValues()`. Nothing in this plugin reads the SHIFT key, and nothing
should: merely holding it while the browser runs an ordinary paste changes none of the flavors.

## Copy is not a sanitizer surface — it is a text surface

Content leaving the grid as *text* goes through `utils/textExtractor.ts`, never through `sanitizer` —
routing it through a sanitizer entity-encodes plain values (`R&D` → `R&amp;D`). The full rule and the three
traps behind it are in `../exportFile/AGENTS.md`, which shares the mechanism.

**The scope here is column headers only.** There is exactly one call site — `extractText(this.hot, value,
'CopyPaste.columnHeader')` — behind an early return when `getTextExtractor(this.hot) === false` or no header
rows are copied. Cell values and row headers are **not** projected, and that is deliberate: a value such as
`a<b` is data rather than a display string, and parsing it as HTML would destroy it. So a user's
`textExtractor` not running on copied cell values is the designed behavior, not a missing call — do not
"complete" it.

**A header a user renamed (`EditableHeaders`) is not projected either.** It is text already, and the
extraction parsed `a<b>c` into `ac`. `#readPlainTextHeaders()` records, before `beforeCopy`, which header cells
`TableView#isPlainTextHeader()` reports and the value each holds; `#extractHeaderText()` leaves such a cell
alone only while it still holds that value at that position, so a listener that reshaped the row gets the usual
projection. Pinned in `../editableHeaders/__tests__/editableHeaders.unit.ts`.

## Hook ordering details

- **`beforePaste` may modify the values, and the original payload is snapshotted first**, so the plugin can
  detect a user modification and respect it over the source data.
- **The copyable range array's identity is captured before `beforeCopy`**, which may reshape the array.
  Identity is what survives that — do not switch the check to a content comparison.
- `modifyCopyableRange` is the hook for constraining what may be copied (DEV-844).
- **Every hook run and write in `onPaste()`, `onCut()`, `onCopy()` and `setCopyableText()` is followed by
  `if (!this.hot)`.** A listener of `beforeChange`, `afterChange`, `afterRender`, `beforePasteParse`,
  `beforePaste`, `beforeCut`, `beforeCopy`, `modifyCopyableRange` or `afterCopyLimit` can call `hot.destroy()`,
  which clears `this.hot`. Without the check the rest of the handler throws an uncaught `TypeError` after the
  grid is gone (`runHooks('afterCut')`, `getRangedData()`). Add the check after each new hook run or write in
  these methods. `#onAfterChange` needs none: the hook run stops reaching the plugin's listeners once a
  listener destroyed the grid, even one ordered before it. Not covered, because the plugin cannot get control
  back or the hook runs per cell: the `modifyData` hook that `getRangedData()` reaches for every cell, the
  `sanitizer` and `textExtractor` callbacks, the selection hooks of the paste's `selectCell()`, and the
  `afterCreateRow` and `afterCreateCol` hooks of a paste that adds rows or columns. The last two throw inside
  core (`selectCell()`, `alter()`) before this plugin runs again. Pinned by `__tests__/destroyInHook.unit.ts`,
  where setting any of these checks to `false` fails a case.

## The `beforePasteParse` hook (DEV-2930)

It fires inside `onPaste()`, after the guard and `preventDefault()`, and before `#readClipboardData()`
sanitizes and parses anything. The order of a paste is `beforePasteParse`, `beforePaste`,
`populateValues`, `afterPaste`. A native `paste` listener cannot do its job, because a trusted event's
`clipboardData` is read-only, and `beforePaste` is too late, because the spreadsheet formatting is gone by
then. The hook inherits every property of `onPaste()`: it fires once per event (the
`#processedClipboardEvents` registry), only for the listening grid, never with an editor open, and in a
shadow root or under Lightning Web Security wherever the plugin gets the event.

- **The callbacks edit a `PasteClipboardSnapshot`** (`pasteClipboardData.ts`), not the event. `types`,
  `getData()` (`''` when absent, like `DataTransfer`), `setData()` and `clearData()` are the public
  `PasteClipboardData` interface, declared next to the class and re-exported through the plugin barrel and
  `core/settings.ts`. Type names follow `DataTransfer`: lowercased, with `text` and `url` as aliases. `isChanged()` and `resolve()` are the plugin's
  own and stay off the public type.
- **`resolve()` is what keeps the no-callback path byte-identical.** A real `DataTransfer` answers `''`
  for a missing `text/plain`, and `parse('')` yields `[['']]`, so a real paste with no text **blanks the
  whole selection**, today and with the hook. The programmatic `paste()` answers `undefined` and is a
  no-op. Both are pinned in `beforePasteParse.unit.ts`. `resolve()` answers what the source answered for a flavor no callback touched, and what the
  callbacks left for one they set or cleared. Do not replace it with `getData()`.
- **Only `false` is read from the return value, and `Hooks#run` threads any other non-`undefined` return
  into the next callback's first argument.** The plugin keeps its own snapshot reference for that reason.
  A callback that returns `true`, or `false`, hands it to the next one as `clipboardData`, so a second
  callback after a cancel throws on `false.getData`. The type is `void | false`, and the JSDoc says to return `false` from the last or only
  callback, and nothing otherwise. A callback that clears `text/plain` writes nothing, while one that sets
  it to `""` blanks the selection.
- **A `<table>` in `text/html` wins over `text/plain`**, the rule `#readClipboardData()` already had. A
  callback that cleans only `text/plain` has to `clearData('text/html')`.
- **The private flavor is dropped when a callback changes the flavor that gets parsed and leaves it alone**
  (`#runBeforePasteParse()`). `populateValues()` prefers it for a cell with `parsePastedValue` whose value
  equals the original parsed one, so keeping it would bring back what the callback cleaned. The parsed
  flavor is `text/html` when it holds a `<table>`, `text/plain` otherwise, read before and after the hook
  because a callback can remove the table. An edit of `text/plain` under a table is ignored by the parser, so
  it keeps the private flavor. A callback that edits the private flavor keeps it. Change detection compares
  strings before and after.
- **Sanitizing still applies** to whatever the callbacks leave in `text/html` and the private flavor.
- **`paste()` from inside the hook recurses** into `onPaste()` and fires the hook again with
  `event === null`. No guard exists on purpose, and the docs tell people to edit the snapshot instead.

Paste sizing is inherently two-phase: the plugin tries to populate all copied data, or repeat it within the
selection, but **it cannot know up front whether the populated data exceeds the selection** — some cells
reject values, and that is only known after reading their cell meta.

**Paste settling is also two-phase, and the post-paste selection rides the second phase (DEV-38).** A
validated cell anywhere in the pasted range — a `dropdown`/`autocomplete` column always carries a validator,
so do `numeric`/`date`/custom — makes the write settle asynchronously. `validateCell` (`core.ts`) defers
**every** validated cell through `_registerMicrotask` ("validation should be always asynchronous"), so
`applyChanges()` — where the new rows are actually created (`datamap.createRow`, guarded by
`allowInsertRow`) — runs only after the validator queue drains, **after** `onPaste()` has already returned.
For a synchronous validator (the array-source `dropdown` in the test) that is one microtask; an async
validator (function `source`, custom async) settles on a later, arbitrary boundary. Consequences for anyone
touching `onPaste`: (1) any synchronous post-paste read of `countRows()`/`countCols()` is **stale** for a
validated paste, so the inline `selectCell` clamps the selection down to the pre-paste last row (the reported
bug); the fix keeps that inline selection and adds a one-shot `afterChange` correction (`#onAfterChange`,
gated on `source === 'CopyPaste.paste'`) that re-selects against the settled count. (2) The correction lands
**after `afterPaste` fires**, and `afterPaste` (and `populateValues`'s return value) still describe the stale
collapsed range — only the DOM selection is corrected once the write settles. (3) The correction re-selects
with `selectCell(..., false, false)` — no scroll and `changeListener: false`, so it fixes the range whether
or not the grid still has focus and **never re-listens**: a slow async validator that settles after the user
clicked away corrects the selection in place instead of yanking focus back. (4) It runs only while the live
selection still equals the **exact range the inline selection produced** — read back from the grid after that
selection (so the selection's growth over merged cells is already reflected), start and end corners both — so
a selection the user or a synchronous `afterPaste` handler changed since the paste, even one that still starts
at the paste origin, is left alone. (5) `#pastePlan` is cleared at the **top of `onPaste`**, not only when the
correction consumes it: a paste that writes nothing (`beforeChange` returns false, or a `dropdown` under
`allowInvalid: false` rejects every value so `applyChanges` skips `afterChange` at `changes.length === 0`)
leaves the plan armed, and clearing on entry stops it driving a later paste's correction.

**Scope — two shapes the fix deliberately does not cover.** The changelog names the default `overwrite` mode
for this reason. (a) `afterChange` fires only when `changes.length > 0`, and the **shift paste modes**
(`shift_down`/`shift_right`) recurse into `populateFromArray` **without** the `'CopyPaste.paste'` source, so
the handler never runs for them. They create rows only after the validator queue drains too, so a shift paste
with a validated column still clamps against the stale count exactly like the unfixed overwrite path — it is
not fixed, and widening the source gate to `'populateFromArray'` is the wrong fix. That string is the default
source `core.ts` stamps (`source || 'populateFromArray'`) on any `populateFromArray()` call made without a
source argument, and CopyPaste's own shift-mode recursion is one such caller, so the gate would match those
recursions and any other unsourced populate, and a stale armed plan plus one of them would re-select garbage.
(Autofill is NOT one: `autofill.ts` always passes an explicit `'Autofill.fill'` source.) (b) `#pastePlan` is a **single slot**,
so with an async validator two pastes can interleave: a second paste's `populateValues` overwrites the first's
plan before the first's `applyChanges` settles, the first paste's `afterChange` then consumes the second's
plan, and when the second settles it finds the slot empty and returns — leaving the **second** paste with the
collapsed selection this fix exists to correct. That is a live defect on a grid with genuinely async
(e.g. remote) validation, not a theoretical one; it is out of DEV-38's scope. Both are unreachable with a
synchronous validator (its microtask drains before any next user paste event); a per-paste token (a stack, as
the index-mapper does) is the fix if async-validated paste interleaving ever
needs to be correct.

**The deferred correction runs after the paste's unmerge, because MergeCells unmerges at order index -1.**
A paste that covers part of a merge unmerges it in a MergeCells `afterChange` listener of its own
(`#onAfterPasteChange`, calling `#unmergeAfterPaste`). Plugin listeners run in plugin priority, CopyPaste (80)
before MergeCells (150), so with that listener at the default order the correction re-selected while the merge
still existed, and `Selection#applyCellBlocks` grew the selection over the merge's whole area, cells outside the
paste included. A validator-free paste never had the problem: its `afterChange` fires inside
`populateFromArray()`, so the unmerge runs before the inline `selectCell`. The fix moves the unmerge, not the
correction. `#onAfterChange` stays at the default order, so it still runs before every application `afterChange`
listener: such a listener reads the corrected range from `getSelected()`, a listener that throws does not skip
the correction, and a paste started from a listener gets its own correction (the first is pinned by `runs the
correction before an afterChange listener that moves the selection`). Registering the correction with a
positive order index fixed the merge too and changed all three; do not move it there. Do not replace the order
with a microtask or `_registerTimeout` hop either, which adds a window for the user to move the selection first.

The two axes of a merge at a paste's edge:

- **Row axis: closed by construction.** The DEV-38 bug is a paste that starts at the last row and runs past
  it, so the paste's bottom corner is the grid's last row after the grow and there is no row below it for a
  merge to extend into. A merge overlapping the paste and extending outside it therefore has to extend ABOVE,
  which means it contains the paste's top corner (the origin). `pasteBlockAt` selects that origin before
  pasting, so with the merge live the pre-paste `selectCell` snaps the anchor up to the merge's top-start
  corner identically on both paths. Measured: a `{ row: 3, col: 0, rowspan: 2, colspan: 2 }` merge straddling
  the boundary gives `[[3, 0, 6, 1]]` on both the validated and the validator-free paste. That is the case
  `tests/e2e/paste-selection-validated-column.spec.ts` `corrects the selection when the paste covers a merged
  area` pins.
- **Column axis: the case the unmerge order fixes.** A paste narrower than the grid can overlap a merge that
  extends sideways out of it without containing the paste origin, so no pre-paste snap fires. On a
  five-column grid, a paste into cols 2-3 starting at the last row over merge `{ row: 4, col: 3, rowspan: 1,
  colspan: 2 }` ended on `[[4, 2, 7, 4]]` when validated and `[[4, 2, 7, 3]]` without a validator; both now
  end on `[[4, 2, 7, 3]]`. Pinned by the `selects only the pasted block when the paste covers part of a merge
  sideways` cases of the same spec: the validated one fails with the unmerge at the default order, and the validator-free
  one is the control.

## Paste options

`pasteMode` (`'overwrite'` | `'shift_down'` | `'shift_right'`, default `'overwrite'`) is **not** a header
option. It is handed straight to `populateFromArray()` as the paste method, so it only decides how pasted
data lands relative to the selection.

`populateData` (default `true`) decides whether a paste repeats the clipboard to fill a larger selection.
`false` removes only the selection-end bound from the two loops in `populateValues()`, read when the paste
runs. The clipboard-length bound stays, so a clipboard bigger than the selection is still pasted in full and
`skipRowOnPaste`/`skipColumnOnPaste` still skip. The paste still starts at the selection's top-start corner,
and `lastVisualRow`/`lastVisualColumn` then describe the pasted block only, so the selection after the paste
(and the DEV-38 `#pastePlan`) shrinks to that block.

A validated paste that cuts a merged cell ends on the pasted block too, like the validator-free one: with
`false` a clipboard smaller than the selection can cover part of a merge, and the deferred correction runs
after the unmerge (the unmerge order above). Pinned by `__tests__/populateData.unit.ts`.

## Header copying

Three options control it — `copyColumnHeaders`, `copyColumnGroupHeaders` and `copyColumnHeadersOnly` —
and all three default to `false`. `rowsLimit` / `columnsLimit` default to `Infinity`.

In the header path, the `row` argument doubles as the **header level** — a signature quirk worth knowing
before reading `copyableRanges.ts`.

## "Copy with group headers" asks NestedHeaders whether it runs

The item's `disabled()` reads `getPlugin('nestedHeaders')?.enabled`, not the `nestedHeaders` setting, because a
license key can keep NestedHeaders off while the setting stays on, and the item would then copy with no group
headers to copy.

## Where to look next

- The text-extraction contract shared with export: `../exportFile/AGENTS.md`.
- Menu entries: `contextMenuItem/` (`copy`, `cut`, `copyWithColumnHeaders`, `copyWithColumnGroupHeaders`,
  `copyColumnHeadersOnly`), registered through `registerMenuEntries()` (`../../utils/menu/AGENTS.md`).
- Clipboard parsing helpers: `../../utils/parseTable.ts`.
- Plugin contract, lifecycle, priorities: `../base/AGENTS.md`.

## Testing

- `npm run test:e2e --prefix handsontable -- --testPathPattern='copyPaste'`
- `npm run test:unit --prefix handsontable -- --testPathPattern='copyPaste|copyableRanges'`

`__tests__/` splits into `copy.spec.js`, `cut.spec.js`, `paste.spec.js`, plus `hooks/`, `methods/` and
`settings/` — a clipboard change usually touches several.
