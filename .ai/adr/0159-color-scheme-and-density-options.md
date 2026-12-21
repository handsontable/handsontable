# 0159. `colorScheme` and `density` are per-instance options applied through a scope class

- Status: Accepted (reconstructed from history)
- Date: 2026-08-21
- Evidence:
  - c94e5c0349 "DEV-1476: Allow setting colorScheme and density without declaring a theme (#13205)" (2026-08-21)
  - PR #13205

## Context

A grid took its color scheme and density from a registered theme. Changing either for one instance meant declaring a whole theme. The shared theme object is registered once for many instances, so mutating it would change other grids.

## Decision

`colorScheme` and `density` are table options. They override the theme's values for one instance, and `ThemeManager` applies them with a scope class.

## How it works (as built then)

- `ThemeManager` adds a class `ht-scope-<guid>` to the root element and to the portal element, so that popups opened outside the root get the same values.
- The overriding rules have specificity (0,2,0). They do not edit the registered theme.
- CSS `color-scheme` alone was not used. Per the pull request, the minified stylesheets lowered `light-dark()` into class-switched variable pairs, so a class is what switches them.

## Alternatives considered

- Mutating the registered theme: rejected in the pull request because it is shared between instances.
- Only the CSS `color-scheme` property: see above.

## Consequences

- An instance can set the options without naming a theme.
- Portal elements need the scope class too, which the manager now maintains.

## Open questions / not recorded

- Which options a theme may still lock is not recorded.
