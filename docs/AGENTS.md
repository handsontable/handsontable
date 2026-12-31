# Documentation Standards

This document is written for both human authors and AI agents. All rules are stated explicitly so both roles can apply them without ambiguity.

Astro Starlight-based documentation site. **Requires Node 22**.

For detailed authoring guidance, use skills `writing-docs-pages` and `creating-docs-examples`.

---

## 2.1 Documentation Architecture (Diátaxis)

Every page belongs to exactly one of four content types from the [Diátaxis framework](https://diataxis.fr/). Mixing types on a single page creates confusion. When content doesn't fit one type, split it into two pages.

### The four content types

| Type | Serves | User's question | Handsontable example |
|---|---|---|---|
| **Tutorial** | Learning | "Teach me to do X" | "Build a sortable data grid from scratch" |
| **How-to guide** | Goals | "How do I accomplish X?" | "How to freeze the first two columns" |
| **Reference** | Information | "What are the options for X?" | "Column filter configuration options" |
| **Explanation** | Understanding | "Why does X work this way?" | "Understanding the plugin system" |

### Decision tree

Use this to pick the right type for a new page:

1. Is the reader a beginner who needs guided instruction? → **Tutorial**
2. Does the reader already know the basics and needs to accomplish a specific task? → **How-to guide**
3. Is the reader looking up a specific fact, option, or API signature? → **Reference**
4. Is the page answering "why?" or explaining a concept, design, or trade-off? → **Explanation**
5. Does the content fit two or more types? → Split into separate pages.

### Folder-to-type mapping

| Folder | Expected type |
|---|---|
| `guides/getting-started/` | How-to (task-oriented setup steps) |
| `guides/*/` (feature guides) | How-to or mixed (lean toward splitting) |
| `guides/upgrade-and-migration/migrating-from-*/` | How-to |
| `guides/upgrade-and-migration/changelog-*/` | Reference |
| `guides/upgrade-and-migration/versioning-policy/` | Explanation |
| `guides/upgrade-and-migration/deprecation-policy/` | Explanation |
| `api/` | Reference |
| `recipes/` | Tutorial |

### Required frontmatter field

Every page **must** declare its Diátaxis type in frontmatter:

```yaml
type: tutorial | how-to | reference | explanation
```

This field is in addition to the existing required frontmatter fields (see [Section 2.6](#26-frontmatter-schema)).

---

## 2.2 Voice and Style

This is the docs-**site** voice — it overrides the monorepo-wide documentation standards in `.ai/DOC-STANDARDS.md` where they differ (most notably clause separators: the site uses hyphens or double hyphens, never en dashes). Apply the monorepo standards for anything not restated here.

### Person, tense, and voice

- **Second person**: "you", not "we" or "the user".
- **Present tense**: "the plugin renders", not "the plugin will render".
- **Active voice**: "Click **Save**", not "The Save button should be clicked".
- **Direct imperative for instructions**: "Click **Save**" not "You should click **Save**".

### Words to avoid

| Avoid | Use instead |
|---|---|
| simply, just, easy, straightforward | (omit — state the fact directly) |
| note that, please | (omit — restructure as a callout or sentence) |
| allows you to | "lets you" or rephrase actively |
| in order to | "to" |
| utilize | "use" |

### Sentence length

- Instructions: max ~25 words per sentence.
- One idea per sentence.
- Separate compound sentences at conjunctions.

### Technical terms

- Define on first use in the page: "The `ColumnSorting` plugin -- which sorts rows by column values -- is disabled by default."
- On subsequent uses, link to the reference page once per page section.
- Use code formatting for all API names, option keys, file paths, and code values.

### Formatting conventions

- Hyphens (`-`) or double hyphens (`--`) to separate clauses. No en dashes or em dashes.
- Sentence case for every heading and for the frontmatter `title:`. Capitalize only the first word, plus proper nouns, product names, API identifiers, and acronyms: `Use a cell renderer`, not `Use a Cell Renderer`. Composes with the Diátaxis title patterns in 2.1.
- Straight quotes (`"` and `'`) only. No curly/smart quotes.
- Bold for UI elements: **Save**, **Add column**.
- Inline code for API names: `columnSorting`, `readOnly`.
- Oxford comma in lists of three or more items.
- American English spelling.
- Product name: the first prose mention on a page that names the product, and a `description:` that names it, say `Handsontable DataGrid`. Later mentions and generic references keep `Handsontable`, and so do migration guides and version references such as "Handsontable 10.0". The `metaTitle:` templates below use the shape `<Page> | Handsontable DataGrid for <Framework>`: `<Page>` is the page title or a short form of it, with the same casing as `title:` (sentence case applies to `title:` itself), a pipe as the only separator, no dashes, and no `DataGrid` alone. Changelog and migration pages (`changelog*`, `migrating-from-*` under `guides/upgrade-and-migration/`) keep their old `metaTitle:` shape on purpose; do not rewrite them. Code, package names, and API names stay `Handsontable`. Full rule: `.ai/DOC-STANDARDS.md`, "Product naming". A renamed heading changes its anchor, so grep for inbound links first.

---

## 2.3 Page Structure Templates

Use the appropriate template for each Diátaxis type. Do not omit required sections.

### Tutorial template

```markdown
---
type: tutorial
title: <Verb phrase — Build/Create/Set up X>
metaTitle: <title> | Handsontable DataGrid for JavaScript
description: <1-2 sentences summarizing outcome and who benefits>
permalink: /<slug>
tags: [keyword1, keyword2]
searchCategory: Guides
category: <nav category>
---

In this tutorial, you will [concrete outcome]. You will learn [skill or concept].

## Before you begin

- [prerequisite 1]
- [prerequisite 2]

## Step 1 — [Action phrase]

[Instruction text. Keep to ~3-5 sentences. Show one code block.]

## Step 2 — [Action phrase]

...

## What you learned

- [learning point 1]
- [learning point 2]

## Next steps

- [link to related how-to or reference]
- [link to deeper topic]
```

### How-to guide template

```markdown
---
type: how-to
title: How to [specific goal]
metaTitle: How to [specific goal] | Handsontable DataGrid for JavaScript
description: <1-2 sentences: what this achieves and when to use it>
permalink: /<slug>
tags: [keyword1, keyword2]
searchCategory: Guides
category: <nav category>
---

[One sentence: what this accomplishes and when to use it.]

## Prerequisites

- [prerequisite 1]

## Steps

1. [First action]

   [Explanation and code block]

2. [Second action]

   [Explanation and code block]

## Result

[Describe what the reader now has. One or two sentences.]

## Related

- [link to related reference]
- [link to related how-to]
```

The ordered list under `## Steps` is rendered as a Starlight step list -- numbered bullets joined by a vertical line. `rehype-migration-steps.mjs` applies `class="sl-steps" role="list"` to the `<ol>` that directly follows that heading, so write a plain markdown list and add nothing by hand. Numbered `### 1. Title` headings under the same heading keep working too; they go through the heading-based wrapper in the same plugin.

### Reference template

```markdown
---
type: reference
title: [Component/API/option name]
metaTitle: [Component/API name] | Handsontable DataGrid for JavaScript
description: <1-2 sentences describing what this is>
permalink: /<slug>
tags: [keyword1, keyword2]
searchCategory: Guides
category: <nav category>
---

[One sentence describing what this is and what it does.]

## Syntax / Signature

```javascript
// function/option signature
```

## Parameters / Options

| Name | Type | Default | Description |
|---|---|---|---|
| `name` | `string` | `'value'` | What this controls. |

## Returns

[Return type and description, if applicable.]

## Examples

[Minimal, runnable code example with language tag.]

## Related

- [link to how-to for this feature]
- [link to related reference]
```

### Explanation template

```markdown
---
type: explanation
title: Understanding [concept]
metaTitle: Understanding [concept] | Handsontable DataGrid for JavaScript
description: <1-2 sentences: why this concept matters and who should read this>
permalink: /<slug>
tags: [keyword1, keyword2]
searchCategory: Guides
category: <nav category>
---

[Why this concept matters and when it is relevant. 2-3 sentences.]

## Background

[Historical or architectural context.]

## How it works

[Mechanism, flow, or design explanation.]

## Trade-offs

[What you gain and what you give up. When to choose differently.]

## Related

- [link to how-to that applies this concept]
- [link to reference for this feature]
```

---

## 2.4 Example Data Standards

### Never use

The following placeholder values are banned from all published documentation:

`A1`, `A2`, `A3`, `foo`, `bar`, `baz`, `test`, `Column1`, `Column2`, `Item1`, `value1`, `xxx`, `sample`, `dummy`, `placeholder`, `name1`, `name2`, `data1`, `data2`

### Always use domain-realistic data

Each example must use data from a coherent, plausible real-world domain. Pick one domain per example and stay consistent throughout.

**Approved example domains:**

| Domain | Example data |
|---|---|
| **Financial** | Company names (Acme Corp, Vertex Industries), revenue ($4.2M, $18.7M), fiscal quarters (Q1 2025), currencies (USD, EUR) |
| **HR / workforce** | Employee names (diverse: Ana García, James Okafor, Li Wei), job titles (Senior Engineer, Product Manager), departments (Engineering, Marketing), hire dates (2022-03-14) |
| **Inventory** | Product SKUs (SKU-4821, SKU-0093), supplier names (Harbor Goods, Alpine Supply Co.), stock quantities (142, 0, 67), categories (Electronics, Apparel) |
| **Analytics** | Campaign names (Spring Sale 2025, Brand Awareness Q3), conversion rates (3.4%, 8.1%), channels (Email, Paid Search, Organic) |
| **Project management** | Task names (Update API docs, Deploy hotfix), assignees, due dates (2025-06-30), statuses (In progress, Blocked) |
| **Science / chemistry** | Element names and symbols (Hydrogen/H, Helium/He, Lithium/Li), atomic properties (atomic number, atomic mass, known isotopes, melting/boiling points) |

### Canonical reusable datasets

Two literal datasets are shared across guides so an example doesn't invent new data for a domain that already has one. Reuse the exact values (or a slice from the left/top of them) instead of writing a new one.

| Dataset | Shape | Example data | Lives at |
|---|---|---|---|
| **Inventory long set** (DEV-2915) | 12 rows x 5 columns | SKU (SKU-4821, SKU-0093), product (Stainless Steel Water Bottle, Wireless Mouse), supplier (Harbor Goods, Alpine Supply Co.), category (Drinkware, Electronics), warehouse (Seattle, Denver) | `docs/content/guides/rows/row-moving/javascript/example1.js` |
| **Periodic table narrow set** (DEV-2885) | 5 rows x 7 columns | Name (Hydrogen, Helium, Lithium, Beryllium, Boron), symbol (H, He, Li, Be, B), atomic number (1, 2, 3, 4, 5), atomic mass (1.008, 4.003, 6.94, 9.012, 10.81), known isotopes (7, 9, 9, 11, 15), melting point (-434.4°F, -458.0°F, 356.9°F, 2348.6°F, 3768.8°F), boiling point (-423.2°F, -452.1°F, 2447.6°F, 4478.8°F, 7100.6°F) | `docs/content/guides/columns/column-header/javascript/example2.js` |

### Data coherence rules

- All rows in an example use the same domain.
- Values must be plausible: no negative ages, no revenue of $1, no dates in 1900.
- The dataset should make the demonstrated feature meaningful. A sorting example must use data where sorting is useful. A filtering example must use data where filtering makes sense.
- Use at least five rows in table examples so the feature behavior is visible.
- For real-world physical, scientific, or converted values (e.g. °F/°C, unit conversions), verify each number against a reliable source before writing it down. Don't recompute or retype a value that's already used elsewhere without checking it matches.

---

## 2.5 Code Example Standards

### Language tags

All code blocks **must** include a language tag:

````markdown
```javascript
```typescript
```html
```css
```shell
```json
```yaml
````

Untagged code blocks (```` ``` ````) are not allowed.

### Example quality rules

- Examples must be self-contained and runnable (or clearly labeled as a snippet).
- Use `const` and `let`. Never use `var`.
- Never write a license key value in an example. Leave the placeholder comment where the key goes, in the quote style of the file: `// licenseKey: 'your-license-key', // get a key at https://handsontable.com/pricing/`. In an Angular `HOT_GLOBAL_CONFIG`, comment out `license` the same way. In JSX, make it the first attribute of the component (`// licenseKey="your-license-key" // get a key at ...`), because the TypeScript transpile that generates the `.jsx` drops a comment that follows the last attribute. In an executed `.vue` example, put the placeholder in the settings object of the script block, not in the template. In an HTML template or a code-only snippet, put `<!-- license-key="your-license-key" (get a key at ...) -->` above the tag, because a tag cannot hold a comment.
- **Staging and pull request previews run the examples with the internal test key.** Core skips the lock screen only on `handsontable.com` and its subdomains, so a build with `DOCS_TEST_LICENSE_KEY=true` (`docs-staging.yml` sets it, and so does the local build in `docs-visual-tests.yml` outside a release branch) rewrites each placeholder line of an executed example (`example*.{js,jsx,ts}`, and `vue/example*.vue`) into a live option that holds the key from `src/test-license-key.mjs` (`src/plugins/preview-license-key.mjs`). The rewrite runs in the Vite transform, so the code a page shows keeps the placeholder. The site's own scripts that build a grid outside `content/` (the 404 page's game, the license notices of the license key guide) get the key the same way when they are listed in `KEYED_SITE_SCRIPTS` in that module; a new one goes on the list with the same placeholder line, or it shows the lock screen on every preview. A production build (`BUILD_MODE=production`, which includes RC staging) never gets the key. The build fails when the key reaches a page, when an injecting build skips an executed example that holds a placeholder, or holds the key in no script chunk, and, with no key injected, when any output holds it. RC staging keeps the lock screen, so the `release/*` visual baseline does too, and a docs pull request into a release branch, whose preview has the key, reports its example pages as changed (2.18). Only the three line forms above are rewritten, not the template comment. `src/plugins/__tests__/preview-license-key.test.mjs` fails on an executed example with no placeholder, one whose placeholder stays, and a `license` placeholder outside an Angular example. For local `npm run dev`, which runs on `localhost`, add `DOCS_TEST_LICENSE_KEY=true` to `docs/.env`.
- **The license key guide shows live license notices, not screenshots.** Core treats every key as valid on `*.handsontable.com`, so an example never shows the lock or a license bar. `src/scripts/license-preview.ts` (loaded by `Head.astro` only on a page with a `<div class="hot-license-preview" data-state="...">` placeholder) builds a small grid and attaches the notice with core's own functions. Its imports of internal core modules (`utils/licenseBranding/*`, `utils/licenseNotification`, the `_`-prefixed helpers of `helpers/mixed`) are deliberate and stay in that script: never copy them into an example, whose code reaches the code tabs, Copy Markdown, and `llms-full.txt`. `src/scripts/__tests__/license-preview.test.mjs` fails when an imported name, a signature the script calls, the `missing` and `invalid` lock states, or the `init` before `afterInit` order changes in core; update the script with the change. The root `test:tooling` runs that file too, so a core-only pull request, which skips the docs jobs, still runs it. The guide also writes out each lock's text in a "Blocking modal" box, because the live lock never reaches Copy Markdown or `llms-full.txt`; the same test holds the box to `LOCK_CONTENT`. The console messages of a missing or invalid key and the expired-key bar stay static text in the guide, because core keeps them in private constants.
- No inline `// TODO` or `// ...` comments in published examples.
- Keep examples between 25 and 60 lines. If longer, link to the live sandbox instead.
- TypeScript is the primary language for new examples. Generate the JavaScript variant: `npm run docs:code-examples:generate-js <path>`.

### Example embedding

```markdown
::: example #example1 --js 1 --ts 2
@[code](@/content/guides/category/feature/javascript/example1.js)
@[code](@/content/guides/category/feature/javascript/example1.ts)
:::
```

### Framework-specific content

```markdown
::: only-for javascript
Content for vanilla JS only.
:::

::: only-for react
Content for React only.
:::
```

The same filter (`filterOnlyFor()` in `src/plugins/framework-loader.mjs`) runs for the HTML pages and for the Markdown copies behind Copy Markdown and `llms-full.txt` (`src/lib/markdown-routes.mjs`). A new output built from page sources must filter per framework too, or one framework's copy carries the others' sections and the raw marker lines.

### Vue example rules

- **A new `data` array reloads the grid, an in-place edit does not need to.** The `@handsontable/vue3` `$props` watcher compares the array's identity (`toRaw()`) with the one it was last given. A new array goes to `updateSettings({ data })`, which runs core's `updateData()`, so an example that replaces its dataset (an import, a "load sample" button) can assign `data.value = newRows` and change `colHeaders` and `columns` in the same tick. While the columns stay the same, `updateData()` keeps the sorted row order and the cell and column states; a changed column layout resets the column state and the sort. Keep the array in a `ref()`: an array built in the template (`rows.map(...)`, a literal with reactive values) is new on every render and reloads the grid each time. The `:key` remount in `recipes/import-export/import-csv-excel/vue/example1.vue` still works and is the choice when the old state must go, as `loadData()` through a template ref is.
- **Async results need no zone workaround.** Refs set after an `await` (a Web Worker, a `Promise` from a parser) re-render the template like any other change. Angular needs the component marked dirty for the same write (`markForCheck()`, see the Angular rules above). Vue needs nothing extra.

### Angular component rules (standalone pattern)

All Angular docs examples use `standalone: true` bootstrapped via `bootstrapApplication`. The Angular JIT compiler runs in the browser and **cannot resolve file-based resources at runtime**. Violating these rules causes the component to silently fail to render.

**Never do this:**
```typescript
@Component({
  standalone: true,
  styleUrls: ['./example1.css'],  // ❌ JIT cannot fetch files at runtime
  templateUrl: './example1.html', // ❌ JIT cannot fetch files at runtime
})
```

**Always do this instead:**

- **CSS**: Put styles in the `--css` slot of the example directive (the example-runner injects them as a global `<style>` tag). Do **not** reference them in `styleUrls`. If the CSS must live in the component, use inline `styles: ['...']` with `ViewEncapsulation.None`.
- **Template**: Always use an inline `template: \`...\`` in the `@Component` decorator. The `angular/example1.html` file is the **outer wrapper** (contains the selector tag) loaded by the example-runner, not the component's internal template.
- **Constructor DI**: Never inject services via the constructor. Use the `inject()` function instead -- constructors are not processed by Angular JIT without TypeScript decorator metadata.
- **Lifecycle hooks**: Put `afterInit`, `afterChange`, and other Handsontable hook functions inside `gridSettings`, not as template event bindings (e.g., `(afterInit)="..."` fails in JIT mode).
- **`@ViewChild`**: Safe to use. It is populated after the component view is initialized.
- **No template-bound state in `ngAfterViewInit`**: Angular 22 makes components `OnPush` by default. A write nothing marks dirty (see the next bullet) is never rendered, and `ngAfterViewInit` is one such place: a field that an `@if` or binding reads stays stale, and a grid inside `@if (hotSettings)` never renders. Build `hotSettings` in `ngOnInit` (or a field initializer), and read the instance lazily inside callbacks (`this` in a hook, the first argument of a renderer). If the write needs the view, hold `ChangeDetectorRef` in a field (`private readonly cdr = inject(ChangeDetectorRef)`) and call `markForCheck()` after it.
- **Mark the component dirty for template-bound state written outside an Angular event**: Angular 22 makes components `OnPush` by default (`onPush: changeDetection !== ChangeDetectionStrategy.Eager` in `@angular/core`). The zone still ticks, but it skips the root component unless something marked it dirty. A template event, an input change, or an `async` pipe marks it. A write made after an `await`, inside a `setTimeout`, or from a Handsontable callback (a hook or a shortcut action) does not, so the text, button state, or `@if` branch stays stale. `NgZone.run` changes nothing, because it only ticks the zone. The grid still renders, so the layout gate stays green. Inject `ChangeDetectorRef` and call `markForCheck()`. Outside the zone (a Handsontable callback, `ngAfterViewInit`) it schedules its own tick (`shouldScheduleTick()` in the Angular 22.2.2 scheduler), so no `detectChanges()` is needed there. Keep `detectChanges()` only where the view must render synchronously. Call it in a `finally`, when the method has one. A sync write in a click handler is unaffected. Check by loading the page and waiting, with no interaction.
- **Control flow**: Use `@for`, `@if`, `@switch` (Angular 17+ built-in control flow). Do **not** use `*ngFor`, `*ngIf`, or `*ngSwitch` with structural directives — they require importing `NgFor`, `NgIf`, etc. from `@angular/common`, which is error-prone. The built-in control flow syntax requires no imports.
- **Imports**: Only import symbols you actually use. Unused imports (e.g., `RowObject`, `ViewChild`, `NgFor`) can cause module resolution errors.
- **`registerAllModules()` placement**: `app.config.ts` is the default home for it, but if `app.component.ts` reaches into a registry at module scope -- `getValidator('numeric')`, `getEditor('numeric')`, `getRenderer(...)` outside a function body -- call `registerAllModules()` at the top of `app.component.ts` instead. ES imports are hoisted, so the component module body runs before `app.config.ts` is ever evaluated, and the lookup throws `No registered validator found under "..." name`. Only the built-ins that core registers on import (for example the `text` editor) survive the wrong order, which is why the bug hides until an example uses a module-provided cell type.
- **Untyped third-party imports**: If an example imports a module with no TypeScript declarations (e.g. `numbro/dist/languages.min.js`), put `// @ts-expect-error` directly above the import in the example. Do not add a `declare module` shim to `docs/angular-type-check/types/shims.d.ts` -- a shim satisfies the type-check job while the same import still fails in the docs example runner and in a reader's own strict project. See `docs/angular-type-check/README.md`.

Correct standalone component skeleton:
```typescript
@Component({
  standalone: true,
  imports: [HotTableModule],
  selector: 'example1-feature-name',
  template: `
    <div>
      <hot-table [data]="data" [settings]="gridSettings"></hot-table>
    </div>
  `,
  // No styleUrls, no templateUrl
})
export class AppComponent {
  readonly data = [...];
  readonly gridSettings: GridSettings = { ... };
}
```

### Type-checking the examples (changed files only)

CI type-checks the **JavaScript** (`javascript/*.ts`), **React** (`react/*.tsx`) and **Vue** (`vue/*.vue`) examples a pull request changes. Angular examples have their own job (`docs/angular-type-check`).

- **Rule: base against head, per file.** Each changed example is compiled twice against the current core types (`handsontable/tmp`) and the wrapper sources: once as it is now, once as it was at the base revision. The base copy of the example's folder comes from the base revision too, so an edited or deleted sibling helper counts. Every example folder (one page, one framework) is its own program, so `declare global` blocks of different examples never merge. The errors are compared as a multiset of code and message shape, never by line, with the quoted names and types removed (`Parameter 'value' implicitly has an 'any' type` and the same error for `cellValue` are one error). Only errors the head has beyond the base fail. Many examples already carry errors (for example `TS2345` for `querySelector` returning `Element`, `TS2683` for `this`), and you can edit those files without fixing them, but you cannot add a second copy or a new kind. A new file has no base, so every error in it fails.
- **Type the container.** In a `.ts` or `.tsx` example write `document.querySelector<HTMLElement>('#exampleN')!`. An untyped `querySelector` returns `Element | null`, so `new Handsontable(container, {...})` already fails on its first argument, and TypeScript then never checks the settings object. In an edited example that old error is tolerated, so **a mistake in the settings object of such an example passes the check**. Most existing JavaScript examples have the untyped container, and typing them is a separate mechanical change. In a new file the untyped container fails the check.
- **Limits.** Fixing one error and adding another with the same code and message shape in the same file nets to zero. An unresolved import of an already-unresolved package that you newly add is flagged by count. A failing check also skips the docs preview deploy, the same as the Angular job. A core change with no example change is not checked, so a removed core export that an example imports breaks the example without failing this job. The shipped typings cannot catch a misspelled option key (the settings type has an index signature), an unknown React prop, or any prop binding on the Vue `HotTable` and `HotColumn`, so the check passes those. The check compiles against the ES version in `browser-targets.js` (`ES_TARGET`) and the Vite client types.
- **It is not a full gate.** Many examples carry old errors, and `@handsontable/react-wrapper` resolves to the wrapper source, not to a published build. Do not turn the check into a whole-tree gate without a baseline decision.
- **A tooling error is never a pass.** Any compiler or config error (`TS5xxx`, `TS6xxx`) exits with code 2, because `tsc` skips every semantic check after one.
- **Run it locally.** Build the types once, then check your branch or explicit files:

```bash
npm run build:types --prefix handsontable
npm run docs:type-check-content --prefix docs -- --base origin/develop
npm run docs:type-check-content --prefix docs -- --files docs/content/guides/<area>/<page>/react/example1.tsx
```

  `--base <ref>` takes the files changed since the merge base, uncommitted and untracked edits included. `--files` takes explicit paths, resolved against the directory you ran `npm run` in, and compares them with `HEAD` (or with `--base`). A path that is not a checked example exits with code 2. Once an edit is committed, `--files` against `HEAD` sees no diff and prints a warning: pass `--base origin/develop` then. Add `--show-existing` to list the tolerated errors. The tools are `tsc` from `docs/` and `vue-tsc` from `wrappers/vue3`, both installed by the root `pnpm install`.
- **A real fix, not a shim.** Type an import with no declarations with `// @ts-expect-error` above it, the same as in the Angular rule above. Never add a `declare module` shim for the check.
- **Config gaps stay quiet.** Packages the check cannot resolve fail the same way at base and head, so they are tolerated in an edited file. In a new file they fail. Fix the import, or add the `// @ts-expect-error` line.

---

## 2.6 Frontmatter Schema

Required fields for all pages:

```yaml
---
type: tutorial | how-to | reference | explanation   # Diátaxis type (required)
title: Feature name       # Matches H1; do NOT add H1 in body (Starlight renders title once)
metaTitle: Feature name | Handsontable DataGrid for JavaScript
description: Short SEO description (1-2 sentences)
permalink: /feature-name
tags: [keyword1, keyword2]  # Optional; kebab-case
react:
  metaTitle: Feature name | Handsontable DataGrid for React
searchCategory: Guides
category: Cell features
menuTag: new | updated    # Optional; sidebar badge -- see rule below
addedIn: "17.0.0"         # Optional; version that introduced the feature -- see rule below
---
```

**Rules:**
- `title` is the only H1. Do not add `# Title` in the Markdown body.
- `description` is used in SEO meta and link previews -- make it specific and accurate.
- `tags` must be lowercase kebab-case.
- `menuTag` controls the sidebar badge, and the badge only means something while it is rare. Set it only for:
  - `new`: a new page for a new feature. Not a new page about an existing feature, a split or reorganized page, a hub page, or a recipe.
  - `updated`: a change the reader acts on, central to the page: a new option, method, hook, or plugin capability documented there, a changed default or behavior, or a breaking change or deprecation.

  Never for typos, rewording, restructuring, link or snippet fixes, new or reworked examples or screenshots, a one-line mention, TypeScript or accessibility wording, or SEO and metadata edits. Changelog and migration-guide pages get no tag. When unsure, leave the tag out.
- **Badges expire by themselves; never remove a badge only to expire it.** A tag without `menuTagVersion` is pending: it belongs to the next release cut from the branch, and every build shows it. The `stable-prepare` job of an `X.Y.0` release runs `scripts/stamp-menu-tags.mjs`, which writes `menuTagVersion: "X.Y"` as the first frontmatter line of every pending page (a patch release stamps nothing). A build then shows a stamped badge only when `handsontable/package.json` is on that line (`src/lib/menu-tag.mjs`), so the badge drops at the next minor or major release. The stamp is written at the stable release, not at an RC, so picks to the release branch after rc1 are stamped too, and develop, master, and the prod-docs branch get the same line through the merge-back and the cut. The script leaves three kinds of pending page unstamped, so at worst their badge shows one release longer: a page whose `menuTag` on develop changed since the cut, a page develop has no file for at that path (moved or deleted), and a page whose stamp would conflict when the release merges back into develop (it simulates that merge with `git merge-tree`; a page develop deleted, or whose first frontmatter key develop edited, conflicts). Develop keeps moving until the merge-back, so a pull request that changes or removes a stamped page's `menuTag` in that window would merge cleanly and leave the stamp on develop's tag; the merge-back removes those stamps, and any stamp left on a page with no tag, and commits that (`--unstamp-replaced`). The docs sync does the same inside each pick: a develop commit that removes a tag before the stamp reaches develop would leave the stamp alone on `prod-docs/X.Y` (`dropOrphanStamps()` in `.github/scripts/lib/docs-sync/git-apply.mjs`). The automatic merge-back refuses a push that lost a stamp, or that still has one on a tag develop changed (`--verify`); when that merge needs a pull request instead, the pull request body names the same command for the person who resolves it.
- **Known limit:** a page whose tag was pending at the release cut is stamped with that release even when develop made a second qualifying change to it before the stable release. Its badge then drops one release early. After the merge-back, re-flag it as below.
- **Writers never add or change `menuTagVersion`; they delete it only to re-flag or remove a tag.** To flag a new qualifying change on a page that already has a stamp, set the `menuTag` and delete the `menuTagVersion` line, which makes the tag pending again. To remove a tag, remove both lines. `npm run build` runs `docs:validate-menu-tags`, which rejects a `menuTag` other than `new` or `updated`, an unquoted or malformed stamp (YAML reads `19.10` as the number 19.1), and a stamp without a tag.
- `addedIn` names the Handsontable version that introduced the feature the page documents, as a quoted `"MAJOR.MINOR.PATCH"` string. It renders an "Added in Handsontable X.Y.Z" badge next to the title and writes the same sentence under the H1 of the page's Markdown and llms outputs, so readers and LLMs can tell whether their version has the feature. Set it when the page documents a feature introduced in 14.0.0 or later (the changelog's "Added" entry or the option's `@since` tag is the source); a page without it documents a feature available in every version this site serves. Do not set it on recipes, on pages that are new but describe an old feature, or for a feature that is one section of an older page. `npm run build` runs `docs:validate-added-in`, which rejects unquoted values (YAML reads `17.0` as the number 17) and versions that were never released.

---

## 2.7 Links and Paths

Use the `@` prefix with `.md` extension for all internal links:

```markdown
[text](@/path/to/file.md#anchor)
```

Do not use relative paths (`../`) for internal links.

### Template variables in links

Never hardcode a branch name in a GitHub link. Six template variable families resolve at
build time - production builds point at the frozen branch for the docs version,
every other build points at the development branch. All six are declared and
substituted in `src/plugins/template-variables.mjs`, the sole registry:

| Variable | Production | Otherwise | Use for |
|---|---|---|---|
| `{{$examplesBranch}}` | `prod-examples/<major>` | `master` | `handsontable/examples` starter sources |
| `{{$currentMinorVersion}}` | `prod-docs/<major>.<minor>` | `develop` | `handsontable/handsontable` sources |
| `{{$currentVersion}}` | package.json version | `0.0.0-next-<sha>-<date>` | version strings, runner links |
| `{{$latestChangelogVersion}}` | highest `changelog-N` major | same | links to the newest changelog page |
| `{{$basePath}}` | `''` | `''` | root-relative asset paths |
| `{{$a11y.<key>}}` | values from `content/data/accessibility.json` | values from `content/data/accessibility.json` | accessibility claims (2.20) |

Three pipelines substitute them and all three go through that module: the content
loader (`src/plugins/framework-loader.mjs`), the Vite pre-transform
(`src/plugins/vuepress-preprocessor.mjs`), and the `_md` route generator in
`astro.config.mjs` that backs Copy Markdown. Add a variable in one place only.
The exception is `{{$basePath}}` inside **embedded example source files**, which
`framework-loader.mjs` substitutes with `/docs` rather than `''`.

A hardcoded `tree/master` link sends a reader on older docs to a starter that no
longer matches their version (DEV-2214).

Exception: the `server-side-*` recipes keep `tree/master/server-examples/...`.
`server-examples/` is not in the runner's `frameworks.json`, is not bucketed per
major, and receives no per-major repair, so a `prod-examples/<major>` copy of it
would be a frozen unmaintained snapshot.

### Reference links in changelog pages

`content/guides/upgrade-and-migration/changelog-<N>/changelog-<N>.md` is hand-written: the release
workflow writes the root `CHANGELOG.md` and the rolling `changelog/changelog.md`, and someone copies
the version's section into the per-major page by hand. The category headings stay `###` (`### Added`), one level under the `## <version>` heading: a `####` skips a level in the page outline (WCAG 1.3.1). `changelog-parser.mjs` still reads a `####` one the same way. Every changelog page sets `tableOfContents: { maxHeadingLevel: 2 }` in its frontmatter, because Starlight's "On this page" list takes h2 and h3 by default and would repeat "Added", "Fixed", and "Changed" under every version; a new `changelog-<N>` page copies it.

**When you create the page for a new major, move the design system date with it.** The newest
`changelog-<N>` page carries a hidden `data-design-system-updated` block under its intro line, filled
in live from worker rule 18c. It belongs on the newest page only - the sidebar and the Introduction
page link there, while nothing links the rolling `changelog/changelog.md`. Cut the whole block from the
old page and paste it into the new one, blank lines included: the `[Design system](@/...)` link inside
the `<div>` is only parsed as Markdown - and so only resolved per framework - when blank lines separate
it from the tags. `src/scripts/__tests__/design-system-updated.test.mjs` fails if the newest page lacks
the block, if an older page keeps it, or if the link loses that shape.

When you edit a changelog page, **link every new option, hook, method, and plugin that an `Added`
entry names**:

```markdown
- Added an Enter key handler and a new [`searchMode`](@/api/options.md#searchmode) option to the
  [`Filters`](@/api/filters.md) plugin. [#11871](https://github.com/handsontable/handsontable/pull/11871)
```

Options go to `@/api/options.md`, hooks to `@/api/hooks.md`, Core methods to `@/api/core.md`, and a
plugin or its method to `@/api/<pluginName>.md`. The anchor is the plain lowercased member name, so
`#minRowHeights` never resolves and `#minrowheights` does.

Leave unlinked whatever has no reference page - theme tokens, CSS class names, TypeScript type names,
external APIs such as `Intl.NumberFormat`, object keys that are not API members, and wrapper package
names. A link to a page that does not document the name is worse than no link.

Run `npm run docs:validate-changelog-links` to list the candidates and to catch an `@/api/` link
whose file or anchor cannot resolve. It is report-only, and its candidate set is a heuristic, so judge
each finding rather than applying it blindly. It sees options, hooks, plugin classes, and `Core`
members; **it does not see plugin methods**, because a bare `collapseAll()` belongs to two plugins and
only the sentence says which, so link those by hand.

The link cannot come from the `.changelogs/*.json` entry instead. `bin/changelog` renders an entry
title verbatim into four destinations, and only the docs page resolves `@/api/` links: on GitHub the
root `CHANGELOG.md` and the release body render a link to a literal `@/api/...` path, and the
version-comparison UI drops the link and keeps the text. An entry title that needs a docs link uses
an absolute `https://handsontable.com/docs/...` URL. Full rule: `.changelogs/README.md`.

---

## 2.8 Trademark Notices

- Pages mentioning "Excel" must include the Microsoft trademark disclaimer.
- Pages also mentioning "Google Sheets" use the expanded disclaimer.
- Add the disclaimer in a callout or footnote at the bottom of the page.

---

## 2.9 Sidebar Registration

Register new pages in `content/guides/sidebar.js`. A page not registered there will not appear in navigation.

A page's sidebar badge (**New** / **Updated**) is driven by the `menuTag` frontmatter field and expires through its `menuTagVersion` stamp (see Section 2.6), not by `sidebar.js`.

---

## 2.10 Checklist Before Submitting a Docs PR

Copy and complete this checklist in your PR description:

```markdown
## Docs PR checklist

- [ ] `type:` field added to frontmatter (tutorial | how-to | reference | explanation)
- [ ] Page uses the correct Diátaxis template for its type
- [ ] Title matches Diátaxis naming convention for its type
  - Tutorial: verb phrase ("Build X", "Create X")
  - How-to: starts with "How to ..."
  - Reference: component or API name
  - Explanation: starts with "Understanding ..."
- [ ] Intro paragraph states: what, for whom, and what outcome the reader gains
- [ ] No banned placeholder data (foo, bar, A1, Column1, etc.)
- [ ] All example data is domain-realistic and internally consistent
- [ ] All code blocks have language tags (```javascript, ```typescript, etc.)
- [ ] No `var` in code examples; uses `const` / `let`
- [ ] All examples carry the commented-out `licenseKey` placeholder (2.5), never a key value
- [ ] Heading hierarchy is correct (no skipped levels, e.g., H2 → H4)
- [ ] Headings and the frontmatter `title:` use sentence case
- [ ] Active voice and second person ("you") used throughout
- [ ] Where the page names the product, the first prose mention and `description:` say `Handsontable DataGrid`; later mentions, generic references, code, and API names keep `Handsontable`
- [ ] No banned words: simply, just, easy, straightforward, note that, please
- [ ] Tutorials and how-tos have a Prerequisites section
- [ ] Tutorials have "What you learned" and "Next steps" sections
- [ ] How-tos have a "Result" section
- [ ] New page registered in `content/guides/sidebar.js`
- [ ] `menuTag: new` only on a new page for a new feature, `menuTag: updated` only for a change the reader acts on (2.6); no `menuTagVersion` written by hand
- [ ] `addedIn: "X.Y.Z"` set when the page documents a feature introduced in 14.0.0 or later (see 2.6)
- [ ] Microsoft trademark disclaimer added where "Excel" is mentioned
- [ ] TypeScript example exists; JS generated via `npm run docs:code-examples:generate-js`
- [ ] `[skip changelog]` in PR body (docs changes don't need changelog entries)
```

---

## 2.11 Redirects and Deployment

**Production, staging, and PR previews are all served by Cloudflare Pages.** Netlify has been fully removed - see `README-DEPLOYMENT.md` for the current platform table.

When you rename a page's `permalink` (or remove a page), add a redirect rule to `cloudflare/_worker.js` - the **sole**, hand-maintained authority for every redirect rule. Cloudflare Pages ignores `_redirects` when a `_worker.js` is present. Add old-slug-to-new-slug exact-path entries to its `CROSS_FRAMEWORK_PAGES` map (matched before the static-asset fallthrough), one per framework prefix. Never point a `:major.:minor` versioned wildcard at the new slug; that wildcard matches frozen older versions where the page still lives at the old slug.

Only versions from 9.0 up are deployed, and worker rule 12b sends every older version's URL to the current docs. The floor is declared twice - `OLDEST_DEPLOYED_DOCS_MAJOR` in `cloudflare/_worker.js` and `MIN_DOCS_VERSION` in `src/lib/docs-versions.mjs` (the version list of the dropdown and of the deploy scripts) - so raise both together, or the dropped versions answer 404 or stay in the dropdown (`cloudflare/README.md`).

`docker/redirects-autogenerated.conf` is build-generated (`# DO NOT EDIT`) and only normalizes versions; `docker/redirects.conf` is for ancient slug families. Neither serves production. Full detail: `README-DEPLOYMENT.md` ("Redirects").

`_worker.js` also sends the site's `Content-Security-Policy` header (`CONTENT_SECURITY_POLICY`), and production sends the same one. A recipe or example that loads a third-party webfont needs the font's host in `font-src`, not only the stylesheet's host in `style-src` -- otherwise the `@font-face` file is blocked and the icons or text render blank in every framework tab. Pin each such host with a worker test next to the existing CSP directive tests in `cloudflare/__tests__/_worker.test.mjs` (the Tabler icons recipe's `https://cdn.jsdelivr.net` is the example). A recipe whose example calls a third-party API with `fetch()` needs that API's origin in `connect-src` the same way, or every framework tab renders an empty grid: pin it with a `connect-src` test (the OData recipe's `https://services.odata.org` is the example). The docs sync never ports part of a commit: one that touches `docs/cloudflare/**` or an `AGENTS.md` is listed as "mixed" and skipped whole (`.github/scripts/lib/docs-sync/paths.mjs`), so the recipe stays behind with its CSP line. Hand-port both together, or land the CSP change first and ship the recipe in a content-only pull request.

### The version dropdown list is one shared file, and a bad build breaks every version

Every deployed docs version, current and frozen, fills its version dropdown from the live `https://handsontable.com/docs/data/common.json` (`VersionsDropdown.astro` fetches it in the browser). Each production deploy overwrites that file with the one its own build wrote, so a single bad build strips the older versions from all of them (DEV-4146: after the 18.1.3 deploy every dropdown listed only 18.1). `commonJsonIntegration()` in `astro.config.mjs` writes it from the GitHub release list, and `buildVersionList()` in `src/lib/docs-versions.mjs` builds that list.

- **A good file lists every minor from the latest down to 9.0, each with its patches.** The one-version fallback (`versions: ["<local minor>"]`, `versionsWithPatches: [["<minor>", ["<local patch>"]]]`) is the sign of a failed fetch. Check a deploy with `curl https://handsontable.com/docs/data/common.json` and count `versions`.
- **The request is authenticated with `GITHUB_TOKEN`.** With a token it is a GraphQL query, which returns tag names only and pages. Without one it is the anonymous REST list: every release body (about 600 KB), one page, and the runner IP's limit of about 60 requests per hour. The deploy script (`deploy/getListOrPreviousVersions.mjs`) reads its list through the same module, and its history records "Premature close" failures of an earlier REST call on Actions runners. The cause of the 18.1.3 failure is not recorded, because the old fallback logged nothing. Every workflow step that builds the docs (`docs-production.yml` "Docker build", `docs-staging.yml` "Build docs", `docs-visual-tests.yml` "Build documentation") sets `GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}`; a new build step needs the same. The default token is enough, no GitHub App.
- **A production build (`BUILD_MODE=production`, RC staging included) fails when the list cannot be read.** `fetchReleaseTags()` times out each attempt after 15 seconds and tries each page five times, except after a 401, which it does not retry. The build also fails when the list never reaches 9.0. With a token the query reads up to five pages of 100 releases and stops once a page ends below 9.0 (so a page boundary inside the 9.0 patches does not drop any). Without one it reads a single page: on 2026-11-23 9.0.0 sat within the first 100 releases with about 44 to spare, prereleases included. The deploy script exits non-zero in the same case. Any other build warns (`[common-json] Release list unavailable`) and writes the local version only, so a local build without a network keeps working.
- **Tests:** `src/lib/__tests__/docs-versions.test.mjs` runs `buildVersionList()` in both modes, covers the grouping, the retry, the paging, the token header, and the floor, and checks that the build-done hook (`createCommonJsonHooks()`) awaits the write. It also pins the three workflow steps and the calls in `astro.config.mjs`. `deploy/__tests__/getListOrPreviousVersions.test.mjs` runs the deploy script against a stubbed `fetch`.
- **Frozen branches:** only the latest `prod-docs/*` branch, the one that builds the latest version, needs the fix, and `prod-docs/19.0` and `prod-docs/18.1` both carry it (the workflow, `astro.config.mjs`, `docs-versions.mjs`, and `deploy/getListOrPreviousVersions.mjs`, which imports it). The live file comes from the latest version's image (`deploy/build_current_version.sh` copies `docs` out of `v$LATEST_VERSION`), so a rebuild of an older `prod-docs/*` branch does not overwrite it. The deploy scripts and the workflow's deploy job run from the latest branch only (next section), so an older branch needs none of them.

### Production deploys run from the latest prod-docs branch

Every production deploy assembles all versions from their GHCR images, so the scripts in `deploy/`, `cloudflare/_worker.js`, and the deploy job of `docs-production.yml` decide what the live site serves. They used to run from the checkout of whichever `prod-docs/*` branch was pushed, so a hotfix push to an older branch redeployed the site without any assembly change that branch lacked. Now they always run from the **latest** branch, the highest stable release minor.

- **What runs where.** A push to `prod-docs/<major>.<minor>` runs four jobs. `image` builds and pushes that branch's own image (`prod-docs/latest` and a `deploy-only` or `dry-run` dispatch skip it). `resolve` finds the latest branch from the GitHub release list with the rule of `resolveReleaseVersions()` (stable tags only, minors compared as numbers). On the latest branch, `deploy` assembles and publishes. On any other branch, `delegate` runs `gh workflow run docs-production.yml --ref prod-docs/<latest> -f deploy-only=true` and prints the run it started, so the deploy happens on the latest branch's workflow file. When `gh` prints no run URL, the step summary names the newest `workflow_dispatch` run on that branch as a best-effort guess, which can be another dispatch. `delegate` and `deploy` carry their own `!cancelled() && needs.resolve.result == 'success'`: `image` is skipped on every `deploy-only` and `dry-run` run, and GitHub applies a skip to every job further down the `needs` chain unless the job's condition has a status function, so without it every delegated deploy would end as a green, skipped run. `delegate` also requires a `prod-docs/` ref, so a manual dispatch on `develop` or a feature branch cannot hand a production deploy over. Only `deploy` holds the Cloudflare and Algolia secrets, and it fails closed twice: its first step fails unless `GITHUB_REF_NAME` is the resolved latest branch, and "Verify the assembled latest version matches this branch", after the assembly, fails when the assembly resolved another latest version (`deploy/LATEST_DOCS_VERSION`) than the branch, for example after a release published between the two reads. A dry run skips both. The older branch's run ends green once GitHub accepts the dispatch, so a failed deploy shows only in the dispatched run on the latest branch.
- **One deploy at a time.** `deploy` uses the group `docs-production-deploy` with `cancel-in-progress: false`, so a second run waits and a cancelled run cannot stop between the wrangler upload and the Algolia crawl. GitHub keeps one pending run per group, and a newer pending run replaces an older one. That loses nothing, because every deploy assembles from the GHCR images. `image` cancels a superseded build per ref. Nothing cancels at the workflow level.
- **`deploy-only`** (manual dispatch input) skips the image build. Use it to redeploy from the images already in GHCR, for example after a worker fix on the latest branch.
- **`dry-run`** (manual dispatch input) skips the image build, runs the assembly and the worker step, uploads a review sample as the `docs-production-dry-run` artifact (3 days: `file-listing.tsv` with the path and size of every assembled file, the HTML of versions 9.0, 12.4, 14.6, 17.0, 17.1, and 18.1 with the `_old-docs-notice` assets, the latest version's root `index.html` and `404.html`, and `_worker.js`, because the whole site is too large), and skips `ensureProject`, wrangler, and Algolia. It works on any ref, including a pull request branch that is no `prod-docs/*` branch, and uses its own concurrency group, so it never waits for production. The assembly pulls real GHCR images and is large.
- **Release cut.** The new `prod-docs/<major>.<minor>` branch inherits the workflow from its source, so it needs no edit. The old latest branch resolves the new latest on its next push and delegates.
- **A change to the deploy reaches production on the latest branch only.** A broken workflow file there blocks every deploy, so test a change with `dry-run` on the pull request branch first.
- **One-time picks.** An older branch can only delegate once its workflow file has the `resolve` and `delegate` jobs, and the dispatch fails with HTTP 422 when the latest branch's file lacks the `deploy-only` input. So pick the change in this order, each with a go: `prod-docs/19.0` first (the full file plus the deploy scripts), then 18.1, 18.0, and 17.1. On those older branches keep the `image` job and its `runs-on` (the branch's own runner pin), and replace everything from the assembly to Algolia with `resolve` and `delegate`. `prod-docs/17.1` also moves its image registry from `docker.pkg.github.com` to `ghcr.io`, or a 17.1 content fix never reaches the live 17.1 pages. Branches 9.0 to 17.0 cannot reach Cloudflare and are left alone.
- **Tests:** `.github/scripts/__tests__/docs-production-deploy.test.mjs` (root `test:tooling`) pins the secrets, permissions, concurrency, job conditions (including the status function of `delegate` and `deploy` and the `prod-docs/` guard), the dry-run skips and the artifact sample, and runs the real scripts: the resolver against a stubbed `gh`, both fail-closed checks, every job's `if:` evaluated over a table of runs (push to the latest or an older branch, a failed image, `deploy-only`, `dry-run`, a dispatch on `develop`, a cancelled run), and `build_current_version.sh` against stubbed `docker` and `node`, which pins the asset install before the first injection, the injection after each version's rewrite and canonical strip, and that a failure warns and goes on. `docs-production-registry.test.mjs` pins `ghcr.io` for every login.

### Content-type overrides and the agent files (rule 18b, llms.txt)

Worker rule 18b is the first rule in `_worker.js` that is neither a redirect nor a mocked response: it re-serves a 200 static asset with a different `Content-Type`. It exists because Pages assigns `.md` assets `text/markdown`, which OpenAI's web-search fetch tool refuses; the Markdown twins under `/docs/_md/` and `/docs/llms*.txt` are re-served as `text/plain`. A new override belongs in that rule, or in a sibling placed right beside it - below rule 18a and above the static-asset fallback (rule 19), so the redirect rules keep matching first - never in a redirect map.

`/docs/llms.txt` and `/docs/llms-full.txt` are generated by `markdownRoutesIntegration()` in `astro.config.mjs` from the builders in `src/llms.mjs`, and their structure is coupled to the sidebar's own IA: section labels become llms.txt headings, and `buildLlmsSections()` matches the `'API reference'`, `'Policy'`, and `'Migration guides'` labels by name. Renaming a sidebar section label, or adding a sidebar source that `buildAllSidebars()` does not return, changes these published, crawler-facing files - `src/scripts/__tests__/llms.test.mjs` pins the labels and the output shape.

### The example dependencies are lockfile-pinned, and production lags develop

The interactive grids rendered directly on a docs page are built from `docs/package.json`. That is a **third** copy of every example dependency, separate from the `handsontable` npm package (which carries its own `hyperformula` devDependency into `handsontable.full.js`) and from the demos.handsontable.com runner (which has its own `package.json`). Fixing one fixes neither of the others – check all three when a report names a version.

A caret range does not track new releases. `pnpm-lock.yaml` pins the resolved version, so `"hyperformula": "^3.2.0"` still resolved to 3.3.0 a month after 3.4.0 shipped (DEV-2826: the page-freeze fix never reached the site). To move one, raise the specifier's floor in `docs/package.json`, then run `pnpm install --lockfile-only` from the repository root. The lockfile diff must be the two lines in the `docs:` importer and nothing else – see the lockfile-float entry in `.ai/CI.md` for why a wider diff is a problem.

`docs-production.yml` builds each image from its own `prod-docs/**` branch and installs with `--frozen-lockfile` (the deploy job does too, on the latest branch), so develop is not what the live site serves, and `publish.yml` never regenerates the lockfile at a release cut. A bump on develop protects the next cut only. To fix what a user sees today, repeat the change on the live `prod-docs/<major>.<minor>` branch. Redo the edit there rather than cherry-picking the lockfile hunk: an older branch usually has no package or snapshot stanza for the new version at all, so applying the importer hunk by itself leaves an invalid lockfile. Copy both stanzas across too, then validate with `pnpm install --lockfile-only --frozen-lockfile`.

### Getting a content fix to the live site

Land it on `develop` first. A workflow (`docs-sync.yml`, run on weekdays at
05:00 UTC and on manual dispatch; script
`.github/scripts/docs-sync.mjs`) ports **content-only** commits (`docs/content/**`,
`docs/public/img/**`) to the highest `prod-docs/<major>.<minor>` through one pull
request, `docs-sync/prod-docs-<major>.<minor>` → `prod-docs/<major>.<minor>`. An
LLM decides per commit whether the change applies to the released version; the
pull request body lists every decision with its reason. Merge it and
`docs-production.yml` deploys.

- A commit that also touches tooling, source, or agent docs is **not** split; it is
  listed under "mixed" for a hand port. Keep content fixes in their own pull request
  when they should reach the live site.
- Override the classifier with a label on the **source** pull request:
  `docs-sync: include` or `docs-sync: skip`. The sync pull request itself carries
  the `docs-sync` label.
- Set the repository variable `DOCS_SYNC_REVIEWERS` (comma-separated GitHub logins)
  to have the workflow request review on the sync pull request automatically.
- Never commit to a `docs-sync/*` branch by hand unless you mean to pause the bot:
  it stops rebuilding the branch while it carries a commit it did not make.
- Hand cherry-picks stay allowed (tooling, urgent fixes). Keep the `(#<n>)` in the
  squash subject; that is how the sync recognizes the change as already ported.
- Run it locally: `node .github/scripts/docs-sync.mjs --dry-run --no-llm` needs only
  `gh auth`; drop `--no-llm` with `LITELLM_BASE_URL`, `LITELLM_API_KEY`,
  `DOCS_SYNC_MODEL` set to exercise the classifier. Two optional repository
  variables tune it per provider: `DOCS_SYNC_TEMPERATURE` pins the sampling
  temperature (leave it unset to use the model's own default -- required for a
  reasoning-tier model that rejects any non-default temperature), and
  `DOCS_SYNC_JSON_MODE` (on by default) can be set to off for a model that
  rejects `response_format`. Add `--skip-lint` on a machine
  without the docs toolchain installed. The script checks out the sync branch in
  the checkout it runs in and restores your branch afterwards, so run it from a
  clean checkout or a worktree, never with uncommitted changes.

### Frozen versions get the old-docs notice at deploy time

Frozen versions 9.0 to 18.1 are served from images that are never rebuilt, so they cannot carry the banner and popup of `PageTitle.astro` (2.30). The deploy adds them to the copied files instead. `deploy/build_current_version.sh` calls `node injectOldDocsNotice.mjs <versionDir> <version> <latestVersion>` for every frozen version, after `rewriteVersionedPaths.mjs` and `stripCanonicalLinks.mjs` (the asset URL must not get a version prefix), and `--install-assets <docsDir>` once before the version loop, so no page links an asset that is missing; when the install fails, no version is injected. A version that is not older than the latest is skipped, and a malformed version argument throws (`^\d+\.\d+$`, the format of `common.json`).

- **What it injects.** One `<div id="hot-old-docs-banner">` (an accent-tinted `role="note"` bar: the sentence, "See what changed", "Switch to X.Y"), a stylesheet link and a deferred script in `<head>`, and `<template id="hot-old-docs-dialog-template">` before `</body>`. The script clones the template into a native `<dialog>` and opens it with `showModal()`. The versions and the framework prefix are baked into the banner's `data-*` attributes, and the script re-reads the prefix from `location.pathname` on every route. "See what changed" links to `changes-between-versions/?from=<v>&to=<latest>`, which renders for 9.0 and 12.0 on the live site, so the button shows for every version.
- **Assets are content-hashed.** `assets/old-docs-notice.js` and `.css` are copied once to `docs/docs/_old-docs-notice/notice.<sha256-10>.js|css`. The CDN caches by URL, so a hash replaces a `?v=` query: a changed asset gets a new URL, which keeps the edge and the browser from pairing new HTML with an old script. A new Pages deployment does not keep the previous deployment's hashed files, so a stale cached page requests files that now answer 404 and shows no notice, or an unstyled one, until it is reloaded. The worker's `'self'` and `'unsafe-inline'` CSP allows both, and the path falls through to `env.ASSETS` (rule 19).
- **Per generation.** The anchor differs, so the injector skips a page that has none instead of guessing.
  - **VuePress 1.x (9.0 to 12.0 flat paths; 12.1 to 14.0; 14.1 to 16.2; 17.0).** Needs `<div id="app"` and `<main class="page"` or `<main class="page api"` (every API page from 9.0 to 17.0). The banner goes **before `<div id="app"`**, staged: `data-staged` and `inert`, visually hidden. The script moves it into `main.page` before `.theme-default-content` and adds `html.hot-old-docs-ready`, and only then does the CSS hide the old banner (`main.page > .page-top`, `.version-alert`), so a page where the script never runs keeps its old banner. VuePress error shells (`id="app"`, no `main.page`) are skipped.
  - **Astro/Starlight (17.1, 18.0, 18.1).** Needs `id="_top"` and the old `<aside id="hot-newer-version-banner">...</aside>`, which the new banner replaces in place (sliced in, so `$` in the markup is safe). A build of a later develop writes that banner as `<div id="hot-newer-version-banner" role="note">` with divs inside it, so the end is found by counting the opening and closing tags of the same name from the start tag, never by the first closing tag. A banner that never closes leaves the page untouched. The frozen bundles null-guard that id and the `hot-newer-version-link` link, so removing the aside is safe.
- **Never edit static HTML inside VuePress `#app`.** The page component hydrates the server-rendered markup by position, so a node added inside `#app` before hydration is matched to a virtual node and breaks `$router.push` (the page stops updating). Nodes outside `#app` survive, and so does a node moved into `main.page` after hydration. So the script moves the banner only once `#app.__vue__` exists **and** `main.page.__vue__` is set (the page component hydrates later, when its lazy chunk arrives; moving earlier made the banner take over the content element on 14.1 to 17.0 in about one load in two). It then re-places the banner after every route change (`$router.afterEach`), on a mutation observer for 5 seconds, and on `resize` (it copies the content's margins, padding, and `max-width`, which differ per generation). A route with no `main.page` (the 404 layout) drops the banner with the page and restores it on the way back.
- **Storage and skip rules are shared with `PageTitle.astro` (2.30).** Key `hot-newer-version-dismissed`, value `{ "<current>-><latest>": <closedAtMs> }`, `DISMISS_DAYS = 7`, pruning of old pairs and pairs for another latest, unreadable values count as empty, a future time counts as not dismissed, storage may throw. The popup does not open when a control has the focus, when Cookiebot is present with no `CookieConsent` cookie and `hasResponse === false`, under `navigator.webdriver`, or without `showModal`. It runs after the window `load` event (so Cookiebot has run) and, on VuePress, after the app is hydrated. The script locks the page scroll with `html.hot-old-docs-scroll-lock` (never `:has()`), and adds `html.hot-old-docs-scroll-lock--gutter` (`scrollbar-gutter: stable`) only when `window.innerWidth > document.documentElement.clientWidth`, so a page with overlay scrollbars does not shift. Both classes come off on close. A change to the contract here goes into `PageTitle.astro` in the same change, and the other way round.
- **CSS isolation.** Every rule sits under `.hot-old-docs.hot-old-docs` (specificity 0,2,0) with its own reset, and colors come from custom properties set per theme (`html.theme-dark`, `html[data-theme='dark']`). The VuePress theme sets `!important` margins and padding on `h2` (an anchor-offset trick), so the popup title repeats its own with `!important`; a new heading-level element in the popup needs the same. The header comment of `old-docs-notice.css` lists the measured contrast (4.5:1 for text, 3:1 for control edges), so rerun a check against a frozen page after a color change.
- **A failure never blocks a content deploy, and a page is never half-written.** The notice is cosmetic, so `build_current_version.sh` wraps the per-version injection and `--install-assets` in `if !` and prints `::warning::` with the version, then goes on. The assets are installed before the loop, and a failed install skips the injection of every version, so they all keep their old banner: a VuePress page's staged banner is hidden by the installed stylesheet alone, and a page injected without it would show the bare banner above `#app`. `injectOldDocsNotice.mjs` writes each page and each asset to a `<file>.<pid>.tmp` sibling and renames it over the target, so a crash leaves a page either untouched or complete.
- **Skip markers (idempotent).** A page that already holds `hot-newer-version-dialog-template` (a current build, which has the real popup) or `id="hot-old-docs-banner"` (injected before) is left byte-identical, so a rerun changes nothing.
- **Tests.** `deploy/__tests__/injectOldDocsNotice.test.mjs` runs the injector over `deploy/__tests__/fixtures/old-docs-notice/` (one trimmed real page per generation, plus a VuePress API page, a VuePress 404 shell, and a develop-shaped `<div>` banner with nested divs) and pins the anchors, the untouched `#app` slice, idempotency, hashed assets, per-path framework prefix, escaping, the version checks, that a failed temp write leaves the page untouched, and that every stylesheet rule hiding a VuePress page's old banner is gated on `html.hot-old-docs-ready`. `deploy/__tests__/oldDocsNoticeScript.test.mjs` runs the asset in `node:vm` against a fake DOM for the dismissal logic, the scroll gutter, the skip rules, and the VuePress placement. `cloudflare/__tests__/_worker.test.mjs` pins that the hashed asset paths reach `env.ASSETS` with no redirect, with and without a `docs_fw` cookie. Both run under `npm run docs:test:plugins`. They cannot see a real hydration, so a change to the placement needs the browser check: route the real `https://handsontable.com/docs/<version>/...` page through `injectIntoPage()` in Playwright (with `navigator.webdriver` hidden and a `CookieConsent` cookie), then assert one visible banner, a hidden old banner, `$router.push` still updating the H1, and the popup's open, Escape, and dark mode. Run it a few times: the hydration race passed on the first run before it was fixed.

---

## 2.12 Content Pipeline and Dev-Server Memory (DEV-1991)

The custom loader (`src/plugins/framework-loader.mjs`) renders every source page once per framework (JS/React/Angular/Vue) at content-sync time. Astro's dev server materializes the entire `.astro/data-store.json` in memory several times over on the first page request, so **the data store must stay small**:

- Each entry's rendered HTML is written to `.astro/rendered-html/<id>.html`; the store holds only a `<!--hot-rendered:<id>-->` marker, which `src/middleware.ts` swaps for the file content (per request in dev, at prerender time in builds). Do not store large blobs (rendered HTML, raw bodies) in the data store.
- Expressive Code's per-token inline styles are interned into classes by `src/plugins/ec-token-styles.mjs`; the matching stylesheet is `src/styles/ec-token-classes.css`. After changing the map, regenerate the CSS with the command documented in that module (a unit test fails when they drift).
- Both `.astro/data-store.json` and `.astro/rendered-html/` are derived caches — reset them together with `rm -rf .astro`. Never delete one without the other.
- `npm run dev` must work with the default Node heap. Do not add `NODE_OPTIONS=--max-old-space-size` workarounds; shrink the data store instead.
- **The initial content load must yield to the event loop after each file** (`yieldToEventLoop()` in `framework-loader.mjs`). Rendering a page awaits microtasks and sync file reads only, so a load that never yields holds the event loop for more than a minute. Since Astro 7.3.3, `astro dev` compiles its server app in the background through a Vite module-runner call with a 60-second timeout. A blocked loop makes that call fail once with `Failed to create the dev server app: transport invoke timed out after 60000ms`, Astro never retries it, and every page request then hangs with nothing in the log. Since Astro 7.4, a config restart runs the content sync again, so touching `astro.config.mjs` no longer recovers the server. Because the load yields, a content file can change while it runs, so the loader attaches its watcher handlers before the load and applies the queued changes after it. `framework-loader.test.mjs` pins the yield and the queued change.
- Plugin unit tests run with `node --test src/plugins/__tests__/*.test.mjs`.
- **`::: tip|warning|danger|note` asides are converted to raw HTML by `convertAsideBlocks()`, not parsed as markdown.** Each one renders as `<div role="note">` named by its title (`aria-label`), never as `<aside>`: an `<aside>` is a complementary landmark, so a page with several callouts would list "Tip" in its landmarks once per callout. A hand-written callout in a page or an example follows the same markup. Inline code, links, and bold work (`aside-inline-markdown.mjs`). A fenced code block (three or more backticks or tildes, indented by up to three spaces) is the one block that stays markdown: `buildAsideContent()` emits it between blank lines so the renderer highlights it, and splits the text around it into one `<p>` per paragraph. An unclosed fence is closed at the end of the aside, so it cannot swallow the closing markup. Lists and tables inside an aside are not converted, and a line that is only `:::` inside a fence still ends the aside, so do not show a container example inside an aside's fence. A new case needs a test in `framework-loader.test.mjs`; the real-renderer one pins that the aside markup stays out of the `<pre>`.

### Starting the dev server from an agent session

`npm run dev` dies with `Dev server failed to start within 30s.` and exit 1 in every agent session, and the message is a lie - nothing in the config is broken. Astro 7's `astro dev` calls `isRunByAgent()`, and on a hit it force-enables **background mode**: it spawns a detached child, polls for that child's lock file for 30 seconds, then SIGTERMs the child and exits non-zero. This docs config never boots that fast, so the wrapper always kills a server that was on its way up. Run the server process itself instead:

```bash
ASTRO_DEV_BACKGROUND=1 npx astro dev
```

That env var is what the spawned child receives, so setting it makes the foreground process *be* the server and skips the timeout wrapper entirely. Do not raise the timeout (it is hardcoded in `astro/dist/cli/dev/background.js`) and do not conclude the config is at fault.

### The dev server 500s in a fresh worktree until the core CSS exists

Every page returns HTTP 500 with `[postcss] ENOENT: no such file or directory, open '../../../handsontable/styles/handsontable.min.css'`. `src/styles/handsontable-import.css` imports the **built** stylesheet from the core package, and `git worktree` materializes tracked files only, so a new worktree has no `handsontable/styles/`. Build the core package, or copy `handsontable/styles/` in from a checkout that already has it. Then **restart the dev server** - postcss caches the resolution failure, so a running server keeps 500ing after the file appears.

The framework examples have the same trap one layer up, and it reads as a network failure rather than a missing build. Pages load, JavaScript examples render, but **every** React and Vue example on the page fails with `[hot-example] JSX failed: ... TypeError: Failed to fetch dynamically imported module` - including examples nobody touched, which is the tell. The server log says what is really wrong: `Failed to resolve import "@handsontable/react-wrapper"`. The docs site links the wrappers from the workspace, and their `main`/`module` entries point at build output (`commonjs/`, `es/`) that a new worktree does not have. Build them (`npm run build --prefix wrappers/react-wrapper`, `--prefix wrappers/vue3`; the Angular examples need `wrappers/angular-wrapper/dist`), after the core build they compile against, then restart the dev server as above.

---

## 2.13 Example-Runner Error Handling

`src/scripts/example-runner.ts` catches every example failure so one broken example cannot take a page down. Two rules keep that from hiding real crashes (Sentry HANDSONTABLE-DOCS-20K) or leaking unhandled rejections (HANDSONTABLE-DOCS-1FX):

- **Every caught example failure goes through `reportExampleError()`** from `src/lib/example-error-reporting.mjs`. That module owns the drop list - failed chunk fetches, errors carrying `cause.handsontable` (core `throwWithCause()`), the expected `HTTP <status>` of the server-side data examples - plus deduplication by message and a cap of three forwarded failures per page load. Widen or narrow the drop list there, never at the call site. Sentry reaches the runner through the Loader Script (`window.Sentry`), whose deferred `<script>` tag precedes the bundled Head scripts, so the queueing stub exists by the time the runner runs; a blocked CDN request degrades to no report.
- **A framework runtime (`react`, `vue`, `zone.js`, `@angular/compiler`) must only be imported inside `loadRuntime()`.** A bare `await import(...)` there escapes every try/catch as an unhandled rejection and leaves each example of that framework stuck on its loading shimmer forever. `loadRuntime()` returns `null` on failure, and the group is marked with `markFailed()` - the only place that shows a reader-visible notice (`.hot-example-error`). Per-example failures keep the silent `markLoaded()` degradation, because some examples render nothing by design.

Guards for both rules live in `src/lib/__tests__/example-error-reporting.test.mjs` (run by `npm run docs:test:plugins`).

### The two-layer drop policy

`reportExampleError()` only sees failures the runner **caught**. Anything raised outside our try/catch - Astro's own island hydration, for one - reaches Sentry through `onerror`/`onunhandledrejection` and can only be filtered in the `beforeSend` hook inlined in `astro.config.mjs` (`window.sentryOnLoad`). When triage says "expected noise", ask which layer the event actually travels through before editing a drop list; a rule added to the wrong layer changes nothing in production.

The two layers overlap on failed dynamic imports of content-hashed `_astro/*.js` chunks - stale cached HTML, offline readers, blocking extensions. Two phrase lists must stay in step: `isChunkLoadError()` in `src/lib/example-error-reporting.mjs` and `chunkLoadFailures` in the `beforeSend` hook. `src/scripts/docs-assistant-bootstrap.ts` keeps no list and no reload of its own - its imports go through Vite's preload helper, so the `Head.astro` guard reloads for it, and a second guard reloaded twice per failure. Each engine words the failure differently (Chrome `Failed to fetch dynamically imported module`, Firefox `error loading dynamically imported module`, Safari `Importing a module script failed`), so a one-engine list silently keeps filing issues from the other engines.

Neither layer reaches a frozen version build under `/docs/<major>.<minor>/`. `deploy/build_previous_versions.sh` copies each archived version out of its own Docker image and patches only its links and its canonical tag (`deploy/rewriteVersionedPaths.mjs`, `deploy/injectBannerTopCss.mjs`, `deploy/stripCanonicalLinks.mjs`), so those pages run the `beforeSend` and the bundles that shipped at their release - a rule added on `develop` today never appears there. Check a Sentry issue's `url` tag before writing a filter for it: when the events come from a versioned path, the only mechanism that drops them is a **Sentry project-level inbound filter on the message** (server-side, so frozen HTML is irrelevant), and the group belongs in `ignored`/`archived forever`, never `resolved` - the archived page is live, so a resolve auto-regresses. Example: HANDSONTABLE-DOCS-1FM mixes both, 11 of 18 events on current recipe pages (which the hook does filter) and 1 on `/docs/17.1/`, still calling the `http://localhost:3000/tickets` its bundle was built with.

One exception is fixable in our code: a frozen Astro image (>= 17.1) whose URLs miss the version segment - for example Vite's preload helper asking for `/docs/_astro/*.css` instead of `/docs/17.1/_astro/*.css` ("Unable to preload CSS", HANDSONTABLE-DOCS-22T). Fix it at assemble time in `deploy/rewriteVersionedPaths.mjs`, which post-processes each frozen build before deploy (see `README-DEPLOYMENT.md`), not in `Head.astro` or `beforeSend` - neither ever reaches a frozen image.

The same gap exists one branch away: production docs build from `prod-docs/<major>.<minor>`, which receives content through the docs sync and tooling through hand cherry-picks. `prod-docs/18.1` carries `sentryOnLoad` and the `Head.astro` guards, but only in the version that was last cherry-picked there, so a rule added on `develop` is inert in production until its own cherry-pick lands - say so when reporting that a filter is done.

**The Sentry `release` is `handsontable-docs@<core version>` and exists on the live site only.** Two gates keep other deploys out, because `develop` carries the next version in `handsontable/package.json` and a deploy that is not live would file its events under a release that real readers report too. At build time, `resolveSentryRelease()` in `src/lib/sentry-release.mjs` returns `null` unless `BUILD_MODE=production`. At runtime, the inline `sentryOnLoad` script (`var release = ...`) uses the value only when `window.location.hostname` is `handsontable.com` or `www.handsontable.com`. The second gate is needed because RC staging of a release branch builds with `BUILD_MODE=production` too, but is served from `rc-<version>.handsontable-docs-staging.pages.dev`. It reaches the live site through the same hand cherry-pick as the filters above, and never reaches a frozen `/docs/<major>.<minor>/` build. The release names a version, not a deploy: every docs rebuild of one core version shares it, and a hotfixed older line serves its own core version. Setting a release makes the Sentry SDK track sessions (two `session` envelopes per page load on the Loader's SDK 7.120.4), so production feeds Release Health. Nothing sets an `environment` or uploads sourcemaps, so frames stay minified.

**Never cancel a `vite:preloadError` for a failed `import()`.** Vite fires that event both for a CSS preload failure and for a rejected `import()` (`baseModule().catch(handlePreloadError)` in its preload helper), and a cancelled event makes the helper *return* instead of throw - so the import resolves to `undefined` and the caller crashes on `.default` (Sentry HANDSONTABLE-DOCS-24F, -24P, -246). The reload guard in `Head.astro` cancels only payloads starting `Unable to preload CSS`, where the module itself still loads; every other failure reloads but keeps rejecting, so the chunk-load filters above see it.

Errors raised entirely inside Google Tag Manager (every frame `gtm.js`, `gtag/js`, or `<anonymous>` - the code a Custom HTML tag injects) come from tags in the externally managed GTM container that call globals the docs never load (`jQuery`, `$`, `_cio`, `ym`, ...). `beforeSend` drops them only when at least one frame is a real `gtm.js`/`gtag/js` frame - an all-`<anonymous>` stack has no owner and stays visible. The real fix is in the GTM container. One first-party frame keeps the event.

`beforeSend` also drops every `Script error.` (Sentry HANDSONTABLE-DOCS-24A, -245, -247): the browser strips message, file, and stack from an error thrown by a cross-origin script loaded without CORS, so the report cannot be attributed.

Gate any rule that is expected noise only in one place (a recipe page with no backend, a demo without a server) on the page URL, so the same failure stays visible everywhere else.

Regression tests for the hook live in `src/scripts/__tests__/sentry-before-send.test.mjs`; it evaluates the script exactly as inlined, so every drop rule needs both a drops-it and a keeps-the-real-thing case.

---

## 2.14 Patching Starlight's Custom Elements

Starlight's custom elements assign their methods as **class fields** (`private init = (): void => {...}`), not as prototype methods. An own instance property never reaches the prototype, so `customElements.get('starlight-toc').prototype.init` is `undefined` and any prototype patch silently no-ops. A guard written that way looks correct in review, passes locally, and fixes nothing in production - that is exactly how the `:has()` table-of-contents guard stayed dead for two months (Sentry HANDSONTABLE-DOCS-1GA).

To patch such an element, intercept `customElements.define` in an `is:inline` head script and wrap the method on `this` right after `super()`. Two rules:

- **Cover every registered name.** `mobile-starlight-toc` (`components/MobileTableOfContents.astro`) extends the same `StarlightTOC` class but registers separately, so it needs its own wrap.
- **Subclass with `class extends`,** which keeps statics reachable through the prototype chain and keeps `instanceof` true for the original constructor. The browser reads `observedAttributes` off whatever constructor the registry holds, and it upgrades elements against it.

Wrapping after `super()` works because the base constructor only *schedules* the method through `requestIdleCallback`, and that callback reads `this.init` when it fires.

The install does not need a re-entry flag today. The site does not use `<ClientRouter />`, and Astro's swap logic keys executed scripts by `textContent` (`detectScriptExecuted()` in `astro/dist/transitions/swap-functions.js`), so an unchanged inline head script never runs twice. Add one if either of those stops holding.

The patched `define` returns early when the name is already registered, so a second evaluation of a module that registers an element is a no-op instead of a `NotSupportedError` (Sentry HANDSONTABLE-DOCS-22D). This applies to every name, not only the guarded tags.

The live guard is in `src/components/Head.astro`; its regression test is `src/components/__tests__/head-starlight-toc-has-guard.test.mjs`, which extracts the shipped script, asserts `Head.astro` holds exactly one guard script, and runs the guard against a double that replicates the class-field shape. It runs under `npm run docs:test:plugins`. Any claim that such a patch works needs a browser check of the *instance* property, not just the absence of a local error.

Unrelated to this: `src/plugins/replace-has-selectors.mjs` and `src/plugins/has-fallback-runtime.mjs` rewrite `:has()` in **stylesheets** for performance. They do not touch selector strings passed to `querySelectorAll` inside third-party bundles.

---

## 2.15 Cascade layers in the docs CSS

Starlight puts its own styles in cascade sublayers - `starlight.base`, `starlight.reset`, `starlight.core`, `starlight.content`, `starlight.components`, `starlight.utils`, in that order - and `starlight.reset` carries `* { margin: 0 }` while `starlight.content` carries the markdown spacing (`--sl-content-gap-y`). Later layers beat earlier ones regardless of specificity, so if `reset` ends up after `content`, every gap between paragraphs, code blocks, lists and asides collapses to zero on every page. Unlayered rules (most of `src/styles/base/typography.css`) beat all layers, so headings keep their margins and the breakage reads as "the prose is cramped" rather than "the CSS is broken" (DEV-2742).

Two things establish that order, and both matter:

- **`src/styles/custom.css` opens with an `@layer` statement** listing all six sublayers plus `rapide`. Keep it first in the file. Starlight ships the same statement in `@astrojs/starlight/style/layers.css`, but that copy is inert: the `customCss` stylesheets are bundled ahead of Starlight's own, so by the time `layers.css` appears the layers it names are already established.
- **Position decides whether a statement does anything.** Astro's `astro:css-target-lowering` plugin runs each emitted stylesheet through lightningcss, which resolves an `@layer a, b;` statement by physically reordering the blocks that follow it, then drops the statement. A statement that lands *after* a block for a layer it names cannot reorder that layer, so lightningcss drops it and changes nothing. Never expect to find the statement in `dist/_astro/*.css` - the invariant that ships is the order of the `@layer` blocks.

So an `@layer starlight.<name>` block in a docs stylesheet (`src/styles/**`) or in a component `<style>` block (`src/components/*.astro`) is only safe while `custom.css` lists that layer. Adding one that it does not list makes that layer's first appearance land wherever the bundler happens to put it.

**Not every markdown block can prove the order.** An unlayered docs override beats every layer, a broken order included, so a block that carries one is blind to this class of bug. Fenced code blocks are the case in point: #13409 gave them the interactive examples' block margin through an unlayered `.sl-markdown-content .expressive-code { margin-block: 2rem }` in `src/styles/components/code.css`, and their gap holds at 32px with the layers in the wrong order, while `p + p` and `p + ul` collapse to 0. So `tests/markdownProseSpacing.spec.ts` asserts two different things: the paragraph and list cases are the backstop, and the code block case pins the docs' own 2rem decision. Keep at least one assertion there on a block the layered rule still spaces, and check which rule wins - the Styles pane names the layer, and `CSS.getMatchedStylesForNode` over CDP prints it - before you read a gap assertion as a layer-order guard.

Both halves are guarded, on three different triggers - know which one you are relying on:

| Guard | What it checks | Runs |
|---|---|---|
| `src/lib/__tests__/cascade-layer-order.test.mjs` | the authoring rules: statement first, full order, no undeclared layer anywhere in the docs CSS | every PR, via `docs.yml`'s `plugins` job (`npm run docs:test:plugins`) |
| `scripts/validate-layer-order.mjs` | the built pages' stylesheets in document order (links and inline `<style>`), failing when the block order deviates | `npm run build`, after `astro build` - so every same-repo PR through the `preview` job, but **not** on a fork or Dependabot PR, where `preview` is guarded off |
| `tests/markdownProseSpacing.spec.ts` | the reader-visible gap on a built page | every docs PR, via `docs.yml`'s `functional` job (`npx playwright test --project=functional` against the preview) - report-only for one sprint, so a failure lands in the job summary and the `docs-functional-report` artifact, not in a red check (section 2.18) |

So the spec is a backstop, not a gate, until the `functional` job's `continue-on-error` is flipped off. The first two are what actually hold the line on a normal PR.

---

## 2.16 A guide page can be partly generated, and the frontmatter does not say so

`docs/content/**` is hand-written prose *except* inside marker comment pairs. A generator owns
everything between the markers and rewrites it from a source outside `docs/`, so an edit made there
is silently discarded on the generator's next run. Nothing in the page's frontmatter, and nothing at
the top of the file, warns you: the markers can sit hundreds of lines down, and the generated block
reads like ordinary Markdown.

**Before editing any guide page, grep it for `:start -->`.** If the line you want to change sits
between a `:start` and an `:end` marker, edit the generator's source instead, then re-run the
generator and commit its output.

The pages in this shape today:

| Page | Markers | Edit instead | Regenerate with |
|---|---|---|---|
| `guides/configuration/configuration-option-levels/configuration-option-levels.md` | `<!-- option-levels:start -->` / `<!-- option-levels:end -->` | levels: the `@configScope` tag on the option in `handsontable/src/dataMap/metaManager/metaSchema.ts`; Notes column: the `NOTES` map in `handsontable/scripts/utils/option-levels.js` | `npm run generate:option-levels --prefix handsontable` |
| `guides/getting-started/license-key/license-key.md` | `<!-- license-tiers:start -->` / `<!-- license-tiers:end -->` | the feature-to-tier matrix: the `tiers` of each sold entry in the feature manifest sources (`feature.json`, `features.json`) and the tier names in `handsontable/src/featureManifest/tiers.json`; the row names: the `name` of each entry, prefixed by `toMatrixName()`; the layout: `renderTierMatrix()`, both in `handsontable/scripts/utils/feature-manifest.js` | `npm run generate:feature-manifest --prefix handsontable` |

The tier matrix is checked twice: by `should keep the committed generated files in sync with the sources` in
`handsontable/test/__tests__/featureManifest.unit.js`, and by `scripts/__tests__/license-tiers-matrix.test.mjs` in the
root `test:tooling`, which runs on a pull request that changes only the page. The rows name features, never ids, and
the prose around the block names no tier's contents; a change to a tier is a manifest source edit.

The option-levels page has more traps, and each costs a red pipeline:

- **The levels and the Notes column have different sources.** The `@configScope` tag is levels-only
  by design, so prose caveats live in the `NOTES` map in the generator's utility, not in
  `metaSchema.ts`. Adding a sub-option that is grid-level only means editing `NOTES`, not the schema.
- **A hand-edit inside the block can be byte-identical to what the generator produces and still fail
  the build.** `handsontable/test/__tests__/optionLevels.unit.js` compares the committed page against
  the generator's output *computed from the source*, so the page matching is not enough — the source
  has to carry the change too. Run `npm run test:unit --prefix handsontable --
  --testPathPattern=optionLevels` to prove you got it right.
- **The generator writes `option-levels.json` beside the page, and commit both — but only the page
  is fully guarded.** The JSON case in that test file asserts `total`, `levels`, and each option's
  `name` and `levels`; it never reads `note`. So a `NOTES`-only change committed to the page with a
  stale JSON passes the suite green. Re-run the generator rather than hand-editing either file, and
  if you want the gap closed, add `payload.options.map(o => o.note)` to that assertion.

---

## 2.17 Naming third-party utility iframes for accessibility

Marketing scripts inject utility iframes with no `title`, which axe and Lighthouse flag under `frame-title` and screen readers announce as an empty frame (DEV-63). An `is:inline` guard in `src/components/Head.astro` (a sibling of the Starlight TOC guard in §2.14 - same head-script pattern, different subject) gives each an accessible name once it appears: Headway's changelog panel (`#HW_frame`) and the Visual Website Optimizer communication proxy (`#_vwo_communication_proxy`). The scripts inject asynchronously - Headway through a deferred CDN script, VWO through a tag inside the externally managed Google Tag Manager container, so `#_vwo_communication_proxy` never appears on a non-production build - so the guard uses a `MutationObserver`. Two rules:

- **`title` names a frame; `aria-hidden` removes it.** They are different remediations. A frame that is real UI when shown (`#HW_frame` is the changelog panel) gets a `title` only - `aria-hidden="true"` on it would hide a working feature, and `aria-hidden` over a cross-origin frame you cannot inspect also risks the `aria-hidden-focus` violation. Only a genuinely contentless, never-displayed frame (`#_vwo_communication_proxy`) also gets `aria-hidden="true"` + `tabindex="-1"`.
- **Bound the observer, then re-arm on consent.** It disconnects once every target is patched, but a target may never appear (a blocker kills the scripts, declined consent stops the VWO tag, and VWO never appears off production), so a `setTimeout` deadline also disconnects it - a `childList`+`subtree` observer left live for the whole page churns a MutationRecord on every DOM change. The VWO tag inside GTM fires only after analytics consent and its proxy injects asynchronously after that, which can outlast the initial deadline, so the guard re-arms (re-observes with a fresh deadline) on Cookiebot's `CookiebotOnAccept` event - do not just widen the timer.

The regression test is `src/components/__tests__/head-hidden-iframe-a11y.test.mjs`, which extracts the shipped script and runs it against a fake DOM that injects the iframes asynchronously (run under `npm run docs:test:plugins`).

## 2.18 Visual tests have a real baseline in R2, and a missing golden fails on CI

`tests/visualDocs.spec.ts` takes one full-page screenshot per guide page in `tests/paths.js` for each of
the four frameworks – 441 as of 2026-09-14 – and compares each with `toHaveScreenshot` at a `maxDiffPixelRatio` of
0.01, or 0.05 for the pages listed in `pathsNeedingMoreTolerance`. Chromium only, against `BASE_URL`
(`http://localhost:4321/docs` by default; on CI the pull request's Cloudflare preview). The functional
specs (`tests/*.spec.ts` other than `visualDocs`) share its `testDir`.

Until DEV-2860 the suite's baseline was not a baseline, and it passed by construction:

1. **The goldens came from `actions/cache`, keyed on `github.ref` with a `refs/heads/develop` restore key
   that nothing ever saved.** `develop.yml` never ran the docs suite, and GitHub scopes a pull request's
   cache to that pull request, so the only possible hit was the same pull request's earlier commit. Commit 2
   was compared against commit 1, never against develop (observed on PR #13440, 2026-09-08).
2. **On a miss the workflow ran `playwright test --update-snapshots`,** wrote whatever the preview rendered
   as the goldens, passed, and posted nothing. Playwright's default `updateSnapshots: 'missing'` does the
   same thing silently for any single missing golden even without the flag – a false green.
3. **The suite ran on one pull request in the three weeks before 2026-09-14** (the `run-docs-visual` label
   was applied to two). On #13440 it reported 61 failures, the label was removed to escape the red, and the
   61 accepted differences were recorded nowhere. The eleven functional specs, living in the same `testDir`,
   only ever ran under that label.

The fix reuses the core suite's contract (`visual-tests/AGENTS.md`, "Comparison and approval"): probe →
compare → gate → comment → environment approval, in the same R2 bucket, with the baseline seeded from the
develop staging deploy.

### Where the goldens live

Bucket `handsontable-visual`, public at `https://visual.handsontable.com`, the same three secrets as
`visual.yml` (`R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_ACCOUNT_ID`):

| Key | Holds |
|---|---|
| `docs/base/<branch>/screenshots/**` | the golden PNGs – the `tests/test-artifacts/screenshots/` tree, paths like `visualDocs.spec.ts/js-introduction.png` |
| `docs/base/<branch>/out.json` | the baseline's manifest; what the probe reads |
| `docs/pr-<number>/<sha>/results/**` | one pull request run's Playwright HTML report (static – `index.html` plus `data/`, served from the CDN) |
| `docs/pr-<number>/<sha>/out.json` | that run's manifest |

`pr-cleanup.yml`'s `purge-visual-screenshots` deletes `docs/pr-<number>/` when the pull request closes. A
`Docs Visual Tests` dispatch publishes under `docs/dispatch/<branch>/<run_id>`, which nothing purges –
retention there is the bucket's business. `visual.handsontable.com` sits behind a CDN that caches PNGs for
four hours (`out.json` is not cached), so `curl -H 'Cache-Control: no-cache' '<url>?cb=$RANDOM'` before
concluding anything from a golden you read back.

### The contract

- **One implementation, two callers.** `.github/actions/docs-visual-run/action.yml` is a composite action
  with `mode: compare | seed`. `docs.yml`'s `visual` job calls it in `compare` mode against the pull
  request's preview with `base-key: docs/base/${{ github.base_ref }}` and
  `actual-key: docs/pr-<number>/<sha>`; `docs-visual-seed.yml` and `docs-visual-tests.yml` (dispatch only)
  call it in `seed` mode with `actual-key` equal to `base-key`. The caller passes the R2 secrets as inputs –
  a composite action cannot read `secrets` – and there is no `actions/cache` anywhere.
- **The probe never guesses.** `curl -I` on `https://visual.handsontable.com/<base-key>/out.json`: 2xx →
  compare; 404 → `DOCS_VISUAL_BOOTSTRAP=true`; anything else → exit 1. On bootstrap a same-repo pull request
  renders the baseline and seeds it itself (`bootstrap` verdict), and the next seed overwrites it. Otherwise
  `aws s3 sync` brings the goldens into `tests/test-artifacts/screenshots/` and `find` writes their list to
  `tests/test-artifacts/baseline.txt` – that list is how a deletion is detected.
- **A missing golden fails on CI.** `playwright.config.ts` sets `updateSnapshots: isCI ? 'none' : 'missing'`:
  on CI a test without a golden fails with "A snapshot doesn't exist at …" instead of writing one and
  passing; locally the old behavior stays. This is the rule of DEV-2860. The compare step runs with
  `continue-on-error: true` – a failing test is a visual difference, and the gate reports it, not the step.
  The seed step (`--update-snapshots`) does fail on a test failure: a seed with holes must not land, and a
  seed whose manifest is empty is refused (a blank `out.json` would make the probe return 200 forever).
- **Every `toHaveScreenshot` test declares its golden.** On CI the config adds a JSON reporter
  (`tests/test-artifacts/report.json`), and `tests/lib/visual-manifest.mjs` (CLI
  `tests/scripts/visual-manifest.mjs compare | seed`) maps that report to the reg-suit `out.json` the core
  gate already reads. It finds a test's golden through a `snapshot` annotation, so the first statement of a
  visual test body must be
  `test.info().annotations.push({ type: 'snapshot', description: 'visualDocs.spec.ts/<name>.png' })` –
  before `test.fixme()`, so a fixme'd page still declares its golden and never reads as deleted.
  **`<name>` must be sanitized the way Playwright sanitizes it**, because Playwright writes the file
  and the annotation only names it: `snapshotPath()` puts the argument through `sanitizeForFilePath`
  before substituting `{arg}`, turning every character outside `[\w-]` into `-`. The 35
  `migration-from-X.Y-to-Z.0` pages are the ones this bites – they land on disk as
  `migration-from-X-Y-to-Z-0.png`, and an annotation that kept the dots names a file that does not
  exist, so each reads as a deleted golden plus a new render and the verdict is `changed` forever
  with nothing to fix. The spec builds the name already sanitized; `docs-visual-baseline.test.mjs`
  derives the expected key from the template and checks it against every slug in `paths.js`. Measured
  on @playwright/test 1.61.1 – 1.45 did not sanitize here, so a Playwright bump can move this. Buckets:
  `expected` and `flaky` → passed; `unexpected` → new when an error says the snapshot doesn't exist, failed
  otherwise; `skipped` → declared but uncounted; a baseline path that no test declares → deleted. A test
  without the annotation is ignored. Tests: `tests/lib/__tests__/visual-manifest.test.mjs`, in the root
  `npm run test:tooling`.
- **The verdict, the comment, and the approval are the core gate's, relabeled.**
  `visual-tests/scripts/visual-gate.mjs` runs with `VISUAL_GATE_DIR=tests/test-artifacts`,
  `VISUAL_GATE_TITLE='Docs visual tests'`, `VISUAL_GATE_ENVIRONMENT=docs-visual-approval`,
  `VISUAL_GATE_ARTIFACT=docs-visual-report`, and `VISUAL_GATE_REPORT_PATH=results/index.html`. It writes
  `comment.md` – posted as the sticky comment `docs-visual-tests` on same-repo runs and mirrored to the job
  summary – and the `verdict` and `report-url` outputs: `clean`, `changed`, `bootstrap`, or `error` (no
  manifest, so a run that died reads "could not compare" and reds the job). On `changed`, `docs.yml`'s
  `approve` job waits on the **`docs-visual-approval` environment**: a reviewer approves or rejects the
  pending deployment on the run page, and "View deployment" opens the report at
  `https://visual.handsontable.com/docs/pr-<number>/<sha>/results/index.html`. Approval is per run and
  all-or-nothing, and the job fails closed – it asserts an approval through the approvals API – so **the
  environment must exist with required reviewers before the first docs pull request with differences
  runs**, or that pull request is stuck red until an admin creates it.
- **The baseline is seeded from the staging deploy, by the deploy's own URL.**
  `.github/workflows/docs-visual-seed.yml` chains (`workflow_run`) on a successful push run of
  `Docs Staging Deployment` and seeds `docs/base/<branch>` from exactly what that run deployed. Not from
  the branch alias (`https://handsontable-docs-staging.pages.dev/docs` for develop,
  `https://rc-x-y-z.handsontable-docs-staging.pages.dev/docs` for a release): an alias moves with the next
  deploy, and on 2026-09-18 a seed rendered from 12:08 to 12:20 while the next deploy took the alias at
  12:18, which wrote a baseline mixed from two deploys. `docs-staging.yml` instead reads the deploy's own
  URL, `https://<hash>.handsontable-docs-staging.pages.dev`, from wrangler's structured output
  (`WRANGLER_OUTPUT_FILE_PATH`, the `pages-deploy-detailed` entry) and uploads it with the commit it was
  built from as a `docs-staging-deploy` artifact (push and dispatch runs, kept 30 days). The seed downloads
  the record of the run that triggered it, refuses a record for any other commit, checks out that commit so
  the spec matches the deployed pages, and `aws s3 sync --delete`s the screenshots, so a page removed from
  `paths.js` leaves the baseline. A dispatch with `branch` seeds from the record of that branch's latest
  successful staging run; with no record there, it fails and says so. It never runs for a pull request's
  staging deploy. **A release branch cut before the record step must get it cherry-picked.** The seed's
  copy on develop is the one that runs, but a release branch's staging deploy runs that branch's own
  `docs-staging.yml`, so until the `Record the deploy's own URL for the docs visual seed` and `Upload the
  deploy record` steps are on it, its staging runs leave no record and every seed of it fails (and posts
  to Slack once), with an error naming the commit whose `docs-staging.yml` lacks them. As of 2026-09-28
  that is every `release/*` branch; `release/18.1.1` is the one still deploying. The `Docs Visual Tests`
  dispatch with `update-snapshots` is the other writer of `docs/base/<branch>`, and it has no fixed URL:
  it renders the environment it is given, and a deployed one (`dev.handsontable.com`) moves with the next
  deploy, so its check and its render can read two builds. To re-seed from one staging deploy, dispatch
  `Docs visual seed` with the branch instead. Its copy on the default branch is the one that runs, so a change to it is exercised only
  after merging – dispatch it to test that, or to re-seed by hand. **Known lag:** the staging deploy
  triggers on `docs/**` and `handsontable/package.json` only, so a core-only merge that changes grid
  rendering is not in the baseline until the next docs merge, and a docs pull request opened in that window
  reports develop's own grid change as its differences. Widening that trigger is a separate call; it costs
  a ~10-minute docs deploy per core merge.
- **A render that writes golden records checks the example grid layout, twice.** Between #13381
  (2026-09-18) and #13626 (2026-09-24) every `height: 'auto'` example grid rendered with a 0px
  `.ht_master .wtHolder`, 21 seeds wrote the blank grids into `docs/base/develop`, and a docs pull
  request's visual run then reported that all 437 screenshots matched. The facts live in
  `tests/lib/example-grid-layout.ts`: every example rendered a grid; its master holder has a height and,
  when the grid has body rows, is tall enough to show a whole one; it is no wider than the grid root; and
  the example's `overflow: hidden` wrapper cuts nothing off the root. Two checks read them:
  - **The fast check.** `tests/exampleGridLayout.spec.ts` covers five pages (`demo`, `grid-size`,
    `column-width`, `row-height`, `batch-operations`) in all four frameworks. The action's `Check that
    the example grids are laid out` step runs it right before `Render the baseline`, on the same
    condition (a seed, a re-seed dispatch, or a bootstrap), with `--fail-on-flaky-tests --retries=0`, and
    then checks the JSON report, because Playwright exits 0 when every test was skipped. A deploy broken
    everywhere fails there in seconds instead of after a full render.
  - **The authoritative check.** `Render the baseline` sets `DOCS_VISUAL_LAYOUT_GATE`, and then
    `tests/visualDocs.spec.ts` checks every page with examples on the same load it photographs, before the
    screenshot. The fast check sees one load per page: a grid that collapses on some loads can pass it,
    and a page shape outside its five is never visited. Neither can become a golden, because the load
    that is photographed is the load that is checked. A compare never sets the variable: a pull request
    is judged against the goldens, and gating it on layout would red every docs pull request whenever
    develop is broken.
  Either failure skips the seed, so the baseline does not move, and a refused pull request bootstrap says
  "no baseline created" instead of the core gate's "baseline created". So **a red seed can mean the deploy
  is broken**: read the report in the run's `docs-visual-report` artifact and fix the render. Never loosen
  a fact to let a seed through; a page that legitimately stops rendering a grid gets replaced in the fast
  check's list, not exempted. The "whole row" fact skips a grid with no body rows: a scan of all 445
  pages on the last deploy before #13381 (`caabcd21`, 2026-09-28) found nine pages with empty grids
  (`empty-data-state`, `loading`, `server-side-data`, `binding-to-data`), each with a healthy 30 to 300px
  holder, which failed every seed until then. With that rule the same scan passed every page. As of
  2026-09-25 the width facts fail on develop - #13381 also made the holder 33 to 35px wider than its root
  on 819 of the 976 example grids, and #13626 fixed only the height - so no develop seed lands until that
  is fixed. The fast check runs in the `functional` project on every docs pull request too.
- **A full-page capture collapses the viewport on Linux, and a golden that flips between two heights points
  here.** On Linux CI `page.screenshot({ fullPage: true })` shrinks the viewport to 1x1px for a moment (macOS
  does not), and the docs layout follows: every `.hot-example-preview` collapses to 33px and every grid root
  to 0px. A grid must come back from that unchanged. Until DEV-3460 it did not: AutoColumnSize measured in
  the 0px root, kept the wrapped widths, and `export-to-csv` grew by 240px in most renders, so its golden
  flipped between seeds (DEV-3458). `tests/captureLayoutStability.spec.ts` pins it on `export-to-csv` in all
  four frameworks with two tests each: one forces the collapse with `setViewportSize({ width: 1, height: 1 })`
  and fails on any OS, the other takes the visual suite's full-page captures, which collapse only on Linux
  and only in some renders. The file sets `retries: 0`, because a retry reports a render that went wrong once
  as flaky and passes it. Two rules follow. **Fix the grid, do not hold the layout in the spec**: a style
  that keeps the layout wide through the capture (a `min-width` on `html` does) also hides a grid that breaks
  in the collapse, which is the bug this spec exists to catch; the baseline test refuses a style injected
  into `visualDocs.spec.ts`. **A golden captured after a collapse moves when the artifact goes**: a baseline is
  only as true as its capture, and the next seed settles it. One collapse effect is not about column widths
  and is not fixed: `react-use-icons-in-cells` changes height after a forced collapse, with or without a
  layout hold.
- **A failed seed posts to Slack once per streak.** `docs-visual-seed.yml`'s `notify` job posts a failed
  automatic seed through the core seed's `SLACK_VISUAL_WEBHOOK_URL` (an absent secret skips it; a hand
  dispatch posts nothing). While a render stays broken every docs deploy fails its seed, so it posts only
  when the previous finished automatic seed of the same branch did not fail too. A failed hand dispatch
  does not start a streak, or trying a seed by hand would mute the first real breakage after it; any
  success ends one. The workflow's `run-name` carries the branch, which is how it finds those runs. `jq`
  builds the payload, so no branch name can break its JSON.
- **A compare dispatch on a branch with no baseline says "nothing to compare".** Only a pull request's
  compare seeds a missing baseline (the seed step's bootstrap arm), so a `Docs Visual Tests` compare there
  gets a `bootstrap` verdict naming the two ways to create one, not an error.
- **The visual project stays opt-in through the `run-docs-visual` label** – 441 full-page captures per run
  is the reason. Add the label and press "Re-run all jobs". Drop the label gate once the baseline has proven
  stable; the comment in `docs.yml`'s `visual` job marks the spot.
- **The functional specs run on every docs pull request, report-only for one sprint.**
  `playwright.config.ts` has two projects, `visual` (`visualDocs.spec.ts`) and `functional` (every other
  `*.spec.ts`); a bare `npx playwright test` still runs both. `docs.yml`'s `functional` job runs
  `--project=functional` against the preview with `continue-on-error: true`, writes one line with the
  counts to the job summary, and uploads `docs-functional-report` (7 days). After a sprint of green, flip
  `continue-on-error` off - and "green" means a run with a non-zero count, never the summary word alone.
  Two rules keep the count honest. **Every project collects `*.spec.ts` only** (the top-level `testMatch`
  in `playwright.config.ts`, so a project added later inherits it; `visual` narrows it further):
  Playwright's default also takes `*.test.*`, which imported the `node:test` files under
  `tests/lib/__tests__` (they belong to the root `npm run test:tooling`), one of them failed to load, and
  the whole collection aborted, so every functional run listed 0 tests while the summary read "failed" like
  any red spec. A `node:test` file stays `*.test.mjs`, and the pattern keeps it out. **Report-only covers a
  failing spec, not a run that never started**: the job's last step, `Check that the functional specs ran`,
  fails the job, and so blocks the merge, when `report.json` holds no test that ran. It reads only that count:
  a load error always shows as 0, and an error outside a test in a run that did run its specs stays
  report-only. It is not the seed's fast check (`Check that the example grids are laid out` in
  `docs-visual-run`), which also refuses any skipped test; keep the two apart, because matching either to
  the other loosens the seed gate or blocks a docs pull request over a `fixme`. A targeted run
  (`npx playwright test --project=functional <file>`) never showed the bug, because a file filter skips the
  files that break the load. To run the whole project by hand, point `BASE_URL` at a preview subdomain
  (`https://pr-<number>.handsontable-docs-staging.pages.dev/docs`), not the bare
  `https://handsontable-docs-staging.pages.dev/docs` alias: `demos.handsontable.com` allows framing only
  from `https://*.handsontable-docs-staging.pages.dev`, so on the alias every recipe that embeds a demo
  logs a `frame-ancestors` error and `recipeConsoleErrors.spec.ts` fails it (6 recipes).
- **`PASS_COOKIE` is for `https://dev.handsontable.com/docs` only.** The spec sets it as a cookie on that
  domain; Cloudflare previews and the staging deploys need none. Callers pass `secrets.PASS_COOKIE` through
  the action's `pass-cookie` input.
- **A fork pull request gets no docs visual run.** `docs.yml`'s `preview` job is fork-guarded (the deploy
  needs Cloudflare secrets) and `visual` needs it. The action's report publish and seed steps carry the
  canonical guard as well; `.github/scripts/__tests__/fork-guards.test.mjs` pins all three sites.

### Running locally

Unchanged: `npm run docs:visual-test:update-screenshot` writes the goldens under
`tests/test-artifacts/screenshots/` on the first run, and `npm run docs:visual-test` compares against them.
`BASE_URL` targets another environment; `tests/.env.example` lists the variables. Add `--project=visual` or
`--project=functional` to run one project (`npx playwright test --project=visual`). Local goldens are yours,
not the CI baseline: to compare against what CI compares against, sync
`s3://handsontable-visual/docs/base/develop/screenshots` into that directory with the R2 credentials first,
or read `https://visual.handsontable.com/docs/base/develop/out.json` (`actualItems`) to see what the
baseline holds.

To run the seed's layout check against a deploy, point `BASE_URL` at it:
`BASE_URL=https://handsontable-docs-staging.pages.dev/docs npx playwright test --project=functional exampleGridLayout.spec.ts`.
Every Cloudflare Pages deploy also keeps its own `https://<hash>.handsontable-docs-staging.pages.dev` URL,
printed in the log of the `Docs Staging Deployment` run that made it, so an older render can be checked
the same way – that is how the spec was proven red on the #13381 deploy and green on the one before it.

### Adding, removing, or breaking a page

- **A new page:** add it to `tests/paths.js`. The next seed – the staging deploy after your merge – writes
  its golden. Until then every pull request that renders it reports it as **new**, which is a `changed`
  verdict and needs the approval; that is expected, not a flake.
- **A removed or renamed page:** its golden reads as **deleted** on every pull request until the next seed
  reconciles the prefix.
- **A page that cannot be captured stably:** add its slug to `slugsToFix` (`test.fixme()`), as
  `column-filter` and `rows-sorting` are. The annotation is pushed first, so the golden stays declared and
  the page drops out of the count without reading as deleted.
- **Never add `{projectName}` to `snapshotPathTemplate`.** The template does not include the project name
  today; adding it re-keys every golden, which the next pull request reports as all of them new plus all of
  them deleted.

`.github/scripts/__tests__/docs-visual-baseline.test.mjs` pins the contract above against the config, the
spec, the action, and the workflows.

## 2.19 Plugin, Hooks, and BaseEditor API pages link to their guide

`content/api/*.md` is generated (gitignored) by `npm run docs:api`, so a hand edit there is lost. A plugin API page, and the `Hooks` and `BaseEditor` pages, open with one line, right after `[[toc]]`: `See the [<guide title>](@/guides/...md) guide for examples and configuration details.` The renderer (`scripts/jsdoc-convert/renderer/renderer.mjs`) adds it from the `apiGuideLinks` map in `scripts/jsdoc-convert/apiGuideLinks.mjs`, and reads the title from the guide's frontmatter (DEV-2809, extended by DEV-3426).

- **Add or change a link** by editing that map: `'<pluginName>.md': 'guides/<section>/<page>/<page>.md'`. A new plugin with a guide needs an entry; one without a guide gets none. One primary guide per page. A value is a path, or an array of paths when a feature has two real guides (`exportFile.md` has CSV and Excel); the renderer then writes one sentence per guide, so a single guide reads exactly as before. Do not also write a pointer to the same guide by hand in the class JSDoc of a mapped page (a `See ...` or `Read more ...` sentence, or a bullet that is only the link): the generated line is the one. A link with an anchor (`guide.md#section`), or a link inside a sentence about something else, is fine. The validator enforces this by scanning that class description (the block with `@class <Name>` in the plugin file; the first block of `core/hooks/constants.ts` for Hooks; `baseEditor.ts` for BaseEditor), so it fails in `npm run build` and in `docs:test:plugins`, which does not need `docs:api`. Class descriptions are not rendered into the generated page body, so the generated-page test cannot see them.
- **Plugins, `Hooks`, and `BaseEditor`.** The map keys are plugin directories plus `hooks.md` and `baseEditor.md` (`NON_PLUGIN_API_PAGES` in the validator). `Core` is skipped, and `Options` already links a guide from each option. The other editors are not mapped. A plugin with no guide goes in `unmappedPlugins` (same module), so every plugin directory is either mapped or listed on purpose.
- **The guide must be framework-neutral and have a `permalink`.** The loader builds every page that has a `permalink` for all four frameworks, so an `onlyFor` guide is not a dead link, but one API page serves every framework and the target would be missing from the other frameworks' navigation. A guide with no `permalink` is skipped by the loader, so its link would 404.
- **The gate is `npm run docs:validate-api-guide-links`.** `npm run build` runs it before `docs:api`, so a renamed guide fails with a readable message instead of an ENOENT from the generator. Unit tests are in `scripts/__tests__/validate-api-guide-links.test.mjs`, run by `docs:test:plugins`. It fails on a missing guide, a guide with no title or permalink, a guide missing from the sidebar, an `onlyFor` guide (array or string), a key that is neither a plugin directory nor `hooks.md`/`baseEditor.md` (so `core.md` fails), an empty guide array, every guide of an array that breaks a rule above, an `unmappedPlugins` name that is not a plugin directory, and a plugin directory that is neither mapped nor listed. It reads the sources and `content/guides` only, so it does not need `docs:api` first. The test that checks the generated `content/api/*.md` skips until `docs:api` has run, and fails on a missing or stale page after that.
- **Tooling, not content.** The map and the renderer are outside `docs/content/**`, so the docs sync does not port them to `prod-docs/*`. The line reaches the live site at the next prod-docs cut, or through a hand cherry-pick.

## 2.20 Accessibility claims have one source: `content/data/accessibility.json`

Every public accessibility claim - the target, the conformance report's version and date, the
tested screen readers and browsers, the known limitations - is written once, in
`content/data/accessibility.json`, and rendered everywhere else. Before the file existed the guide
said "meets WCAG 2.1 AA" under a report that judges WCAG 2.2 per criterion, a recipe targeted
"WCAG 2.1 AA compliance", three pages listed JAWS, which no audit has run, and the website had its
own copies of all of it. The approved public wording is **"targets WCAG 2.2 Level A and AA"**
(short form "targets WCAG 2.2 AA"), with a link to the report; never "meets", "compliant",
"conformance with", or "certified". A screen reader is named only when the file's matrix lists it
as tested.

### The shape

| Key | Holds | Rules |
|---|---|---|
| `target` | `standard`, `version`, `level`, `url`, and `wording.long` / `wording.short` | each wording starts with "targets" (the validator rejects anything else) |
| `report` | `title`, `version`, `date`, `slug`, `url`, `docsPath` (an `@/...md` link), `template`, `evaluatedProductVersion` (a string, or `null` while the report does not state it), `audit` (`auditor`, `period`, `coverage`), `next` (`version`, `status`, `scope`, or `null`) | `url` is the JavaScript docs URL; the READMEs derive their framework-prefixed form from `slug` |
| `matrix[]` | one entry per screen reader, version and platform: `name`, `version` (`null` only when `howTested` is `not-tested`), `platform`, `howTested[]`, optionally `browsers[]`, and on an automated entry `scenarios` with `unsupported[]` | `howTested` values: `audit` (the external audit in `report.audit`), `automated-nightly`, `manual-per-major`, `not-tested`; `not-tested` stands alone. An entry whose only value is `not-tested` records a decision and is never rendered - its name is what public text must not use. `browsers[]` names the browsers an entry was tested in when they are not the audit's (`browsers`), as an automated run's are (`["WebKit (Playwright)", "Chromium"]` for the VoiceOver nightly); the list and the table render them beside the platform, so the entry never reads as tested in the audit's browsers. A not-tested entry names none. `scenarios` (a positive integer) and `unsupported[]` (the reader primitives the run cannot drive, such as `read in`; empty when none) go together and only on an `automated-nightly` entry, so the report states what the run covered; nothing renders them yet, and `tests/lib/__tests__/screenreader-coverage.test.mjs` keeps both equal to the committed scenarios (`tests/AGENTS.md`, "Screen readers") |
| `browsers[]` | `name`, `version` (full) | sentences use the major version |
| `knownLimitations[]` | `id`, `text` (Markdown), `criteria[]` (WCAG numbers), `reportRef` (the report's own "Ref." column, such as `#2375`, or `null`) | ids are unique; the order is the rendered order. `reportRef` is not a GitHub issue number (`#2375` on GitHub is an unrelated issue), so it renders as "ref. #2375 in the report" |
| `notes` | `mobile`, `automation` | one sentence or two each; rendered verbatim |

`src/plugins/accessibility-data.mjs` is the only reader: `loadAccessibilityData()` validates the
shape (`validateAccessibilityData()`) and throws with the field's name, so a broken file fails the
docs build and the root tooling suite instead of rendering `undefined`.

### The consumers

- **Docs pages** read it through the `{{$a11y.<key>}}` template variables (`template-variables.mjs`,
  so all three pipelines resolve them). The keys are what `accessibilityTemplateValues()` returns:
  `target.name`, `target.level`, `target.long`, `target.short`, `target.url`, `target.link`,
  `report.title`, `report.version`, `report.date`, `report.url`, `report.docsPath`, `report.link`,
  `report.template`, `report.evaluatedProductVersion`, `report.auditor`, `report.auditPeriod`,
  `report.auditCoverage`, `report.next.version`, `report.next.status`, `report.next.scope`,
  `report.next.sentence`, `matrix.table`, `matrix.list`, `matrix.auditList`, `matrix.sentence`, `matrix.names`,
  `browsers.sentence`, `browsers.list`, `knownLimitations.list`, `notes.mobile`,
  `notes.automation`. An unknown key throws at build time. `report.next` may be `null` (no next
  version planned); the three `report.next.*` parts then render empty, and so does
  `report.next.sentence` ("Version 1.2 of this report is in preparation: ..."). Announce the next
  version with `report.next.sentence`, never by composing the parts, which would render
  "Version  is : .". A value may hold Markdown (a list, a table, an `@/...md` link), so put a list
  or table variable on a line of its own with blank lines around it, and keep it out of a
  `::: tip` aside: the loader converts asides to HTML before it substitutes template variables, so
  a variable holding Markdown inside an aside lands in already-emitted HTML. The values are cached
  until the data file's modification time changes, so the dev server picks up a data-file edit on
  the next page render, with no restart. The accessibility
  guide, the conformance report page, the ARIA recipe, and the Pikaday recipe use them; the
  tooling test requires the guide and the report page to render the target, the version, the date,
  and the matrix from them rather than from literals. The two pages render different matrices: the
  guide lists every tested entry (`matrix.list`), and the report lists only the entries the audit
  covered (`matrix.auditList`), because its evaluation methods name the sources of its verdicts and
  an automated run is not one until a report version cites it. The tooling test refuses
  `matrix.list` on the report page.
- **The READMEs** (root and the three wrappers) carry
  `[targets WCAG 2.2 AA](https://handsontable.com/docs/<prefix>/accessibility-conformance-report/)`
  next to their Accessibility feature link; the test derives the sentence and each README's prefix
  from the file. The unprefixed `/docs/accessibility-conformance-report/` 404s, so the root README
  uses the `javascript-data-grid` prefix, which `scripts/readme-check.mjs` accepts for it.
- **The website** (handsontable.com, a separate repository) copies
  `content/data/accessibility-website-strings.json`, which
  `npm run docs:export-accessibility-strings` writes from the data file (`websiteStrings()`). The
  export is committed and the tooling test fails when it is stale, so regenerate it in the same
  change as the data. The website's `src/content/data/accessibility.json` is that copy; the chip,
  the trust card, the solutions page, and the `llms.txt` line read it. The website composes its
  sentences from the export's fields; `strings` holds only `chip` and `trustCardLabel`.
- **The report generator** (the sibling task that replaces the report page with a generated
  international-edition VPAT) reads the same file: the version, the date, the evaluated product
  version, the matrix, and the known limitations are its inputs, and `report.next` is what the
  page announces until the next version is published.

### The gate

`scripts/accessibility-claims.mjs` (root `test:tooling`, through
`scripts/__tests__/accessibility-claims.test.mjs`; `node scripts/accessibility-claims.mjs` prints
the findings) scans `docs/content/**` (the pages, the data files, and the example sources they
embed; not the generated `api/`), the four READMEs, the core source under `handsontable/src` (its
JSDoc is the API reference), the website export, and the data file's own text: every value it
renders through `{{$a11y.<key>}}` and every `knownLimitations[].text`, each reported as
`docs/content/data/accessibility.json#<key>`. The data file itself is allowlisted, because its
matrix names the untested screen readers, and the pages hold only placeholders, so its values are
the only way its text gets checked. The rules flag:

- `WCAG 2.0` or `WCAG 2.1` in any spelling: spelled out as "Web Content Accessibility Guidelines",
  or with spaces, a hyphen, Markdown emphasis, `&nbsp;`, or "v"/"version" between the name and the
  number (`WCAG v2.1`, `WCAG-2.1`, `**WCAG** 2.1`). `WCAG 2.10` and `WCAG 2.1.1` pass.
- "meets ... WCAG", "conformance with WCAG", and the adjective after the name ("WCAG 2.2 AA
  compliant").
- The claim verbs "conforms to", "complies with", and "adheres to" WCAG.
- "compliant", "compliance", and "certified" in an accessibility sentence (a bare "508" or
  "Level AA" makes one).
- Any screen reader the matrix does not list as tested.

Every rule runs per line, and again per paragraph with the hard-wrapped lines joined: a line break
with its indentation and JSDoc star reads as one space, and a blank line ends the paragraph. So a
claim wrapped across lines (" * meets\n * WCAG 2.1") is caught and reported at the line where it
starts. Historical text keeps its wording through the allowlist in that script: the changelog pages,
the migration guides, and the version highlights. A new screen reader goes into
`SCREEN_READER_NAMES` there as well as into the matrix. Release blog posts live in the website
repository; a dated post keeps its text and gets an editor's note with `updatedDate`.

### Changing it

1. Edit `content/data/accessibility.json` (a new audit updates `matrix`, `browsers`, and
   `report.audit`; a new report version updates `report.version`, `report.date`, and
   `report.evaluatedProductVersion`, and moves `report.next` on).
2. Run `npm run docs:export-accessibility-strings` and commit the export.
3. Run `npm run test:tooling` at the root; copy the export into the website repository.

## 2.21 The keyboard shortcuts guide has an inventory in `tests/`

`guides/navigation/keyboard-shortcuts/keyboard-shortcuts.md` is read by the accessibility keyboard
walker. `tests/a11y/checks/keyboard-shortcuts.mjs` holds one entry per row of the guide's tables, named
by the section heading, the Windows keys, and the row's place among the rows of the same keys in that
section, and `tests/lib/__tests__/keyboard-walker.test.mjs` fails the required `tooling tests` check
when a row has no entry or an entry has no row. The gate is there so that no documented shortcut goes
unchecked.

- **A pull request that adds or removes a row, changes its Windows keys, or renames its section changes
  the inventory too:** a `probe` that presses the key (the format is in the file's header comment), or
  `notProbed` with the reason. Editing the action text or the macOS column needs nothing.
- **The docs sync carries content-only commits,** so a row change that ships with its inventory entry
  reaches `prod-docs/*` at the next cut or through a hand cherry-pick, like any tooling change.
- **The walker itself is report-only:** it presses every probe and reports what each key did, and a
  finding never fails a pull request. The rules are `tests/AGENTS.md`, "A11y: the checks beyond axe".

## 2.22 The Headway changelog bell is initialized once, by `src/lib/headway-bell.mjs`

`astro.config.mjs` loads Headway's `widget.js` on every page, and the header bell (`#headway-bell` in `components/Header.astro`) is its only anchor. `initHeadwayBell()` is the only caller of `Headway.init()`. The traps:

- **Never call `Headway.init()` a second time, and never define `HW_config`.** `init()` destroys the previous widget first and detaches its iframe, and a `hide()` in that window throws on `this.iframe.contentWindow` (Sentry HANDSONTABLE-DOCS-76 on the VuePress docs). `widget.js` also self-inits when `HW_config` exists, which would be a second init. The module guards with a window flag and with an existing `#HW_badge_cont`. Counting `.HW_frame_cont` cannot prove a single init, because a re-init removes the old one first: `tests/headwayBell.spec.ts` counts `Headway.init` calls instead.
- **One bell, moved between layouts.** `selector` is a single element, and the desktop and mobile header groups are each `display: none` in the other layout. The module moves the one button between the `data-headway-desktop-slot` and `data-headway-mobile-slot` slots on Starlight's `md` breakpoint, closes the panel first, and puts focus back on the bell when it had it (moving a focused element drops focus to `<body>`, and zooming to 200% crosses the breakpoint too). Do not add a second bell or re-init on resize. Widening the window hides the mobile group, and Chrome blurs the bell before the media query listener runs, so the module tracks focus from `focus` and `focusout` events (a blur from a bell with no box does not count) instead of reading `activeElement` at move time.
- **Every Headway callback runs in a `setTimeout`.** `onShowWidget` and `onHideWidget` lag the `show()`/`hide()` that caused them, so `aria-expanded` lags too. Code that needs the panel's state now reads `Headway.visible`, as the bell's Escape handler does. A Tab or Escape can land between `show()` and `onShowWidget`, so `onShowWidget` first checks that the panel is still open and that focus has not moved to the page, and closes it instead of pulling focus into the frame.
- **The panel's iframe does not close on Escape, and it sits at the end of `<body>`.** Opening the panel (by keyboard, mouse, or a screen reader's click) moves focus into `#HW_frame`. Two `.headway-focus-guard` spans around `#HW_frame_cont` catch Tab and Shift+Tab out of it: they close the panel and focus the bell. They are `position: fixed` and visually hidden, because a guard in the flow at the end of `<body>` scrolls the page there when it takes focus. Focus leaving the bell for anything but the frame closes the panel, so it never stays open over content that has focus. That check reads `document.activeElement` one task after `focusout`, not `relatedTarget`, which browsers report differently when focus enters a cross-origin frame. Headway itself sets `aria-hidden="true"` and `tabindex="-1"` on `#HW_frame` while the panel is closed and removes them when it opens - that is the widget, not a regression of §2.17.
- **`init()` waits for the window's `load` event.** It adds the panel's iframe at once, and an iframe added before `load` holds that event back until its own page answers. `Header.astro` starts the mobile navigation, the ToC and sidebar toggles, and both Ask AI buttons on `load`, so an early init leaves them dead for as long as `headway-widget.net` takes to answer, or to time out behind a proxy that drops it. The module starts at once when `document.readyState` is `complete`, otherwise from a one-time `load` listener, and only then waits for `widget.js` if it has not run. The bell is still placed in its slot before that.
- **`onShowWidget` fires from `toggle()` only, never from `show()`.** The bell opens the panel through Headway's `trigger`, which calls `toggle()`. Code that opens the panel with `show()` leaves `aria-expanded` at `false` and never moves focus into the frame. The unit-test fake follows the widget here.
- **The bell comes second in both header groups, after Ask AI (SU-1306), and narrows on small phones.** Desktop reads Ask AI, bell, theme, GitHub, language; mobile reads Ask AI, bell, search, theme, GitHub, hamburger. That order is a product decision. The bell shows only after the widget answers, so until then it keeps its slot with `visibility: hidden` (not `display: none`): it appears without moving Ask AI, and a blocked widget leaves one empty slot. Every mobile control is a bare 40px icon, which fits six beside the logo from about 390px. Below 24rem GitHub is hidden (the footer links it) and the rest narrow to 36px; below 21.875rem the bell is hidden too.
- **The seen-state dot is not drawn.** Headway turns the badge into a gray dot (`.HW_softHidden`, `#d4d4d4`) when nothing is unseen. It is 1.40:1 against the light header and says nothing the bell's name does not, so `Header.astro` sets `visibility: hidden` on it. The unread count keeps the accent color.
- **The dark theme paints `.HW_frame_cont` too.** The container behind the iframe is white and animates its height, so inverting only `.HW_frame` shows a white strip while the panel shrinks. `headway.css` sets the container to Headway's white after the same inversion.
- **The module titles `#HW_frame` right after `init()`.** The §2.17 head guard titles it too, but it stops watching 15 seconds after the head is parsed, and `widget.js` can arrive later on a slow connection.
- **Headway stops the bell's click.** Its `toggle()` calls `stopPropagation()`, so any control that closes on a bubble-phase `document` click stays open under the panel. That covers every outside-click closer, not only the header menus: `SupportDropdown.astro`, `VersionsDropdown.astro`, the example language menu in `public/example-tabs.js`, and `VersionSelector` in `VersionComparison.tsx` listen in the capture phase for that reason. A new control that closes on an outside click needs the same, and `tests/headwayBell.spec.ts` covers the two header menus.
- **The first click on a page without a consent cookie reaches its control only through `src/lib/cookiebot-first-click.mjs`.** Cookiebot's implied-consent listener (capture phase on `document`, active until the visitor has a response) stops the first click on any `<a>` or `<button>` and replays it as an untrusted click on the same node about two seconds later. Measured on the live docs: the Support menu, Ask AI, Search, and the theme picker all reacted at about 2.05 s, and a second click made meanwhile toggled the control twice. `Head.astro` installs the module at window capture, ahead of Cookiebot. When the click never reaches window bubble, was default-prevented, and `Cookiebot.hasResponse` turned true during the dispatch, the module dispatches it again at once and drops Cookiebot's late copy. It reads only the public `Cookiebot.hasResponse`.
  - **Links stay on Cookiebot's delay.** They still navigate about 2.2 s late, because a synthetic click on a link navigates and could cut Cookiebot's consent request short. A new `<button>` that navigates or submits a form on click has the same problem: make it a link.
  - **A programmatic click is dropped once.** For eight seconds after a replay, the first untrusted click on the replayed node is dropped, because Cookiebot's copy looks the same as one from page code (the `.click()` calls in `Header.astro` and `a11y-utils.ts` are the callers to keep in mind).
  - **Tests.** `tests/cookiebotFirstClick.spec.ts` stubs `uc.js` with the measured behavior and covers the path with no cookie. The other specs that click a header control still set the `CookieConsent` cookie, as `tests/headwayBell.spec.ts` does. Unit tests: `src/lib/__tests__/cookiebot-first-click.test.mjs`.
- **The Cookiebot banner's dark theme lives in `src/styles/components/cookiebot.css`.** The Cookiebot admin sets one fixed theme per configuration (the docs use the white one), and nothing in Cookiebot follows the page's theme switch, so switching the theme there is no fix (its `data-cbid` may also be shared with handsontable.com). The VuePress docs had their own `cookiebot.styl`, which the Astro migration dropped. Cookiebot attaches its CSS through `document.adoptedStyleSheets`, and an adopted sheet comes after every document stylesheet, so a docs rule with the same specificity loses.
  - **Every rule is Cookiebot's own selector behind `:root[data-theme='dark']`**, which adds (0,2,0) and wins without `!important`. It beats the copied rule, not every rule: a Cookiebot rule with more IDs that sets the same property needs its own copy (the right-to-left divider is one). `src/lib/__tests__/cookiebot-dark-theme.test.mjs` fails on a selector without the prefix.
  - **Keep the file unlayered.** A rule in any `@layer` loses to Cookiebot's unlayered sheet at any specificity. The same test fails on `@layer` in the file or on a `layer()` import.
  - **The colors are docs tokens,** so an open banner follows a theme switch. Links in running text are underlined in dark, because the dark link color stands under 3:1 from the text around it.
  - **Tests.** `tests/cookiebotBannerTheme.spec.ts` stubs `uc.js` with a copy of the template's rules, adopted the same way, and checks the contrast of the banner's text, buttons, tabs, toggles, scrollbar, and focus ring in the dark theme. In the light theme it checks only that the template's background, link color, and Allow all fill stay, with no underline added. The stub renders the main view and a few detail controls, so a Cookiebot selector rename in the details view goes unnoticed.
- **The visual suite blocks Headway.** The bell appears only after a round trip to `headway-widget.net` and shows a live unread count, so `tests/visualDocs.spec.ts` aborts `cdn.headwayapp.co` and `headway-widget.net` and captures the header without the bell. Keep that route if you touch the spec's `beforeEach`.
- **The CSP covers the widget as the account is configured today.** `script-src` lists `cdn.headwayapp.co` and `frame-src` lists `headway-widget.net`. Turning on Headway's "eyecatcher" option makes `widget.js` load `https://cdn.headwayapp.co/headway-animate.css`, which `style-src` does not list, so add the host there first.

`src/lib/` and `src/components/` are tooling, not content, so the docs sync does not port this to `prod-docs/*`: it reaches the live site at the next prod-docs cut or through a hand cherry-pick.

Unit tests: `src/lib/__tests__/headway-bell.test.mjs` (`npm run docs:test:plugins`), against a fake that defers callbacks the way the widget does. The real widget: `tests/headwayBell.spec.ts` (the `functional` project, run by the `functional` job in `.github/workflows/docs.yml` on a hosted runner against the PR preview). It skips when Headway is unreachable, which the job summary's skipped count shows, and the job runs only after the earlier gates are green.

## 2.23 Focus indicators use `--sl-color-focus-ring`, not the accent

Every focus indicator in the docs CSS (an `outline`, a `box-shadow`, or a `border-color` on `:focus`, `:focus-visible`, or `:focus-within`) uses `var(--sl-color-focus-ring)`, set in `src/styles/base/variables.css`. Dark: `#3b82f6` (Blue 300 of the brand palette). Light: the accent, `#1A42E8` (Blue 500). The dark accent (`#2856ea`) stands 2.98:1 against a callout background, under the 3:1 of WCAG 1.4.11, which is why the ring has its own color. `src/lib/__tests__/focus-ring-color.test.mjs` fails on a focus rule that uses `--sl-color-accent`, and checks the dark ring against the dark backgrounds. The reader-visible proof is the docs focus-contrast check: `HOT_A11Y_SITE=docs DOCS_A11Y_BASE_URL=http://localhost:<port>/docs npm --prefix tests run test:a11y-sites -- --project=docs-focus-contrast`.

## 2.24 Scrolling code blocks and tables are named Tab stops

A code block or a Markdown table wider than the content column must be scrollable from the keyboard, so `src/scripts/scrollable-blocks.ts` (loaded from `Head.astro`) makes it a focusable region while it overflows.

- **`tabindex="0"`, `role="region"`, and `aria-label` go on and off together.** A block that fits gets none: it is no Tab stop, and `aria-label` is not allowed on a `div` or `pre` with no role. Never set one of the three alone.
- **Expressive Code sets `tabindex` and `role` on an overflowing `pre` itself** (its `tabindex-js-module`), with no name. Our script makes the same decision from the same measurement (`scrollWidth > clientWidth`) and adds the name, so the two agree in either order. Do not patch Expressive Code.
- **Names are unique page-wide.** A name is `Code: <heading>` or `Table: <heading>`, from the nearest `h2`-`h6` before the block. Blocks that share it are numbered across the whole page in document order (`Code 2: How to migrate`), because migration guides repeat heading texts. Every block outside an example is counted, also one that fits, so a name does not change with the viewport. The rule is `src/lib/scrollable-block-names.mjs`.
- **Headings inside an example (`.hot-example`) are skipped**, the license dialog's heading included, and so are the controls a script adds inside an API heading (`.api-member-actions`).
- **The source code blocks of an example take no name and no number.** `.hot-example-code` scrolls, not the `pre` inside it (`interactive-example.css`), so such a `pre` never overflows. The script runs before `public/example-tabs.js` moves those blocks into `.hot-example`, so it finds them between the `.hot-example-code-start` and `.hot-example-code-end` markers, and by `.hot-example` after the move. A new control inside a heading goes on `HEADING_CONTROLS_SELECTOR`, or it ends up in every name below it.
- **Blocks are collected once, when the page loads.** A code block or table added later gets no name.
- **A scrolling container inside an example needs literal attributes in the example source**: `tabindex="0"` (`tabIndex={0}` in JSX), `role="region"`, and an `aria-label`, as the store dumps of the Redux, Vuex, and Pinia examples have. The script does not reach into an example's preview. Keep one scroller: no scrolling element inside another.
- **Tests:** `src/lib/__tests__/scrollable-block-names.test.mjs` (`npm run docs:test:plugins`) for the naming rule, and `tests/scrollableBlocksKeyboard.spec.ts` (the `functional` project) for the attributes, the arrow keys, and unique region names on built pages.

## 2.25 A scroll box under the fixed header needs its own `scroll-padding-top`

Starlight sets `scroll-padding-top` on `<html>` (the header height plus 1.5rem), so the page itself scrolls a focused element clear of the fixed header. A box that scrolls on its own does not inherit it. `.right-sidebar` (the "On this page" panel) is fixed from `top: 0` and pushes its content down with `padding-top: var(--sl-nav-height)`, so its top edge sits behind the header. Without its own `scroll-padding-top` (`src/styles/layout/page.css`), a link the panel has scrolled up behind the header counts as visible to the browser, and Shift+Tab focuses it there without scrolling, hidden (WCAG 2.4.11). The left `.sidebar-pane` starts at `top: var(--sl-nav-height)` and does not need it.

A new fixed or sticky panel that scrolls and starts under the header gets the same rule. `tests/keyboardFocusVisibility.spec.ts` pins the table of contents case and the code block copy button, which shows on `:focus-visible` as well as on hover (WCAG 2.4.7).

## 2.26 Every page has its own social preview image

Starlight emits `og:title`, `og:description`, and `twitter:card=summary_large_image`, but no image, so link previews on LinkedIn, Slack, and X show a blank card unless the site adds one. The VuePress-to-Starlight migration (#12195) dropped it with no failing check. Two modules own it now:

- **`src/lib/social-image.mjs` sets the tags.** `socialImageHead()` returns the entries of the cover (`public/handsontable-docs-cover.png`, "Read the docs"), which `astro.config.mjs` spreads into the Starlight `head` of the whole site. `withSocialCard()`, called by the content loader, adds the page's own entries, which replace the cover's. The landing pages and the 404 page keep the cover. A page that sets an `og:image` in its own frontmatter `head` gets no card. Set all six entries of `imageHead()` there: any you leave out keep the cover's value, so X would still show the cover.
- **`src/lib/social-card.mjs` draws the cards.** On `astro:build:done` it writes one JPEG per page to `dist/social/<slug>.jpg`: the cover's design with the frontmatter `title` as the headline and the last word in the selection box. The four frameworks share it. The dev server draws none.

What to know before you change it:

- **A title that does not fit gets the cover, with a build warning.** The font size steps down until the title fits its line cap (`SIZES`), so a normal title needs nothing. Look for `[social-cards]` in the build log, or for the warning on the run page.
- **The brand fonts are downloaded from `handsontable.com/fonts` at build time,** because this repository is public. Never commit them. When the download fails three times, every page gets the cover, and the build passes. The cards are part of the version's image, so rebuild that image to repair it: a `deploy-only` run does not. A page that shows the cover this way keeps the alt text with its own title, because the tags are written before the cards are drawn. If the website moves its font files, update `FONT_URLS`.
- **The title is drawn as glyph outlines** (`fontkitten`), because `sharp` resolves SVG text through the machine's fonts and ignores a font file on macOS. `fontkitten` has no kerning.
- **To change the design, replace two files together:** the cover in `public/`, and `src/assets/social-card-background.png`, which is the cover without its headline. The source is the "Docs ogg" frame of the "Branding-2026" Figma file; hide the headline layer to export the background. Then check `COLUMN`, `BOX`, and `SIZES`.
- **The size is declared by hand and checked.** The tests (`npm run docs:test:plugins`) read both files and fail when `SOCIAL_IMAGE` does not match them. Keep a ratio of about 1.91:1 to 2:1.
- **A page's entries are always the full group, `og:image` first.** Starlight appends page entries after the config's, and Open Graph reads a size as part of the `og:image` above it, so a partial group would leave the size tags on their own.
- **The URL is absolute,** because crawlers don't resolve a relative `og:image`, and a build always writes the production address. `docs-staging.yml` runs `deploy/pointSocialImagesAtDeploy.mjs` on the copy it deploys, so the tags of a pull request preview, of develop staging, and of RC staging point at that deploy, and a preview link shared on Slack shows its card.
- **A frozen version uses its own cards.** `deploy/rewriteVersionedPaths.mjs` adds the version to the card URLs, so a page that a later release renames or drops keeps its image.

This is tooling, not content, so the docs sync does not port it to `prod-docs/*`: it reaches the live site at the next prod-docs cut or through a hand cherry-pick.

## 2.27 The docs assistant and the search give the focus back, and `/` opens nothing

- **The closed assistant panel is `inert`.** `.da-panel` stays rendered and slides off screen with a transform, so without `inert` every control in it was a Tab stop nobody could see, and the panel stayed in the accessibility tree. `DocsAssistantWidget.tsx` sets and removes the attribute in a layout effect through a ref, because React 18 has no `inert` prop. A new control in the panel needs nothing more.
- **Closing the assistant returns the focus to its opener.** The widget remembers the element that had the focus when the panel opened (the header button, the ToC `#toc-assistant-btn`, an "Ask AI about this API" button), before the composer takes it. A mouse click does not focus a button in Safari or in Firefox on macOS, so the ToC click handler and the `docs-assistant:ask` event (`detail.opener`, set in `Head.astro`) name their button explicitly, and that name wins over the focused element. On close, when the focus was inside the panel or on `<body>`, it focuses that element again, or the visible header button (`#header-assistant-btn`, or `#mobile-assistant-btn` on a phone) when the opener is gone or hidden. The proactive bubble unmounts while the chat is open, so its "Ask AI" falls back to the header button. A close that leaves the focus on another control (the header button toggling the panel) keeps it there.
- **The search has no `/` shortcut (WCAG 2.1.4); Ctrl+K (Cmd+K on macOS) stays.** DocSearch 3.9.0 opens on any `/` outside a field, also with Ctrl, Alt, or both (AltGr on layouts such as Brazilian ABNT2), and has no option to turn that off. `src/scripts/docs-search-keyboard.ts` (loaded from `Head.astro`) adds a `window` keydown listener in the bubble phase before DocSearch adds its own, and stops every `/` there, whatever the modifiers. Every element has had the key by then and the default action is not prevented, so `/` still types in every field and reaches the example grids. Do not move that listener to the capture phase: a stop there hides the key from every element on the page.
- **The search gives the focus back too.** DocSearch 3.9.0 closes with the focus on `<body>`. The same module remembers the opener (the search button; the phone `.mobile-search-btn`, whose click is delegated to the hidden desktop button; or the element focused when Ctrl+K was pressed), watches the `DocSearch--active` class on `<body>`, and on close focuses the opener, or the visible search button when the opener is gone. When `location.href` changed while the search was open (a result on the same page, which moves to its heading without a reload), it leaves the focus alone, so Tab continues after that heading.
- **Both popups test the opener with `canTakeFocus()`** from `src/lib/can-take-focus.mjs`, which reads `getClientRects()` and `closest('[inert]')`. Do not use `Element#checkVisibility()`: Chrome < 105 and Safari < 17.4 lack it, and a throw in the assistant's close effect unmounts the widget.
- **Tests:** `tests/docsPopupKeyboard.spec.ts` (the `functional` project), and `src/lib/__tests__/can-take-focus.test.mjs` (`npm run docs:test:plugins`). The same-page result test answers the Algolia query with a stubbed hit, because the real index links to `handsontable.com`. The search renders in production builds and in builds with `DOCS_SEARCH=true`, which `docs-staging.yml` sets on the preview and develop staging build, so the search tests run in the `functional` job against the pull request preview. They skip on a build without the search; run them locally against a `DOCS_SEARCH=true` dev server. `.github/scripts/__tests__/docs-preview-search.test.mjs` pins the flag in the workflows, `astro.config.mjs`, and `Header.astro`.

## 2.28 Text wraps at 320 px; the phone sub-bar grows with its breadcrumbs

The docs pass WCAG 1.4.10, 1.4.4, and 1.4.12 by wrapping text, never by cutting it off with `text-overflow: ellipsis` or `white-space: nowrap` (the docs reflow check, `HOT_A11Y_SITE=docs DOCS_A11Y_BASE_URL=http://localhost:<port>/docs npm --prefix tests run test:a11y-sites -- --project=docs-reflow`, reports both).

- **The sub-bar has no fixed height.** `.mobile-subheader` (`styles/mobile/subbar.css`) has `min-height: 2.75rem`, and its breadcrumbs wrap to a second line when the page title does not fit. `syncSubheaderHeight()` (`src/lib/subheader-height.mjs`, started in `Header.astro`) keeps `--sl-mobile-subheader-height` on `<html>` equal to the bar's rendered height, so the page offset, the sidebar pane, and the ToC panel follow the bar. A new element placed under the bar reads that property too, never a literal height, and so does the page's `scroll-padding-top` (`subbar.css`), so an anchor jump or a focused element stops below a two-line bar (WCAG 2.4.11). While the bar renders no box (desktop), the property is removed and `styles/layout/responsive.css` applies. The breadcrumbs are empty until `initMobileNav()` fills them, so the bar is 2.75rem until then, and the observer moves the page down before the next paint when the title wraps.
- **A grid or row of links uses `minmax(0, 1fr)` and `overflow-wrap: anywhere`.** A plain `1fr` track does not shrink below its longest word, so the footer's three columns pushed the page 10px past 320px.
- **Do not put `overflow-wrap: anywhere` on a chip inside a table.** It lowers the chip's minimum width, so the table narrows the column and splits `Backspace` across two lines. A `kbd` keeps `white-space: nowrap`.
- **A backtick inside `<kbd>` in prose opens a code span** that runs to the next backtick on the page, and turns the sentence in between into one chip hundreds of pixels wide. Write it as `<kbd>**&#96;**</kbd>`. A table cell ends the span at the cell, so `keyboard-shortcuts.md` renders its row correctly.
- **An example's own output** (`pre` and `code` in `.hot-example-preview`, outside the grid) wraps (`interactive-example.css`), because `.hot-example` cuts off what reaches past it.
- **The not-found game** draws 28px cells under `24.5rem` (`NARROW_SCREEN_QUERY` in `src/scripts/minesweeper-404.ts` and the matching media query in `styles/components/minesweeper.css`; change both together). The script listens to that query and updates the cell size when the width crosses it, so the grid and its container never disagree.
- **Tests:** `tests/narrowLayoutReflow.spec.ts` (the `functional` project) and `src/lib/__tests__/subheader-height.test.mjs` (`npm run docs:test:plugins`).

## 2.29 Accessible pages

A docs page is a page of the product, but the weekly docs audit (`docs-a11y.yml`) reads only part of
the site. Its page list (`tests/a11y/docs/pages.mjs`) holds one variant of each guide page the docs
visual suite lists (`docs/tests/paths.js`): the JavaScript one where the page has one, and every
framework's only for the accessibility guide and the conformance report. It holds the API reference and
the recipes as one template each, through a few sample pages, and the site chrome in the states a
reader opens. The React, Angular and Vue variants of the other guide pages and the other recipe pages
are not on it. axe, the structure check and the reflow check read every page of the list; the keyboard,
focus contrast and forced colors checks read a 16-page sample of it (`DOCS_SAMPLE` in
`tests/a11y/sites/sites.ts`). The ledger files what the audit finds under the clusters of
`tests/a11y/issues.json`. A pull request that changes only page content is not scanned, so these rules
are its only gate before that audit, and the only gate at all for what the audit does not read.
The rule of page structure is class C14 of the accessibility skill's `references/classes.md` [C14]; the
others are the grid's rules (the `handsontable-a11y` skill) as a page meets them. The site's own
mechanics behind them are sections 2.23 to 2.25, 2.27 and 2.28: the focus ring color, the scrolling
blocks, the scroll padding under the header, the popups that give the focus back, and the reflow at
320 px.

- **One title per page and framework.** The JavaScript, React, Angular and Vue variants of a page each
  get a title of their own, and a title holds the page's main heading.
- **Headings in order.** Start the content at `##` under the page title and never skip a level for the
  look of it: a callout or a card that needs a smaller heading uses a smaller style, not a deeper level.
- **Link text names its target.** Never "here", "read more" or "learn more": the link's own words say
  where it goes, read out of context in a screen reader's list of links.
- **Landmarks with unique names, help in one place.** Two navigations or asides on one page carry
  different names, and help links sit where they sit on every other page.
- **An example is a page too.** Its fields have labels, its images a text alternative, its frame a
  title, and its grid lets Tab leave (Ctrl+End, then Tab, is the documented way out).
- **Focus stays visible and returns.** A hidden copy of the navigation holds no focusable link, a
  closed popup no tab stop, and closing a popup gives the focus back to the control that opened it.
- **A link is more than its color.** A link in prose keeps an underline at rest: color alone never sets
  it apart from the text around it (1.4.1).
- **Reflow and contrast.** Content that does not wrap (inline code, keys, a link in a callout) must not
  widen the page past 320 CSS px, and a color pair clears 4.5:1 for text and 3:1 for a field's edge,
  in the light and the dark theme.

## 2.30 The "old docs" notice is a banner and a popup, both decided against the live `common.json`

A page of an older docs version tells the reader twice, and both parts are in `src/components/PageTitle.astro`.

- **The banner is persistent.** `#hot-newer-version-banner` is an accent-bordered, lightly tinted bar above the H1 (`role="note"`, never an `<aside>` landmark) with an info icon, the sentence, and the popup's two buttons: "See what changed" and "Switch to X.Y". It shows whenever the page is older, whatever the reader did with the popup. The frontmatter fetches `common.json` at build time and sets `hidden` from it, so a rebuilt older `prod-docs/*` branch carries the note in its static HTML, which is the only signal a crawler or an LLM fetcher without JavaScript gets. The page script then re-checks the live file, overwrites the versions, or hides the banner when the page is not older. It then sets `data-live-latest` on the banner to the live `latestVersion` it saw, also when nothing shows. That attribute records that the live check ran, so a test waits for it before it asserts that nothing opened. In the banner the secondary button takes the accent edge, because the popup's gray edge is 1.1:1 to 1.4:1 against the tint (WCAG 1.4.11). Measured: sentence 10.5:1 (dark) and 9.0:1 (light) on the tint, button edge 3.4:1 and 5.9:1.
- **The popup is once per version pair, for 7 days.** The popup is a native `<dialog>` opened with `showModal()`. Its markup sits in `<template id="hot-newer-version-dialog-template">`, and the script clones it into `document.body` only when it opens and removes it on close. So the popup's text is never part of a page that is not older, which keeps it out of what text extractors and LLM fetchers read from the DOM. The scoped-style attributes are in the template, so the styles apply to the clone. The decision is runtime-only, against the live `https://handsontable.com/docs/data/common.json` (`latestVersion`), because a frozen build is never rebuilt when a newer version ships. The dialog has `aria-labelledby` (the title) and `aria-describedby` (the sentence in the body).
- **Closing it, or acting on it, records the pair.** The X, "Stay on version", Escape, a click on the backdrop, and a click on "Switch to" or "See what changed" all count (an action click is recorded in the click handler, so Back after the navigation does not bring the popup back). A click on the backdrop closes only when the `pointerdown` also began on the backdrop, so a text selection dragged out of the box does not close it.
- **While it is open, the page behind it cannot scroll, and the actions keep their DOM order.** `showModal()` makes the page inert but does not lock its scroll (a wheel over the backdrop moved `scrollY` from 0 to 600). The script puts `hot-nv-scroll-lock` on `<html>` before `showModal()` and removes it in the `close` handler, and a global rule gives it `overflow: hidden`. When the page shows a classic scrollbar (`innerWidth > clientWidth`), the script also adds `hot-nv-scroll-lock--gutter`, which sets `scrollbar-gutter: stable` so the layout keeps the scrollbar's width; a page with no scrollbar, or with overlay scrollbars, gets no gutter, so nothing shifts. Do not drive this with `:has()` (the docs rewrite it for performance, `src/plugins/replace-has-selectors.mjs`). On a screen under 30rem the footer is one column and no rule reorders the actions: an `order` on the main button drew "Switch to" above "See what changed" while Tab still went See, Switch, Stay, so Tab from the focused "Switch to" skipped the link drawn between (WCAG 2.4.3). Keep the visual order equal to the DOM order in the popup and in the banner.
- **The dim behind the popup is the docs token only when it is set on `::backdrop`.** A `::backdrop` does not read the page's `:root` value: Starlight's `props.css` sets `--sl-color-backdrop-overlay` on `:root, ::backdrop` (dark) and on `[data-theme='light'] ::backdrop` (light), so the docs override in `src/styles/base/variables.css` uses the same selectors, each in a rule of its own (a browser without `::backdrop` drops a whole selector list that names it, `:root` included), with the hex fallback inside the `@supports not (color: oklch(...))` block. Without them the popup dimmed with Starlight's `hsla(223, 13%, 10%, 0.66)` in dark. The search modal and the rapide theme read the variable from a normal element, where the `:root` value already won, so they do not change.
- **The dismissal format.** The `hot-newer-version-dismissed` localStorage key holds a JSON object `{ "<current>-><latest>": <closedAtMs> }`. A pair counts as dismissed for `DISMISS_DAYS` (7) from its time. A write drops the pairs older than that and the pairs whose `latest` is not the current one. Invalid JSON, a value that is not a plain object, and an entry that is not a finite number all count as empty, and the next write replaces them. The banner never reads it. Storage can throw (private mode), and the popup then opens on every page. An earlier build stored a bare string or an array of strings. That format never shipped, so nothing reads it.
- **The popup never opens in these cases, and records nothing.** Each skips only this page load, so a later page can open it.
  - **A click may be in flight.** Cookiebot (implied consent, 2.22) records the visitor's answer during the first click on a link or a button. A modal opened then covers that click, and in Safari and Firefox on macOS a click does not move the focus, so the focus rule would not stop it. So when the live answer arrives while the visitor has no answer yet, the popup is skipped, and it does not wait for `CookiebotOnAccept`. "No answer yet" means `window.Cookiebot` exists, there is no `CookieConsent` cookie, and `hasResponse` is `false`. The cookie is read first because the real `uc.js` reports `hasResponse: false` for about two seconds on every load, also for a visitor who answered before (measured on `localhost` with `CookieConsent=-2`: `false` from about 0.5 s to 2.5 s after the script starts), and the live answer usually lands in that window. The spec still replaces `uc.js` with a stand-in so it does not depend on Cookiebot's servers.
  - **A control has the focus.** `showModal()` makes the rest of the page inert, which would cut off a reader who is typing in the search or in an example. The popup needs the focus on `<body>`, or on nothing.
  - **`navigator.webdriver` is true.** Test suites and headless fetchers would get a modal that makes every page inert, and the banner is their signal. This guard is also what keeps the other functional specs and the visual captures working on a docs build that is older than the live latest: a `prod-docs/*` pull request preview after a newer minor has shipped, or develop between a release and the version merge-back. The banner still shows there, so a visual golden of such a preview differs by the banner, which is expected, not a regression.
- **`?preview-banner-version=X.Y` is dev-only.** It makes the banner and the popup behave as if the build were that version, and ignores the stored dismissals. It is not read in a production build, which includes the pull request preview. The `navigator.webdriver` rule still applies to it, so use a normal browser.
- **Frozen 9.0 to 18.x builds get the same notice at deploy time.** Their images keep the old banner, and `deploy/injectOldDocsNotice.mjs` replaces or hides it while the production deploy assembles the site (2.11, "Frozen versions get the old-docs notice at deploy time"). It skips a page that already has `hot-newer-version-dialog-template`, so a build made from this component is left alone. The storage key and `DISMISS_DAYS` are shared with `deploy/assets/old-docs-notice.js`, and `deploy/__tests__/oldDocsNoticeContract.test.mjs` fails when the two differ.
- **The build-time banner render is not covered by a spec.** Checking it needs a build whose version is older than the live latest, and a spec cannot make one. To check by hand, build the docs from an older branch (or point a build at a stub `common.json`), then fetch the page's HTML with no JavaScript (`curl`) and look for `id="hot-newer-version-banner"` without the `hidden` attribute. The specs cover the script's decision, which overwrites it.
- **Tests:** `tests/newerVersionDialog.spec.ts` (the `functional` project) stubs `common.json` and Cookiebot's `uc.js`, and hides `navigator.webdriver` for its main group. It covers the name and description, the focus, the links, every way to close it (including the backdrop drag), an action click, the 7-day expiry, unreadable storage, the focus and consent skips, the own-version case, the scroll lock, the backdrop color in both themes, the Tab order at 320 px, the three other framework prefixes in the banner and the popup links, and the automated browser (banner only). A stored-pair check polls for the written time, not for the key, because a seeded key exists before the close writes; a seed script must run in the top frame only, because a same-origin iframe that loads late would re-seed over the close. A check that something stayed closed always follows a positive anchor: the banner shows, or `data-live-latest` is set. `src/lib/__tests__/newer-version-banner.test.mjs` covers the version comparison (`npm run docs:test:plugins`).
