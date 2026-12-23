# 0110. Documentation pages are written once and filtered by framework

- Status: Accepted (reconstructed from history)
- Date: 2022-09-29
- Evidence:
  - 3397ce5ca2 "Implement a multi-framework setup for the documentation (#9441)" (2022-09-29)
  - 052639e4b2 "Fix redirects for old Angular, Vue 2, and Vue 3 URLs (#9983)" (2022-10-03)
  - #9441, epic #9303 "Documentation friendly for React developers", changelog issue 9901

## Context

The docs showed JavaScript code, with wrapper material on separate pages. Epic #9303 asks for docs that suit React developers. It was developed on the branch `feature/react-docs`.

## Decision

Make the framework part of the page path and mark framework-specific content inside one Markdown source.

## How it works (as built then)

- The framework is parsed from the page path.
- Containers `::: only-for javascript` and `::: only-for react` show a block only for that framework. Helpers in `docs/.vuepress/containers/helpers/index.js` (`getContainerFramework`, `parseFramework`) implement the check.
- The epic says the setup "lays the ground" for Angular, Vue 2, and Vue 3 docs later.
- Old URLs for Angular, Vue 2, and Vue 3 pages needed redirects (#9983).

## Alternatives considered

Not recorded in the history. Inferred from the epic title: a separate documentation site for React was not chosen.

## Consequences

- Authors must wrap framework-specific text and keep shared text neutral.
- A page can differ per framework, so reviewers check each variant.

## Open questions / not recorded

- How the docs for Angular and Vue were handled after this change. Not covered by this period's evidence beyond the redirects.
