# 0116. Guard browser-only code at import time so Handsontable loads in server-side rendering frameworks

- Status: Accepted (reconstructed from history)
- Date: 2024-01-02
- Evidence:
  - 3388fcb484 "Support for fullstack frameworks (SSR) (#10575)" (2024-01-02)
  - #10575 "Support for fullstack frameworks (SSR)"
  - #10546 (named in the #10575 description as the companion change; not read)
  - CHANGELOG 14.1.0: "React: Improved support for SSR frameworks. #10575"

## Context

Before this change, importing Handsontable in a server-side rendering (SSR) or fullstack framework could fail, because modules touched `window` and the browser at load time. The #10575 description says that, together with #10546, the change "allows import and use of the Handsontable (as a client library) with an SSR/Fullstack framework like NextJS, Remix, Nuxt, and more".

## Decision

Make the Handsontable modules safe to import where there is no `window`. The grid itself still runs only in the browser. The decision covers importing and registering modules on the server, not rendering a grid on the server.

## How it works (as built then)

- `handsontable/src/helpers/feature.js` gained `isCSR()`, which returns `typeof window !== 'undefined'`.
- `handsontable/src/helpers/browser.js` now calls `setBrowserMeta()` and `setPlatformMeta()` only when `isCSR()` is true. Before, both ran on import.
- The date editor switched to the `@handsontable/pikaday` package (see the date picker record) and calls `useMoment` on the picker when that method exists.
- The React wrapper `HotTable` became a `React.forwardRef` function component around the class `HotTableClass` (`wrappers/react/src/hotTable.tsx`, `hotTableClass.tsx`). It takes an id from `React.useId` when that hook exists, and keeps React 16 working otherwise.
- The PR gives two NextJS usage patterns: `next/dynamic` with `ssr: false`, and a static import inside a `'use client'` component.

## Alternatives considered

Not recorded in the history. The PR description shows the dynamic-import pattern as an option next to the static import, which suggests that loading the grid client-side only was the baseline, but it does not say what else was weighed.

## Consequences

- The wrapper dependency moved to React 18 for `useId`. The PR says the package stays compatible with React 16 and that "in the near future, that support may be dropped".
- The `.changelogs/10575.json` entry is typed `changed` and non-breaking, with `framework: react`.

## Open questions / not recorded

- What #10546 changed. It is referenced but not part of the evidence read here.
- Whether the pikaday change was made for SSR or for another reason. It is in the same commit; the PR text does not say. Inferred from the commit contents only.
