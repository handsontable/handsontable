# 0115. Use the `@handsontable/pikaday` fork for the date picker, then drop `pikaday` from the dependencies

- Status: Accepted (reconstructed from history)
- Date: 2024-01-02
- Evidence:
  - 3388fcb484 "Support for fullstack frameworks (SSR) (#10575)" (2024-01-02)
  - dbd8d56168 "Add `pikaday` to `peerDependencies` to ensure backward compatibility for `14.1.0`. (#10715)" (2024-01-10)
  - 317e00ffe8 "Move the pikaday dependency from peerDependencies to dependencies to ensure yarn support for the fix from #10715. (#10718)" (2024-01-11)
  - 9a96be1136 "Update production dependencies (remove Pikaday, bump Numbro, DOMPurify and momentjs) (#10929)" (2024-04-18)
  - 9ed28545e1 "Revert the braking changes from develop (#10949)" (2024-04-26)
  - 898d683752 "Remove `pikaday` and update `numbro` from prod dependencies (#10950)" (2024-11-08)
  - #10929, #10950
  - CHANGELOG 14.1.0: "Added `pikaday` to `handsontable`s `dependencies`, to ensure backward compatibility of Handsontable 14.1.0. #10715"
  - CHANGELOG 15.0.0: "Breaking change: Updated the production dependencies (replaced `pikaday` with `@handsontable/pikaday`, updated `numbro` and `dompurify`) #10929"

## Context

The date editor (`handsontable/src/editors/dateEditor/dateEditor.js`) used the third-party `pikaday` package. In the SSR commit of 2024-01-02, the import changed from `pikaday` to `@handsontable/pikaday`, with its CSS. The SSR PR does not explain the switch. Inferred from the commit contents: the fork was needed for the same goal as the SSR change, but the history does not state it.

## Decision

Take the date picker from a Handsontable-owned fork, `@handsontable/pikaday`, and stop shipping `pikaday` and `@types/pikaday` as production dependencies.

## How it works (as built then)

- 14.1.0 (2024-01-16): the editor imports `@handsontable/pikaday`. Existing applications may still import `pikaday` themselves, so `pikaday` and `@types/pikaday` were added to `handsontable/package.json` to keep 14.1.0 backward compatible. They were first added as `peerDependencies` (dbd8d56168) and a day later moved to `dependencies`, "to ensure yarn support" (317e00ffe8).
- #10929 (April 2024) removed `pikaday` from the dependencies, bumped `numbro` from 2.1.2 to 2.5.0, `dompurify` from 2 to 3, and `moment` from 2.29.4 to 2.30.1. The PR says `pikaday` "was kept here only for compatibility reasons". It is marked as a breaking change.
- That change was reverted from `develop` on 2024-04-26 (9ed28545e1) and applied again on 2024-11-08 (#10950, "fixes" #10929). It shipped in 15.0.0.

## Alternatives considered

The compatibility dependency was the alternative to removing `pikaday` at once. It lasted from 14.1.0 until 15.0.0. Other date pickers: not recorded in the history.

## Consequences

- Applications that imported `pikaday` through Handsontable's dependency tree must add it themselves from 15.0.0.
- The compatibility period is the pattern later formalized in the deprecation policy (see the LTS and deprecation record).

## Open questions / not recorded

- Why the fork was created and what it changes compared with `pikaday` 1.8.2. Not recorded in the history.
- Why the April removal was reverted. The revert title says "braking changes from develop"; the reason beyond that is not recorded.
