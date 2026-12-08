# PendingChanges – Stage 2 Implementation Plan (decoration, theme tokens, a11y cues, `showPrevious`)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A cell that holds a pending value is drawn as one (`htPendingCell`: a background, a text color and an inline-start bar that survives forced-colors mode) and described to assistive technology ("Unsaved change"). `commit()` and `discard()` announce their result. With `pendingChanges: { showPrevious: true }` a cell drawn by a text-like renderer also shows its committed value, formatted, crossed out (`<del>`), before the new value, and a screen reader hears "Changed from <old value>".

**Architecture:** A pure DOM helper, `decoration.ts`, adds and takes off the decoration, modeled on `plugins/asyncValues/decoration.ts`: classes through `addClass()` only (Walkontable resets `className` on every paint, so a recycled TD loses the class by itself), the plugin's own elements marked by a `data-ht-pending` attribute and removed on every paint before the decoration is decided again. The plugin calls it from an `afterRenderer` listener, marks the cells it changes under `renderMode: 'onChange'` (commit, discard, enable, disable, a `showPrevious` toggle), and announces through `utils/a11yAnnouncer.ts`. The constant phrase goes through `utils/cellDescription/` (new rank `PENDING_CHANGE`); the per-cell "Changed from …" text is a visually hidden child of the cell, because the description channel holds one shared element per distinct text and must not get one per cell (see "Deviation from the spec" below). Colors come from four new theme tokens added through the Figma-first, four-layer token process.

**Tech Stack:** TypeScript, SCSS, Jest (jsdom) unit tests, Playwright E2E in `tests/e2e/`, the axe scan in `tests/a11y/`, Playwright visual tests in `visual-tests/`.

**Spec:** `.ai/specs/2026-12-08-pending-changes-design.md` ("CSS", "Accessibility", "Old value in an edited cell (stage 2)", "Implementation stages"). Stage 1 plan: `.ai/plans/2026-12-08-pending-changes-stage-1.md`.

**Prerequisite:** stage 1 is merged into `feature/pending-changes`, including its tests (`tests/e2e/pending-changes.spec.ts`, `__tests__/pendingChanges.types.ts`, the `.ai/specs` update). Another agent is finishing those; do not start Task 12 (type tests) or touch `tests/e2e/pending-changes.spec.ts` until that work is committed.

---

## Decisions by Marek (2026-12-08) – these override anything below

1. **Colors.** The pending-cell background takes the values of the design system's `cell-warning-background` token from Figma (exists there, not yet exported to code): `#FBE952` at **20%** in main and classic, **30%** in horizon, in light and dark. Name the code token `pendingCellBackgroundColor`; when `cellWarningBackgroundColor` reaches code, alias it to that. Text color: alias of `foregroundColor`. Inline-start bar: alias of `accentColor`. Removed text (stage 5): alias of `foregroundSecondaryColor`. No separate token for the struck-through old value: it uses `foregroundSecondaryColor` through the SCSS.
2. **`showPrevious` scope.** Text-like renderers only (Decision 1 below). The old value never wraps the cell: it is truncated with an ellipsis (`white-space: nowrap; overflow: hidden; text-overflow: ellipsis` on the `<del>`, with a `max-width` that leaves the new value visible), also with `wordWrap: true`.
3. **Figma.** Skip Figma for now. Add the tokens in code only: `scripts/themes/figma/tokensKeys.mjs`, hand-edit `tokens.json` with the values above (record in the plugin `AGENTS.md` and in the PR description that Figma must be updated before release), then `generate:themes` and the rest of Task 8. Do not stop for an export.
4. **Ticket.** No ClickUp task yet. Keep branch `feature/pending-changes` and commit subjects without an ID. Skip Task 11 (visual test, whose docblock lint needs a real ticket id) until the task exists; leave a note in the plugin `AGENTS.md`.
5. **Accepted as proposed:** the name channel for "Changed from …" (deviation below), lowercase phrases ("unsaved change"), announcing commit/discard whenever `ariaTags` is on.

## Deviation from the spec (decided here, flagged for review)

The spec says screen readers get the old value "through the cell description ("Changed from 165.00")". `src/utils/cellDescription/AGENTS.md` forbids exactly that: "A part with free text per cell does not belong here. One element per distinct text is only cheap for a short list of phrases", and the elements "stay in the root until the grid is destroyed". A long session with `showPrevious` would leave one hidden element per distinct old value. So:

- the **description** carries the constant phrase only ("Unsaved change", rank `PENDING_CHANGE`), for every changed cell;
- the **old value** reaches a screen reader as visually hidden text inside the cell (`span.htPendingPreviousMessage`, " Changed from 165.00"), the channel AsyncValues uses for its per-cell error message; the visible `<del>` carries `aria-hidden="true"` so the old value is not read twice and no reader says "deletion".

The cell's accessible name becomes "170.00 Changed from 165.00", its description "Unsaved change". Task 13 writes this into the spec. Listed again under open questions.

## Decisions

1. **Which cells get `<del>`.** Only cells whose resolved renderer has `RENDERER_TYPE` in `text`, `numeric`, `date`, `time`, `intl-date`, `intl-time`, `intl-datetime`. Every other cell (checkbox, autocomplete and dropdown with their arrow, select, multiselect chips, `html`, `password`, `handsontable`, any custom renderer without a known type) gets the background, the bar and the description, and no old value, neither visible nor hidden. Why:
   - these renderers write one text node (`fastInnerText()`), into `getCellContentRoot(TD)` or the line-clamp wrapper, which the renderer empties on its next paint, so a `<del>` placed before that text node is laid out inline and cleaned up by the renderer itself;
   - checkbox, dropdown arrow and multiselect chips build their own DOM, where an inline `<del>` breaks the layout or the hit areas (`.htAutocompleteArrow` opens the editor on `mousedown`);
   - `password` must never show its old value, and `html` would need the old markup parsed (a Trusted Types sink) or shown as raw markup; neither is acceptable;
   - a custom renderer's DOM is unknown, so the safe default is the description only.
2. **Formatting.** The old value is read with the overlay suspended (`getCommittedDataAtCell()`, so the column's `valueGetter` runs) and formatted with `formatCellValue(value, cellProperties, renderer)` from `renderers/renderCell.ts`, the precedence the root `AGENTS.md` mandates, then `stringify()`. An empty result shows no `<del>` and no hidden text.
3. **Trusted Types.** All DOM is built with `createElement` + `textContent`. Nothing is written through `innerHTML`.
4. **Stage 5 names.** Classes `htPendingRow` and `htPendingRemoved` are NOT declared now (no code would use them). The **token** for stage 5 (`pendingRemovedForegroundColor`, the spec's "removed text") IS added now: a token needs a Figma change by a designer and a `tokens.json` export by a person, a human round trip, and the whole feature ships in one PR, so a token added in stage 2 is not public until stage 5 uses it. One round trip instead of two. Its SCSS consumer comes in stage 5.
5. **`SETTINGS_VALIDATORS`.** The object-option plugins (Loading, Notification, Dialog, EmptyDataState) declare them. PendingChanges gets validators for all four keys, so `showPrevious: 'yes'` warns and is ignored instead of being truthy, and `_getObjectSettingDefaults()` gives SheetsBar the plugin's defaults per sheet.
6. **Marker.** A real `span.htPendingMarker` (`aria-hidden`), absolutely positioned at the cell's inline start and drawn as a 3px `border-inline-start`, the AsyncValues error-bar pattern: a border survives forced-colors mode, a `box-shadow` or a background does not, `td::after` belongs to Comments and `td.area::before` to the selection fill.

## Accessibility plan

**Accessibility plan**
- Surface: no new widget. Cells of the grid get a class, two `aria-hidden` children (the marker; with `showPrevious` the `<del>`), one visually hidden child (with `showPrevious`), and a description part. Mounts in the cell (`td`), inside the grid root; the description element lives in `hot.rootElement` (managed by `utils/cellDescription/`).
- Pattern: the grid's own `grid`/`gridcell` pattern, unchanged. No role is added. `aria-describedby` keeps the column header id first (`applyCellDescription()` does that).
- Names: the cell's name stays its value; with `showPrevious` on a text-like cell it gains the hidden text "Changed from [value]" (`PENDING_CHANGES_CELL_CHANGED_FROM`). Description: "Unsaved change" (`PENDING_CHANGES_CELL_UNSAVED`), only with `ariaTags` on, like every description part. All phrases in all 22 language files.
- Keyboard: none. Editing keeps its keys; `commit()` and `discard()` are API calls (a toolbar is out of scope, spec "Out of scope for PR 1").
- Focus: none. No method of this stage calls `focus()`.
- Announcements: `commit()` → "1 change saved" / "[count] changes saved"; `discard()` → "Changes discarded". `'polite'` (a status), once per call, through `announce()` from `utils/a11yAnnouncer.ts`, only with `ariaTags` on. A blocked call (`false`) announces nothing.
- Theme: new tokens `pendingCellBackgroundColor`, `pendingCellForegroundColor`, `pendingCellMarkerColor` (and, reserved for stage 5, `pendingRemovedForegroundColor`). Text on the pending background 4.5:1 and the marker 3:1 against the cell background, in `main` and `horizon`, light and dark (axe scan; classic is warning-only). Color is never the only signal: the marker is a border (kept in forced colors) and the description says it in words; the old value is struck through (`<del>`, kept in forced colors).
- Proof: `tests/e2e/pending-changes-decoration.spec.ts` (keyboard edit from a known start, `toHaveAccessibleName`, `toHaveAccessibleDescription`, the polite live region, forced colors, all three themes light and dark); scan page `pending-changes` in `tests/a11y/pages.mjs`; `tests/a11y/coverage.mjs` entry turns from `none` to `pages: ['pending-changes']`. MANUAL QA line for the PR: VoiceOver + Safari and NVDA + Chrome read an edited numeric cell with `showPrevious` as "<new> Changed from <old>" plus "Unsaved change", and hear "1 change saved" after a commit.

---

## Assumptions to verify (guessed while planning; check before relying on them)

1. **Under `renderMode: 'onChange'` a value change repaints the cell by itself**, so an edit, a revert and a discard need no `markCellChanged()`, while a commit (value unchanged on screen, decoration must go) does. The plan marks the cells in both commit and discard anyway. Verify: `grep -rn "renderChangeTracker" handsontable/src/core.ts handsontable/src/core/incrementalRender/*.ts | head` and read how a stamp detects a value change.
2. **`afterRenderer`'s `row`/`column` are visual** and `this.isCellChanged(row, column)` resolves the same store address the overlay wrote (stage 1 `#toAddress()` uses `colToProp()`; `toOverlayProp()` in `dataSource.ts` maps a numeric-string prop to its index). Verify with the array-data case in Task 5's test.
3. **`hot.getCellRenderer(cellProperties)` returns the function with its static `RENDERER_TYPE`** for both `type: 'numeric'` and `renderer: 'numeric'`. Verify: `grep -n "this.getCellRenderer = function" -A15 handsontable/src/core.ts`.
4. **`getTranslatedPhrase(key, { value })` substitutes `[value]`** (the `substitute` formatter) and returns `null` for an unknown key. Verified for `[count]`-style phrases (`EDITOR_CHOICES_AVAILABLE`); `[value]` is used by `EDITABLE_HEADERS_RENAMED`.
5. **`jest.mock('../../../utils/a11yAnnouncer', …)` applies to the module the plugin imports** when the test imports the grid from `handsontable/base` (stage 1 tests do). If the call is not seen, import the grid from `'../../../index'` as `plugins/emptyDataState/__tests__/loadingAnnouncement.unit.js` does.
6. **The visual suite has no `classic-dark` variant** (`visual-tests/src/config.mjs`: `THEMES = ['main', 'main-dark', 'horizon', 'horizon-dark']`, plus the bare `classic`). Classic dark is proven by the E2E spec only.
7. **The theme engine path in a fixture** loads `/handsontable/dist/themes/<theme>.js` and passes `theme: Handsontable.themes.getTheme(theme)` with `colorScheme` (pattern: `tests/fixtures/demo/forced-colors.html`). Verify `getTheme()` returns a builder that accepts `colorScheme` as a grid option: `grep -n "colorScheme" handsontable/src/dataMap/metaManager/metaSchema.ts | head -3`.
8. **`numericFormat: { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }`** renders `$165.00` in the fixture (the shape in `metaSchema.ts` line ~1578). The E2E expects that text; adjust if the build formats otherwise.
9. **Ghost-table measurement does not run `afterRenderer`**, so AutoColumnSize does not count the `<del>` width (a known limit, written into AGENTS.md). Verify: `grep -n "runHooks('afterRenderer'" -r handsontable/src/utils/ghostTable.ts handsontable/src/renderers/renderCell.ts`.
10. **`removeAttribute(element, [name])`** is the signature in `helpers/dom/element.ts` (AsyncValues calls it that way).
11. **The Figma file key and collection** (`LGHQ25fTQMJouoO4qSdZJV`, `themes`) are current, per the `handsontable-css-dev` skill.
12. **Ticket id** for the visual spec's docblock is unknown; the lint requires a real `DEV-`/`#` id.

---

## File map

| File | Status | Responsibility |
|---|---|---|
| `handsontable/src/i18n/constants.ts` | modify | 5 `PendingChanges:` phrase keys |
| `handsontable/src/i18n/languages/*.ts` (22 files) | modify | the 5 phrases, translated |
| `handsontable/src/utils/cellDescription/cellDescription.ts` | modify | rank `PENDING_CHANGE: 7` |
| `handsontable/src/utils/cellDescription/AGENTS.md` | modify | table row for the new part |
| `handsontable/src/utils/cellDescription/__tests__/cellDescription.unit.ts` | modify | rank order case |
| `handsontable/src/plugins/pendingChanges/decoration.ts` | create | `decoratePendingCell()`, `undecoratePendingCell()`, `TEXT_LIKE_RENDERER_TYPES` |
| `handsontable/src/plugins/pendingChanges/pendingChanges.ts` | modify | `showPrevious`, validators, `afterRenderer`, marking, announcements |
| `handsontable/src/plugins/pendingChanges/types.ts` | modify | `showPrevious?: boolean` |
| `handsontable/src/plugins/pendingChanges/__tests__/decoration.unit.js` | create | helper tests |
| `handsontable/src/plugins/pendingChanges/__tests__/rendering.unit.js` | create | plugin wiring tests |
| `handsontable/src/plugins/pendingChanges/__tests__/announcements.unit.js` | create | announcer tests |
| `handsontable/src/plugins/pendingChanges/__tests__/settingsValidation.unit.js` | create | validators |
| `handsontable/src/plugins/pendingChanges/__tests__/pendingChanges.types.ts` | modify (after stage 1 lands) | `showPrevious` type pin |
| `handsontable/src/plugins/pendingChanges/AGENTS.md` | modify | decoration traps |
| `handsontable/src/dataMap/metaManager/metaSchema.ts` | modify | `showPrevious` row in the `pendingChanges` JSDoc |
| `handsontable/src/styles/components/plugins/_pending-changes.scss` | create | cell, marker, `<del>`, hidden text |
| `handsontable/src/styles/components/_index.scss` | modify | `@use` + `@include` |
| `handsontable/scripts/themes/figma/tokensKeys.mjs` | modify | 4 kebab keys, "Pending Changes Variables" group |
| Figma `LGHQ25fTQMJouoO4qSdZJV`, `themes` collection | modify (designer / `use_figma`) | `component/pending-changes/*` variables |
| `handsontable/scripts/themes/figma/tokens.json` | replaced by the user's export | source of the generator |
| `handsontable/src/themes/static/css/theme/ht-theme-{main,classic,horizon}{,-no-icons}.css` | generated | 4 variables each |
| `handsontable/src/themes/static/variables/tokens/{main,classic,horizon}.ts` | generated | 4 tokens each (drive `dist/themes/*.js` and `colorScheme`) |
| `handsontable/scripts/themes/figma/static-manifest.json` | generated | rewritten by the run |
| `handsontable/src/themes/engine/utils/validation.ts` | modify | `VALID_TOKEN_KEYS` |
| `handsontable/src/themes/types.ts` | modify | `TokenKey` union |
| `handsontable/src/themes/__tests__/pendingChangesTokens.unit.js` | create | pins the aliases |
| `docs/content/guides/styling/theme-customization/theme-customization.md` | modify | 4 rows in the variables table |
| `tests/fixtures/demo/pending-changes-decoration.html` | create | E2E + a11y fixture |
| `tests/fixtures/pages/PendingChangesDecorationPage.ts` | create | page object |
| `tests/e2e/pending-changes-decoration.spec.ts` | create | Playwright E2E |
| `tests/a11y/pages.mjs` | modify | page `pending-changes` |
| `tests/a11y/coverage.mjs` | modify | `pendingChanges: { pages: ['pending-changes'] }` |
| `examples/next/visual-tests/js/demo/src/demos/pendingChanges/index.js` | create | `/pending-changes-demo` route |
| `examples/next/visual-tests/js/demo/src/index.js` | modify | route registration |
| `visual-tests/tests/js-only/pending-changes/pending-changes-show-previous.spec.ts` | create | visual capture |
| `.ai/specs/2026-12-08-pending-changes-design.md` | modify | the deviation and the token list |

`handsontable/styles/*.css`, `handsontable/dist/themes/*.js` and `src/styles/handsontableStyles.{ts,js}` are build outputs (gitignored); they come from the files above. Never edit `src/themes/static/` by hand (`staticThemesGenerated.unit.js` fails on it).

---

### Task 0: Environment and baseline

- [ ] **Step 1: Node 22 + pnpm** (same as stage 1 Task 0)

```bash
cd /Users/marekmartuszewski/Sites/handsontable2
nvm use 22 || nvm install 22
corepack enable && corepack prepare pnpm@10.30.2 --activate
pnpm install
```

- [ ] **Step 2: Stage 1 is green**

```bash
git log --oneline -15
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```
Expected: the stage 1 commits are there and the suite PASSes. If it fails, stop and report: stage 2 builds on it.

---

### Task 1: The phrases

**Files:** `handsontable/src/i18n/constants.ts`, the 22 files in `handsontable/src/i18n/languages/`.

- [ ] **Step 1: Run the completeness test first (baseline green)**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='i18n/__tests__/languageCompleteness'`
Expected: PASS.

- [ ] **Step 2: Add the constants** to the end of `constants.ts`, after the `EDITABLE_HEADERS_*` block:

```ts
export const PENDING_CHANGES_NAMESPACE = 'PendingChanges:';
export const PENDING_CHANGES_CELL_UNSAVED = `${PENDING_CHANGES_NAMESPACE}cell.unsaved`;
export const PENDING_CHANGES_CELL_CHANGED_FROM = `${PENDING_CHANGES_NAMESPACE}cell.changedFrom`;
export const PENDING_CHANGES_ANNOUNCE_SAVED_ONE = `${PENDING_CHANGES_NAMESPACE}announce.savedOne`;
export const PENDING_CHANGES_ANNOUNCE_SAVED_MANY = `${PENDING_CHANGES_NAMESPACE}announce.savedMany`;
export const PENDING_CHANGES_ANNOUNCE_DISCARDED = `${PENDING_CHANGES_NAMESPACE}announce.discarded`;
```

One/many are two keys, not a plural array: the formatter chain cannot pluralize and substitute in one call (`pluralize` takes an integer, `substitute` an object). Same pattern as `EDITOR_CHOICE_AVAILABLE` / `EDITOR_CHOICES_AVAILABLE`; languages with several plural forms use a "label: [count]" form for the many key.

- [ ] **Step 3: Run the completeness test to see it fail**

Run: same as Step 1.
Expected: FAIL for all 21 non-English files ("lacks a phrase `en-US` holds") once en-US has them; add en-US first, then run.

`en-US.ts`, before the closing `};`:

```ts
  [C.PENDING_CHANGES_CELL_UNSAVED]: 'Unsaved change',
  [C.PENDING_CHANGES_CELL_CHANGED_FROM]: 'Changed from [value]',
  [C.PENDING_CHANGES_ANNOUNCE_SAVED_ONE]: '1 change saved',
  [C.PENDING_CHANGES_ANNOUNCE_SAVED_MANY]: '[count] changes saved',
  [C.PENDING_CHANGES_ANNOUNCE_DISCARDED]: 'Changes discarded',
```

- [ ] **Step 4: Add the translations** – same five keys, same order, before the closing `};` of each file:

| File | `CELL_UNSAVED` | `CELL_CHANGED_FROM` | `ANNOUNCE_SAVED_ONE` | `ANNOUNCE_SAVED_MANY` | `ANNOUNCE_DISCARDED` |
|---|---|---|---|---|---|
| `ar-AR.ts` | `تغيير غير محفوظ` | `تم التغيير من [value]` | `تم حفظ تغيير واحد` | `عدد التغييرات المحفوظة: [count]` | `تم تجاهل التغييرات` |
| `cs-CZ.ts` | `Neuložená změna` | `Změněno z [value]` | `Uložena 1 změna` | `Uložené změny: [count]` | `Změny zahozeny` |
| `de-CH.ts` | `Ungespeicherte Änderung` | `Geändert von [value]` | `1 Änderung gespeichert` | `[count] Änderungen gespeichert` | `Änderungen verworfen` |
| `de-DE.ts` | `Ungespeicherte Änderung` | `Geändert von [value]` | `1 Änderung gespeichert` | `[count] Änderungen gespeichert` | `Änderungen verworfen` |
| `es-MX.ts` | `Cambio sin guardar` | `Cambiado de [value]` | `1 cambio guardado` | `[count] cambios guardados` | `Cambios descartados` |
| `fa-IR.ts` | `تغییر ذخیره‌نشده` | `تغییر از [value]` | `۱ تغییر ذخیره شد` | `تعداد تغییرات ذخیره‌شده: [count]` | `تغییرات لغو شد` |
| `fr-FR.ts` | `Modification non enregistrée` | `Ancienne valeur : [value]` | `1 modification enregistrée` | `[count] modifications enregistrées` | `Modifications annulées` |
| `hr-HR.ts` | `Nespremljena promjena` | `Promijenjeno s [value]` | `Spremljena 1 promjena` | `Spremljene promjene: [count]` | `Promjene odbačene` |
| `it-IT.ts` | `Modifica non salvata` | `Modificato da [value]` | `1 modifica salvata` | `[count] modifiche salvate` | `Modifiche annullate` |
| `ja-JP.ts` | `未保存の変更` | `変更前: [value]` | `1 件の変更を保存しました` | `[count] 件の変更を保存しました` | `変更を破棄しました` |
| `ko-KR.ts` | `저장되지 않은 변경` | `이전 값: [value]` | `변경 1개를 저장했습니다` | `변경 [count]개를 저장했습니다` | `변경 사항을 취소했습니다` |
| `lv-LV.ts` | `Nesaglabāta izmaiņa` | `Mainīts no [value]` | `Saglabāta 1 izmaiņa` | `Saglabātās izmaiņas: [count]` | `Izmaiņas atmestas` |
| `nb-NO.ts` | `Ulagret endring` | `Endret fra [value]` | `1 endring lagret` | `[count] endringer lagret` | `Endringer forkastet` |
| `nl-NL.ts` | `Niet-opgeslagen wijziging` | `Gewijzigd van [value]` | `1 wijziging opgeslagen` | `[count] wijzigingen opgeslagen` | `Wijzigingen verworpen` |
| `pl-PL.ts` | `Niezapisana zmiana` | `Zmieniono z [value]` | `Zapisano 1 zmianę` | `Zapisane zmiany: [count]` | `Odrzucono zmiany` |
| `pt-BR.ts` | `Alteração não salva` | `Alterado de [value]` | `1 alteração salva` | `[count] alterações salvas` | `Alterações descartadas` |
| `ru-RU.ts` | `Несохранённое изменение` | `Изменено с [value]` | `Сохранено 1 изменение` | `Сохранено изменений: [count]` | `Изменения отменены` |
| `sr-Latn-RS.ts` | `Nesačuvana izmena` | `Promenjeno sa [value]` | `Sačuvana 1 izmena` | `Sačuvane izmene: [count]` | `Izmene odbačene` |
| `sr-SP.ts` (Latin script, like its other phrases) | `Nesačuvana izmena` | `Promenjeno sa [value]` | `Sačuvana 1 izmena` | `Sačuvane izmene: [count]` | `Izmene odbačene` |
| `zh-CN.ts` | `未保存的更改` | `原值：[value]` | `已保存 1 项更改` | `已保存 [count] 项更改` | `已放弃更改` |
| `zh-TW.ts` | `未儲存的變更` | `原值：[value]` | `已儲存 1 項變更` | `已儲存 [count] 項變更` | `已捨棄變更` |

Example, `pl-PL.ts`:

```ts
  [C.PENDING_CHANGES_CELL_UNSAVED]: 'Niezapisana zmiana',
  [C.PENDING_CHANGES_CELL_CHANGED_FROM]: 'Zmieniono z [value]',
  [C.PENDING_CHANGES_ANNOUNCE_SAVED_ONE]: 'Zapisano 1 zmianę',
  [C.PENDING_CHANGES_ANNOUNCE_SAVED_MANY]: 'Zapisane zmiany: [count]',
  [C.PENDING_CHANGES_ANNOUNCE_DISCARDED]: 'Odrzucono zmiany',
```

Keep the quote style of each file (single quotes; escape an apostrophe if a phrase has one – none above do). The translations are machine-quality; the PR asks native reviewers (open question).

- [ ] **Step 5: Run**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='i18n/__tests__/languageCompleteness'`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add handsontable/src/i18n/constants.ts handsontable/src/i18n/languages
git commit -m "Add the PendingChanges phrases to every language"
```

---

### Task 2: A description rank for a pending change

**Files:** `handsontable/src/utils/cellDescription/cellDescription.ts`, its `AGENTS.md`, `__tests__/cellDescription.unit.ts`.

- [ ] **Step 1: Write the failing test** – append to `cellDescription.unit.ts` (reuse the file's own helpers for a begun TD and for reading the composed text; look at its first `describe` to see their names):

```ts
describe('CELL_DESCRIPTION_RANK.PENDING_CHANGE', () => {
  it('should sit after a loading value and before read only', () => {
    expect(CELL_DESCRIPTION_RANK.PENDING_CHANGE).toBeGreaterThan(CELL_DESCRIPTION_RANK.PENDING);
    expect(CELL_DESCRIPTION_RANK.PENDING_CHANGE).toBeLessThan(CELL_DESCRIPTION_RANK.READ_ONLY);
  });
});
```

Also add one composition case next to the existing ones that add `READ_ONLY` and another part: add `PENDING_CHANGE` with `'Unsaved change'` and `READ_ONLY` with `'read only'` in that order reversed, and expect the joined text `'Unsaved change, read only'`. Copy the setup of the nearest existing two-part case.

- [ ] **Step 2: Run it to see it fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='utils/cellDescription'`
Expected: FAIL, `PENDING_CHANGE` is `undefined` (`expect(undefined).toBeGreaterThan(5)`).

- [ ] **Step 3: Implement** – in `CELL_DESCRIPTION_RANK`:

```ts
export const CELL_DESCRIPTION_RANK = {
  PENDING: 5,
  PENDING_CHANGE: 7,
  READ_ONLY: 10,
  LINK: 20,
  MERGED: 30,
  ROW_LEVEL: 40,
} as const;
```

In `AGENTS.md`, add a table row after `PENDING (5)`:

```markdown
| `PENDING_CHANGE` (7) | `PendingChanges:cell.unsaved` ("Unsaved change") | `plugins/pendingChanges/decoration.ts`, `decoratePendingCell()`, for a cell that holds a pending value (the PendingChanges plugin's `afterRenderer`). With `showPrevious` the old value is NOT a part: it differs per cell, so it is hidden text in the cell (`span.htPendingPreviousMessage`), like the AsyncValues error message |
```

- [ ] **Step 4: Run**

Run: same as Step 2. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/utils/cellDescription
git commit -m "Add a cell description rank for a pending change"
```

---

### Task 3: The `showPrevious` option and settings validation

**Files:** `pendingChanges.ts`, `types.ts`, `metaSchema.ts`, `__tests__/settingsValidation.unit.js`.

- [ ] **Step 1: Write the failing test** – `handsontable/src/plugins/pendingChanges/__tests__/settingsValidation.unit.js`:

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges settings', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  function createGrid(pendingChanges) {
    return new Handsontable(container, {
      data: [['a', 'b']],
      pendingChanges,
      licenseKey: TEST_LICENSE_KEY,
    });
  }

  it('defaults showPrevious to false', () => {
    const hot = createGrid(true);

    expect(hot.getPlugin('pendingChanges').getSetting('showPrevious')).toBe(false);
  });

  it('reads showPrevious from the object option', () => {
    const hot = createGrid({ showPrevious: true });

    expect(hot.getPlugin('pendingChanges').getSetting('showPrevious')).toBe(true);
  });

  it.each([
    ['showPrevious', 'yes'],
    ['autoStart', 1],
    ['removed', 'fade'],
    ['blockCommitOnInvalid', null],
  ])('warns about an invalid %s and keeps the default', (key, value) => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const hot = createGrid({ [key]: value });

    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`"${key}" option is not valid`));
    expect(hot.getPlugin('pendingChanges').getSetting(key)).toBe(PendingChanges.DEFAULT_SETTINGS[key]);

    warn.mockRestore();
  });

  it('keeps the pending values when showPrevious changes', () => {
    const hot = createGrid(true);
    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');
    hot.updateSettings({ pendingChanges: { showPrevious: true } });

    expect(plugin.hasChanges()).toBe(true);
    expect(plugin.getSetting('showPrevious')).toBe(true);
  });
});
```

Verify the warning goes through `console.warn` (`helpers/console.ts` `warn()`): `grep -n "export function warn" -A5 handsontable/src/helpers/console.ts`.

- [ ] **Step 2: Run it to see it fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/settingsValidation'`
Expected: FAIL: `getSetting('showPrevious')` is `undefined`, and no warning is logged.

- [ ] **Step 3: Implement**

`types.ts`, in `PendingChangesSettings` after `blockCommitOnInvalid`:

```ts
  /**
   * Shows the committed value of a changed cell, crossed out, before its new value. Only cells drawn by
   * a text-like renderer (`text`, `numeric`, and the date and time renderers) show it; every changed cell
   * is described as an unsaved change.
   */
  showPrevious?: boolean;
```

`pendingChanges.ts`, `DEFAULT_SETTINGS` and a new `SETTINGS_VALIDATORS` right after it:

```ts
  static get DEFAULT_SETTINGS() {
    return {
      autoStart: true,
      removed: 'strike',
      blockCommitOnInvalid: true,
      showPrevious: false,
    };
  }

  /**
   * Returns the validators of the object option's keys. An invalid value is reported and ignored.
   */
  static get SETTINGS_VALIDATORS() {
    return {
      autoStart: (value: unknown) => typeof value === 'boolean',
      removed: (value: unknown) => value === 'strike' || value === 'hide',
      blockCommitOnInvalid: (value: unknown) => typeof value === 'boolean',
      showPrevious: (value: unknown) => typeof value === 'boolean',
    };
  }
```

`metaSchema.ts`, the `pendingChanges` JSDoc table, after the `blockCommitOnInvalid` row:

```
     * | `showPrevious`         | `false` (default) or `true`         | Shows a changed cell's committed value, crossed out, before its new value   |
```

and extend the example:

```
     * // show the committed value, crossed out, in every changed text cell
     * pendingChanges: {
     *   showPrevious: true,
     * },
```

- [ ] **Step 4: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/settingsValidation'
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/updateSettings'
```
Expected: PASS. The second is stage 1's `updatePlugin()` suite: object validators make `updatePluginSettings()` MERGE an object into the stored settings instead of replacing it. If a stage 1 case pinned replacement, read it before changing either side (`test-writing-discipline`): a merge is what `updateSettings()` already does to the table meta (`plugins/base/AGENTS.md`).

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges handsontable/src/dataMap/metaManager/metaSchema.ts
git commit -m "Add the showPrevious option and validate the PendingChanges settings"
```

---

### Task 4: The decoration helper

**Files:** create `handsontable/src/plugins/pendingChanges/decoration.ts`, `__tests__/decoration.unit.js`.

- [ ] **Step 1: Write the failing test** – `__tests__/decoration.unit.js`:

```js
import {
  decoratePendingCell,
  undecoratePendingCell,
  PENDING_CELL_CLASS_NAME,
  MARKER_CLASS_NAME,
  PREVIOUS_CLASS_NAME,
  PREVIOUS_MESSAGE_CLASS_NAME,
  TEXT_LIKE_RENDERER_TYPES,
} from '../decoration';
import { CELL_CLIP_CLASS } from '../../../helpers/dom/element';
import { LINE_CLAMP_WRAPPER_CLASS_NAME } from '../../../renderers/baseRenderer/textTruncation';

function createCell(text = '170.00', className = 'htRight htNumeric') {
  const td = document.createElement('td');

  td.className = className;
  td.appendChild(document.createTextNode(text));
  document.body.appendChild(td);

  return td;
}

const plain = { description: 'Unsaved change', previousText: null, previousMessage: '', ariaTags: false };

describe('decoratePendingCell', () => {
  afterEach(() => {
    document.body.textContent = '';
  });

  it('adds the class without dropping the classes a renderer set', () => {
    const td = createCell();

    decoratePendingCell(td, plain);

    expect([...td.classList]).toEqual(['htRight', 'htNumeric', PENDING_CELL_CLASS_NAME]);
  });

  it('adds an aria-hidden marker and no old value when previousText is null', () => {
    const td = createCell();

    decoratePendingCell(td, plain);

    const marker = td.querySelector(`.${MARKER_CLASS_NAME}`);

    expect(marker.getAttribute('aria-hidden')).toBe('true');
    expect(td.querySelector(`.${PREVIOUS_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector(`.${PREVIOUS_MESSAGE_CLASS_NAME}`)).toBeNull();
    expect(td.textContent).toBe('170.00');
  });

  it('puts the old value, crossed out and aria-hidden, before the new one, and the message after it', () => {
    const td = createCell();

    decoratePendingCell(td, {
      ...plain, previousText: '165.00', previousMessage: 'Changed from 165.00',
    });

    const del = td.firstChild;

    expect(del.tagName).toBe('DEL');
    expect(del.className).toBe(PREVIOUS_CLASS_NAME);
    expect(del.textContent).toBe('165.00');
    expect(del.getAttribute('aria-hidden')).toBe('true');
    expect(del.nextSibling.textContent).toBe('170.00');
    // A leading space keeps the message apart from the value for a reader that reads the cell as one run.
    expect(td.querySelector(`.${PREVIOUS_MESSAGE_CLASS_NAME}`).textContent).toBe(' Changed from 165.00');
  });

  it('shows nothing for an empty old value', () => {
    const td = createCell();

    decoratePendingCell(td, { ...plain, previousText: '', previousMessage: 'Changed from ' });

    expect(td.querySelector(`.${PREVIOUS_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector(`.${PREVIOUS_MESSAGE_CLASS_NAME}`)).toBeNull();
  });

  it('puts the old value inside the clip wrapper of a cell with an exact row height', () => {
    const td = document.createElement('td');
    const clip = document.createElement('div');

    clip.className = CELL_CLIP_CLASS;
    clip.appendChild(document.createTextNode('170.00'));
    td.appendChild(clip);
    document.body.appendChild(td);

    decoratePendingCell(td, { ...plain, previousText: '165.00', previousMessage: 'Changed from 165.00' });

    expect(clip.firstChild.tagName).toBe('DEL');
  });

  it('puts the old value inside the line clamp wrapper', () => {
    const td = document.createElement('td');
    const wrapper = document.createElement('div');

    wrapper.className = LINE_CLAMP_WRAPPER_CLASS_NAME;
    wrapper.appendChild(document.createTextNode('long text'));
    td.appendChild(wrapper);
    document.body.appendChild(td);

    decoratePendingCell(td, { ...plain, previousText: 'old', previousMessage: 'Changed from old' });

    expect(wrapper.firstChild.tagName).toBe('DEL');
  });

  it('builds no markup from the old value', () => {
    const td = createCell();

    decoratePendingCell(td, { ...plain, previousText: '<b>x</b>', previousMessage: 'Changed from <b>x</b>' });

    expect(td.querySelector('b')).toBeNull();
    expect(td.querySelector(`.${PREVIOUS_CLASS_NAME}`).textContent).toBe('<b>x</b>');
  });
});

describe('undecoratePendingCell', () => {
  it('removes the plugin elements of a recycled cell and leaves the rest', () => {
    const td = createCell();
    const own = document.createElement('span');

    own.className = 'rendererOwn';
    td.appendChild(own);
    decoratePendingCell(td, { ...plain, previousText: '165.00', previousMessage: 'Changed from 165.00' });

    undecoratePendingCell(td);

    expect(td.querySelector(`.${MARKER_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector(`.${PREVIOUS_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector(`.${PREVIOUS_MESSAGE_CLASS_NAME}`)).toBeNull();
    expect(td.querySelector('.rendererOwn')).not.toBeNull();
    expect(td.hasAttribute('data-ht-pending')).toBe(false);
  });

  it('does nothing to a cell it never decorated', () => {
    const td = createCell();
    const before = td.outerHTML;

    undecoratePendingCell(td);

    expect(td.outerHTML).toBe(before);
  });
});

describe('TEXT_LIKE_RENDERER_TYPES', () => {
  it('lists the renderers that write one text node, and none that build their own DOM', () => {
    expect([...TEXT_LIKE_RENDERER_TYPES].sort()).toEqual([
      'date', 'intl-date', 'intl-datetime', 'intl-time', 'numeric', 'text', 'time',
    ]);
  });
});
```

Check the exact `RENDERER_TYPE` strings of `dateRenderer`, `timeRenderer` and `intlDatetimeRenderer`: `grep -rn "export const RENDERER_TYPE" handsontable/src/renderers`.

- [ ] **Step 2: Run it to see it fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/decoration'`
Expected: FAIL, `Cannot find module '../decoration'`.

- [ ] **Step 3: Implement** `decoration.ts`:

```ts
import { addClass, getCellContentRoot, hasClass, removeAttribute } from '../../helpers/dom/element';
import { LINE_CLAMP_WRAPPER_CLASS_NAME } from '../../renderers/baseRenderer/textTruncation';
import { addCellDescriptionPart, CELL_DESCRIPTION_RANK } from '../../utils/cellDescription/cellDescription';

/**
 * The class of a cell that holds a pending value.
 */
export const PENDING_CELL_CLASS_NAME = 'htPendingCell';

/**
 * The class of the bar at the inline start of a changed cell, drawn as a border so it stays visible in
 * forced-colors mode.
 */
export const MARKER_CLASS_NAME = 'htPendingMarker';

/**
 * The class of the `<del>` that shows the committed value, crossed out, before the new one.
 */
export const PREVIOUS_CLASS_NAME = 'htPendingPrevious';

/**
 * The class of the visually hidden text that tells assistive technology the committed value.
 */
export const PREVIOUS_MESSAGE_CLASS_NAME = 'htPendingPreviousMessage';

/**
 * The renderers that write the value as one text node, into the cell's content root or its line clamp
 * wrapper, and empty it on their next paint. Only their cells show the old value: other renderers build
 * their own DOM (a checkbox, a dropdown arrow, chips), must not show it (`password`), or would need the
 * old markup parsed (`html`).
 */
export const TEXT_LIKE_RENDERER_TYPES: ReadonlySet<string> = new Set([
  'text', 'numeric', 'date', 'time', 'intl-date', 'intl-time', 'intl-datetime',
]);

/**
 * Marks a decorated cell element, so the decoration can be taken off a recycled element.
 */
const DECORATION_ATTRIBUTE = 'data-ht-pending';

/**
 * Selects every element the decoration adds.
 */
const ELEMENTS_SELECTOR = [MARKER_CLASS_NAME, PREVIOUS_CLASS_NAME, PREVIOUS_MESSAGE_CLASS_NAME]
  .map(className => `.${className}`)
  .join(', ');

/**
 * What to draw on a changed cell.
 */
export interface PendingCellDecoration {
  /**
   * The translated "Unsaved change" phrase, for the cell's description.
   */
  description: string;
  /**
   * The committed value as the cell's renderer formats it, or `null` to show no old value.
   */
  previousText: string | null;
  /**
   * The translated "Changed from <value>" phrase.
   */
  previousMessage: string;
  /**
   * Whether the grid writes ARIA attributes (`ariaTags`).
   */
  ariaTags: boolean;
}

/**
 * Creates one of the decoration's elements.
 *
 * @param {Document} rootDocument The cell's document.
 * @param {string} tagName The element's tag.
 * @param {string} className The element's class.
 * @param {string} text The element's text.
 * @returns {HTMLElement}
 */
function createElement(rootDocument: Document, tagName: string, className: string, text: string): HTMLElement {
  const element = rootDocument.createElement(tagName);

  element.className = className;
  element.textContent = text;

  return element;
}

/**
 * Returns the element the renderer wrote the value into: the line clamp wrapper, or the cell's content
 * root (the clip wrapper of a cell with an exact row height, or the cell itself).
 *
 * @param {HTMLTableCellElement} TD The cell element.
 * @returns {HTMLElement}
 */
function findValueHost(TD: HTMLTableCellElement): HTMLElement {
  const root = getCellContentRoot(TD);

  for (let child = root.firstElementChild; child; child = child.nextElementSibling) {
    if (hasClass(child as HTMLElement, LINE_CLAMP_WRAPPER_CLASS_NAME)) {
      return child as HTMLElement;
    }
  }

  return root;
}

/**
 * Decorates a cell element that holds a pending value: the class, the marker, the description part,
 * and, when `previousText` is a non-empty string, the old value crossed out and its hidden message.
 *
 * @param {HTMLTableCellElement} TD The cell element.
 * @param {object} decoration What to draw.
 */
export function decoratePendingCell(TD: HTMLTableCellElement, decoration: PendingCellDecoration): void {
  const rootDocument = TD.ownerDocument;
  const marker = createElement(rootDocument, 'span', MARKER_CLASS_NAME, '');

  marker.setAttribute('aria-hidden', 'true');
  addClass(TD, PENDING_CELL_CLASS_NAME);
  TD.setAttribute(DECORATION_ATTRIBUTE, '');
  TD.appendChild(marker);

  if (decoration.previousText) {
    const host = findValueHost(TD);
    const previous = createElement(rootDocument, 'del', PREVIOUS_CLASS_NAME, decoration.previousText);

    // The hidden message says it in words; read from the `<del>` too, the old value would be heard twice,
    // and some readers announce the `<del>` itself as "deletion".
    previous.setAttribute('aria-hidden', 'true');
    host.insertBefore(previous, host.firstChild);
    // The leading space keeps the message apart from the value (DEV-4011, see `asyncValues/decoration.ts`).
    TD.appendChild(createElement(
      rootDocument, 'span', PREVIOUS_MESSAGE_CLASS_NAME, ` ${decoration.previousMessage}`,
    ));
  }

  if (decoration.ariaTags) {
    addCellDescriptionPart(TD, CELL_DESCRIPTION_RANK.PENDING_CHANGE, decoration.description);
  }
}

/**
 * Takes the decoration's elements off a cell element, if it carries them. Walkontable resets the class
 * and the description reference before each paint; the elements a text-like renderer would drop on its
 * next paint, but a recycled element may now belong to another renderer.
 *
 * @param {HTMLTableCellElement} TD The cell element.
 */
export function undecoratePendingCell(TD: HTMLTableCellElement): void {
  if (!TD.hasAttribute(DECORATION_ATTRIBUTE)) {
    return;
  }

  removeAttribute(TD, [DECORATION_ATTRIBUTE]);
  TD.querySelectorAll(ELEMENTS_SELECTOR).forEach(element => element.remove());
}
```

Check: `grep -n "export const CELL_CLIP_CLASS\|export function getCellContentRoot" handsontable/src/helpers/dom/element.ts` (both exist at the time of planning).

- [ ] **Step 4: Run**

Run: same as Step 2. Expected: PASS (13 tests).

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/decoration.ts handsontable/src/plugins/pendingChanges/__tests__/decoration.unit.js
git commit -m "Add the PendingChanges cell decoration helper"
```

---

### Task 5: Decorate in the render path

**Files:** `pendingChanges.ts`, `__tests__/rendering.unit.js`.

- [ ] **Step 1: Write the failing test** – `__tests__/rendering.unit.js`:

```js
import Handsontable from 'handsontable/base';
import {
  registerPlugin, PendingChanges,
} from 'handsontable/plugins';
import {
  registerCellType, NumericCellType, CheckboxCellType, PasswordCellType,
} from 'handsontable/cellTypes';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);
registerCellType(NumericCellType);
registerCellType(CheckboxCellType);
registerCellType(PasswordCellType);

describe('PendingChanges decoration in the render path', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
  });

  function createGrid(settings = {}) {
    return new Handsontable(container, {
      data: [
        { name: 'Ann', price: 165, done: false, secret: 'old' },
        { name: 'Bob', price: 10, done: true, secret: 'old' },
      ],
      columns: [
        { data: 'name' },
        { data: 'price', type: 'numeric', numericFormat: { minimumFractionDigits: 2 } },
        { data: 'done', type: 'checkbox' },
        { data: 'secret', type: 'password' },
      ],
      colHeaders: true,
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
  }

  function descriptionOf(hot, row, column) {
    return (hot.getCell(row, column).getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map(id => hot.rootElement.ownerDocument.getElementById(id)?.textContent ?? '')
      .filter(text => text !== '' && !text.startsWith('name') && !text.startsWith('price'));
  }

  it('marks a changed cell and describes it', () => {
    const hot = createGrid();

    hot.setDataAtCell(0, 0, 'Anna');

    const td = hot.getCell(0, 0);

    expect(td.classList.contains('htPendingCell')).toBe(true);
    expect(td.querySelector('.htPendingMarker')).not.toBeNull();
    expect(descriptionOf(hot, 0, 0)).toContain('Unsaved change');
    expect(hot.getCell(1, 0).classList.contains('htPendingCell')).toBe(false);
  });

  it('keeps the classes the renderer set', () => {
    const hot = createGrid();

    hot.setDataAtCell(0, 1, 170);

    return new Promise((resolve) => {
      // The numeric validator answers a task later.
      setTimeout(() => {
        const td = hot.getCell(0, 1);

        expect(td.classList.contains('htNumeric')).toBe(true);
        expect(td.classList.contains('htRight')).toBe(true);
        expect(td.classList.contains('htPendingCell')).toBe(true);
        resolve();
      }, 0);
    });
  });

  it('drops the decoration when the value is typed back', () => {
    const hot = createGrid();

    hot.setDataAtCell(0, 0, 'Anna');
    hot.setDataAtCell(0, 0, 'Ann');

    expect(hot.getCell(0, 0).classList.contains('htPendingCell')).toBe(false);
    expect(hot.getCell(0, 0).querySelector('.htPendingMarker')).toBeNull();
  });

  it.each(['commit', 'discard'])('drops the decoration on %s(), under renderMode onChange too', (method) => {
    const hot = createGrid({ renderMode: 'onChange' });

    hot.setDataAtCell(0, 0, 'Anna');
    hot.getPlugin('pendingChanges')[method]();

    expect(hot.getCell(0, 0).classList.contains('htPendingCell')).toBe(false);
    expect(hot.getCell(0, 0).querySelector('.htPendingMarker')).toBeNull();
    expect(descriptionOf(hot, 0, 0)).not.toContain('Unsaved change');
  });

  it('shows the formatted old value crossed out with showPrevious', async() => {
    const hot = createGrid({ pendingChanges: { showPrevious: true } });

    hot.setDataAtCell(0, 1, 170);
    await new Promise(resolve => setTimeout(resolve, 0));

    const td = hot.getCell(0, 1);
    const del = td.querySelector('del.htPendingPrevious');

    expect(del.textContent).toBe('165.00');
    expect(td.querySelector('.htPendingPreviousMessage').textContent).toBe(' Changed from 165.00');
    expect(td.textContent).toBe('165.00170.00 Changed from 165.00');
  });

  it.each([
    [2, true],
    [3, 'new'],
  ])('shows no old value in column %i (its renderer builds its own DOM or hides the value)', (column, value) => {
    const hot = createGrid({ pendingChanges: { showPrevious: true } });

    hot.setDataAtCell(0, column, value);

    const td = hot.getCell(0, column);

    expect(td.classList.contains('htPendingCell')).toBe(true);
    expect(td.querySelector('del')).toBeNull();
    expect(td.querySelector('.htPendingPreviousMessage')).toBeNull();
    expect(td.textContent).not.toContain('old');
  });

  it('shows the old value only after showPrevious is turned on, also under renderMode onChange', () => {
    const hot = createGrid({ renderMode: 'onChange' });

    hot.setDataAtCell(0, 0, 'Anna');
    expect(hot.getCell(0, 0).querySelector('del')).toBeNull();

    hot.updateSettings({ pendingChanges: { showPrevious: true } });

    expect(hot.getCell(0, 0).querySelector('del').textContent).toBe('Ann');
  });

  it('writes no description part with ariaTags off', () => {
    const hot = createGrid({ ariaTags: false });

    hot.setDataAtCell(0, 0, 'Anna');

    expect(hot.getCell(0, 0).classList.contains('htPendingCell')).toBe(true);
    expect(hot.getCell(0, 0).hasAttribute('aria-describedby')).toBe(false);
  });

  it('decorates array data addressed by column index', () => {
    const hot = new Handsontable(container, {
      data: [['a', 'b']],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });

    hot.setDataAtCell(0, 1, 'x');

    expect(hot.getCell(0, 1).classList.contains('htPendingCell')).toBe(true);
    expect(hot.getCell(0, 0).classList.contains('htPendingCell')).toBe(false);
  });

  it('takes the decoration off when the plugin is disabled', () => {
    const hot = createGrid({ renderMode: 'onChange' });

    hot.setDataAtCell(0, 0, 'Anna');
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    hot.updateSettings({ pendingChanges: false });

    expect(hot.getCell(0, 0).classList.contains('htPendingCell')).toBe(false);
    expect(hot.getCell(0, 0).querySelector('.htPendingMarker')).toBeNull();
    console.warn.mockRestore();
  });
});
```

The `descriptionOf` filter drops the column-header reference; if the header element's text differs, filter by the `ht-description-` id prefix instead (`CELL_DESCRIPTION_ID_PREFIX` from `helpers/a11y.ts`). Check `numericFormat: { minimumFractionDigits: 2 }` renders `165.00` (assumption 8); if not, assert against `hot.getCell(1, 1).textContent` formatting of a known value instead of a literal.

- [ ] **Step 2: Run it to see it fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/rendering'`
Expected: FAIL, no `htPendingCell` class on the changed cell.

- [ ] **Step 3: Implement** in `pendingChanges.ts`.

Imports (add):

```ts
import { stringify } from '../../helpers/mixed';
import { formatCellValue, type RendererWithValueFormatter } from '../../renderers/renderCell';
import { decoratePendingCell, undecoratePendingCell, TEXT_LIKE_RENDERER_TYPES } from './decoration';
import { PENDING_CHANGES_CELL_CHANGED_FROM, PENDING_CHANGES_CELL_UNSAVED } from '../../i18n/constants';
import type { CellProperties } from '../../settings';
```

Field (next to `#autoStart`):

```ts
  /**
   * The `showPrevious` value the plugin applied last, so an update can tell that it changed.
   */
  #showPrevious = false;
```

`enablePlugin()` – after `this.addHook('afterLoadData', this.#onAfterLoadData);`:

```ts
    this.#showPrevious = this.getSetting('showPrevious') === true;
    this.addHook('afterRenderer', this.#onAfterRenderer);
    // The decoration and its description part are plugin state, which `renderMode: 'onChange'` cannot
    // see (`utils/cellDescription/AGENTS.md`).
    this.hot.markAllCellsChanged();
```

`updatePlugin()` – before `super.updatePlugin();`:

```ts
    const showPrevious = this.getSetting('showPrevious') === true;

    if (showPrevious !== this.#showPrevious) {
      this.#showPrevious = showPrevious;
      this.hot.markAllCellsChanged();
    }
```

`disablePlugin()` – after `this.#resetSession();`:

```ts
    // `afterRenderer` is gone, so the next paint takes the class and the description off; the renderer of a
    // decorated text cell drops the elements. Every cell must be painted for that.
    this.hot.markAllCellsChanged();
```

`commit()` – right before `this.#closeSession();`:

```ts
    this.#markCellsChanged(changeSet);
```

`discard()` – right before `this.#closeSession();`:

```ts
    this.#markCellsChanged(changeSet);
```

`#onAfterLoadData` – add `this.hot.markAllCellsChanged();` as its last line.

Private methods (after `#isEntryValid`):

```ts
  /**
   * Marks the cells of a change set for the next paint, so `renderMode: 'onChange'` takes their decoration
   * off (a commit leaves their values as they are on screen).
   *
   * @param {object} changeSet The change set.
   */
  #markCellsChanged(changeSet: PendingChangeSet) {
    changeSet.cells.forEach(({ physicalRow, prop }) => {
      const row = this.hot.toVisualRow(physicalRow);
      const column = this.hot.propToCol(prop as string | number);

      if (row !== null && Number.isInteger(column) && (column as number) >= 0) {
        this.hot.markCellChanged(row, column as number);
      }
    });
  }

  /**
   * Formats the committed value of a cell the way its renderer would, or returns `null` for a cell whose
   * renderer is not text-like (`TEXT_LIKE_RENDERER_TYPES`).
   *
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {object} cellProperties The cell meta object.
   * @returns {string|null}
   */
  #formatPrevious(row: number, column: number, cellProperties: CellProperties): string | null {
    const renderer = this.hot.getCellRenderer(cellProperties) as RendererWithValueFormatter & {
      RENDERER_TYPE?: string;
    };

    if (typeof renderer?.RENDERER_TYPE !== 'string' || !TEXT_LIKE_RENDERER_TYPES.has(renderer.RENDERER_TYPE)) {
      return null;
    }

    return stringify(formatCellValue(this.getCommittedDataAtCell(row, column), cellProperties, renderer));
  }
```

Listener (with the other listeners, as an arrow field):

```ts
  /**
   * Decorates a cell that holds a pending value, and takes the decoration off a recycled cell element.
   *
   * @param {HTMLTableCellElement} TD The rendered cell element.
   * @param {number} row Visual row index.
   * @param {number} column Visual column index.
   * @param {string|number} prop The column property.
   * @param {*} value The cell value.
   * @param {object} cellProperties The cell meta object.
   */
  #onAfterRenderer = (
    TD: HTMLTableCellElement, row: number, column: number, prop: string | number, value: unknown,
    cellProperties: CellProperties,
  ) => {
    undecoratePendingCell(TD);

    if (this.#store.size === 0 || !this.isCellChanged(row, column)) {
      return;
    }

    const previousText = this.#showPrevious ? this.#formatPrevious(row, column, cellProperties) : null;
    const previousMessage = previousText
      ? this.hot.getTranslatedPhrase(PENDING_CHANGES_CELL_CHANGED_FROM, { value: previousText })
      : '';

    decoratePendingCell(TD, {
      description: this.hot.getTranslatedPhrase(PENDING_CHANGES_CELL_UNSAVED) ?? '',
      previousText,
      previousMessage: previousMessage ?? '',
      ariaTags: !!cellProperties.ariaTags,
    });
  };
```

Verify `getTranslatedPhrase`'s second parameter is optional in its TS signature (`grep -n "getTranslatedPhrase" handsontable/src/core/types.ts handsontable/src/core.ts | head`); if `extraArguments: unknown` is required, pass `undefined`. Keep `#onAfterRenderer` under the cognitive complexity limit (15); it is about 5.

- [ ] **Step 4: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/rendering'
npm run test:unit --prefix handsontable -- --testPathPattern='plugins/pendingChanges'
```
Expected: PASS, the stage 1 suites included.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "Decorate pending cells in the render path and show the previous value"
```

---

### Task 6: Announce commit and discard

**Files:** `pendingChanges.ts`, `__tests__/announcements.unit.js`.

- [ ] **Step 1: Write the failing test** – `__tests__/announcements.unit.js`:

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { announce } from '../../../utils/a11yAnnouncer';

// The announcer writes into its live region 100 ms after the call; the call is what the plugin owns.
jest.mock('../../../utils/a11yAnnouncer', () => {
  const actual = jest.requireActual('../../../utils/a11yAnnouncer');

  return { ...actual, announce: jest.fn(actual.announce) };
});

registerPlugin(PendingChanges);

describe('PendingChanges announcements', () => {
  let container;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    announce.mockClear();
  });

  afterEach(() => {
    container.remove();
  });

  function createGrid(settings = {}) {
    return new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd']],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
  }

  it('announces one saved change politely', () => {
    const hot = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('1 change saved', 'polite');
  });

  it('announces the number of saved changes', () => {
    const hot = createGrid();

    hot.setDataAtCell([[0, 0, 'x'], [1, 1, 'y']]);
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).toHaveBeenCalledWith('2 changes saved', 'polite');
  });

  it('announces a discard', () => {
    const hot = createGrid();

    hot.setDataAtCell(0, 0, 'x');
    announce.mockClear();
    hot.getPlugin('pendingChanges').discard();

    expect(announce).toHaveBeenCalledWith('Changes discarded', 'polite');
  });

  it('announces nothing when nothing is pending or a hook blocks the call', () => {
    const hot = createGrid({ beforeCommitChanges: () => false, beforeDiscardChanges: () => false });
    const plugin = hot.getPlugin('pendingChanges');

    plugin.commit();
    hot.setDataAtCell(0, 0, 'x');
    announce.mockClear();
    plugin.commit();
    plugin.discard();

    expect(announce).not.toHaveBeenCalled();
  });

  it('announces nothing with ariaTags off', () => {
    const hot = createGrid({ ariaTags: false });

    hot.setDataAtCell(0, 0, 'x');
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).not.toHaveBeenCalled();
  });

  it('announces in the grid language', () => {
    // Import the dictionary from its source path; the umd base has no languages pack.
    const plPL = jest.requireActual('../../../i18n/languages/pl-PL').default;

    Handsontable.languages.registerLanguageDictionary(plPL);

    const hot = createGrid({ language: 'pl-PL' });

    hot.setDataAtCell([[0, 0, 'x'], [1, 1, 'y']]);
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).toHaveBeenCalledWith('Zapisane zmiany: 2', 'polite');
  });
});
```

Check `Handsontable.languages.registerLanguageDictionary` exists on the `handsontable/base` export (`grep -n "languages" handsontable/src/base.ts | head`); otherwise import `registerLanguageDictionary` from `'../../../i18n/registry'`.

- [ ] **Step 2: Run it to see it fail**

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='pendingChanges/__tests__/announcements'`
Expected: FAIL, `announce` was not called.

- [ ] **Step 3: Implement**

Imports:

```ts
import { announce } from '../../utils/a11yAnnouncer';
import {
  PENDING_CHANGES_ANNOUNCE_DISCARDED,
  PENDING_CHANGES_ANNOUNCE_SAVED_MANY,
  PENDING_CHANGES_ANNOUNCE_SAVED_ONE,
  PENDING_CHANGES_CELL_CHANGED_FROM,
  PENDING_CHANGES_CELL_UNSAVED,
} from '../../i18n/constants';
```

`commit()` – after `this.hot.render();` (before the `afterChange` call, so a listener that announces its own result, an app's toast for example, comes later and wins the region):

```ts
    const count = changeSet.cells.length;

    this.#announce(count === 1
      ? this.hot.getTranslatedPhrase(PENDING_CHANGES_ANNOUNCE_SAVED_ONE)
      : this.hot.getTranslatedPhrase(PENDING_CHANGES_ANNOUNCE_SAVED_MANY, { count }));
```

`discard()` – after `this.hot.render();`:

```ts
    this.#announce(this.hot.getTranslatedPhrase(PENDING_CHANGES_ANNOUNCE_DISCARDED));
```

Private:

```ts
  /**
   * Announces the result of a commit or a discard as a status, while the grid writes ARIA attributes.
   *
   * @param {string|null} message The translated message.
   */
  #announce(message: string | null) {
    if (this.hot.getSettings().ariaTags && message) {
      announce(message, 'polite');
    }
  }
```

The count is `changeSet.cells.length` in this stage; stage 5 adds rows and columns to it.

- [ ] **Step 4: Run**

Run: same as Step 2, then `--testPathPattern='plugins/pendingChanges'`. Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges
git commit -m "Announce PendingChanges commit and discard"
```

---

### Task 7: The stylesheet

**Files:** create `handsontable/src/styles/components/plugins/_pending-changes.scss`; modify `handsontable/src/styles/components/_index.scss`.

No unit test can see CSS; the E2E spec of Task 9 is the failing test for this task (it reads computed styles). Write Task 9's spec first if you run the tasks in one session; otherwise this task ends with a build and a stylelint run.

- [ ] **Step 1: Write the SCSS**

```scss
// Handsontable PendingChanges

@mixin output {
  .handsontable {
    // Above the row-striping rule (`tr.ht__row_even > td`), without `!important`. `.htInvalid` sets its
    // background with `!important`, so an invalid pending cell still reads as invalid.
    tbody tr > td.htPendingCell {
      position: relative;
      // The fallbacks are the values the tokens alias, so a theme built from an older token set still
      // paints the state (the AsyncValues precedent).
      background-color: var(--ht-pending-cell-background-color, #fbe95233);
      color: var(--ht-pending-cell-foreground-color, var(--ht-foreground-color));
    }

    // A border, not a background or a shadow, so it stays drawn in forced-colors mode.
    .htPendingMarker {
      position: absolute;
      inset-block: 0;
      inset-inline-start: 0;
      width: 0;
      border-inline-start: 3px solid var(--ht-pending-cell-marker-color, var(--ht-accent-color));
      pointer-events: none;
    }

    .htPendingPrevious {
      margin-inline-end: 0.5ch;
      color: inherit;
      text-decoration: line-through;
    }

    .htPendingPreviousMessage {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      // `pre`, not `nowrap`: the text starts with a space that keeps it apart from the value for a screen
      // reader, and `nowrap` collapses a space at the start of a box.
      white-space: pre;
      user-select: none;
    }
  }
}
```

The `#fbe95233` literal fallback mirrors the proposed `pendingCellBackgroundColor` value (open question 1). If the designer picks an alias instead of a raw color, the fallback becomes `var(--ht-<that variable>)`.

- [ ] **Step 2: Register it** in `_index.scss`, next to the AsyncValues lines (alphabetical order of the `@use` list; check the file's order):

```scss
@use "./plugins/pending-changes";
```

and in the output mixin, after `@include async-values.output();` (or at its alphabetical place):

```scss
  @include pending-changes.output();
```

- [ ] **Step 3: Lint and build**

```bash
npm run stylelint --prefix handsontable
npm run build:styles --prefix handsontable
grep -c "htPendingCell" handsontable/styles/handsontable.css
```
Expected: no lint errors (no `:has()`, logical properties only); the count is at least 1.

- [ ] **Step 4: Commit**

```bash
git add handsontable/src/styles/components/plugins/_pending-changes.scss handsontable/src/styles/components/_index.scss
git commit -m "Add the PendingChanges cell styles"
```

---

### Task 8: Theme tokens (Figma first, then the four layers)

Load the `handsontable-css-dev` skill. This task has a **human gate** (Step 3): an agent cannot run the Design Tokens plugin. Tasks 9–11 can run before it, because the SCSS falls back to the aliased variables; their token-variable assertions (Task 9, test 5) pass either way, since they set the variables themselves.

Tokens (names; the values are open questions 1–4, proposed defaults below):

| JS token | CSS variable | Figma variable | Proposed value (every theme) |
|---|---|---|---|
| `pendingCellBackgroundColor` | `--ht-pending-cell-background-color` | `component/pending-changes/pending-cell-background-color` | raw `#fbe95233` (the warning accent at 20%, like `cellErrorBackgroundColor`'s `#fa4d3233`) |
| `pendingCellForegroundColor` | `--ht-pending-cell-foreground-color` | `component/pending-changes/pending-cell-foreground-color` | alias `common/colors/foreground-color` (`tokens.foregroundColor`) |
| `pendingCellMarkerColor` | `--ht-pending-cell-marker-color` | `component/pending-changes/pending-cell-marker-color` | alias `common/colors/accent-color` (`tokens.accentColor`) |
| `pendingRemovedForegroundColor` (stage 5) | `--ht-pending-removed-foreground-color` | `component/pending-changes/pending-removed-foreground-color` | alias `common/colors/foreground-secondary-color` (`tokens.foregroundSecondaryColor`) |

- [ ] **Step 1: Figma.** Add the four variables to file `LGHQ25fTQMJouoO4qSdZJV`, collection `themes`, one value per mode (main, classic, horizon), aliased as above (load the `figma-use` and `figma-generate-library` skills and use `use_figma`, or hand the table to the designer). Explicit `scopes` (`FRAME_FILL`/`SHAPE_FILL` for the backgrounds, `TEXT_FILL` for the foregrounds, `STROKE_COLOR` for the marker), `codeSyntax.WEB` = `var(--ht-<kebab-key>)`, a one-line description each. The last name segment must be unique in the collection (check: no other `pending-cell-*` variable exists).

- [ ] **Step 2: `tokensKeys.mjs`** – after the `// Async Values Variables` group:

```js
  // Pending Changes Variables
  'pending-cell-background-color',
  'pending-cell-foreground-color',
  'pending-cell-marker-color',
  'pending-removed-foreground-color',
```

- [ ] **Step 3: HUMAN GATE – export.** Ask the user to export `tokens.json` with the Design Tokens plugin (Variables only) to `handsontable/scripts/themes/figma/tokens.json`, and wait. Do not continue with a stale export: the generator aborts when a key in `tokensKeys.mjs` is missing from it.

- [ ] **Step 4: Write the failing token test** – `handsontable/src/themes/__tests__/pendingChangesTokens.unit.js` (copy of `asyncValuesTokens.unit.js`; update `ALIASES` to whatever Figma holds after the designer's decision):

```js
import fs from 'fs';
import path from 'path';
import mainTokens from 'handsontable/themes/static/variables/tokens/main';
import classicTokens from 'handsontable/themes/static/variables/tokens/classic';
import horizonTokens from 'handsontable/themes/static/variables/tokens/horizon';

// The PendingChanges plugin paints a changed cell with these tokens. The aliased ones point at existing
// tokens in every theme (the Figma variables `component/pending-changes/*` do the same), so a theme
// customized before they existed still paints the state in its own colors.
const ALIASES = {
  pendingCellForegroundColor: ['tokens.foregroundColor', '--ht-foreground-color'],
  pendingCellMarkerColor: ['tokens.accentColor', '--ht-accent-color'],
  pendingRemovedForegroundColor: ['tokens.foregroundSecondaryColor', '--ht-foreground-secondary-color'],
};
const RAW = {
  pendingCellBackgroundColor: '#fbe95233',
};
const TOKENS = {
  main: mainTokens,
  classic: classicTokens,
  horizon: horizonTokens,
};

/**
 * Converts a camelCase token key to its CSS variable name.
 *
 * @param {string} key The token key.
 * @returns {string} The CSS variable name.
 */
function toCssVariable(key) {
  return `--ht-${key.replace(/([A-Z])/g, '-$1').toLowerCase()}`;
}

describe('pendingChanges theme tokens', () => {
  it.each(Object.keys(TOKENS))('should hold the pending tokens (%s tokens)', (theme) => {
    Object.entries(ALIASES).forEach(([key, [alias]]) => {
      expect(TOKENS[theme][key]).toBe(alias);
    });
    Object.entries(RAW).forEach(([key, value]) => {
      expect(TOKENS[theme][key]).toBe(value);
    });
  });

  it.each(Object.keys(TOKENS).flatMap(theme => [
    [`ht-theme-${theme}.css`],
    [`ht-theme-${theme}-no-icons.css`],
  ]))('should declare the pending variables in %s', (fileName) => {
    const cssContent = fs.readFileSync(path.join(__dirname, '../static/css/theme', fileName), 'utf8');

    Object.entries(ALIASES).forEach(([key, [, cssAlias]]) => {
      expect(cssContent).toContain(`${toCssVariable(key)}: var(${cssAlias});`);
    });
    Object.entries(RAW).forEach(([key, value]) => {
      expect(cssContent).toContain(`${toCssVariable(key)}: ${value};`);
    });
  });
});
```

Run: `npm run test:unit --prefix handsontable -- --testPathPattern='themes/__tests__/pendingChangesTokens'`
Expected: FAIL, `expect(undefined).toBe('tokens.foregroundColor')`.

- [ ] **Step 5: Generate**

```bash
cd handsontable && npm run generate:themes && cd ..
git diff --stat handsontable/src/themes/static handsontable/scripts/themes/figma/static-manifest.json
```
Expected: the four keys in all 6 CSS files (`src/themes/static/css/theme/ht-theme-{main,classic,horizon}{,-no-icons}.css`) and all 3 token modules (`src/themes/static/variables/tokens/{main,classic,horizon}.ts`), plus `static-manifest.json`, and nothing else. An unrelated line means Figma drifted or the export is stale: stop and ask.

The token modules are what `ThemeBuilder` reads, so the theme engine (`dist/themes/*.js`, built by `build:themes-umd`) and its `colorScheme` light/dark switch get the tokens from them; a light/dark pair comes out as an array, an alias as `'tokens.<name>'`. The class themes (`styles/ht-theme-*.css`) come from the 6 static CSS files through `build:themes-css`; a pair comes out as `light-dark(…)`.

- [ ] **Step 6: Layer 3** – `handsontable/src/themes/engine/utils/validation.ts`, in `VALID_TOKEN_KEYS` after `'asyncErrorMarkerColor',`:

```ts
  'pendingCellBackgroundColor',
  'pendingCellForegroundColor',
  'pendingCellMarkerColor',
  'pendingRemovedForegroundColor',
```

- [ ] **Step 7: Layer 4** – `handsontable/src/themes/types.ts`, in `TokenKey` after `| 'asyncErrorMarkerColor'`:

```ts
  | 'pendingCellBackgroundColor'
  | 'pendingCellForegroundColor'
  | 'pendingCellMarkerColor'
  | 'pendingRemovedForegroundColor'
```

- [ ] **Step 8: Layer 5 (docs)** – `docs/content/guides/styling/theme-customization/theme-customization.md`, after the `--ht-async-error-marker-color` row:

```markdown
| <div class="variables-table__item"><span>CSS:</span> `--ht-pending-cell-background-color` </div><div class="variables-table__item"><span>JS:</span> `pendingCellBackgroundColor` </div> | Background color of a cell that holds a pending change (PendingChanges plugin) |
| <div class="variables-table__item"><span>CSS:</span> `--ht-pending-cell-foreground-color` </div><div class="variables-table__item"><span>JS:</span> `pendingCellForegroundColor` </div> | Text color of a cell that holds a pending change |
| <div class="variables-table__item"><span>CSS:</span> `--ht-pending-cell-marker-color` </div><div class="variables-table__item"><span>JS:</span> `pendingCellMarkerColor` </div> | Color of the bar at the inline start of a cell that holds a pending change |
| <div class="variables-table__item"><span>CSS:</span> `--ht-pending-removed-foreground-color` </div><div class="variables-table__item"><span>JS:</span> `pendingRemovedForegroundColor` </div> | Text color of a row or column marked for removal |
```

- [ ] **Step 9: Run**

```bash
npm run test:unit --prefix handsontable -- --testPathPattern='themes'
npm run test:types --prefix handsontable
```
Expected: PASS, including `staticThemesGenerated.unit.js`, `engine/__tests__/builder.unit.js` ("should not warn for unknown token keys …") and the new token test.

- [ ] **Step 10: Commit**

```bash
git add handsontable/scripts/themes/figma/tokensKeys.mjs handsontable/scripts/themes/figma/tokens.json \
  handsontable/scripts/themes/figma/static-manifest.json handsontable/src/themes \
  docs/content/guides/styling/theme-customization/theme-customization.md
git commit -m "Add the PendingChanges theme tokens"
```

---

### Task 9: Playwright E2E – visible state and accessibility

Load the `handsontable-playwright-e2e` skill and read `tests/AGENTS.md` "Fixture contract" and "Declaring the legs".

**Files:** create `tests/fixtures/demo/pending-changes-decoration.html`, `tests/fixtures/pages/PendingChangesDecorationPage.ts`, `tests/e2e/pending-changes-decoration.spec.ts`.

- [ ] **Step 1: The fixture** – `tests/fixtures/demo/pending-changes-decoration.html`. The `<head>` block is the fail-loud param block copied from `async-values.html`, extended with three more allowlisted params:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>pendingChanges decoration e2e fixture</title>
  <link rel="stylesheet" href="/handsontable/styles/handsontable.min.css">
  <script>
    // Every param maps through a fixed allowlist to a literal, so a crafted param is never reflected into
    // the document. An absent param keeps the default; an unknown one throws (a red leg, not a mislabeled
    // green one).
    const htParams = new URLSearchParams(location.search);
    const pick = (name, map, fallback) => {
      const value = map[htParams.get(name) ?? fallback];

      if (value === undefined) {
        throw new Error('Unknown ?' + name + '= value: ' + JSON.stringify(htParams.get(name)));
      }

      return value;
    };

    window.htTheme = pick('theme', { main: 'main', horizon: 'horizon', classic: 'classic' }, 'main');
    window.htBundle = pick('bundle', { umd: 'handsontable.js', 'full-min': 'handsontable.full.min.js' }, 'umd');
    window.htScheme = pick('scheme', { light: 'light', dark: 'dark' }, 'light');
    window.htEngine = pick('engine', { 0: false, 1: true }, '0');
    window.htShowPrevious = pick('showPrevious', { 0: false, 1: true }, '0');
    window.htEdits = pick('edits', { 0: false, 1: true }, '0');
    window.htRenderMode = pick('renderMode', { always: 'always', onChange: 'onChange' }, 'always');

    if (!window.htEngine) {
      document.write('<link rel="stylesheet" href="/handsontable/styles/ht-theme-' + window.htTheme + '.min.css">');
    }
  </script>
  <style> body { font-family: sans-serif; margin: 1rem; } </style>
  <script src="/tests/fixtures/demo/test-license-key.js"></script>
</head>
<body>
  <!--
    A grid with the PendingChanges plugin. `?showPrevious=1` turns the old value on, `?edits=1` leaves two
    pending cells after the load (the a11y scan page needs a resting state), `?scheme=dark` switches the
    theme to dark (the `-dark` class, or `colorScheme: 'dark'` with `?engine=1`, which builds the theme
    through the theme engine from `dist/themes/<theme>.js`).
  -->
  <div id="grid" data-testid="grid"></div>

  <script>
    document.write('<scr' + 'ipt src="/handsontable/dist/' + window.htBundle + '"></scr' + 'ipt>');

    if (window.htEngine) {
      document.write('<scr' + 'ipt src="/handsontable/dist/themes/' + window.htTheme + '.js"></scr' + 'ipt>');
    }
  </script>
  <script>
    try {
      const container = document.querySelector('[data-testid="grid"]');
      const engineOptions = window.htEngine
        ? { theme: Handsontable.themes.getTheme(window.htTheme), colorScheme: window.htScheme }
        : {};

      if (!window.htEngine) {
        container.className = `ht-theme-${window.htTheme}${window.htScheme === 'dark' ? '-dark' : ''}`;
      }

      window.hot = new Handsontable(container, {
        ...engineOptions,
        data: [
          { sku: 'A-100', name: 'Chair', price: 165, active: true, category: 'Office' },
          { sku: 'B-200', name: 'Desk', price: 420, active: false, category: 'Office' },
          { sku: 'C-300', name: 'Lamp', price: 35, active: true, category: 'Home' },
        ],
        columns: [
          { data: 'sku' },
          { data: 'name' },
          {
            data: 'price',
            type: 'numeric',
            numericFormat: { style: 'currency', currency: 'USD', minimumFractionDigits: 2 },
          },
          { data: 'active', type: 'checkbox' },
          { data: 'category', type: 'dropdown', source: ['Office', 'Home', 'Garden'] },
        ],
        colHeaders: ['SKU', 'Name', 'Price', 'Active', 'Category'],
        rowHeaders: true,
        colWidths: [100, 140, 120, 80, 120],
        width: 700,
        height: 220,
        renderMode: window.htRenderMode,
        pendingChanges: { showPrevious: window.htShowPrevious },
        afterRenderer(td, row, col) {
          td.setAttribute('data-testid', `cell-${row}-${col}`);
        },
        licenseKey: window.htTestLicenseKey,
      });

      if (window.htEdits) {
        window.hot.setDataAtRowProp([[0, 'name', 'Armchair'], [1, 'active', true]]);
      }
    } catch (error) {
      window.htBuildError = String(error);
      document.body.setAttribute('data-init-error', String(error));
      throw error;
    }
  </script>
</body>
</html>
```

Verify the `?theme=` + `-dark` class combination exists in every theme bundle (`grep -c "ht-theme-classic-dark" handsontable/src/themes/static/css/theme/ht-theme-classic.css`) and the engine path per assumption 7. Check the a11y harness appends `?theme=…&bundle=…` and then `query`, so the param names above must not clash with its own.

- [ ] **Step 2: The page object** – `tests/fixtures/pages/PendingChangesDecorationPage.ts`:

```ts
import { type Page, type Locator, expect } from '@playwright/test';
import { awaitBundle, type Bundle } from '../bundle';

/**
 * The fixture's options, each one an allowlisted query param.
 */
export interface PendingChangesDecorationOptions {
  scheme?: 'light' | 'dark';
  engine?: boolean;
  showPrevious?: boolean;
  renderMode?: 'always' | 'onChange';
}

/**
 * Page Object for the `pendingChanges` decoration fixture: editing from the keyboard, committing and
 * discarding through the API, and reading the painted pending state and its announcements.
 */
export class PendingChangesDecorationPage {
  readonly page: Page;
  readonly theme: string;
  readonly bundle: Bundle;
  readonly grid: Locator;
  readonly politeRegion: Locator;

  constructor(page: Page, theme = 'main', bundle: Bundle = 'umd') {
    this.page = page;
    this.theme = theme;
    this.bundle = bundle;
    this.grid = page.getByTestId('grid');
    this.politeRegion = page.locator('.ht-portal [role="status"][aria-live="polite"]');
  }

  /**
   * Navigates to the fixture and waits for the grid.
   */
  async goto(options: PendingChangesDecorationOptions = {}): Promise<void> {
    const params = new URLSearchParams({
      theme: this.theme,
      bundle: this.bundle,
      scheme: options.scheme ?? 'light',
      engine: options.engine ? '1' : '0',
      showPrevious: options.showPrevious ? '1' : '0',
      renderMode: options.renderMode ?? 'always',
    });

    await this.page.goto(`/tests/fixtures/demo/pending-changes-decoration.html?${params}`);
    await awaitBundle(this.page);
    await expect(this.cell(0, 1)).toHaveText('Chair');
  }

  /**
   * A data cell, by visual row and column.
   */
  cell(row: number, column: number): Locator {
    return this.page.getByTestId(`cell-${row}-${column}`);
  }

  /**
   * Selects a cell through the API, the known start of a keyboard flow, and waits for the grid to listen.
   */
  async selectCell(row: number, column: number): Promise<void> {
    await this.page.evaluate(([r, c]) => (window as any).hot.selectCell(r, c), [row, column]);
    await expect(this.cell(row, column)).toBeFocused();
  }

  /**
   * Types a value into the selected cell from the keyboard and commits the editor with Enter.
   */
  async typeIntoSelectedCell(text: string): Promise<void> {
    await this.page.keyboard.type(text);
    await this.page.keyboard.press('Enter');
  }

  /**
   * Calls `commit()` or `discard()` and returns its result.
   */
  async call(method: 'commit' | 'discard'): Promise<boolean> {
    return this.page.evaluate(name => (window as any).hot.getPlugin('pendingChanges')[name](), method);
  }

  /**
   * Sets theme variables on the container and on every element that carries a theme class.
   */
  async setThemeVariables(variables: Record<string, string>): Promise<void> {
    await this.grid.evaluate((container, values) => {
      [container, ...container.querySelectorAll('[class*="ht-theme-"]')].forEach((element) => {
        Object.entries(values).forEach(([name, value]) => (element as HTMLElement).style.setProperty(name, value));
      });
    }, variables);
  }

  /**
   * A cell's painted colors, and the pending tokens resolved on a probe inside the grid, for a
   * theme-independent comparison.
   */
  async colors(row: number, column: number): Promise<{
    background: string; color: string; marker: string; markerWidth: string;
    tokenBackground: string; tokenColor: string; tokenMarker: string;
  }> {
    return this.cell(row, column).evaluate((td) => {
      const probe = td.ownerDocument.createElement('div');

      probe.style.backgroundColor = 'var(--ht-pending-cell-background-color, #fbe95233)';
      probe.style.color = 'var(--ht-pending-cell-foreground-color, var(--ht-foreground-color))';
      probe.style.borderLeft = '3px solid var(--ht-pending-cell-marker-color, var(--ht-accent-color))';
      td.closest('.handsontable')!.appendChild(probe);

      const probeStyle = getComputedStyle(probe);
      const markerStyle = getComputedStyle(td.querySelector('.htPendingMarker')!);
      const result = {
        background: getComputedStyle(td).backgroundColor,
        color: getComputedStyle(td).color,
        marker: markerStyle.borderInlineStartColor,
        markerWidth: markerStyle.borderInlineStartWidth,
        tokenBackground: probeStyle.backgroundColor,
        tokenColor: probeStyle.color,
        tokenMarker: probeStyle.borderLeftColor,
      };

      probe.remove();

      return result;
    });
  }
}
```

Copy the `awaitBundle`/`Bundle` import path from a neighbor page object (`grep -n "from '../bundle'" tests/fixtures/pages/AsyncValuesPage.ts`).

- [ ] **Step 3: The spec** – `tests/e2e/pending-changes-decoration.spec.ts`:

```ts
import { test, expect, THEMES_TAG } from '../fixtures/test';
import { PendingChangesDecorationPage } from '../fixtures/pages/PendingChangesDecorationPage';

/**
 * The PendingChanges plugin draws a changed cell (background, text color, an inline-start bar that stays in
 * forced colors), describes it as an unsaved change, shows the old value crossed out with `showPrevious`,
 * and announces commit and discard. The colors are read through the theme variables, so the checks hold
 * on every theme, light and dark, with the class themes and the theme engine.
 */
test.describe('pending changes decoration', { tag: THEMES_TAG }, () => {
  test('a cell edited from the keyboard is drawn and described as an unsaved change', async({ page, theme, bundle }) => {
    const pendingPage = new PendingChangesDecorationPage(page, theme, bundle);

    await pendingPage.goto();
    await pendingPage.selectCell(0, 1);
    await pendingPage.typeIntoSelectedCell('Armchair');

    const cell = pendingPage.cell(0, 1);

    await expect(cell).toHaveClass(/\bhtPendingCell\b/);
    await expect(cell).toHaveText('Armchair');
    await expect(cell).toHaveAccessibleName('Armchair');
    await expect(cell).toHaveAccessibleDescription(/Unsaved change/);
    await expect(cell.locator('.htPendingMarker')).toHaveAttribute('aria-hidden', 'true');
    await expect(pendingPage.cell(1, 1)).not.toHaveClass(/\bhtPendingCell\b/);
  });

  test('commit takes the decoration off and announces the saved changes', async({ page, theme, bundle }) => {
    const pendingPage = new PendingChangesDecorationPage(page, theme, bundle);

    await pendingPage.goto({ renderMode: 'onChange' });
    await pendingPage.selectCell(0, 1);
    await pendingPage.typeIntoSelectedCell('Armchair');
    await pendingPage.selectCell(2, 1);
    await pendingPage.typeIntoSelectedCell('Floor lamp');
    await expect(pendingPage.cell(2, 1)).toHaveClass(/\bhtPendingCell\b/);

    expect(await pendingPage.call('commit')).toBe(true);

    await expect(pendingPage.cell(0, 1)).not.toHaveClass(/\bhtPendingCell\b/);
    await expect(pendingPage.cell(0, 1).locator('.htPendingMarker')).toHaveCount(0);
    await expect(pendingPage.cell(0, 1)).not.toHaveAccessibleDescription(/Unsaved change/);
    await expect(pendingPage.politeRegion).toHaveText('2 changes saved');
  });

  test('discard restores the value and announces it', async({ page, theme, bundle }) => {
    const pendingPage = new PendingChangesDecorationPage(page, theme, bundle);

    await pendingPage.goto();
    await pendingPage.selectCell(0, 1);
    await pendingPage.typeIntoSelectedCell('Armchair');

    expect(await pendingPage.call('discard')).toBe(true);

    await expect(pendingPage.cell(0, 1)).toHaveText('Chair');
    await expect(pendingPage.cell(0, 1)).not.toHaveClass(/\bhtPendingCell\b/);
    await expect(pendingPage.politeRegion).toHaveText('Changes discarded');
  });

  test('showPrevious crosses out the formatted old value and says it in words', async({ page, theme, bundle }) => {
    const pendingPage = new PendingChangesDecorationPage(page, theme, bundle);

    await pendingPage.goto({ showPrevious: true });

    const heightBefore = (await pendingPage.cell(0, 2).boundingBox())!.height;

    await pendingPage.selectCell(0, 2);
    await pendingPage.typeIntoSelectedCell('170');

    const cell = pendingPage.cell(0, 2);
    const previous = cell.locator('del.htPendingPrevious');

    await expect(cell).toHaveClass(/\bhtPendingCell\b/);
    await expect(previous).toHaveText('$165.00');
    await expect(previous).toHaveCSS('text-decoration-line', 'line-through');
    await expect(previous).toHaveAttribute('aria-hidden', 'true');
    // The old value reaches a screen reader once, as words, after the new value.
    await expect(cell).toHaveAccessibleName('$170.00 Changed from $165.00');
    await expect(cell).toHaveAccessibleDescription(/Unsaved change/);
    // The old value comes before the new one on the reading line.
    const previousBox = (await previous.boundingBox())!;
    const cellBox = (await cell.boundingBox())!;

    expect(previousBox.x).toBeGreaterThanOrEqual(cellBox.x);
    expect(cellBox.height).toBe(heightBefore);
  });

  test('showPrevious leaves the old value out of a checkbox and a dropdown cell', async({ page, theme, bundle }) => {
    const pendingPage = new PendingChangesDecorationPage(page, theme, bundle);

    await pendingPage.goto({ showPrevious: true });
    await pendingPage.selectCell(1, 3);
    await page.keyboard.press('Space');
    await pendingPage.selectCell(0, 4);
    await pendingPage.typeIntoSelectedCell('Home');

    for (const cell of [pendingPage.cell(1, 3), pendingPage.cell(0, 4)]) {
      await expect(cell).toHaveClass(/\bhtPendingCell\b/);
      await expect(cell.locator('del')).toHaveCount(0);
      await expect(cell.locator('.htPendingPreviousMessage')).toHaveCount(0);
      await expect(cell).toHaveAccessibleDescription(/Unsaved change/);
    }
  });

  test('the cell paints its own theme variables', async({ page, theme, bundle }) => {
    const pendingPage = new PendingChangesDecorationPage(page, theme, bundle);

    await pendingPage.goto();
    // Values no theme uses, so a rule that read another variable cannot match them by accident.
    await pendingPage.setThemeVariables({
      '--ht-pending-cell-background-color': 'rgb(1, 2, 3)',
      '--ht-pending-cell-foreground-color': 'rgb(250, 251, 252)',
      '--ht-pending-cell-marker-color': 'rgb(7, 8, 9)',
    });
    await pendingPage.selectCell(0, 1);
    await pendingPage.typeIntoSelectedCell('Armchair');
    await expect(pendingPage.cell(0, 1)).toHaveClass(/\bhtPendingCell\b/);

    const colors = await pendingPage.colors(0, 1);

    expect(colors.background).toBe('rgb(1, 2, 3)');
    expect(colors.color).toBe('rgb(250, 251, 252)');
    expect(colors.marker).toBe('rgb(7, 8, 9)');
    expect(colors.markerWidth).toBe('3px');
  });

  for (const engine of [false, true]) {
    for (const scheme of ['light', 'dark'] as const) {
      test(`the pending colors resolve from the theme (${engine ? 'theme engine' : 'theme class'}, ${scheme})`, async({ page, theme, bundle }) => {
        const pendingPage = new PendingChangesDecorationPage(page, theme, bundle);

        await pendingPage.goto({ engine, scheme });
        await pendingPage.selectCell(0, 1);
        await pendingPage.typeIntoSelectedCell('Armchair');
        await expect(pendingPage.cell(0, 1)).toHaveClass(/\bhtPendingCell\b/);

        const colors = await pendingPage.colors(0, 1);

        expect(colors.background).toBe(colors.tokenBackground);
        expect(colors.color).toBe(colors.tokenColor);
        expect(colors.marker).toBe(colors.tokenMarker);
        // Dark and light give different text colors: the token follows the scheme.
        expect(colors.color).not.toBe('rgba(0, 0, 0, 0)');
      });
    }
  }

  test('the marker and the strike-through stay in forced-colors mode', async({ page, theme, bundle }) => {
    const pendingPage = new PendingChangesDecorationPage(page, theme, bundle);

    await page.emulateMedia({ forcedColors: 'active' });
    await pendingPage.goto({ showPrevious: true });
    await pendingPage.selectCell(0, 1);
    await pendingPage.typeIntoSelectedCell('Armchair');

    const marker = pendingPage.cell(0, 1).locator('.htPendingMarker');

    await expect(marker).toHaveCSS('border-inline-start-width', '3px');
    await expect(marker).toHaveCSS('border-inline-start-style', 'solid');
    await expect(pendingPage.cell(0, 1).locator('del')).toHaveCSS('text-decoration-line', 'line-through');
  });
});
```

Notes for the implementer: `toHaveAccessibleName` on a `gridcell` reads its content, so the hidden message is part of it; if Chromium joins it differently (spaces), assert with a regex `/^\$170\.00\s+Changed from \$165\.00$/`. The checkbox column toggles with Space (`checkboxRenderer` grid shortcut). The dropdown cell commits a typed value on Enter (strict off). A cell with a dropdown arrow must not be clicked (`tests/AGENTS.md`), which is why every step selects through the API and types. The engine/scheme loop runs on each THEMES_TAG leg, so the three themes × light/dark × both theme paths are covered (12 runs per leg set).

- [ ] **Step 4: Run it to see it fail (before Tasks 5–7) or pass (after)**

```bash
npm run build --prefix handsontable
cd tests && npx playwright test --project=e2e-main e2e/pending-changes-decoration.spec.ts
npx playwright test --project=e2e-horizon --project=e2e-classic e2e/pending-changes-decoration.spec.ts
```
Expected after Tasks 5–7: PASS on all three. Run before them, it fails on the first `toHaveClass(/htPendingCell/)`. Check the project names with `grep -n "name: \`e2e-" tests/playwright.config.ts`.

- [ ] **Step 5: Commit**

```bash
git add tests/fixtures/demo/pending-changes-decoration.html tests/fixtures/pages/PendingChangesDecorationPage.ts tests/e2e/pending-changes-decoration.spec.ts
git commit -m "Add E2E for the PendingChanges decoration and announcements"
```

---

### Task 10: The axe scan page and the coverage entry

Load the `handsontable-a11y` skill; read `tests/AGENTS.md` "Adding a page" and "Coverage".

- [ ] **Step 1: The failing tooling test** – in `tests/a11y/coverage.mjs`, replace the `pendingChanges` entry:

```js
  pendingChanges: { pages: ['pending-changes'] },
```

Run: `node --test tests/lib/__tests__/a11y-coverage.test.mjs`
Expected: FAIL, page id `pending-changes` is not in `pages.mjs`.

- [ ] **Step 2: Add the page** – `tests/a11y/pages.mjs`, after the `async-values` entry, the `{ id: '…'` at the start of the first line:

```js
  { id: 'pending-changes', fixture: 'pending-changes-decoration.html', query: 'edits=1&showPrevious=1', state: 'none',
    surface: 'changed cells: the pending background, the marker, the crossed-out old value and the description' },
```

The fixture's `?edits=1` leaves a changed text cell (row 0, Name, with the old value) and a changed checkbox (row 1, Active) at rest, so the scan needs no opener.

- [ ] **Step 3: Run the tooling test**

Run: `node --test tests/lib/__tests__/a11y-coverage.test.mjs tests/lib/__tests__/a11y-baseline.test.mjs tests/lib/__tests__/a11y-check-run.test.mjs`
Expected: PASS.

- [ ] **Step 4: Run the scan**

```bash
npm --prefix handsontable run build:umd
npm --prefix handsontable run build:styles.min
npm --prefix handsontable run build:themes-css.min
npm --prefix tests run test:a11y -- -g " pending-changes on main$"
npm --prefix tests run test:a11y -- -g " pending-changes on horizon$"
npm --prefix tests run test:a11y -- -g " pending-changes on classic$"
```
Expected: no `new` finding in `tests/test-results/a11y/a11y-findings.json` for `main` and `horizon`. A `color-contrast` finding on a pending cell is the PR's to fix (a token value; open question 1), never a baseline entry. The same run opens the page dark and right to left (`a11y/discovery-targets.spec.ts`); both must build.

- [ ] **Step 5: Commit**

```bash
git add tests/a11y/pages.mjs tests/a11y/coverage.mjs
git commit -m "Scan the PendingChanges decoration in the axe suite"
```

---

### Task 11: Visual test

Load the `creating-visual-test-examples` and `visual-testing` skills; read `visual-tests/AGENTS.md` → Decision rule.

**Files:** create `examples/next/visual-tests/js/demo/src/demos/pendingChanges/index.js`, modify `examples/next/visual-tests/js/demo/src/index.js`, create `visual-tests/tests/js-only/pending-changes/pending-changes-show-previous.spec.ts`.

- [ ] **Step 1: The route module**

```js
import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { registerCellType, NumericCellType, CheckboxCellType, DropdownCellType } from 'handsontable/cellTypes';
import { getThemeNameFromURL } from '../../utils';
import { TEST_LICENSE_KEY } from '../../test-license-key';

registerPlugin(PendingChanges);
registerCellType(NumericCellType);
registerCellType(CheckboxCellType);
registerCellType(DropdownCellType);

const data = [
  { sku: 'A-100', product: 'Ergonomic chair', price: 165, inStock: true, category: 'Office' },
  { sku: 'B-200', product: 'Standing desk', price: 420, inStock: false, category: 'Office' },
  { sku: 'C-300', product: 'Desk lamp', price: 35, inStock: true, category: 'Home' },
  { sku: 'D-400', product: 'Bookshelf', price: 129.5, inStock: true, category: 'Home' },
  { sku: 'E-500', product: 'Garden bench', price: 240, inStock: false, category: 'Garden' },
  { sku: 'F-600', product: 'Monitor arm', price: 89.99, inStock: true, category: 'Office' },
];

export function init() {
  const root = document.getElementById('root');
  const example = document.createElement('div');

  root.appendChild(example);

  const hot = new Handsontable(example, {
    data,
    columns: [
      { data: 'sku' },
      { data: 'product' },
      { data: 'price', type: 'numeric', numericFormat: { style: 'currency', currency: 'USD', minimumFractionDigits: 2 } },
      { data: 'inStock', type: 'checkbox' },
      { data: 'category', type: 'dropdown', source: ['Office', 'Home', 'Garden'] },
    ],
    colHeaders: ['SKU', 'Product', 'Price', 'In stock', 'Category'],
    rowHeaders: true,
    colWidths: [90, 170, 150, 80, 110],
    height: 'auto',
    themeName: getThemeNameFromURL(),
    pendingChanges: { showPrevious: true },
    licenseKey: TEST_LICENSE_KEY,
  });

  // Four pending cells, one per renderer family: text, numeric (the old value crossed out), checkbox and
  // dropdown (described only). A plain edit has no async validator except the numeric one, which the spec
  // waits for through the class.
  hot.setDataAtRowProp([
    [0, 'product', 'Ergonomic armchair'],
    [1, 'price', 395],
    [2, 'inStock', false],
    [4, 'category', 'Office'],
  ]);

  window.hot = hot;
}
```

Check `examples/next/visual-tests/js/demo/package.json` resolves `handsontable` to the workspace build that contains `PendingChanges` (it exports from `handsontable/plugins` once stage 1 registered it in `plugins/index.ts`).

- [ ] **Step 2: Register the route** – `src/index.js`: the import with the others

```js
import { init as initPendingChangesDemo } from './demos/pendingChanges';
```

and the route next to `'/dialog-demo'`:

```js
    '/pending-changes-demo': function () {
      removeCSS();

      Promise.all([
        loadThemeCSS(),
      ]).then(() => {
        initPendingChangesDemo();
      });
    },
```

- [ ] **Step 3: The spec** – `visual-tests/tests/js-only/pending-changes/pending-changes-show-previous.spec.ts`:

```ts
import { visualTest, expect, JS_VARIANTS } from '../../../src/test-runner';
import { helpers } from '../../../src/helpers';

/**
 * Checks how changed cells look with `showPrevious`: the pending background and text color, the bar at
 * the inline start, and the old value crossed out before the new one in a text and a numeric cell, next to
 * a checkbox and a dropdown cell that show the background and the bar only. The classes, the
 * description, the announcements, the token resolution on every theme light and dark, and forced colors
 * are asserted in `tests/e2e/pending-changes-decoration.spec.ts`; what only pixels show is how the colors,
 * the bar and the struck-through text compose. It renders on every js variant because the pending tokens
 * are theme tokens. Owned by DEV-XXXX.
 */
visualTest(__filename, {
  themes: JS_VARIANTS,
  browsers: ['chromium'],
  wrappers: [],
}, async({ goto, tablePage }) => {
  await goto(helpers.setBaseUrl('/pending-changes-demo').getFullUrl());

  await expect(tablePage.locator('td.htPendingCell')).toHaveCount(4);
  await expect(tablePage.locator('td.htPendingCell del.htPendingPrevious')).toHaveCount(2);

  await tablePage.screenshot({ path: helpers.screenshotPath() });
});
```

Replace `DEV-XXXX` with the feature's ticket before the lint runs (open question 6). The table's `td` locator may need `helpers.selectors.mainTable` scoping (`.ht_master`) so clone overlays do not double the count: use `tablePage.locator(\`${helpers.selectors.mainTable} td.htPendingCell\`)` if the count reads 8.

- [ ] **Step 4: Run**

```bash
cd visual-tests && npm run lint && VISUAL_TIER=pr npm run build && VISUAL_TIER=pr npm run test -- tests/js-only/pending-changes
```
Expected: lint clean (once the ticket id is real); the spec passes and writes new screenshots (no golden yet: the develop seed creates them after merge). Look at each screenshot before committing.

- [ ] **Step 5: Commit**

```bash
git add examples/next/visual-tests/js/demo/src/demos/pendingChanges examples/next/visual-tests/js/demo/src/index.js visual-tests/tests/js-only/pending-changes
git commit -m "Add a visual test for the PendingChanges decoration"
```

---

### Task 12: Type test for `showPrevious` (after stage 1's type test is committed)

- [ ] **Step 1:** In `handsontable/src/plugins/pendingChanges/__tests__/pendingChanges.types.ts`, next to the existing object-option assignment, add:

```ts
const showPreviousSettings: Handsontable.GridSettings = {
  pendingChanges: { showPrevious: true },
};
```

Use the identifiers that file already uses for the settings type and the UMD/ESM pair (read it first; the `handsontable-unit-testing` skill has the pattern).

- [ ] **Step 2: Run**

Run: `npm run test:types --prefix handsontable`
Expected: PASS. With `showPrevious` removed from `types.ts` it must fail (try it once, then restore).

- [ ] **Step 3: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/__tests__/pendingChanges.types.ts
git commit -m "Pin the showPrevious option type"
```

---

### Task 13: Knowledge file, spec, lint and the full run

- [ ] **Step 1: `handsontable/src/plugins/pendingChanges/AGENTS.md`** – add `decoration.ts` to the "Covers" line, and a section after "The traps":

```markdown
## Drawing a pending cell (`decoration.ts`)

- **The decoration is plugin state, so `renderMode: 'onChange'` cannot see it.** A value change repaints a
  cell by itself, but a commit leaves the value on screen as it was. `commit()` and `discard()` mark the
  cells of the change set (`#markCellsChanged()`); enabling, disabling, a load and a `showPrevious` toggle
  mark every cell (`utils/cellDescription/AGENTS.md`: a plugin that adds a description part does that).
- **Taking it off a recycled cell element.** Walkontable resets `className` and the description reference
  before each paint; the plugin's elements stay. `data-ht-pending` marks a decorated element, and
  `undecoratePendingCell()` removes the marker, the `<del>` and the hidden message before the decoration is
  decided again. Classes go on through `addClass()` only, so a renderer's `htRight htNumeric` stays.
- **The old value only in text-like cells.** `TEXT_LIKE_RENDERER_TYPES` (`text`, `numeric`, the date and
  time renderers) write one text node that their next paint replaces, so a `<del>` before it is laid out
  inline and cleaned up by the renderer. Checkbox, dropdown arrow, chips, `html`, `password`, a custom
  renderer: background, bar and description only. Never show a `password` value.
- **The old value is read with the overlay suspended and formatted by `formatCellValue()`**, the column's
  `valueGetter` included, then `stringify()`. An empty old value shows nothing.
- **The old value is on the name channel, not the description.** The description holds the constant
  "Unsaved change" (rank `PENDING_CHANGE`). "Changed from <old>" differs per cell, and the description
  channel keeps one element per distinct text for the grid's life, so it is visually hidden text in the
  cell (`span.htPendingPreviousMessage`, starting with a space, `white-space: pre`), and the `<del>` is
  `aria-hidden`. The cell's name reads "<new> Changed from <old>". Its text is part of `TD.textContent`.
- **Known limits.** AutoColumnSize measures through the ghost table, which runs no `afterRenderer`, so a
  column is not widened for the old value; with `wordWrap` the cell wraps instead. AutoLink enabled AFTER
  this plugin (an `updateSettings()` re-registers its `afterRenderer` later) links a URL in the hidden message,
  the same leak AsyncValues has.
- **Announcements.** `commit()` and `discard()` announce politely through `utils/a11yAnnouncer.ts`, only with
  `ariaTags` on and only when they return `true`. One/many are two phrases (`announce.savedOne`,
  `announce.savedMany`): the phrase formatters cannot pluralize and substitute in one call.
- **Theme tokens come from Figma** (`component/pending-changes/*`), reach the static themes through
  `npm run generate:themes`, and are pinned by `src/themes/__tests__/pendingChangesTokens.unit.js`. The
  stylesheet falls back to the values they alias. `pendingRemovedForegroundColor` waits for stage 5.
```

And in "Testing":

```markdown
- `tests/e2e/pending-changes-decoration.spec.ts` (decoration, description, announcements, every theme light
  and dark, forced colors); the axe page `pending-changes`; the visual spec
  `visual-tests/tests/js-only/pending-changes/`.
```

- [ ] **Step 2: The spec** – `.ai/specs/2026-12-08-pending-changes-design.md`:
  - "CSS": list the tokens by name (`pendingCellBackgroundColor`, `pendingCellForegroundColor`, `pendingCellMarkerColor`, `pendingRemovedForegroundColor`) and the marker element.
  - "Accessibility" and "Old value in an edited cell (stage 2)": replace "Screen readers get it through the cell description ("Changed from 165.00")" with the name-channel design of this plan's "Deviation from the spec", and add the text-like renderer rule.

- [ ] **Step 3: Lint**

```bash
npm run lint --prefix handsontable
npm run stylelint --prefix handsontable
cd tests && npx eslint e2e/pending-changes-decoration.spec.ts fixtures/pages/PendingChangesDecorationPage.ts
```
Expected: no errors. Fix cognitive-complexity warnings by extracting helpers, never by disabling the rule.

- [ ] **Step 4: Full unit run and tooling**

```bash
npm run test:unit --prefix handsontable
npm run test:tooling
```
Expected: PASS. A failure in `cellDescription`, `themes` or `i18n` points at this stage.

- [ ] **Step 5: Commit**

```bash
git add handsontable/src/plugins/pendingChanges/AGENTS.md .ai/specs/2026-12-08-pending-changes-design.md
git commit -m "Document the PendingChanges decoration and update the spec"
```

---

## Out of this stage

- Stage 5: `htPendingRow`, `htPendingRemoved` and the SCSS that consumes `pendingRemovedForegroundColor`; the announcement count then includes rows and columns; "Marked for removal" description.
- A built-in "N unsaved changes · Save · Discard" bar (spec: out of scope for PR 1).
- Changelog entry: stage 8 (one entry for the feature).
