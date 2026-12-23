---
type: reference
title: Supported frameworks
metaTitle: Supported frameworks | Handsontable DataGrid for JavaScript
description: The React, Angular, and Vue versions that each Handsontable DataGrid release line supports, and how framework support follows the long-term support policy.
permalink: /supported-frameworks
canonicalUrl: /supported-frameworks
tags:
  - compatibility
  - react
  - angular
  - vue
react:
  metaTitle: Supported frameworks | Handsontable DataGrid for React
angular:
  metaTitle: Supported frameworks | Handsontable DataGrid for Angular
vue:
  metaTitle: Supported frameworks | Handsontable DataGrid for Vue
searchCategory: Guides
category: Technical specification
---
Handsontable DataGrid supports React, Angular, and Vue. This page lists the framework versions that each release line supports, and how long that support lasts.

[[toc]]

## Overview

Handsontable DataGrid runs in plain JavaScript and has an official wrapper for each of three frameworks. Since Handsontable `19.0.0`, each wrapper declares the framework versions it supports in the `peerDependencies` field of its `package.json`, and your package manager reports it when your framework version is out of that range.

| Framework | Wrapper package |
| --------- | --------------- |
| React | [`@handsontable/react-wrapper`](https://www.npmjs.com/package/@handsontable/react-wrapper) |
| Angular | [`@handsontable/angular-wrapper`](https://www.npmjs.com/package/@handsontable/angular-wrapper) |
| Vue | [`@handsontable/vue3`](https://www.npmjs.com/package/@handsontable/vue3) |

The plain JavaScript package, `handsontable`, doesn't depend on any framework.

## Supported versions

Each Handsontable release line supports these framework versions. Even-numbered lines are [Long-term support (LTS)](@/guides/upgrade-and-migration/long-term-support/long-term-support.md) lines.

| Handsontable | Release type | React | Angular | Vue |
| ------------ | ------------ | ----- | ------- | --- |
| `19.x` | Current-only | 18 or newer | 16 to 22 | 3.2.22 or newer |
| `18.x` | LTS | 18 and 19 | 16 to 22 | 3.2.22 to 3.5 |
| `16.x` | LTS | 18 and 19 | 16 to 21 | 3.2.22 to 3.5 |

The table lists the release lines that still get updates. For a line that isn't the latest one, each cell names the newest framework version that line was tested with.

Since Handsontable `19.0.0`, the React wrapper declares its React range. The `16.x` and `18.x` wrappers don't declare one, and they're tested with React 18 and 19. React 17 isn't supported, because the wrapper uses the `useId` hook from React 18.

### Angular 21 and newer

Angular 21 introduced breaking changes that older versions of `@handsontable/angular-wrapper` don't handle. With Angular 21 or newer, use `@handsontable/angular-wrapper` `16.2` or later.

### Older wrapper packages

`@handsontable/angular-wrapper` doesn't support Angular versions older than 16, `@handsontable/react-wrapper` doesn't support React versions older than 18, and `@handsontable/vue3` doesn't support Vue 2. For those, use the deprecated package with Handsontable `16.x`. The last version of each is `16.2.0`.

| Deprecated package | Replaced by |
| ------------------ | ----------- |
| [`@handsontable/angular`](https://www.npmjs.com/package/@handsontable/angular) | `@handsontable/angular-wrapper` |
| [`@handsontable/react`](https://www.npmjs.com/package/@handsontable/react) | `@handsontable/react-wrapper` |
| [`@handsontable/vue`](https://www.npmjs.com/package/@handsontable/vue) (Vue 2) | `@handsontable/vue3` |

## Support policy

Framework support follows the [long-term support policy](@/guides/upgrade-and-migration/long-term-support/long-term-support.md) and each framework's own release cycle.

### Minimum versions

Each Handsontable major version supports every framework version that the framework's maintainers still support on the day it ships:

| Framework | Supported at release |
| --------- | -------------------- |
| Angular | Every version the [Angular release schedule](https://angular.dev/reference/releases) lists as supported |
| React | The two latest major versions (see [React versions](https://react.dev/versions)) |
| Vue | The latest Vue 3 minor version (see [Vue releases](https://vuejs.org/about/releases)) |

A release line can support older versions than this rule requires. The [Supported versions](#supported-versions) table lists what each line supports.

Handsontable raises a minimum version only in a major release, never in a minor or patch release. An LTS line keeps its minimum versions for its whole support period.

### New framework versions

Whether a release line adds support for a new framework major version depends on the line's support phase:

| Phase | New framework major versions |
| ----- | ---------------------------- |
| Current | Added in a minor or patch release |
| Active LTS | Added in a patch release, on a best-effort basis |
| Maintenance LTS | Not added. The line receives security fixes only |

For example, a new Angular major version that ships while `18.x` is in Active LTS can get support in an `18.x` patch release. Once `18.x` moves to Maintenance LTS, its Angular range doesn't change anymore.

If a new version of a framework that a line already supports breaks something that worked before, that's an [environment regression](@/guides/upgrade-and-migration/long-term-support/long-term-support.md#regressions). The backport policy decides by severity whether an Active LTS line gets the fix, and schedules it with elevated urgency.

Since `17.1.0`, the Angular wrapper declares an upper limit for Angular. Handsontable raises it once the new Angular major version passes the integration tests, so a new Angular release can't break an existing Handsontable version unnoticed.

### Dropping a framework version

Handsontable drops a framework version only in a major release. The [changelog](@/guides/upgrade-and-migration/changelog/changelog.md) and the migration guide of that major version list each dropped version, so you can plan the upgrade together with your framework upgrade.

## Related articles

<div class="boxes-list">

- [Supported browsers](@/guides/technical-specification/supported-browsers/supported-browsers.md)
- [Long-term support (LTS)](@/guides/upgrade-and-migration/long-term-support/long-term-support.md)
- [Versioning policy](@/guides/upgrade-and-migration/versioning-policy/versioning-policy.md)
- [Deprecation policy](@/guides/upgrade-and-migration/deprecation-policy/deprecation-policy.md)
- [Installation](@/guides/getting-started/installation/installation.md)

</div>
