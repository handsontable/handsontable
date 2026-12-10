# Surface checklist: the plan and the pull request

One page for a pull request that moves a surface onto the shared UI layer. Copy the plan into the pull request description before you write code, and tick the checklist before you mark the pull request ready. The reasons behind each line are in `../AGENTS.md` ("Building a surface on the layer", "Traps the first surfaces found") and in `WORKED-EXAMPLE.md`.

## The plan

The accessibility plan of the `handsontable-a11y` skill, with the lines the layer adds. Write "none" for a line that does not apply, never leave it out.

```markdown
**Accessibility plan**
- Surface: <what appears, where it mounts today: portal, rootElement, uiContainer>
- Pattern: <APG pattern> – roles, and their required parents and children
- Layer module: <controls / list select / native select / listbox / windowed view / popup>, and why this one
- Names: <the accessible name of every control, and its i18n phrase; a list that carries its own name too>
- Keyboard: <the keys, the shortcuts context they register in, how a keyboard user enters and leaves>
- Focus: <the focus scope, where focus lands on open, where it returns on close>
- Announcements: <what changes without a focus move, and the message, polite or assertive>
- Theme: <tokens for color and size it touches; contrast and target size in `main` and `horizon`>
- Placement: <the profile, built from popup/placement/; the pixels it must keep; fixtures to re-record, and why>
- Follows: <the follower sources: grid scroll, outside scroll, resize, anchor move>
- Public names: <class names a customer may target; kept through className, or the migration step>
- Proof: <the E2E flow, the scan page in tests/a11y/pages.mjs, the coverage entry; and the layer's own: unit files, screen reader scenario, placement fixtures>
```

## The pull request

Build and names:

- [ ] One `UiContext` per owner (`createUiContext()`); text passed in translated; no `document` or `window`.
- [ ] Every handle the surface drops gets `destroy()`.
- [ ] Every new phrase is in all language files.
- [ ] With `ariaTags: false` the surface writes no role and no ARIA state, and keeps its names.
- [ ] A surface over a re-rendering owner writes the factory only when its value changed.

Placement and follow:

- [ ] The container is the one the surface had.
- [ ] The profile writes today's pixels: placement fixtures recorded on the base commit and on the branch compare equal, or the one changed fixture is named in the description with its reason.
- [ ] An open popup follows by offset; it is not placed again.

Keys and focus:

- [ ] Keys are in the surface's shortcuts context; no `keydown` listener of the surface's own, except the two the layer's `AGENTS.md` names (a control's own keys, and a list inside a surface whose context it does not own).
- [ ] A control inside a menu row carries `data-hot-input`: a press on it with the menu opened by the keyboard runs no menu command.
- [ ] A choice of the option already chosen does what the 19.x surface did on it (`onChoose`, not `onChange`, when it acted).
- [ ] An attribute written after the open is polled in tests, not read once.

Public names and docs:

- [ ] Old class names stay in the DOM and keep working (legacy, `.ai/BREAKING-CHANGES.md`). Removing one is the exception and a breaking change: say so in bold in the description, set `breaking: true` in the changelog entry, and add a 20.0 migration step with a before and after.
- [ ] The step sits at the end of "Changes in specific features"; its number is checked again just before the merge.
- [ ] A `detect` rule of the codemod for the old selectors, with a positive fixture per file type (five matches at most) and a negative one; `draft-manifest.test.mjs`, the site anchors, and the rule counts updated.
- [ ] The surface's `AGENTS.md` and the status table of `../AGENTS.md` updated.
- [ ] A changelog entry after the pull request exists.

Styles:

- [ ] The surface's look is in its own stylesheet, never in `styles/components/ui/`.
- [ ] The new elements are in the host guard, with their case in `tests/e2e/host-span-styles.spec.ts`.
- [ ] Logical properties only; the right-to-left case checked.

Tests run before the pull request:

- [ ] Unit tests of the surface and of every layer module it touched, with `ariaTags` on and off.
- [ ] The surface's Playwright spec on every theme (`THEMES_TAG`). Its key tests carry `CROSS_BROWSER_TAG` (`@cross-browser`), so the `e2e-webkit` project of `tests/playwright-engines.config.ts` runs them.
- [ ] `tests/e2e/ui-hosts.spec.ts`.
- [ ] The whole Jasmine folder of the surface's plugin and of `utils/menu`, not only the pattern.
- [ ] The specs of the popups it sits in or opens: `menu-scroll`, `popup-follow-reflow`, `popup-placement`.
- [ ] The axe scan of its pages: entries the change fixed removed from the baseline; no new entry.
- [ ] The screen reader scenario updated and its goldens recorded on the four pairs, when focus, a name, or an ARIA write changed.
- [ ] Visual specs: selectors updated; any changed baseline named in the description.

By hand, on a local page with the branch build (the controls the surface uses can be tried first on `controls-demo.html`):

- [ ] The keyboard only, then the mouse only.
- [ ] The menu around the surface opened by the keyboard.
- [ ] A scroll and a page reflow with the popup open.
- [ ] One theme in dark mode, and right to left.
