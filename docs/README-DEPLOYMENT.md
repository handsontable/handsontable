# Documentation deployment guidelines

This page covers guidelines for deploying the [Handsontable documentation](https://handsontable.com/docs).

## About documentation deployment

The documentation is deployed to **Cloudflare Pages**. A [`prod-docs/<MAJOR.MINOR>` branch](./README.md#handsontable-documentation-branches-structure) with the largest version number gets automatically tagged as the documentation's latest version.

Each push to a `prod-docs/<MAJOR.MINOR>` branch, and each new branch, runs the **Docs Production Deployment** workflow. The workflow builds that branch's Docker image, then deploys the whole site from the **latest** `prod-docs/<MAJOR.MINOR>` branch (see [Deploying the documentation to the production environment](#deploying-the-documentation-to-the-production-environment)). The `prod-docs/latest` branch does not trigger the workflow.

Two Cloudflare Pages projects back the documentation:

| Project | Apex URL | Serves |
|---|---|---|
| `handsontable-docs` | `handsontable-docs.pages.dev` (custom domain: [handsontable.com/docs](https://handsontable.com/docs)) | Production |
| `handsontable-docs-staging` | `handsontable-docs-staging.pages.dev` | Staging (`develop`) and per-PR previews |

`docs.handsontable.com` is a legacy custom domain on the `handsontable-docs` project. It pre-dates the move to `handsontable.com/docs` and is kept working for old bookmarks and inbound links, but every `GET`/`HEAD` on it answers with a `301` to the matching page on `handsontable.com`. The redirect is implemented in `docs/cloudflare/_worker.js` (rule 12a, see `LEGACY_DOCS_HOSTS`) rather than in the Cloudflare dashboard, so it stays in version control with the rest of the routing rules.

Two details are load-bearing. The rule sits **above** the cookie-reading rules 12b-17 on purpose: those answer with a `302` because their destination depends on the `docs_fw` cookie, and a `302` is not a canonicalisation signal, so a legacy URL answered by one would never leave the search index. Placing the cut there also moves the framework decision to the host that actually holds the cookie, since cookies are host-scoped. And do not add a `*.pages.dev` apex to `LEGACY_DOCS_HOSTS` - the staging apex and the per-PR previews are served from the same worker, so redirecting them would break documentation review.

A Cloudflare Pages deployment is served at the apex `<project>.pages.dev` only when its `wrangler --branch` matches the project's production branch label (a stable label, not a git branch). Production uses the label `production`; staging uses `develop`. Per-PR builds deploy to the branch `pr-<N>`, served as an isolated preview at `pr-<N>.handsontable-docs-staging.pages.dev`.

The build scripts that assemble the multi-version documentation site live in the `docs/deploy/` directory. The redirect and rewrite logic is implemented in the Cloudflare Pages worker at `docs/cloudflare/_worker.js`.

> **The Cloudflare worker is the single source of truth for redirects.** See the [Redirects](#redirects) section below before editing any redirect rule.

## Deploying the documentation

Handsontable's [GitHub Actions setup](https://github.com/handsontable/handsontable/actions) deploys the documentation to Cloudflare Pages.

### Deploying the documentation to the staging environment

Staging documentation is deployed to Cloudflare Pages either automatically or manually based on the following diagram.

```mermaid
flowchart TD
    Docs[Documentation Stage on Cloudflare Pages]
    Push[Push on files <pre>docs/*</pre>]
    Manual[Manual <pre>workflow_dispatch</pre>]
    PullRequest[Pull Request event]
    PullRequestClose[Pull Request close]
    Apex[Deploy develop to apex <pre>handsontable-docs-staging.pages.dev</pre>]
    Preview[Generate a preview at <pre>BRANCH.handsontable-docs-staging.pages.dev</pre>]
    Destroy[Destroy, if exists, the preview at <pre>pr-N.handsontable-docs-staging.pages.dev</pre>]
    Push -->|Automatic on develop| Apex
    Manual -->|Manual trigger on a non-develop branch| Preview
    PullRequest --> |Manual approve on PR page| Comment[Bot comments on PR page with URL]  --> Preview
    PullRequestClose --> |Automatic| Destroy
    Docs --> Push
    Docs --> Manual
    Docs --> PullRequest
    PullRequest --> PullRequestClose
```

#### `workflow_dispatch` manual trigger on any branch

To deploy the documentation to the staging environment, from GitHub Actions:

1. Go to [github.com/handsontable/handsontable/actions](https://github.com/handsontable/handsontable/actions).
2. Select the **Docs Staging Deployment** workflow.
3. Select the **Run workflow** drop-down.
4. Select the branch that you want to deploy.
5. Select **Run workflow**.

The deploy target depends on the branch:

- `develop` deploys to the staging apex `handsontable-docs-staging.pages.dev`.
- A `release/x.y.z` branch (RC build) deploys to `rc-<version>.handsontable-docs-staging.pages.dev` (a stable per-version URL the release pipeline links to).
- Any other branch deploys to a sanitized branch-name preview at `<branch>.handsontable-docs-staging.pages.dev`.

#### Manual trigger on pull request page

On the pull request page there will be a pipeline in waiting mode that, once [approved](https://docs.github.com/en/actions/managing-workflow-runs-and-deployments/managing-deployments/managing-environments-for-deployment#required-reviewers), (re)generates a Cloudflare Pages preview of the documentation and posts the `pr-<N>.handsontable-docs-staging.pages.dev` URL in a PR comment.

When the pull request is closed, the preview deployment is deleted.

### Deploying the documentation to the production environment

To deploy the documentation to the [production environment](https://handsontable.com/docs), from GitHub Actions:

1. Go to [github.com/handsontable/handsontable/actions](https://github.com/handsontable/handsontable/actions).
2. Select the **Docs Production Deployment** workflow.
3. Select the **Run workflow** drop-down.
4. Select the Docs production branch that you want to deploy (e.g. `prod-docs/12.1`).
5. Optionally set the inputs described below.
6. Select **Run workflow**.

A push to a `prod-docs/<MAJOR.MINOR>` branch builds and pushes that branch's Docker image. The deploy itself always runs from the checkout of the **latest** branch, the one with the highest stable release minor, so the deploy scripts and `cloudflare/_worker.js` of an older branch never reach production:

- On the latest branch, the same run assembles and deploys the site.
- On an older branch, the run dispatches the workflow on the latest branch with `deploy-only`, and links to that run in its summary. The older branch's run ends green as soon as GitHub accepts the dispatch, so it says nothing about the deploy. After a hotfix push to an older branch, open the dispatched run on the latest branch: a failed deploy shows up only there.

The workflow has two manual inputs:

- `deploy-only` skips the image build and deploys from the images already in GHCR.
- `dry-run` skips the image build and assembles the site and the worker, then uploads a review sample as the `docs-production-dry-run` artifact (kept for three days). The whole multi-version site is too large to upload, so the artifact holds `file-listing.tsv` (the path and size of every assembled file), the HTML of versions 9.0, 12.4, 14.6, 17.0, 17.1, and 18.1 with the shared `_old-docs-notice` assets, the root `index.html` and `404.html` of the latest version, and `_worker.js`. A version that is the latest has no folder of its own and is skipped. It runs on any branch, including a pull request branch, and does not touch Cloudflare or Algolia.

Only one production deploy runs at a time, and a running deploy is never cancelled. GitHub keeps one pending run per concurrency group, so when a second and a third run queue behind a running deploy, the newer pending run replaces the older one. That is harmless, because every deploy assembles from the GHCR images and not from its own build.

The deploy assembles the multi-version site (current plus previous versions, pulled from the published GHCR Docker images) using the scripts in `docs/deploy/`, then deploys it to the `handsontable-docs` Cloudflare Pages project on the `production` branch label, which serves it at the apex.

During assembly, four scripts post-process the frozen previous-version builds (which are never rebuilt):

- `rewriteVersionedPaths.mjs` prefixes root-relative links in Astro builds (>= 17.1) with their version segment, including the `/docs/` base inside Vite's `_astro/preload-helper.*.js`. It also points the social card URLs in the `og:image` and `twitter:image` tags at the version's own `/docs/<version>/social/` copies.
- `injectBannerTopCss.mjs` injects a CSS override into legacy VuePress builds, so the "newer version available" banner renders at the top of the page instead of the bottom (PRO-1303).
- `stripCanonicalLinks.mjs` removes the canonical link from every previous version (see [Older versions stay out of search results](#older-versions-stay-out-of-search-results)).
- `injectOldDocsNotice.mjs` gives every previous version the old-docs banner and popup of the current docs, and installs their script and stylesheet once under `/docs/_old-docs-notice/` with a content hash in the file names. The hash guards against edge and browser caching: a new Pages deployment does not keep the old hashed files, so a stale cached page requests files that now answer 404, and shows no notice or an unstyled one until the page is reloaded. It runs after `rewriteVersionedPaths.mjs` and `stripCanonicalLinks.mjs`.

The notice is cosmetic, so `build_current_version.sh` runs the asset install, and the injection per version, so that a failure prints a `::warning::` and the deploy goes on. The content of every version still ships. The assets are installed before the version loop, and when the install fails no page is injected, so every version keeps its old banner. A VuePress page's new banner is staged visually hidden by that stylesheet alone, so a page injected without it would show the bare banner above the app.

These changes take effect in production only after they land on the latest `prod-docs/<MAJOR.MINOR>` branch, because every deploy runs from its checkout. A hotfix push to an older branch builds its image and hands the deploy to the latest branch, so it cannot revert an assembly-script change. The same holds for `cloudflare/_worker.js`, which the deploy copies from the latest branch's checkout.

### Reverting a production deployment

To revert a production deployment to a previous version:

1. Revert the commit on the latest `prod-docs/<MAJOR.MINOR>` branch and push. The push runs the workflow, which rebuilds the image and deploys.
2. To redeploy without a new commit, go to [github.com/handsontable/handsontable/actions](https://github.com/handsontable/handsontable/actions), select **Docs Production Deployment**, and select **Run workflow** with `deploy-only` on the latest branch.

To roll back instantly, use the Cloudflare dashboard: open the `handsontable-docs` project, find a previous production deployment, and promote it via **Rollback to this deployment**. A rollback does not change the branches, so the next deploy publishes the branch state again.

## Redirects

Redirect rules are implemented in `cloudflare/_worker.js` - the **sole** authority for both production and staging. When a `_worker.js` is present, Cloudflare Pages ignores `_redirects` entirely, so this worker re-implements every redirect rule. It is **hand-maintained** - there is no generator. See `cloudflare/README.md` for the full rule catalog and the concepts (framework cookie, latest-version substitution, legacy version routing) behind it.

When you add, change, or remove a redirect (for example, after renaming a page's `permalink`), add the old-slug-to-new-slug rule for all four framework prefixes (`javascript-/react-/angular-/vue-data-grid`) to the `CROSS_FRAMEWORK_PAGES` map in `cloudflare/_worker.js` (it is matched before the static-asset fallthrough). Do **not** point a `:major.:minor` versioned wildcard at the new slug - that wildcard matches every frozen older version where the page still lives at the old slug.

`docker/redirects-autogenerated.conf` is generated at build (`# DO NOT EDIT`); it only normalizes `/docs/next/...` to `/docs/...` and does not handle same-version renames. `docker/redirects.conf` is reserved for ancient slug families and does not serve production.

### Latest-version redirect (`/docs/<latest>/* → /docs/*`)

The latest version's docs are also served at the unversioned `/docs/...` root, so the versioned URLs (for example, `/docs/18.0/angular-data-grid`) are duplicates of the unversioned canonical (`/docs/angular-data-grid`). The worker redirects the versioned form to the unversioned one (rule 1b): the `__LATEST_DOCS_VERSION__` placeholder in its `LATEST_VERSION` constant is substituted at deploy time by the "Add Cloudflare worker to production deploy" step in `docs-production.yml`, which reads `deploy/LATEST_DOCS_VERSION` - a file written by `build_current_version.sh` from the same `getListOrPreviousVersions.mjs` source that decides the content layout. This must be the *latest released* version, not the `prod-docs/<MAJOR.MINOR>` branch being deployed - those differ whenever a hotfix goes out to an older docs version, and substituting the branch name would misroute that version's URLs. If the placeholder is left unreplaced (for example, on staging previews, which have no versioned docs), the worker's `\d+\.\d+` guard makes the rule a no-op.

This redirect is **not** a page rename, so it does not need a `CROSS_FRAMEWORK_PAGES` entry - it strips the latest-version prefix from any path.

## Older versions stay out of search results

Every older docs version (`/docs/<MAJOR.MINOR>/...`, below the latest) stays online for readers who pin a version, but search engines must not list it next to the current docs. Three pieces work together:

- **`X-Robots-Tag: noindex`.** The worker's `withIndexingHeaders()` sets it on every non-redirect response under `/docs/<MAJOR.MINOR>/`, HTML and assets alike. The latest version never gets it, because rule 1b redirects it first.
- **No versioned sitemaps.** Each frozen build still ships its own sitemap (`sitemap.xml` in VuePress builds, `sitemap-index.xml` and `sitemap-<n>.xml` in Astro builds). Rule 18d answers `410` for them, so nothing advertises the `noindex` pages. The current sitemaps have no version segment and are not affected.
- **No canonical on older versions.** A `noindex` page with a canonical that points at another page sends conflicting signals, and a search engine may apply the `noindex` to the canonical target - the current docs. Versions 9.0 to 14.2, and 17.1 and later, point their canonical at the current page. Versions 14.3 to 17.0 point it at themselves, because #10900 built it from the versioned base. `deploy/stripCanonicalLinks.mjs` removes the tag from the HTML of every previous version, in both attribute orders. VuePress builds also re-insert the canonical on the client, on mount and on every route change (`updateCanonicalLink()` in the root mixin), so the script also disables that insert in the `.js` files under `assets/js/`. The minified insert is the same in every deployed VuePress build. When a build has an `app.*.js` bundle but no match, the script prints a warning in the deploy log, and that version's pages get their canonical back on the client.

All three only work while the versioned paths stay crawlable: a `Disallow` for them in `robots.txt` (served by the marketing site, not this repository) would hide the header from crawlers. Removing an indexed URL from search results takes a recrawl. The Search Console removals tool hides URL prefixes in the meantime, and legacy sitemaps submitted there must be removed by hand.
