# Wrapper E2E (React / Angular / Vue) (reference)

Wrapper functional tests run in `tests/e2e/wrappers/<framework>/` through `tests/playwright-wrappers.config.ts`. Same rules as core E2E, plus the gotchas below. How to build, run, and name the files: `tests/AGENTS.md`, "Wrapper specs". The first one to copy from is `tests/e2e/wrappers/react/component-autosize.spec.ts`.

## Driving the app

- The web server (`tests/support/static-server.mjs`) serves static files from the repo root, not a running example app. A React fixture is a page with script tags that loads the React, Handsontable, and wrapper UMD builds. Angular and Vue have no fixture yet: add a project to the config and a job step for the first one.
- Add `data-testid` to the wrapper component and its controls.
- One mounted instance per test; reset via navigation.

## React

- **StrictMode double-invoke:** mount the app under `<React.StrictMode>` in the fixture and assert exactly one live Handsontable instance survives (a single `.handsontable` root). This is the #1 wrapper regression.
- **Selection preserved on `updateSettings`:** change a prop that triggers `updateSettings`, then assert the selected cell is still selected.
- **HotColumn reorder / keyed children:** reorder columns via keys and assert the rendered order.

## Angular

- **NgZone:** trigger a HOT hook from outside Angular and assert the bound Angular view updated.
- Test against the supported version floor as well as latest.

## Vue 3

- **Deep-watch / reactivity:** mutate a reactive `settings` prop and assert the grid reflects it, with `updateSettings` firing the expected number of times, not on every tick.
- **HotColumn comment-anchor ordering:** reorder and assert DOM order.

## SSR frameworks (Next / Nuxt / Gatsby / Remix / Astro)

- For a server-rendered, hydrating app, assert no hydration-mismatch console error on load. (Many demos disable SSR today; an SSR+hydrate variant is the valuable one.)

## Jest vs Playwright

Props mapping, lifecycle wiring, and pure logic belong in Jest wrapper unit tests. Playwright covers rendering, real focus, scroll, StrictMode remount, NgZone, hydration.
