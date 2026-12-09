# Dialog plugin — the modal surface

The `dialog` plugin shows a modal over the grid. Read this before touching `dialog.ts`, `ui.ts`,
`constants.ts` or anything in `templates/`.

It is a **shared surface an application legitimately uses**, and that shapes everything below.

## Root instances only

`isEnabled()` is `isRootInstance(this.hot) && (!!getSettings()[PLUGIN_KEY] || hot._isPluginRequired(PLUGIN_KEY))`.
A nested grid (the `handsontable` cell type) never gets a dialog. `../emptyDataState/`, `../notification/` and
`../loading/` all gate the same way.

- **`isEnabled()` also answers `true` while another plugin requires Dialog** (core's `_isPluginRequired('dialog')`,
  see "A plugin that needs another plugin running" in `../base/AGENTS.md`). Loading requires it while enabled, so
  `getSettings().dialog` can be `false` on an enabled Dialog. Code that asks whether Dialog runs reads
  `plugin.enabled`, never the option. Dialog does not know who requires it; keep it that way.

## It lives in `ht-overlay`, not in a layout slot

The dialog renders into `hot.rootOverlaysElement` — a **fixed internal element**, like `ht-grid`, not a
user-orderable layout slot. `ui.install()` appends its container there, so **there is nothing to register
with the layout manager**, and `disablePlugin()` detaches the element by hand and drops the UI
(`enablePlugin` rebuilds it).

Contrast with the edge-slot plugins, which must go through `hot.getLayoutManager().register(...)`. The full
wrapper-placement rule is in `../../../AGENTS.md`.

## `template.id` is assigned AFTER the spread — on purpose

```js
useTemplate({ ...template, id: this.hot.guid })
```

The id reaches the `id` attribute of the title and description elements (`templates/confirm.ts`). Two
separate defects made this ordering necessary:

1. A caller-supplied `template.id` carrying a quote **broke out of that attribute** — the `html` tagged
   template that built this surface assigned to `innerHTML`, and `stripTags()` escapes no quotes. DEV-2617
   replaced that template with a `TemplateSpec`, so the injection route is closed; the ordering stays
   because the WCAG reason below stands on its own.
2. Even a *benign* custom id was wrong: two grids configured with the same one emit duplicate element ids
   into a single document, which a GUID cannot do. (WCAG 2.2 dropped 4.1.1 Parsing; duplicate ids break
   1.3.1 Info and Relationships and 4.1.2 Name, Role, Value, where `aria-labelledby` resolves the wrong element.)

Unknown keys inside `template` pass `SETTINGS_VALIDATORS` untouched — `BasePlugin` iterates the validator's
own keys only — so a value the library itself must control has to be kept out of the caller's reach by
construction, not by validation.

The general rule this is the worked example of — a value interpolated into an HTML *attribute* is resolved
at the render site, never trusted from a validator in another file — is in `../../../AGENTS.md`.

## Button types go through `helpers/uiButton.ts`

`isButtonType()` / `resolveButtonType()` are called at the render site **and** in `SETTINGS_VALIDATORS`.
Never inline `['primary', 'secondary']`: duplicating it is what let the render sites and the validators
drift, down to a validator that accepted `String(value)` where the render site required a real string.

Type the incoming value `unknown`, not `ButtonType` — the narrow type belongs on what the resolver
*returns*; claiming it on the way in asserts a check that has not run. The guard also keeps earning its
place after any DOM-construction refactor, because `classList.add()` throws `InvalidCharacterError` on a
value containing a space.

`emptyDataState` and `notification` share this helper; `notification` has no button-type validator and
normalizes action types in `#normalizeOptions` instead.

The confirm template leaves its `__buttons` container empty: `DialogUI#updateDialog()` fills it with
`createButton()` (`utils/ui/controls/button.ts`) and wires each callback with `onActivate()`, so the listener
lives on the plugin's `EventManager`. That manager keeps every listener in its owner's `eventListeners` list,
which holds the button until the listener is removed, so `DialogUI` keeps the handles and destroys them before
every re-render and in `destroyDialog()`. Dropping `#destroyButtonHandles()` leaks one entry per button per show.

## Each show describes one complete dialog

The plugin keeps two option sets apart, and the base plugin's settings are only ever the composition of the two
(`#composeSettings()`, defaults first):

- `#configuredOptions`: what the `dialog` setting configured, merged across `updateSettings()` calls. Dialog
  overrides `updatePluginSettings()`, which the base plugin calls for the settings path only.
- `#dialogOptions`: the options of the last dialog, its `show()` merged with its `update()` calls. They stay after
  the hide, so `getSetting()` still reads them and a bare `show()` shows the same dialog again, as 18.1.2 did.

**What starts a new dialog.** The first `show()` or `update()` after a hide (`#beginsNewDialog`) starts from the
configured options alone when its options name `content` or `template`; any other first call continues from the
last dialog. A `show()` that names `content` or `template` while a dialog is visible **replaces** it the same way
(`#replaceDialog()`), and `_showDialog()` (`@private`, Loading's entry) always starts from scratch. The older shape
merged every call into one stored object, so options outlived the dialog that set them: after `showConfirm()` the
`template` stayed and every `loading.show()` threw, after a loading screen its `content` stayed and every
`showAlert()`/`showConfirm()` threw, and a `closable: true` let Escape close the next loading screen. Do not "fix"
the bare re-show by clearing on hide: 18.1.2 showed the last dialog again for `show()` without options, and that is
released behavior.

**A rejected call stores nothing.** `#applyOptions()` runs the template plus content check and the UI's template
type check (`useTemplate()`, which throws before it changes anything) before it commits. Options are validated
against `SETTINGS_VALIDATORS` once, when they arrive (`#pickValidOptions()`, which warns the way the base plugin
does); never feed the composed object back through validation, because the default `template: null` fails its own
validator and would warn on every show.

**A replacement is announced.** `#replaceDialog()` calls the listeners of `_addReplacedListener()` after the new
dialog rendered. No hide or show hook fires for it: the modal stays open and keeps its stashed selection. Loading
listens, because its screen is gone at that point (`../loading/AGENTS.md`). A public `update()` on a visible
dialog calls them too when it changed the rendered `content` or `template` (`#showsOtherContent()`): it merges
rather than replaces, but the screen it rewrites is no longer the one shown before. Naming the option is not
enough, because an ignored value (`template: null`) or the same value changes nothing, and Loading would give
up a screen that is still up. Loading rewrites its own screen through `_updateDialog()` (`@private`,
the options alone over the configured ones, no listeners), so its own updates are not read as a replacement.

## `updatePlugin()` does NOT run the disable and enable cycle

`disablePlugin()` hides the dialog, so the cycle hid a shown dialog (the loading screen included, without
`afterLoadingHide`) on every `updateSettings()` that carried `dialog`, which a wrapper re-render does. The plugin
stays enabled and re-renders a shown dialog through `update({})`, so the shortcuts and the focus scope stay
registered once. Turning the option off still goes through `disablePlugin()`.

**A render replaces the controls, so it must not run for nothing and must keep the focus.** `DialogUI#updateDialog`
empties the wrapper and builds the buttons anew; a focused button is removed, the focus falls to `body`, the grid
stops listening and Escape stops closing the dialog. `#applyOptions()` therefore renders only when the composed
description differs from the last rendered one (`isSameDialogDescription()` in `description.ts`: plain objects and
arrays by value, so a wrapper resending an equal `a11y` object is no change; elements and functions by identity,
because a generic deep compare reads both as empty values). When it does render a visible dialog that held the
focus, it puts the focus back on the control at the same index, else the first control, else the dialog itself.
`#renderedDescription` resets with the UI in `disablePlugin()`. Pinned by `__tests__/sharedSurface.unit.js`.

## `template` and `content` are mutually exclusive

Passing both throws (`throwWithCause`). The check compares each against `DEFAULT_SETTINGS`, so "not the
default" is what counts as "supplied". It throws only when one layer sets both: one call (with the `update()`
calls of the same dialog), or the `dialog` setting. Across the layers the dialog's own options win
(`#describeDialog()`): a show that names `content` and no `template` drops a configured `template` for that
dialog, and the reverse. Without that, a `template` in the `dialog` setting made every `loading.show()` throw,
since Loading always passes `content`, so the loading screen could never appear.

The UI's own template check (`Invalid template: …`) runs before the options are committed too: `update()` hands
the composed template to `useTemplate()` first, which throws before it changes anything. Committed first, a
rejected template type stayed in the dialog's options of a dialog that never became visible, so `hide()`
(which returns early on a hidden dialog) could not clear it, and every later `show({ content })` and
`loading.show()` threw.

## Titles are DOM text now, via `htmlToPlainText()`

DEV-2617 removed this plugin's HTML sinks. `templates/confirm.ts` is a `TemplateSpec`, and the title,
description and button labels are set as `text:` through `htmlToPlainText()` (`helpers/string.ts`) — which
is `stripTags()` plus character-reference decoding, chosen so the surfaces render exactly what they rendered
while they still wrote through `innerHTML`.

That means it **inherits `stripTags`'s limit**: `'Loaded 5 < 10 rows'` still becomes `'Loaded 5 '`. That is
an accepted trade for a phrase the library or a language pack authors, and it is **never** acceptable for a
user's header or cell value — those go through `textExtractor`. `emptyDataState` uses the same helper for
the same reason; keep the two together, and treat a change as a behavior change.

## The plugin's own phrases are translated at the render site, and the defaults stay English

Three phrases are the plugin's own: the default `a11y.ariaLabel` (`DEFAULT_ARIA_LABEL` in `constants.ts`, the
name of a content dialog) and the default titles of `showAlert()` and `showConfirm()`. They come from the
`Dialog:` phrases in `i18n/constants.ts`.

- `DEFAULT_SETTINGS.a11y.ariaLabel` stays `'Dialog'`, and `getSetting('a11y')` returns it: a default value never
  changes. `#applyOptions()` passes the translated label to `DialogUI#updateDialog` as a separate `ariaLabel`
  argument only while the option equals that default, so a custom label (even an empty one) is shown as given.
  Never write the translated label into the `a11y` settings object: the next comparison with the default would
  fail, and a later language change would keep the old language.
- A language change (`afterLanguageChange`) replaces only the attribute (`DialogUI#refreshAriaLabel`), on a hidden
  dialog too, because the next `show()` of an unchanged description does not render. Do not re-render there: a
  render rebuilds the controls, and a `DocumentFragment` content (the export progress dialog) is empty after its
  first render.
- A phrase can be missing: `registerLanguageDictionary()` with an `en-US` dictionary replaces the built-in one without
  filling its gaps, and `getTranslatedPhrase()` then returns `null`. The titles fall back to `FALLBACK_ALERT_TITLE` /
  `FALLBACK_CONFIRM_TITLE` (a `null` title fails the template validator), and the label falls back to the setting's value.
- The titles are resolved when `showAlert()` / `showConfirm()` run. An alert or confirm already on screen keeps
  its title and button labels after a language change, as the OK and Cancel labels always did.

Pinned by `__tests__/translatedPhrases.unit.js` and `tests/e2e/dialog-translated-phrases.spec.ts`.

## Show forces a reflow before the transition class

`display: block` is set first, then a style/layout read forces a synchronous reflow, and only then is
`ht-dialog--show` added. The read is what commits the `display` change, so the transition runs instead of
being skipped. Removing it is invisible in tests and breaks the animation.

## A hide asks the browser whether a fade-out runs, never a transition event

`hideDialog(true)` removes `ht-dialog--show` and leaves `display: block` only while the container runs a CSS
transition (`#isTransitionRunning()`: an entry of `getAnimations()` that has a `transitionProperty`; the call
flushes the pending style first, so the fade-out the removed class starts is in the list). Any property counts,
so a custom class that replaces the fade with a `transform` transition still plays it, as before the fix: a
transition always ends or is canceled, and both events hide the dialog. Do not narrow it to `opacity`. Count no
keyframe animation: one a `customClassName` or a theme runs on the container, an endless one above all, never
ends the way a transition does, and counting it kept a hidden dialog on screen for good. Test for
`transitionProperty`, never `instanceof CSSTransition`, which fails for a grid inside an iframe. The `transitionend` and `transitioncancel`
handler (`#onTransitionFinish`) then sets `display: none` once no transition of the container runs, for events
whose target is the container only. An engine without `getAnimations()` (jsdom) hides at once.

The older code kept a flag that every `transitionstart` set, and a hide trusted it. Transition events arrive a
frame after the style change, and they bubble from the content, so a late event from a canceled transition set
the flag after `showDialog()` reset it. A `hide()` in that frame then waited for a `transitionend` that never
came (`--show` went on and off between two style recalcs, so no fade started), and the box stayed
`display: block` at opacity 0 with `isVisible()` false, taking every click (the Loading screen over two
overlapping loads). The fade-out can also be canceled without a `transitionend` (the grid hidden mid-fade, in a
closed tab), which is why the cancel event is handled too. Do not go back to tracking the transition with
events. Pinned by `__tests__/ui.unit.js` and `tests/e2e/dialog-hide-transition.spec.ts`.

## Transition listeners outlive `destroyDialog()`

`install()` binds `transitionend`/`transitioncancel` on the container, and `destroyDialog()` removes the
element and clears `#refs` without unbinding them. A transition still running at that moment can deliver
`transitionend` afterwards — Chrome 154 does, Chrome 152 did not — so `#onTransitionFinish` returns early when
`#refs` is gone. Without the guard the listener throws an uncaught `TypeError`, and in the legacy Puppeteer
suite one uncaught page error aborts the whole run. Any new listener on the container needs the same guard.
Pinned by `__tests__/ui.unit.js`.

## Content may come from another realm

A grid inside an iframe builds its nodes from `hot.rootDocument`, the iframe's document, so the export
progress fragment (`buildExportDialogContent`) and any node an app builds there fail
`instanceof DocumentFragment` / `instanceof HTMLElement` against the top window's constructors. The
`content` validator and `DialogUI#updateDialog` therefore use `isHTMLElement()` and `isDocumentFragment()`
(`helpers/dom/element.ts`), which also test against the node's own realm. A bare `instanceof` there made the
overlay render empty with `"content" option is not valid and it will be ignored`. Pinned by
`__tests__/crossRealmContent.unit.js`.

## The license lock screen is NOT this plugin

Core's `utils/licenseBranding/lockScreen.ts` **reuses this plugin's CSS by wearing its class names**
(`ht-dialog ht-dialog--confirm handsontable …`) rather than calling the plugin. The reasons matter if you
ever consider unifying them: the dialog is a surface an app uses, so any `show` would replace the lock, any
hide would look like a dismissal, and a `dialog: true` setup would never tear the lock down. The lock also
shares this plugin's width sizing — both pin `style.width` on `afterViewRender` to `getOverlayLayerWidth()`
(`core/layout/overlayWidth.ts`: the table workspace width, or the total width when the window scrolls the
columns, plus the `start`/`end` side slot widths), or the `.ht-dialog` box spans the whole root wrapper
instead of the grid block. While a grid replacement is shown in place of the table (the Pivot view) the
table measures zero, so the helper reads the grid area (`hot.rootGridElement`) plus the side slots, and the
plugin also updates the width on `afterRefreshDimensions`: no render runs when the container resizes around
a replacement (the lock screen keeps `afterViewRender` only). The box is anchored at the wrapper's inline-start edge, which is where the `start`
slot begins, so a modal covers the side panels too. One exception: when the window scrolls the columns, side
panels are docked, and the table fits between them (no `ht-grid-width-follows-content` on the wrapper), the
grid track fills the wrapper and the `end` panel sits at its far edge, so the box takes the wrapper's width.
Notification toasts deliberately do the opposite and stay over the grid area (`../notification/AGENTS.md`).

Keep the stylesheet shipping in full so that inheritance keeps working without importing the plugin.

## Focus and shortcuts

The plugin owns a shortcut context (`SHORTCUTS_CONTEXT_NAME`) and a focus scope. `afterDialogFocus` is the
hook `../loading/` listens on.

### `onActivate` branches on the focus SOURCE, and `show()` arrives as `unknown`

`show()` calls `activateScope(PLUGIN_KEY)` with no source, and `activateScopeById` defaults that to
`'unknown'` — the same value a click-free activation carries. So `onActivate` sees four sources, and every
one of them needs its own branch. The two Tab sources pick an end of `getFocusableElements()`; `'unknown'`
picks the first element; `'click'` deliberately picks **nothing**.

Never collapse the `'unknown'` branch into a bare `else`, which would also catch `'click'`. A click on a
**non-focusable** part of the dialog — its title, say — sends no focus event of its own, so with the scope
deactivated (the user clicked outside the open modal first) it reaches `onActivate` as `'click'`, and a
bare `else` then moves the focus the user did not ask to move. A click on a focusable element never gets
that far: its own focus event activates the scope first with `'unknown'`, and `activateScope` returns early
on the second call. `methods/show.spec.js` pins the non-focusable case, which is the only one that
separates the two shapes.

DEV-47 is what the missing `'unknown'` branch cost: the outer `if (focusableElements.length > 0)` was
entered, neither Tab branch matched, and the `else if` fallback below it is unreachable from there — so a
`confirm` dialog opened with `showConfirm()` / `showAlert()` left the keyboard focus on the grid cell
**behind** the open modal. The fallback only ever covers the "nothing focusable inside" case, so a template
that reports focusable elements gets no help from it.

The `'unknown'` branch is gated on `isListening()`, matching the fallback. A grid that was never clicked is
not listening (`activeGuid` starts `null` in `core.ts`), and `methods/focus.spec.js` pins that such a grid
does **not** take the focus when a dialog opens — a deliberate "don't steal focus from a page the user has
not touched" rule that predates the focus-scope rewrite. It is also a WAI-ARIA APG deviation, since APG
moves focus into a modal in all circumstances; re-deciding it is a product call, not a bug fix.

### `dialogFocusNextElement` / `dialogFocusPreviousElement` fire AFTER the native Tab move

The Tab shortcut is registered with `preventDefault: false` and runs the hook inside `_registerTimeout`, so the
focus has already moved when the hook runs, and the hook gets no arguments. A handler reads
`document.activeElement`. It fires for a Tab pressed while the focus is inside the dialog, including the press
that wraps, and not for a press that brings the focus in from the page. The hook JSDoc once said "before
focusing", which is wrong; do not restore that wording, and do not pass an element or move the timing without
a product call (public hooks).

**Tab stays inside the dialog only when it offers a keyboard exit** (DEV-4009, WCAG 2.4.3 with 2.1.2).
`#offersKeyboardExit` is `closable` or a tab stop that is a button that acts (`hasActionControl()`: a `button`,
a button-type `input`, `[role="button"]`). An input, a select or a link takes the focus but does not close the
dialog, so a non-closable dialog holding only those would trap the keyboard; counting any stop did exactly that.
A template button with no callback does nothing either: `showAlert()` and `showConfirm()` give a button whose
caller passed no callback a function from `createNoActionCallback()` (`ui.ts`), so `show()` still receives a
function, and `DialogUI#isActionlessButton()` reports it, as it does a configured template button with no
callback. The Loading screen, a text-only `content` dialog, an input-only dialog and an alert with no callback
keep the old behavior and move on to the page. The Loading screen takes `closable` from the `dialog` setting
(`_showDialog()` starts from the configured options), so with `closable: true` there it keeps the focus on its box
and Escape closes it: documented, not changed, because a minor release must not change Escape on that screen.
Do not drop that check. The pieces:

- `focusCycle.ts` holds `getTabStops` (the dialog's focusable elements in the browser's Tab order) and
  `resolveWrapTarget` (the element a press at an edge goes to, or `null` when the press stays native). The order
  is not document order: positive `tabindex` first in ascending order, then the rest in document order, per focus
  scope; the stops of an open shadow root go right after their host (a shadow tree is a scope of its own); one
  radio per named group (the checked one, else the first for Tab and the last for Shift+Tab, so the list is
  built per direction); an editing host and `audio`/`video` with controls count although `tabIndex` reads `-1`;
  a scroll container that holds no tab stop counts, also when it holds `tabindex="-1"`, disabled, hidden, or
  inert elements (Chrome and Firefox visit it, Safari does not; Firefox visits it with a stop inside too). Safari
  also ignores `focus()` on such a box, so every focus the plugin moves to a stop goes through `focusStopFrom()`,
  which checks that the stop took the focus and tries the next one in the key's direction when it did not; never
  call `stop.focus()` directly on a predicted stop. When a
  stop has a positive `tabindex`, every press from a stop is moved by script to its neighbor, because the
  browser's next element after a positive-tabindex stop is the page's next one, usually outside the dialog.
  Not covered: a closed shadow root, and content a `<slot>` places away from its light-DOM position. With no
  stop, only a press from the container itself stays on it; a focused non-stop is left native and the safety
  net brings the focus back to the container.
- The shortcut pre-wraps only at the edges: it calls `preventDefault()` and focuses the other end. Every press
  between the first and last stop stays the browser's own move, which is why `preventDefault` stays `false`.
  With no tab stop and `closable: true`, the focus stays on the dialog box.
- `#getFocusWithin` returns the deepest active element (through open shadow roots) when it, or one of its shadow
  hosts, is inside the dialog. A focus inside a shadow tree is resolved only when it is one of the stops, which
  then include the shadow stops, so a web component's last input wraps; any other element in a shadow tree stays
  native, with the safety net only.
- A safety net in the existing `_registerTimeout` (`#keepFocusInside`) pulls the focus back when a native move
  left the dialog. It covers Safari, which skips buttons by default and so can step past a trailing button the
  dialog counts as a stop, and content a `<slot>` reorders, which is how the Chromium spec reaches it ("the
  safety net keeps the grid listening" in `tests/e2e/dialog-tab-containment.spec.ts`).
- The safety net calls `hot.listen()` after it moves the focus back. The native move that left the dialog
  landed outside every scope, so the scope manager unlistened, and a focus moved by script re-activates the
  scope as `unknown`, which does not listen again. Without it the next press never reaches the shortcut.
- A press whose `defaultPrevented` is already `true` when the shortcut runs is left alone, safety net
  included: a widget in the content (a code editor inserting a tab) answered Tab itself. The shortcut
  manager listens in the bubble phase on the document element, so the widget's own handler runs first.
- A focused element that is not a stop (the container, a heading the app focused, a roving-tabindex item)
  wraps only when no stop lies in the key's direction (`compareDocumentPosition`); otherwise the press is
  native. The container itself always goes to the end the key points at.
- `getTabStops` leaves out `:disabled` controls (a `fieldset[disabled]` descendant included, its first
  legend excepted) and elements hidden with `visibility` (`checkVisibility({ visibilityProperty: true })`,
  with a computed-style fallback for jsdom).
- An `iframe` in the content is a stop, but Tab inside it never reaches the parent document's keydown, so a
  press from inside an iframe that is the last stop is not contained.
- Containment applies only to a press made while the focus is inside the dialog. After a click outside, Tab
  follows the page. A dialog opened from a page button whose handler makes the grid listen (`selectCell()`)
  keeps the grid listening: the scope manager judges a click whose handler moved the focus by that focus,
  not by the button (`handsontable/AGENTS.md`, "A click whose own handler moved the focus into a scope").
  Not covered: under Salesforce Lightning Web Security the collapsed `activeElement` reads as the outer
  host before and after the click, so the move is not seen and such a dialog loses the keyboard as on develop.
- On a wrap, the hooks see the focus at the other end of the dialog.
- The license lock screen (`## The license lock screen is NOT this plugin`) does not share any of this. It keeps
  its non-trapping Tab order (DEV-4127), so a change here must not be ported to it.

A report of "Safari does not Tab to the buttons" (DEV-1118) is the browser's default: Safari skips buttons on
Tab unless "Press Tab to highlight each item" is on (or Option+Tab). Playwright's WebKit does the same, so a
cross-browser spec walks inputs only (`tests/e2e/dialog-focus-hooks.spec.ts`).

### The container carries `tabindex="-1"` for EVERY template

`ui.ts` used to set it only when `TEMPLATE_NAME === 'base'`. That made `focusDialog()` — the public
`Dialog#focus()`, which `../loading/` calls from its `afterDialogFocus` listener — a **silent no-op** on a
`confirm` dialog: `dialogElement.focus()` on an element with no tab stop does nothing and throws nothing.
`-1` adds no tab stop, so setting it everywhere changes no Tab order. (`templates/confirm.ts` already put
`tabindex="-1"` on its own `contentElement`, which is why a buttonless `confirm` was focusable inside while
its container was not.)

## The stashed selection belongs to the view that was shown

`show()` stashes the selection and `hide()` imports it back, as coordinates. When the view changes under an open
dialog (a sheets bar switch), those coordinates name the departing sheet's cells, so the sheets bar calls
`_adoptViewSelection()` (`@private`) after the switch: the dialog takes the selection the grid shows then as the one
to restore, and clears it while it stays open. Before the switch it reads `_getStashedSelection()` (`@private`, a
copy) into the departing sheet's view state: the grid shows no selection while the dialog is open, so the sheet's
own capture recorded none, and the adoption then dropped the departing selection for good.

**The hide restores only what the current data holds** (`fitSelectionToGrid()` in `selectionFit.ts`). A layer that
lies within `countRows()`/`countCols()` comes back unchanged, so the documented Loading pattern (select a cell,
`loading.show()`, `loadData()`, `loading.hide()`) keeps the cell. A whole-row or whole-column extent (the layer is in
`rowExtentSpansGrid`/`columnExtentSpansGrid`) is fitted to the new size. Any other layer that reaches past the end is
dropped, never moved onto cells the user did not select; the layer-indexed lists are re-indexed and the active layer
falls back to the last surviving one. This holds for every way the data changes (`loadData()`, `updateData()`,
`updateSettings({ data })`, a removal): the older code imported the stash as it was and selected `[[8, 8]]` on a
2×2 grid. Do not go back to dropping the stash on `beforeLoadData`: that also dropped selections the new data still
holds and broke the Loading guide's examples. Pinned by `__tests__/sharedSurface.unit.js` and
`tests/e2e/sheets-bar-in-flight-work.spec.ts`.

## Where to look next

- The plugin that reuses this one as its host: `../loading/AGENTS.md`.
- Sibling overlay surfaces: `../notification/AGENTS.md`, `../emptyDataState/AGENTS.md`.
- Overlays layer and layout slots: `../../core/layout/`.
- Plugin contract, lifecycle, priorities: `../base/AGENTS.md`.

## Testing

- `npm run test:e2e --prefix handsontable -- --testPathPattern='dialog'`
- `npm --prefix tests run test:e2e -- e2e/dialog-states.spec.ts`: the states the visual suite's
  `/dialog-demo` photographed, from DOM rects on every theme and bundle (the dialog over the grid's root,
  the solid and semi-transparent backdrops, the content box's fill, the confirm template's slots and
  OK button, the focus moves around a dialog holding inputs, RTL). Two captures of the dialog's look
  stay under `visual-tests/tests/js-only/dialog/`, with an RTL look check.

`__tests__/` splits into `hooks/`, `methods/`, `options/`, `keyboardShortcuts/`, `plugins/` and a separate
`editor.spec.js` — a dialog change usually touches the keyboard and editor specs too.

## A default value passes its own validator

`template` accepts `null`, its default, as well as a template object, so an update can put the default back. The
sheets bar resets an object option by sending every `DEFAULT_SETTINGS` key a sheet leaves out
(`BasePlugin#_getObjectSettingDefaults()` keeps only defaults their validator accepts), and a validator that
rejected `null` left one sheet's template on the next sheet. Pinned by
`sheetsBar/__tests__/pluginOptionReset.unit.js`.
