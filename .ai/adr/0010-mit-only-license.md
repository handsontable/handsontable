# 0010. Relicense under the MIT license only, with a LICENSE file

- Status: Accepted (reconstructed from history)
- Date: 2012-05-21
- Evidence:
  - 1a59b7747b "add license" (2012-05-21; MIT text added to `README.md`)
  - aaaff1cdb8 "cosmetic: simplify documentation and license" (2012-05-21; adds the `LICENSE` file)
  - 2d3a39b3c4 "update the license" (2012-05-22; header of `jquery.handsontable.js` changes from "Dual licensed under the MIT or GPL Version 2 licenses." to "Licensed under the MIT license.")
  - src/intro.js at 950ed6b047 (2012-12-30): "Licensed under the MIT license."

## Context

This replaces the dual MIT or GPL version 2 license introduced in 1bc510c6e7 (2011-10-08). In May 2012 the project README was rewritten as the option reference, and a license section was added to it.

## Decision

State the license as "The MIT License" in the README and in a new top-level `LICENSE` file. Change the script header to "Licensed under the MIT license." and update the copyright year to 2012.

## How it works (as built then)

- `LICENSE` holds the MIT text. The same text sits at the end of `README.md`.
- The build adds the header to the generated file: `src/intro.js` carries the license line, and the build replaces `@@version` and `@@timestamp` in it (see the record on version stamping).
- Bundled libraries (`lib/`) keep their own licenses. A Jasmine copy added later carries `MIT.LICENSE`.

## Alternatives considered

Not recorded in the history. The commit that drops the GPL option has no message beyond its subject.

## Consequences

- The licensing statement stays MIT through the end of the period.
- Other periods may record a later license change. This record covers only 2011 and 2012.

## Open questions / not recorded

- The reason for dropping the GPL version 2 option is not recorded in the history.
