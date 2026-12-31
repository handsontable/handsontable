# 0065. Autocomplete and dropdown sources are stripped of HTML unless allowHtml is true

- Status: Accepted (reconstructed from history)
- Date: 2016-10-18
- Evidence: 06ba00530e "Strip autocomplete/dropdown source items from HTML tags. #3761" (2016-10-18); issue #3761; GitHub release 0.29.0 (the changelog CHANGELOG.md points to)

## Context

- Autocomplete and dropdown cells rendered source items as HTML.
- Issue #3761 is a cross-site scripting report. A source item such as an `<img>` tag with an `onerror` handler ran script when the list was shown.
- Source data often comes from a server or from users, so the library cannot trust it.

## Decision

- Source items have their HTML tags removed by default.
- Applications that need markup in items opt in with the setting `allowHtml: true`.
- A maintainer comment on the issue first proposed `stripHtml` and `stripTags` options that are enabled by default. The fix keeps the safe-by-default idea and exposes it as `allowHtml`.

## How it works (as built then)

- A new helper `stripTags` in `src/helpers/string.js` removes tags from a string.
- `autocompleteEditor.js` maps the choices returned by `source` through `stripTags` before it updates the list, unless `allowHtml` is set. `autocompleteRenderer.js` also reads `allowHtml`.
- `core.js` registers the new setting and its default.
- The fix comment on #3761 says the change is breaking. 0.29.0 (2016-11-08) lists it among the breaking changes.
- Inferred from the code: the stripping step builds a new array of choices with `arrayMap`, so the user-supplied source array is not modified.

## Alternatives considered

- Escape the text instead of removing tags. Not recorded in the history.
- Keep HTML on by default and document the risk. The report treated that as a vulnerability. The history does not show a discussion of this option.

## Consequences

- Existing applications that rendered markup in dropdown items lost it after upgrading, and had to add `allowHtml: true`.
- The default now favors safety over backward compatibility, which is a precedent for later breaking security fixes.

## Open questions / not recorded

- Whether other renderers, such as the text or html renderer, were reviewed at the same time.
- How `stripTags` handles malformed markup. Not tested in this review.
