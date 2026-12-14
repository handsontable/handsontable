# Breaking changes policy (monorepo-wide)

**Agents must try to avoid introducing breaking changes.** This is the single most important constraint. Existing customers depend on API stability. When a solution requires a breaking change, state it in **bold**.

The lean rule lives in the root `AGENTS.md` "Breaking changes policy" section (always loaded). This file is the full reference.

## What counts as a breaking change

| Change | Why it breaks | What to do instead |
|---|---|---|
| Renaming a CSS class produced by Handsontable | Breaks custom stylesheets | Keep the legacy class name in the DOM. Add tests verifying the old name still works. |
| Renaming APIs (methods, configuration options, hooks) | Breaks customer integrations | Keep the legacy API working and translate it to the new API internally. Legacy APIs do not produce console warnings. |
| Changing API signatures or behavior | Breaks customer integrations | Keep the deprecated API working until the next major release. Deprecated APIs produce a console warning (fired only once). |
| Removing hooks or configuration options | May go undetected by customers | Add the hook to `REMOVED_HOOKS` in `handsontable/src/core/hooks/constants.ts`, or the option to `REMOVED_OPTIONS` in `handsontable/src/core.ts`, so a warning shows when someone uses it in configuration. Both warnings name the removing version and carry no `Deprecated:` prefix. The option warning is one-time (`removedWarnOnce`, not `deprecatedWarnOnce`); the hook warning goes through plain `warn()` on every `add()` and links to the release notes (see `handsontable/.ai/HOOKS.md`). |
| Changing a default setting value | 🚫 **Strictly forbidden** — a "really bad" breaking change. | Never change defaults. |

## Narrowing a callback parameter typed `any`

Elaborates the "Changing API signatures" row above. A public option or hook whose callback declares a parameter as `any` (or absorbs it in `...args: any[]`) cannot be narrowed to a named type without risking a build break, on three independent axes. Verified with `tsc` on the `sanitizer` option in DEV-2620.

| Axis | What breaks | Error |
|---|---|---|
| Assignment contravariance | Under `strictFunctionTypes`, a **function-typed property** checks its parameters contravariantly, so a consumer callback annotating the parameter more narrowly than you declare it is rejected. **Method** syntax (`opt?(a, b): R`) is exempt and clears this axis. | TS2322 |
| Call arity | A declared parameter ahead of a rest parameter raises the option's minimum **call** arity, so a consumer who reads the option back out and invokes it with the old argument count fails. Independent of method vs property syntax — both forms break this way. | TS2555 |
| Optionality | Declaring the parameter optional fixes the arity axis but types it `T \| undefined`, so any consumer body using it as a definite value fails. | TS2345 / TS18048 |

Assignability and callability are separate checks: a type test that only assigns callbacks will not catch the arity axis.

Shapes tested in DEV-2620, none of which clears all three: function-typed property, method syntax, optional parameter, overloads, labeled-tuple rest (`...args: [b?: T, ...rest: any[]]`), and rest union (`[] | [b: T, ...rest: any[]]`). This is the set that was measured, not a proof that no signature can exist.

**The non-breaking route**: leave the callback's signature untouched and export the union as a named type that consumers opt into on their own parameter. That is zero-break by construction. Reach for method syntax only when declaring a **new** callback, where there is no installed base to break.

## Legacy vs deprecated

- **Legacy**: Old API kept working forever alongside the new API. No console warnings. The legacy feature set may be frozen. Tests must verify the old name keeps working.
- **Deprecated**: Old API works until the next major release, then is removed. Produces a one-time console warning. Tests must verify the old name keeps working until removal.

## Deprecation checklist

When you deprecate a public API, do all of the following in the same PR:

1. JSDoc: `@deprecated Since X.Y.Z. <reason>. It will be removed in <next major>. Use <replacement> instead.` – never a bare `@deprecated` (the API docs render the text as a warning box).
2. Runtime (methods, options, helpers): call `deprecatedWarnOnce('<Owner>.<name>', '<message>')` from `handsontable/src/helpers/console.ts`. Types cannot warn; the JSDoc tag is enough.
3. Tests: keep a test proving the old API still works, and one proving the warning prints once. The once-state is module-global, so call `_resetDeprecationWarnings()` (from `handsontable/src/helpers/console.ts`) in `beforeEach` – otherwise the assertion silently passes whenever another spec printed that warning first.
4. Docs: add a row to `docs/content/guides/upgrade-and-migration/deprecation-policy/deprecation-policy.md` ("List of current deprecations") and, when the release has a migration guide (minor releases usually do not), a step in it.
5. Changelog: `.changelogs/<PR>.json` with `"type": "deprecated"`.
6. Removal happens only in the next major release, at least 3 months later: delete the code, move the docs row to "Removed in version N.0", add a `"type": "removed", "breaking": true` changelog entry, and add a migration step.
7. Codemod: add a rule for the replacement at deprecation time, not at removal (see [Codemod rule](#codemod-rule)), so users can migrate before the old name is gone.

## Codemod rule

`codemod/` holds the migration CLI that customers run on their own code. It only knows what its rule files say, so a change that users have to react to adds its rule in the same PR:

- **When:** a breaking change, a deprecation, and any rename that keeps the old name working (an option, a method, a hook, an export, a type, a CSS variable, a theme token). A deprecation gets its rule when it is deprecated: the rewrite to the new name is already valid, and users who run the tool early never see the removal.
- **Where:** `codemod/versions/<version>/rules/*.json`, in the version that ships the change. When that version has no directory yet, create its manifest with `"status": "draft"`; a draft runs only with `--include-draft`, so it does not affect users until the release flips it to `released`.
- **Which version:** the one the change ships in, which is the next version on `develop`. Once a version has a release candidate its scope is frozen: its manifest takes corrections only, and a new change goes to the manifest of the version after it. The next release from `develop` is 20.0, so the draft is `codemod/versions/20.0.0/` with `"from": "19.0"`; if that version changes, rename the directory and the rule id prefix.
- **What:** a rewrite rule (`safe: true`) when the old and the new form behave the same, otherwise a report rule that tells the user what to do. Add a fixture for the rule and a negative case. Kinds, fields, and the `safe` contract: `codemod/AGENTS.md`.
- **When no rule fits:** some changes cannot be found in user code (a behavior change, a DOM structure change with no selector to match). Add a `notAutomated` entry for its guide section to the draft `manifest.json`, with one sentence of reason. A deprecation with no guide section of its own takes an entry with `title` in place of `guide`. Only when users have nothing to find in their code and the guide has no section for the change (a fix of a change that has not shipped yet), or a rule or entry of an earlier PR already covers it, write `[no codemod rule: <reason>]` in the PR description (outside an HTML comment and outside code, with a reason of at least three words of two letters or more; name the earlier PR when there is one). The migration guide step is still required.

### The gate

The `codemod rule` job of `checks.yml` blocks a PR whose base is not `master`, `release/*`, or `prod-docs/*`, while a manifest is a draft (at the merge-base or the head, so a PR cannot switch the gate off by flipping or deleting it), when any of these holds and the PR neither adds or changes a rule or a `notAutomated` entry of the draft nor has the marker:

- the `Breaking change` label;
- a `.changelogs/*.json` the PR adds or edits with `"breaking": true` or `"type": "deprecated"`;
- a `##` or `###` heading added, removed, or reworded in the draft manifest's migration guide.

A rename that keeps the old name working is still in the **When** list above, but the gate sees one only through its changelog entry (`deprecated` or `breaking`), so otherwise it stays a convention: add its rule without being asked. The gate compares the draft's rules and entries at the merge-base and the head, as parsed JSON: a fixture, a reformatted or reordered file, or a removed rule answers nothing, and an added or edited rule or entry does. A marker does not answer a heading the PR adds or rewords: that section takes a rule or an entry, or the snapshot would never see it. The gate proves that a rule or entry is new; the reviewer judges whether it answers the change, and a marker's reason. After the release flip no draft exists until the next one is added, and the gate lets everything through; the flip adds the next draft (`codemod/AGENTS.md` → How to add a version, step 6). Run the gate locally with `git fetch origin develop && GATE_BASE=origin/develop node .github/scripts/codemod-rule-gate.mjs`. The recipe for each answer is the `codemod-rule` skill; the CI wiring is in [`.ai/CI.md`](CI.md).

## What is NOT considered breaking

Changes to JavaScript APIs not listed in the public API reference (e.g., internal Walkontable code that does not affect the DOM or CSS). Note such changes in release notes.

### `Handsontable.helper` and `Handsontable.dom` are internal

Neither namespace has a page in the API reference — `docs/content/api/sidebar.js` lists no helpers and no DOM entry — and nothing generates one. They are filled at runtime by a loop in `handsontable/src/index.ts` that copies every export of the modules in its `HELPERS` and `DOM` lists (`helpers/array`, `helpers/function`, `helpers/dom/element`, and the rest), skipping names that start with `_`. `base.ts` types them the same way, as an intersection of `typeof import(...)`.

So a new export added to one of those modules lands on the global object automatically, and that is **additive, not breaking**: it needs no changelog line, no docs page and no deprecation cycle. Use the `_` prefix only when you want the runtime copy skipped — `_injectProductInfo` and `_getLicenseState` in `helpers/mixed.ts` do — and know that the type still lists it, so the prefix hides it from the object, not from TypeScript.

Three members escaped that rule by being taught to users, and they are the exception rather than the pattern: `Handsontable.dom.empty()` appears in a guide's cell-renderer example, `Handsontable.helper.sanitize()` was deprecated in 18.0 and removed in 19.0 through the deprecation policy table, and `Handsontable.dom.getCellContentRoot()` is taught in the checkbox cell type guide as the supported way to extend a chained renderer (DEV-185). A member a guide teaches is public in practice and earns a deprecation cycle. Removing or renaming anything else in these namespaces is still a judgement call, not a free action: it ships in the bundle and applications do reach for it.

## Automated advisory check

`.github/workflows/breaking-check.yml` runs `.github/scripts/breaking-check.mjs` on every pull request. It comments when the diff removes or renames a public name (method, option, hook, CSS class, CSS variable, export), deletes a non-comment line of `metaSchema` (a default change), or adds an entry to `REMOVED_HOOKS`/`REMOVED_OPTIONS`. A `"breaking": true` changelog entry silences the name and registry items, but not a default change, because changing a default is forbidden. It is advisory and never blocks. Try it locally with `node .github/scripts/breaking-check.mjs --render`.

Known gaps, so no comment is not an all-clear: it does not check behavior, DOM structure, or CSS property or value changes. A name that survives elsewhere in source is missed (a deleted plugin, or `hot.undo()` when `undo` remains as an option). A default set outside `metaSchema`, such as the cell-type `textEllipsis`, is missed. Plugin sub-options (`search.searchResultClass`, `autoColumnSize.syncLimit`) and public class fields are not extracted, so renaming one is missed.
