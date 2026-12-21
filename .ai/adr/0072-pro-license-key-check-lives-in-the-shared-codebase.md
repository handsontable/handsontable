# 0072. A license key and evaluation notice for the commercial build are part of the shared code

- Status: Accepted (reconstructed from history)
- Date: 2017-08-04
- Evidence: b29140a6be "Implemented root instance flags" (2017-08-04); 21a49d92d8 "Added ignore domain option for key schema checking" (2017-08-07); 590f8e6b53 "Changed log priority for trials" (2017-08-07); 62e17f9a83 "Updated LICENSE" (2017-09-08)

## Context

- The history of this period contains commits from the commercial Handsontable Pro package as well as the free edition. Pro packages carry their own version numbers.
- At 0.20.2 the free edition declares `"license": "MIT"` in `package.json`.
- The commercial build is made from the same source with a build flag.

## Decision

- The core checks a `licenseKey` setting for non-free builds and shows a notice for missing, invalid, or expired keys.
- The check is compiled out of the free edition.
- Details of the key format are not described here.

## How it works (as built then)

- b29140a6be adds `src/utils/rootInstance.js`, which tracks root instances with a WeakMap and a symbol.
- `Core(rootElement, userSettings, rootInstanceSymbol)` registers an instance as a root instance. The check is called only for root instances (`isRootInstance(this)`).
- `_injectProductInfo(userSettings.licenseKey, rootElement)` is called when the build-time constant `__HOT_PRIV_PACKAGE_TYPE__` is not the free-edition value.
- webpack defines `__HOT_PRIV_PACKAGE_TYPE__` and `__BUILD_DAYS_SINCE_EPOCH__`. The second one lets the check compare the build date with the key.
- A new default setting `licenseKey: 'trial'` is marked `@pro` in the documentation.
- The result is a console message or a DOM notice (a CSS class `display-license-info`). The messages say that an evaluation version is not licensed for production, that a key is invalid, or that maintenance has expired.
- The check code is kept in `src/helpers/mixed.js` in an obfuscated form.
- Two follow-ups on 2017-08-07 add an option to skip the check for specified domains and lower the log priority of trial messages.
- 62e17f9a83 (2017-09-08) updates the license text and adds the Pro general terms PDF.

## Alternatives considered

Not recorded in the history.

## Consequences

- The free edition runs no check. The commercial build shows notices.
- Source for both editions is shared, so a build flag decides which behavior ships.
- A later period reworked the check. Not covered here.

## Open questions / not recorded

- Why the check was placed in the shared codebase and not in a Pro-only wrapper.
- Why the key logic is obfuscated. The history does not say.
- The business reasons for the trial mode.
