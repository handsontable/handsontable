#!/bin/bash
# Fail closed: abort on any error, unset variable, or failed pipe stage so a
# partial bundle never reaches production. The Cloudflare deploy steps
# are gated on this script succeeding.
set -euo pipefail

mkdir -p docs/docs
node getListOrPreviousVersions.mjs > VERSIONS_VARS
source VERSIONS_VARS
rm VERSIONS_VARS

if [ -z "${LATEST_VERSION:-}" ]; then
    echo "ERROR: LATEST_VERSION is empty - aborting production docs build." >&2
    exit 1
fi

# Hand the resolved latest version to the "Add Cloudflare worker" workflow
# step. It must match the content layout assembled below (latest version's
# docs at the unversioned /docs root), not the prod-docs/<MAJOR.MINOR> branch
# being deployed - those can differ when hotfixing an older version.
printf '%s' "$LATEST_VERSION" > LATEST_DOCS_VERSION

# The script and the stylesheet that the frozen versions' pages link, under
# /docs/_old-docs-notice/. They are installed before any page links them: a
# VuePress page's staged banner is hidden only by that stylesheet, so a page
# injected without it would show the bare banner above the app. When the
# install fails, no page is injected and every frozen version keeps its old
# banner. The latest version's copy below merges into the same tree and holds
# no _old-docs-notice directory, so it cannot overwrite the files.
#
# The notice is cosmetic, so a failure warns and the deploy goes on.
NOTICE_ASSETS_INSTALLED=true
if ! node injectOldDocsNotice.mjs --install-assets ./docs/docs; then
    NOTICE_ASSETS_INSTALLED=false
    echo "::warning::The old-docs notice assets were not installed, so no frozen version gets the notice. Every version keeps its old banner."
fi

for version in ${PREVIOUS_VERSIONS:-}
do
    echo "Building version $version"
    img_id=$(docker create "ghcr.io/handsontable/handsontable/handsontable-documentation:v$version")

    # Two image layouts exist. Legacy VuePress images (<= 17.0) nest the site under
    # /usr/share/nginx/html/docs/<version>/. Astro images (>= 17.1) store the site flat at
    # /usr/share/nginx/html/docs/. Either way the assembled site needs the version's files under
    # ./docs/docs/<version>/, so try the nested path first and fall back to copying the flat root.
    if docker cp "$img_id:/usr/share/nginx/html/docs/$version" "./docs/docs/$version" 2>/dev/null; then
        echo "  copied nested layout (/docs/$version)"

        # Legacy VuePress builds from mid-14.x through 17.0 render the
        # "newer version available" banner at the bottom of the page, where
        # readers miss it (PRO-1303). These builds are never rebuilt, so
        # inject a CSS override that moves the banner to the top. The script
        # self-gates on the broken layout, leaving older top-banner themes
        # and bannerless pages byte-identical.
        node injectBannerTopCss.mjs "./docs/docs/$version"
    else
        docker cp "$img_id:/usr/share/nginx/html/docs" "./docs/docs/$version"
        echo "  copied flat layout (/docs) into /docs/$version"

        # Astro (>=17.1) images are built with an unversioned base, so every
        # internal href/src is root-relative with no version segment. Rewrite
        # them now that the build is nested under /docs/$version, otherwise
        # any link click on this version resolves to the unversioned root
        # (whatever is currently deployed as latest) instead of staying here.
        node rewriteVersionedPaths.mjs "./docs/docs/$version" "$version"
    fi

    # Older versions are served noindex (worker withIndexingHeaders()). Drop
    # their canonical, which mostly points at the current docs: noindex plus
    # a canonical to another page are conflicting signals. Covers the HTML
    # of both layouts and the VuePress client, which re-inserts it.
    node stripCanonicalLinks.mjs "./docs/docs/$version"

    # Every frozen version gets the old-docs banner and popup of the current
    # docs, baked in with this version and the latest one. It runs
    # after rewriteVersionedPaths.mjs because its asset URLs must stay
    # unversioned, and only when the files it links were installed above.
    #
    # The notice is cosmetic, so a failure here warns and the deploy goes on:
    # the content of the version must still ship. The injector writes each page
    # through a temp file and a rename, so a crash leaves every page either
    # untouched (it keeps its old banner) or complete.
    if [ "$NOTICE_ASSETS_INSTALLED" = true ] \
        && ! node injectOldDocsNotice.mjs "./docs/docs/$version" "$version" "$LATEST_VERSION"; then
        echo "::warning::The old-docs notice was not added to version $version. Its pages keep their old banner."
    fi

    docker rm "$img_id" >/dev/null
done

echo "Building current version $LATEST_VERSION"
img_id=$(docker create "ghcr.io/handsontable/handsontable/handsontable-documentation:v$LATEST_VERSION")
docker cp "$img_id:/usr/share/nginx/html/docs" ./docs

cp docs/docs/404.html docs/404.html
