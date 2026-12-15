---
type: explanation
title: Long-term support (LTS)
metaTitle: Long-term support (LTS) | Handsontable DataGrid for JavaScript
description: LTS (Long-Term Support) versions are Handsontable DataGrid releases that are maintained for an extended period. 
permalink: /long-term-support
canonicalUrl: /long-term-support
react:
  metaTitle: Long-term support (LTS) | Handsontable DataGrid for React
angular:
  metaTitle: Long-term support (LTS) | Handsontable DataGrid for Angular
vue:
  metaTitle: Long-term support (LTS) | Handsontable DataGrid for Vue
searchCategory: Guides
category: Upgrade and migration
---
LTS (Long-Term Support) versions are Handsontable DataGrid release lines that are maintained and supported for an extended period. 

[[toc]]

## Release types

Handsontable has two types of release lines: **Current** and **Long-Term Support (LTS)**. The project adopts an even-numbered LTS pattern to provide predictable, stable releases for enterprise and production environments.

Both **Current** and **LTS** releases are production-ready. **Current** releases should be used in production by those who value new features and all bug fixes over stability. **LTS** releases should be used in production by those who value stability over new features and minor bug fixes. The LTS schedule is designed to provide a reliable platform for applications that need extended maintenance windows and predictable upgrade cycles.

## Release schedule

Major releases occur once every 6 months. Even-numbered releases (`16.0.0`, `18.0.0`, `20.0.0`, `22.0.0`) become **Long-Term Support releases**, while odd-numbered releases (`17.0.0`, `19.0.0`, `21.0.0`) are **Current-only releases**.

Each LTS release line begins as the **Current** release for the first 6 months to allow for stabilization. After 6 months, when the next major version ships, it transitions to **Active LTS** status. This ensures thoroughly tested code enters long-term support, providing enterprise users with maximum stability.

The diagram below shows the order of the release lines and the relative length of each support phase. It doesn't show dates. For the dates of past releases, see [Release dates](#release-dates).

<span class="img-light">

![LTS release schedule: the order of release lines and the length of their support phases](/img/lts-light.svg)

</span>

<span class="img-dark">

![LTS release schedule: the order of release lines and the length of their support phases](/img/lts-dark.svg)

</span>

### Release dates

| Release line | Release type | Released           |
| ------------ | ------------ | ------------------ |
| `16.0.0`     | LTS          | July 9, 2025       |
| `17.0.0`     | Current-only | March 9, 2026      |
| `18.0.0`     | LTS          | June 30, 2026      |
| `19.0.0`     | Current-only | November 26, 2026  |

For every release, including minor and patch releases, see the [changelog](@/guides/upgrade-and-migration/changelog/changelog.md).

## Support phases

Every major release progresses through distinct support phases:

*   **Current** - The latest version under active development, receiving all new features, bug fixes, and improvements. Both LTS and Current-only releases start here for 6 months.
*   **Active LTS** - Available only for even-numbered releases. During this 10-month phase, releases receive critical bug fixes, and security updates. No new features are added to maintain stability.
*   **Maintenance LTS** - The final 14-month phase for LTS releases, where only security fixes are applied. This provides a transition period for migration to newer LTS versions.
*   **End-of-Life** - No further updates, security patches, or support. Users should migrate to a supported version before this phase.

Current-only (odd-numbered) releases skip the LTS phases entirely, moving directly from Current to End-of-Life after 6 months. These releases allow the community to preview and test upcoming features before they stabilize in the next LTS release.

### Support status by version

The LTS policy applies to Handsontable `16.0.0` and later. Versions released before `16.0.0` (`15.x` and earlier) predate this policy and are no longer supported.

| Release line                                                                  | Release type  | Support                                                                                      |
| ----------------------------------------------------------------------------- | ------------- | -------------------------------------------------------------------------------------------- |
| `15.x` and earlier                                                            | Pre-policy    | **End-of-Life**: no longer supported                                                         |
| Even-numbered releases: `16.0.0`, `18.0.0`, `20.0.0`, and so on               | LTS           | Current, then Active LTS, then Maintenance LTS, then End-of-Life (about 30 months in total)  |
| Odd-numbered releases: `17.0.0`, `19.0.0`, `21.0.0`, and so on                | Current-only  | Current for 6 months, then **End-of-Life**                                                   |

## Choosing a release

*   For **mission-critical production deployments**, use the latest Active LTS version. These releases offer the best balance of stability, performance, and security with guaranteed long-term support. Enterprise environments with strict change management requirements particularly benefit from the predictable maintenance windows and extended support lifecycle.
*   For **agile production deployments**, either Current or Active LTS versions work well. The Current release provides access to the latest features and improvements, at the cost of frequent updates and changes that occasionally require your team to adapt your configuration.
*   For **new projects** starting development, consider the release timeline. If your production deployment is months away, starting with the Current release allows you to familiarize yourself with upcoming features that will stabilize in the next LTS.

### Version lifecycle

Each LTS release receives approximately **30 months of total support**:
*   6 months as Current release
*   10 months as Active LTS (critical fixes and security updates)
*   14 months as Maintenance LTS (security fixes only)

This extended support window ensures at least 12 months of overlap between consecutive LTS versions, providing ample time for testing and migration. Organizations can plan upgrades on a predictable 2-year cycle, moving from one LTS to the next.

## Migration strategy

The LTS model is designed to minimize disruption while ensuring applications stay secure and supported. When planning migrations:
*   **From LTS to LTS** - Recommended path for production systems (e.g., v16 → v18 → v20). Each jump represents approximately one year of development, with breaking changes clearly documented in migration guides.
*   **From Current to LTS** - If using an odd-numbered Current release, plan migration to the next even-numbered LTS release before the 6-month Current phase ends.
*   **Security patches** during the Maintenance phase are designed to be drop-in replacements with minimal risk. However, thorough testing in staging environments remains essential before production deployment.

## Backport policy

Backporting involves taking specific fixes from newer versions and retrofitting (cherry-picking) them to LTS releases, ensuring production systems receive critical updates without the disruption of major upgrades. Our backport policy prioritizes stability while addressing essential security and reliability concerns.

The backport process is selective and risk-aware. Not all fixes from newer versions are suitable for backporting -- only those that meet strict criteria for importance and stability. This approach ensures LTS releases remain stable and predictable while still receiving necessary updates.

Two things are assessed for every fix: its **severity**, which decides whether it is backported, and its **regression status**, which decides how urgently.

### Severity levels

*   **Critical** -- the grid is unusable or data integrity is at risk: it fails to render, throws on a documented configuration, corrupts or loses data, or a core interaction (scrolling, editing, selection) is permanently broken.
*   **Major** -- a documented feature does not work as specified, but a workaround exists or the impact is limited to a specific configuration.
*   **Minor** -- cosmetic or transient issues that do not prevent completing a task, including visual artifacts that resolve on their own.
*   **Performance** -- the grid works correctly, but slower than a previous release.

### Backport decision matrix

The following matrix defines which types of fixes are backported to each support phase:

| Issue Type | Current | Active LTS | Maintenance LTS |
| ---| ---| --- | --- |
| Security vulnerability | ✅  | ✅  | ✅  |
| Critical bug | ✅ | ✅ | - |
| Major/Minor bug | ✅ | - | - |
| Performance | ✅ | - | - |
| Feature | ✅ | - | - |

*   **Security vulnerabilities** receive immediate attention across all supported versions, including those in Maintenance LTS. These fixes are prioritized and released as quickly as possible to protect production deployments.
*   **Critical bugs** that significantly impact functionality are backported to Active LTS releases in the next patch version. These fixes undergo thorough testing to ensure they don't introduce new issues.
*   **Bugs and performance improvements** are backported to Active LTS only when they present low risk and critical importance. The evaluation considers the fix complexity, potential for regression, and number of affected users.
*   **New features** are never backported to LTS releases. This policy maintains the stability promise of LTS versions -- users can confidently apply updates knowing they contain only fixes, not functionality changes that might require application modifications.

### Regressions

A regression is a defect in behavior that worked before. Regression status does not change which column of the matrix a fix lands in, but it does change how quickly the fix is scheduled. A long-standing defect is not disqualified from a backport by its age -- it is assessed on severity alone.

| Type | Definition | Effect on urgency |
| ---| ---| --- |
| Version regression | Worked in an earlier release of the same LTS line, broke in a later one | Normal -- scheduled into the next patch |
| Environment regression | Worked with a previous browser or dependency version, broke with a new one | Elevated -- you changed nothing, so we treat it as a compatibility guarantee |
| Long-standing defect | Never worked in this LTS line; fixed only in a later major | None -- assessed on severity alone |

Keeping the Active LTS line working on current browser versions is part of the LTS commitment, so environment regressions are triaged ahead of other work at the same severity.

A browser update that *exposes* a defect already present in the LTS line is not an environment regression. To qualify, the same Handsontable version must be verifiably working on the previous browser version, so a reproduction on both the previous and the new browser version is required before a report is treated as one.

## Support commitment

Starting with version `16.0.0`, this LTS policy provides enterprise customers with the predictability and stability required for mission-critical applications. Version `16.x`, already in widespread production use, retroactively becomes our first Active LTS release, ensuring existing deployments receive continued support under this new model.

The commitment to long-term support reflects Handsontable's maturity as an enterprise-grade data grid solution. By maintaining multiple versions simultaneously and providing clear upgrade paths, we enable organizations to adopt Handsontable with confidence, knowing their investment is protected by a comprehensive support strategy.