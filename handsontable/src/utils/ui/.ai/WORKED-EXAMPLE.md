# Worked example: the Filter by condition select

How one surface left its nested grid for the shared UI layer, step by step, in the order of "Building a surface on the layer" (`../AGENTS.md`). The surface is the condition select of the Filters panel in the column menu (pull request #14603, 20.0). Read it next to the code: every step names the files it changed.

Size, for planning: 126 files, +2653 / −944. Of that, the surface itself is three files (`plugins/filters/ui/select.ts`, `component/condition.ts`, `menu/focusController.ts`), the shared code it fixed is about ten, and the rest is tests, fixtures, 22 language files, goldens, docs, and the codemod.

## Before

The select was a caption (`.htUISelectCaption`) that opened a second Handsontable instance, a one-column menu grid (`.htFiltersConditionsMenu`), exposed as menu items under a `listbox`. The first select had no name a reader announced, and the second had none at all. Opening the list scrolled the window.

## 1. The accessibility plan

Written before the code, in the pull request description:

- Surface: the condition select in the column menu; its list mounts in the grid's portal, or in `uiContainer`.
- Pattern: select-only combobox. A `button` with `role="combobox"` controls a `ul role="listbox"` of `li role="option"`.
- Names: "Filter by condition" and "Second condition", from a `label` and i18n phrases.
- Keyboard: Enter, Space, and the arrows open; arrows, Home, End, and typed characters move; Enter chooses; Escape closes the list only.
- Focus: stays on the button; the current option goes through `aria-activedescendant`.
- Announcements: none, the control's own state changes carry them.
- Theme: the tokens of the menu items; no new token.
- Proof: `tests/e2e/filters-condition-select.spec.ts`, and the entries the change removes from the axe baseline.

The plan picked the module: a value from a short fixed list is the list select (`createListSelect()`), not the combobox wiring, which is for a field the user types in.

What the plan did not foresee, and the build found: the visible section label (`.htFiltersMenuLabel`) repeated the name, so it is `aria-hidden` while `ariaTags` is on; the second select needed a phrase of its own (`FILTERS_LABELS_SECOND_CONDITION`, added to all 22 language files).

## 2. The container

The old list rendered in the portal, or in `uiContainer`. The list select's popup keeps that: it takes the menu's container. The popup keeps the classes `htSelectUI htFiltersConditionsMenu` (`ListSelectOptions` gained a popup class name), so a customer selector on the popup itself still matches. It does not take `htMenu`: the column menu stays open on a press in the list because the popup records its anchor, and `Menu` asks `isInsidePopupAnchoredIn()`.

## 3. The adapter

`plugins/filters/ui/select.ts` was rewritten as an adapter: `SelectUI` keeps the API the Filters components use (`setItems()`, `setValue()`, `getValue()`, `openOptions()`, `closeOptions()`, the `select`, `afterClose` and `focus` local hooks), and holds one list select handle built with `createUiContext(hot, eventManager)`. The components did not change, apart from the second select's name (`component/condition.ts`, `filters.ts`).

Four things the adapter owns, each with a defect behind it:

- **The value is the condition's item object; the list select works on keys.** The adapter maps both ways, and turns a `SEPARATOR` item into `separated: true` on the option below it (`ListboxOption#separated`, added to the listbox for this): a listbox holds options only.
- **It writes only what changed** (`#writtenKey`). `BaseUI#element` runs `update()` on every read, which a menu render does, and `setValue()` draws the open list again.
- **It re-applies the translated name on every update** through `setLabel()`, because the controls outlive a language change.
- **It acts on every choice** (`onChoose`), the chosen condition included, so a second choice of the same condition still moves the focus to its value input, as 19.x did. `onChange` stays silent for an unchanged value.

Pinned by `plugins/filters/ui/__tests__/select.unit.ts` (new).

## 4. The placement profile

The profile writes the 19.x pixels: under the select, at the old offsets (5px before the inline start in LTR, 31px in RTL, 1px above), moved up to end inside the viewport, never flipped. It is composed from the menu library's `Positioner(false, true)`, which already runs on the placement engine. A list taller than the viewport is capped on the popup, not on the listbox, which rewrites its own `max-height` on every render.

The `filters-condition-list` placement fixtures were re-recorded once, on purpose: the old menu scrolled the window on open and the new list does not. The written position is unchanged. Proof of the rest: `tests/e2e/filters-condition-list-viewport.spec.ts`.

## 5. The follower

The list asks for a scroll around it and for `onAnchorMove` on its own button. The first version placed the list again on each follow. A spec of another lane (`tests/e2e/popup-follow-reflow.spec.ts`, the condition list case) showed it: the profile lifted the list at the open and lifted it again on each reflow. The fix is in the layer, `followButton()` in `select/listSelect.ts`: the list keeps the offset it was placed at and moves by the distance its button moved.

## 6. The keys

The list select answers its own keys on the button, the first of the two exceptions to the shortcuts rule (`../AGENTS.md`; the other is the Filters value list, inside the column menu's context). Everything else stays where it was: the Filters focus navigator moves the focus between the panel's controls, so the button is no Tab stop (`tabIndex = -1`) and carries `data-hot-input`, which keeps the grid listening on a press. `menu/focusController.ts` lost the branch that opened the old list on a key: the list select answers its own keys.

Found by hand on a local page, with the menu opened by the keyboard: a press on the select ran the command of the menu item the keyboard had highlighted. The fix is in the menu library (`#isPressOnFocusedControl()` in `utils/menu/menu/menu.ts`): the release runs no command when the focused control carries `data-hot-input`. The first version skipped every focused element that was not a cell, and the review found an input of a customer's menu item that then ran no command; the mark keeps that item as it was. Every later control the grid builds in a menu row sets `data-hot-input` and has the guard.

## 7. Public names, the migration step, and the codemod

The old markup is gone, so selectors for `.htUISelectCaption`, `.htUISelectCaptionLabel`, `.htUISelectDropdown`, or the `table` cells of `.htFiltersConditionsMenu` match nothing. That is a breaking change, documented as step 17 of the 20.0 migration guide, "The Filter by condition select is a combobox with a list", with a before and after. The step was renumbered three times before the merge, as other surfaces landed first. The last merge of develop also found that the step before it (the toast and license popover close buttons) had landed with no codemod rule, once the guide anchors were refreshed; the pull request added that rule too (`20.0.0/overlay-close-shared-button`).

The codemod reports the old selectors: the rule `20.0.0/filters-condition-select-list` in `codemod/versions/20.0.0/rules/detect.json`, with fixtures per file type (`detect-filters-condition-select-list`, `-menu`, `-js`, `-negative` under `__fixtures__/`). The CSS fixture first held six matches and the `detect` transform collapsed them into one entry (`COLLAPSE_AFTER`), so it was split. The rule also updated `codemod/test/draft-manifest.test.mjs` (the rule list and counts), the guide anchors (`codemod/test/helpers/site-anchors/migration-from-19.0-to-20.0.json`), and the rule counts in the codemod's README and AGENTS.

## 8. Styles and the host guard

The list keeps the menu's box and row metrics (`styles/components/plugins/_filters.scss`); `ui/_list.scss` gained only what every list needs. The host guard (`styles/base/_host-guards.scss`) swapped the old caption's `span.htUISelectCaptionLabel` for the select's `span.ht-select__value`. The `list-select` pair of `tests/e2e/ui-layer-styles.spec.ts` no longer compares a legacy control with the layer: it pins that the Filters stylesheet leaves the layer's select as the layer draws it.

## 9. The proof

Unit tests:

- `plugins/filters/ui/__tests__/select.unit.ts` (new): the adapter, the written key, the language change.
- `utils/ui/select/__tests__/listSelect.unit.ts`: the delayed name, no scroll back, follow by offset, the right inset.
- `utils/ui/listbox/__tests__/listbox.unit.ts`: the separated option.
- `utils/menu/menu/__tests__/popupFromMenu.unit.ts`: an anchor from another document, a press on the document itself.

Playwright: `tests/e2e/filters-condition-select.spec.ts` (new, every theme and engine: names and roles, the second select's name, keys with the current option polled, Escape, arrows that do not reach the grid, the menu command case and a customer's input in a menu row, a second choice of the chosen condition, `ariaTags: false`). Four other specs, eleven page objects, and the `filtersMenuKeyboard.ts` helper changed selectors; `FilterPanelPage` now finds a list by its open state, because six `ui-hosts` cases went red when it read the DOM order.

The frozen Jasmine specs of `filters` were edited in place (five spec files, and three helpers: `__tests__/helpers/utils.js`, `test/helpers/common.js`, and `test/helpers/uiSurfaces.js`). The full Jasmine run of the Filters and menu folders, not only the pattern, found a press dispatched on the document itself (`isInsidePopupAnchoredIn()` threw).

Accessibility: 18 entries left `tests/a11y/axe-baseline.json`; three tree goldens changed. Nine `label-content-name-mismatch` entries remain on the menu row and belong to the row.

Screen readers: the `filters-by-condition` and `filters-by-value` scenarios were updated (`tests/screenreader/scenarios/`) and their goldens recorded on the four pairs. NVDA with Chromium and Firefox read "Filter by condition, combo box, None", and on Enter "expanded" and the option. VoiceOver read nothing for the option until the button named it 50 ms after the open (`ACTIVE_OPTION_DELAY`). VoiceOver with WebKit still says nothing on Enter (DEV-4376). The scenario's notes record that as a finding, and the group stays serious on every pair.

Visual: the selectors in `visual-tests/src/page-helpers.ts` and two specs; no baseline changed.

## What it cost, and where the time went

Most of the work was not the adapter. It went to what the move uncovered: four defects in shared code (the menu command, the cross-document anchor, the document target, the follow), the page objects that read DOM order, the screen reader timing, and three renumberings. None showed in unit tests. Budget for those on the next surface, not for its own code. The fixes stay where they were made, so a surface inherits only those it uses: the follow is `followButton()` of the list select (anchored to a button), the menu command is in `menu.ts`, which the menu rebuild replaces, the document target is in `isInsidePopupAnchoredIn()` (`popup/marker.ts`), which only a surface that asks it uses, and the cross-document anchor is in `createPopup()`. An editor list on the listbox, anchored to a cell, gets the cross-document anchor through `createPopup()` (the combobox wiring takes its popup from there, `ComboboxOptions#popup`) and none of the other three; it keeps the reflow follow it has today only if it carries `onAnchorMove` over.
