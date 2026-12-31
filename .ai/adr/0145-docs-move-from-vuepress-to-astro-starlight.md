# 0145. Build the documentation site with Astro Starlight instead of VuePress 1

- Status: Accepted (reconstructed from history)
- Date: 2026-04-07
- Evidence:
  - af06f4bf42 "PRO-1063: Migrate docs from VuePress 1 to Astro Starlight" (2026-04-07)
  - 24ab31d376 "PRO-1176 docs: generate data/common.json during the Astro build" (2026-04-07)
  - 5ba9854f90 "DEV-1206: Add legacy VuePress selectors for Algolia crawler in Astro Starlight docs" (2026-04-16)
  - 8acd2c0388 "DEV-1820: Remove vestigial VuePress id fields from framework frontmatter" (2026-06-09)
  - 95182660bf "DEV-1727, DEV-1731: Add Vue as a first-class framework, register routes and populate fro..." (2026-06-01)
  - #12195, #12281, #12346, #12730

## Context

The documentation lived in `docs/` and was built with VuePress 1, with custom plugins, containers and a theme under `docs/.vuepress/`. The PR #12195 shows that implementation as 322 deleted files. The history does not say why VuePress 1 was dropped. Inferred: VuePress 1 is no longer maintained, but the PR does not state it.

## Decision

Replace VuePress 1 with Astro 5 and Starlight. Port all guides from the VuePress markdown dialect to Astro-compatible markdown, and re-create the existing UI as Starlight component overrides. Delete everything under `docs/.vuepress/`.

## How it works (as built then)

- Overrides: breadcrumbs with "Copy as Markdown", header with version dropdown and support dropdown, Headway widget, GitHub star count, footer, a "What's new" banner, sidebar `menuTag` badges (`new`, `updated`).
- Example UX: loading shimmer, source toggle, "Edit on StackBlitz", "See on GitHub".
- `docs/.eslintrc.js` became a standalone config without VuePress or Vue parser dependencies. The `docs-examples` workflow was removed, and the staging deploy built the Astro `dist/` output.
- `data/common.json` is generated during the Astro build (#12281).
- Legacy VuePress selectors are kept so the Algolia crawler keeps working (#12346).
- Follow-ups in the period: Vue 3 added as a first-class framework variant next to JavaScript, React and Angular (June); the `id` frontmatter fields left over from VuePress removed in two passes (8acd2c0388, 55021cc31d); Pagefind index disabled (b42ec9610e, 2026-04-20).

## Alternatives considered

- Not recorded in the history. The PR names no other framework.

## Consequences

- The PR marks the risk as "medium": the docs build, lint and deploy pipelines all changed at once.
- Several performance and compatibility problems of the new site appear later (host-page `:has()` rules slowing the grid, see the record on stationary-DOM rendering; an Edge 122 transpile fix, ab327611a1).
- Hosting changed afterwards (see the record on Cloudflare Pages hosting).

## Open questions / not recorded

- The reason for leaving VuePress 1 and the choice of Starlight over other frameworks. Not recorded in the history.
