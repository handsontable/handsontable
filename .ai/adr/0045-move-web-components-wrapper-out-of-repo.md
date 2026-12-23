# 0045. Move the Web Components wrapper out of the main repository

- Status: Accepted (reconstructed from history)
- Date: 2014-07-02
- Evidence:
  - 573788869f "move Web Components version to https://github.com/warpech/hot-table" (2014-07-02; removes `demo/web_component` and `dist_wc`)
  - deda775517 custom elements `<handsontable-table>` and `<handsontable-column>` (2013-10-28)
  - ad8ada9b8a and 454e1b62ec (January 2014; further in-repo work)
  - 0b7c842eff (2014-11-27; README links to the Polymer and Angular versions)
  - e337b327ba, d11bef89c5, 4e99c6728e, 7dc51b73a3 (February and March 2015; changes in the separate hot-table project referenced from this repo's history)
  - Issue #1568 (jQuery UI Datepicker does not work inside Shadow DOM)

## Context

From October 2013 the repository held a Web Components build next to the jQuery plugin.
It had its own `dist_wc` output and demo folder.
Both builds had to be released together.

## Decision

Develop the Web Components wrapper in a separate repository, `hot-table`.
The main repository keeps the core library and links to wrappers from the README.

## How it works (as built then)

- The commit deletes `demo/web_component` and `dist_wc` from this repo.
- The README lists wrappers for Polymer and Angular as separate projects (0b7c842eff).
- The wrapper consumes the published Handsontable build. Inferred from the repository link in the commit subject.
- Commits of February and March 2015 (e337b327ba, d11bef89c5, 4e99c6728e, 7dc51b73a3) still touch Web Components topics in this repository. Their content was not examined.

## Alternatives considered

- Keep the wrapper in the main repo. This was the state for eight months. Not recorded as a rejected option.

## Consequences

- The main repo no longer builds a second output.
- Issue #1568 shows one cost of the Web Components context: a dependency on jQuery UI Datepicker did not work in Shadow DOM. That issue fed the later Pikaday decision.

## Open questions / not recorded

- The reason for the move. Not recorded in the history. Inferred from the order of commits: it came after the main build had been through the 0.11 beta series, and the wrapper had its own dist folder.
- Whether the wrapper was versioned in step with Handsontable. Not recorded in the history.
