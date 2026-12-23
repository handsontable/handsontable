# 0084. Replace the MIT license with a dual license that requires a license key

- Status: Accepted (reconstructed from history)
- Date: 2019-02-20
- Evidence:
  - cd0b3af0bb "Handsontable one (#5802)" (2019-02-20; `LICENSE.txt`, `package.json`, `src/core.js`)
  - f670f77cc5 "Fix typo in license message." (2019-02-25)
  - c92aed1ad6 "Update non-commercial license (#6333)" (2019-10-10)
  - c1a1d99dc0 "Remove post-install warning from package.json file (#6608)" (2020-01-09)
  - 26c2b8afff "Revert \"Remove post-install warning from package.json file (#6608)\"" (2020-02-04)
  - Release notes 7.0.0: "Handsontable is now source-available instead of open source. The MIT license has been replaced with custom, free for non-commercial license."

## Context

Before 7.0.0 the community edition was MIT-licensed and Pro was commercial (`licenses/CE/LICENSE.txt` and `licenses/Pro/handsontable-pro-general-terms.pdf`). The release notes of 7.0.0 point to a statement on GitHub (issue #5831, not readable through the API at the time of writing) for the reasons. The history does not carry the reasons.

## Decision

Distribute one product under two licenses chosen by the type of use. `LICENSE.txt` says the software is "dual-licensed – depending on whether your use is intended for or may result in commercial advantage or monetary compensation". Non-commercial use (research, private study, evaluation) follows `handsontable-non-commercial-license.pdf`. Commercial use follows `handsontable-general-terms.pdf`. `package.json` sets `"license": "SEE LICENSE IN LICENSE.txt"`.

## How it works (as built then)

- The license-key check from Pro (`_injectProductInfo(licenseKey, rootElement)` in `src/helpers/mixed.js`, called from `Core` for the root instance) now runs in every build. The `licenseKey` setting accepts a key or the string `'non-commercial-and-evaluation'`.
- The check classifies the key as valid, expired, invalid, missing, or non-commercial. It sets a console message state and a DOM message state, and injects an element `#hot-display-license-info` into the root element.
- A `postinstall` script in `package.json` prints "Handsontable is no longer released under the MIT license. Read more about this change on our blog." Commit `c1a1d99dc0` removed it for 8.0.0 (issue #6465); `26c2b8afff` restored it a month later. The history does not give a reason for the revert.
- The non-commercial license PDF was replaced on 2019-10-10 (`c92aed1ad6`), a binary change of about 10 KB; the history does not describe the text change.

## Alternatives considered

Not recorded in the history. The CE and Pro split from before is the alternative that was replaced.

## Consequences

- Version 7.0.0 is the first release under this license.
- Applications must pass `licenseKey`. Wrappers and the documentation had to follow; those are outside this repository at the time.
- Later periods change the license model again (for example a key-based trial); those changes are not part of this record.

## Open questions / not recorded

- The reasons for the license change, which the release notes defer to an external statement.
- What changed in the October 2019 license text.
- Why the post-install message was removed and then restored.
