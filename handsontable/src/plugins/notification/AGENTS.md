# Notification plugin — non-blocking toasts

The `notification` plugin shows toast messages anchored to the grid root. Read this before touching
`notification.ts`, `ui.ts` or `constants.ts`.

## Root instances only

`isEnabled()` is `isRootInstance(this.hot) && !!getSettings()[PLUGIN_KEY]`, like `../dialog/`,
`../emptyDataState/` and `../loading/`. The host element is `hot.rootOverlaysElement` — the fixed overlays
layer, **not** a layout slot.

The overlays layer spans the side layout slots too. Toasts stay off the side panels because
`NotificationUI#fitToGrid()` fits the host to `hot.rootElement` (see "The layer is fitted to the grid root"
below), not through CSS: the stylesheet gives `.ht-notification` only `inset: 0`, which the inline
`left`/`top`/`width`/`height` override. The grid-area variables core writes on the root wrapper
(`--ht-grid-inset-inline-start`, `--ht-grid-inline-size`) are for the trial license badge only; do not
put them back on `.ht-notification`, the inline box would override them anyway.

## Accessibility is the design, not a feature

- Toasts carry `aria-live` and **do not take keyboard focus when they appear**. That is the point of a
  non-blocking notification; anything that grabs focus on show is a regression.
- **F6** moves focus into the notification region. **Tab / Shift+Tab** move between controls, **Escape**
  leaves, and a programmatic `hide()` of the last toast while focus is in the region returns the focus to
  where it was before the region (with no fallback to the grid, unlike Escape).
- **A key typed in the region belongs to the focused control, not to the grid.** F6 calls `hot.listen()` and the
  selection stays, and `EditorManager#onAfterDocumentKeyDown` is a document listener no shortcut guard reaches, so it
  returns while another focus scope holds the keyboard (`isKeyboardInOtherScope()` in `shortcuts/guards.ts`). Space on
  an action runs the action, and a letter opens no cell editor. Pinned by `tests/e2e/overlay-surface-buttons.spec.ts`
  (Enter and Space on an action, a letter on an action with a positive control back in the grid).
- **The pointer leaving the page leaves the focus in the region.** In Safari the CopyPaste plugin selects the
  highlighted cell when the pointer leaves `<body>`, which takes the focus; it stands aside while another focus
  scope is active (`isKeyboardInOtherScope()`) and an element outside the grid has the focus
  (`src/plugins/copyPaste/AGENTS.md`).
  Pinned by the real-pointer case of `tests/e2e/notification-focus-pause.spec.ts`.

### The multi-instance F6 rule

With several grids on one page, **each grid only handles F6 for its own focus scope** — otherwise every
instance would activate at once. The exception: when focus is outside every `.ht-root-wrapper`, **exactly
one** grid may claim F6, and only if it is the only grid on the page. With multiple roots and focus outside
all of them, F6 does nothing until focus is in a grid.

The wired guard is `#shouldRunNotificationF6Shortcut()`, which calls
`#shouldThisInstanceHandleF6ForActiveElement()` internally. **One shortcut object is registered on two
contexts** (`#registerNotificationShortcuts`): `plugin:notification:global` (`scope: 'global'`) and the
**core `grid` context** (`GRID_SCOPE`, from `shortcuts/contexts/constants`) when it exists. The global one
is what makes F6 reachable while focus is outside the grid.

The plugin's own `plugin:notification` context carries **Escape and Tab only — not F6.** Changing the
multi-instance rule there changes nothing; edit the shared shortcut object and its `runOnlyIf` instead.

## `stackLimit` queues rather than drops

`DEFAULT_SETTINGS` is `{ stackLimit: 10, animation: true }`. When a position already shows `stackLimit`
toasts, the new one is **pushed onto that position's queue** and its id is still returned. So a caller's id
is always valid, whether the toast mounted or is waiting.

Queues are per position (`POSITION_SET` from `NOTIFICATION_POSITIONS`), not global.

## `showMessage()` validates by throwing, and normalizes before the hook

`#normalizeOptions` throws (`throwWithCause`) unless it gets an object whose `message` is a string or an
`HTMLElement`. It then assigns an id (`htn-<random>`) and resolves variant and position. The element test
is `isHTMLElement()` from `helpers/dom/element.ts`, which checks against the node's OWN realm: a grid inside
an iframe builds its nodes from `hot.rootDocument`, and a bare `instanceof HTMLElement` against the top
window rejected a valid element from there (`__tests__/crossRealmMessage.unit.js`, same trap as Dialog's
content check in `../dialog/AGENTS.md`).

**Normalization happens before `beforeNotificationShow`**, so a listener sees the resolved options and a
veto (`return false`) costs nothing. The method returns `''` on a veto and the id otherwise — do not change
that to `null`.

## Action button types are normalized here, not validated

Unlike `../dialog/` and `../emptyDataState/`, this plugin has **no button-type entry in
`SETTINGS_VALIDATORS`**; `#normalizeOptions` normalizes action types instead (omit `type` for secondary).
Render sites still go through `isButtonType()` / `resolveButtonType()` from `helpers/uiButton.ts` — never
inline `['primary', 'secondary']`. The reasoning is in `../dialog/AGENTS.md`.

Action buttons come from `createButton()` (`utils/ui/controls/button.ts`) with no `onActivate()`: the toast's
delegated click handler (`#onToastClick()`, keyed on `data-ht-notification-action`) still runs the action, and
the region's Tab model still sets `tabIndex`. The close button stays the plugin's own markup, because
`createButton()` would draw it as a bordered button.

## `#lastEffectiveNotificationOptions` skips needless rebuilds

`SETTING_KEYS` includes the plugin key, so `updateSettings({ ...getSettings(), somethingElse })` reaches
this plugin with the `notification` key present but unchanged. The snapshot of the effective
`{ stackLimit, animation }` after the last enable is what lets `updatePlugin()` skip tearing down the UI —
which would otherwise dismiss live toasts on an unrelated settings change.

That pattern matters for the framework wrappers: React re-sends unchanged keys on every commit.

## Timers

The countdown ticks every `TICK_MS = 200`, and a toast carries a `paused` flag plus
`toastEventDisposers`. Use `hot._registerTimeout`, never a raw `setTimeout` — and null the disposers on
teardown, or a hidden toast keeps its listeners.

A timed toast stops counting down in three cases: the pointer is over it (`paused`, set by `mouseenter` and
cleared by `mouseleave`), the focus is in the notification region (any toast, so every timed toast waits while
a keyboard user moves between them), and the page is hidden. Without the focus case a keyboard user who
reached an action with F6 lost the toast after its duration, and `hide()` moved the focus on (WCAG 2.2.1,
DEV-4296). A click focuses the toast too (the toast root has `tabIndex = -1`, and Chromium focuses a clicked
button), so a clicked toast stays until the focus leaves the region; an action callback does not hide its toast.
Closing a toast with the mouse while others remain moves the focus to the next toast (`#restoreFocusIfIdle()`), so
the other toasts wait too until the user clicks elsewhere. That is deliberate: do not gate the pause on keyboard
focus (`:focus-visible` or an input-modality flag). Screen reader browse mode, switch access and voice control
focus by click, and 2.2.1 protects those users most.

`#runTick()` reads the focus on every tick (`#isFocusInRegion()`) instead of keeping a flag from
`focusin`/`focusout`, for two reasons: a window blur fires `focusout` while the focus stays on the button, so a
flag would resume the countdown while the user is away; and `mouseleave` on a focused toast must not resume it,
which one shared `paused` flag gets wrong. Do not fold the focus into `paused`. The check walks the shadow host
chain (`getShadowHostChain()`), because a `message` element can host a web component whose focused control
`contains()` cannot see (the same trap as `scopeContains()`, `handsontable/AGENTS.md`). A focused region keeps
the tick loop running (`#hasActiveCountdowns()` ignores the focus), which is what resumes the countdown once
the focus leaves, with no listener. Known limit: under Lightning Web Security `getDeepActiveElement()`
collapses to the outer host, so the region never reads as focused there and the countdown runs. Pinned by
`tests/e2e/notification-focus-pause.spec.ts` (keyboard, window blur, hover leaving, click, mouse close, Escape
with nothing to restore, F6 and Escape with nothing focused, Escape on an empty grid, a control in a message's shadow
root, F6 from a shadow-root control in a cell with two grids on the page).

**Every focus read in this plugin goes through `#getActiveElement()`, never `rootDocument.activeElement`.** A grid
inside a shadow root renders the host there too, so the document's `activeElement` is the shadow host and
`host.contains()` is false while a toast control has the focus: Escape and Shift+Tab did not leave the region and
Tab from the last control left the grid. `#getActiveElement()` reads `getDeepActiveElement()` and maps a control
inside a message's own shadow root to the element the host holds (`#toRegionElement()`); the `focusin` handler
resolves its target the same way (`getComposedEventTargetEl()`). Pinned by
`tests/e2e/notification-shadow-root-keyboard.spec.ts`.

**Escape that leaves the focus in the region hands it to the grid** (`#restorePriorFocus(true)`, the same
`activateScope(GRID_SCOPE, TAB_FROM_ABOVE)` the Tab exit uses). The fallback runs whenever the focus is still in the
region after the restore, not only when `#focusBeforeRegion` is `null`: it is recorded only for a focus that came from
inside the root wrapper (a click on a toast while the focus was on the page leaves it `null`), and F6 with nothing
focused records `body`, which `focusElement()` cannot focus. Either way Escape used to leave the focus on the toast with
every countdown paused. The grid scope selects a cell, so the fallback collapses a range selection to one cell, as the
Tab exit does. When the grid has no cell to focus (no rows or columns, or a `modifyFocusOnTabNavigation` listener that
returns `false`), `#blurFocusLeftInRegion()` blurs the toast control, so the focus falls to `body` and the countdowns
resume; the Tab exit runs the same blur. Only Escape falls back: Shift+Tab and the restore after the last toast closes
keep leaving the focus where it is, so a mouse close never selects a cell.

**F6 asks which grid owns the focus through the shadow hosts too** (`#shouldThisInstanceHandleF6ForActiveElement()`).
The focus is read deep, so a control inside a shadow root drawn in a cell (a web component a renderer put there) has no
`.ht-root-wrapper` ancestor of its own; each host from `getShadowHostChain()` is asked in turn, or with two grids on the
page no grid would handle F6.

## Where to look next

- Sibling overlay surfaces: `../dialog/AGENTS.md`, `../emptyDataState/AGENTS.md`, `../loading/AGENTS.md`.
- The plugin that raises notifications on a server-backed grid: `../dataProvider/AGENTS.md` (it imports
  `NotificationMessageOptions` from here).
- Focus scopes and shortcut contexts: `../../shortcuts/contexts/`, `../../core/`.
- Plugin contract, lifecycle, priorities: `../base/AGENTS.md`.

## Testing

- `npm run test:e2e --prefix handsontable -- --testPathPattern='notification'`
- `npm run test:unit --prefix handsontable -- --testPathPattern='notification'`
- `npm --prefix tests run test:e2e -- e2e/notification-placement.spec.ts`: each corner's toast from DOM
  rects on every theme, in LTR and on one RTL corner (the toast's layout has no corner term): its variant,
  its accent bar at the inline start (none on `info`), the primary action before the secondary one in
  reading order, the close button at the inline end, and no focus taken. Its placement against the grid
  root runs for every corner in both directions. A toast sits 20 px in from its corner's edges: the
  stack's 10 px offset plus its 10 px padding.

**The layer is fitted to the grid root, not to the root wrapper.** `.ht-overlay` has no styles of its own, so
the host (`.ht-notification`, `inset: 0` in the stylesheet) is positioned against `.ht-root-wrapper`, which
is as wide as the container and as tall as the grid plus its slots. `NotificationUI#fitToGrid()` therefore
writes physical `left/top/width/height` on the host from `hot.rootElement`: when a toast mounts, and on
`afterViewRender` and `afterRefreshDimensions` while a toast is open. A render that moved or resized
nothing costs only a few offset reads. The inline styles override any `top`, `left`, `width` or `height` set
on `.ht-notification`. A corner toast then sits 20 px in from the grid's own edge, and a bottom corner stays
above a pager or any other bottom slot.

- `right` and `bottom` are reset to `auto`, because `inset: 0` would overconstrain the box and RTL would
  silently keep the wrapper's edge.
- The skip signature uses the root's offset summed up to the host's offset parent (`getOffsetWithin()`),
  never `gridRoot.offsetLeft`/`offsetTop` alone: those are measured against `.ht-grid`, which is
  positioned, so they stay 0 when a side panel moves the grid sideways at the same size (a panel moved
  from `end` to `start`, two panels trading widths), and the toast kept covering the `start` panel.
- The box is measured against `host.offsetParent` and divided by its scale, so a transformed ancestor does
  not skew it.
- The height is capped at the wrapper's, which stays at the container's height. A grid that follows its
  content (`height: 'auto'` in a CSS-sized container) is taller than that, and without the cap a bottom
  toast would sit below the visible area.
- A hidden root (zero size) leaves the host as it was.
- While a grid replacement is shown in place of the table (`LayoutManager#showGridReplacement`, the Pivot
  view), the root is hidden, so the plugin fits the host to `getGridBoxElement(hot)`
  (`core/layout/gridBox.ts`): the grid area the replacement fills. Without it a first toast kept
  `inset: 0` and sat over a side panel. Core refreshes the dimensions when the replaced grid area resizes,
  which reaches the plugin through `afterRefreshDimensions`.
- The stacks' percentage `max-width` and `max-height` resolve against the host, so a small grid gets
  smaller stacks.

The Playwright spec pins the inline axis in both directions, the block axis in LTR and RTL above a pager and
below a top slot, a grid resize with a toast open, a scaled page, a grid revealed after a toast showed, and
the content-following grid.

## An empty stack takes no pointer events

A stack stays in the overlays layer after its last toast is gone, with its 10px padding: a 20px square
in its corner of the grid. `_notification.scss` sets `pointer-events: none` on `.ht-notification__stack:empty`,
or that square takes the presses meant for the grid under it. Pinned by
`tests/e2e/notification-empty-stack.spec.ts`.
