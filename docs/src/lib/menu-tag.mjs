/**
 * Helpers for the sidebar chip ("New" / "Updated") of a content page.
 *
 * A writer sets `menuTag: new | updated` and nothing else: the tag is then
 * pending, meaning it belongs to the next release cut from the branch. The
 * stable release of an `X.Y.0` version stamps every pending tag with
 * `menuTagVersion: "X.Y"` (`scripts/stamp-menu-tags.mjs`, run by the
 * `stable-prepare` job in `.github/workflows/publish.yml`). A build shows the
 * chip while the tag is pending or while its stamp names the line the build
 * documents, so chips expire after one release with no page edit.
 *
 * The sidebar (`src/sidebar.mjs`), the stamping script, and the validator
 * (`scripts/validate-menu-tags.mjs`) all go through this module.
 */

/**
 * The `menuTag` values with a chip.
 */
export const MENU_TAGS = ['new', 'updated'];

/**
 * The frontmatter key the release writes.
 */
export const STAMP_KEY = 'menuTagVersion';

/**
 * A release line, e.g. "19.1".
 */
export const STAMP_PATTERN = /^\d+\.\d+$/;

const VERSION_PATTERN = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/;

/**
 * The release line (`MAJOR.MINOR`) of a version, e.g. "19.1" for "19.1.0-rc1".
 *
 * @param {unknown} version
 * @returns {string|null} Null when the value is not a version.
 */
export function toLine(version) {
  const match = typeof version === 'string' ? VERSION_PATTERN.exec(version.trim()) : null;

  return match ? `${Number(match[1])}.${Number(match[2])}` : null;
}

/**
 * Whether a version is a stable `X.Y.0` release: the only kind that stamps.
 * A patch is cut from the previous release tip, and a pre-release may still
 * change, so neither stamps.
 *
 * @param {unknown} version
 * @returns {boolean}
 */
export function isStampingVersion(version) {
  return typeof version === 'string' && /^\d+\.\d+\.0$/.test(version.trim());
}

/**
 * The page's tag and stamp, read from parsed frontmatter.
 *
 * @param {Record<string, unknown>} data
 * @returns {{ tag: string|null, stamp: unknown }}
 */
export function readMenuTag(data) {
  const tag = data.menuTag ? String(data.menuTag).toLowerCase() : null;

  return { tag, stamp: data[STAMP_KEY] };
}

/**
 * Whether the sidebar shows the chip for a page in a build of `buildVersion`.
 *
 * - No tag: no chip.
 * - A tag without a stamp is pending (or written before stamping existed):
 *   it shows, as every tag did before.
 * - A stamped tag shows only in a build of the stamped line.
 * - When the build version cannot be read, every tag shows.
 *
 * @param {{ tag: string|null, stamp: unknown }} menuTag
 * @param {string} buildVersion `handsontable/package.json` version.
 * @returns {boolean}
 */
export function isMenuTagVisible({ tag, stamp }, buildVersion) {
  if (!tag) {
    return false;
  }

  if (stamp === undefined || stamp === null) {
    return true;
  }

  const line = toLine(buildVersion);

  if (line === null) {
    return true;
  }

  return String(stamp) === line;
}

/**
 * Why a page's tag or stamp is invalid, or null when it is valid.
 *
 * @param {Record<string, unknown>} data Parsed frontmatter.
 * @returns {string|null}
 */
export function menuTagError(data) {
  const hasTag = Object.hasOwn(data, 'menuTag');
  const hasStamp = Object.hasOwn(data, STAMP_KEY);

  // The sidebar reads the tag lowercased (`readMenuTag`), so `Updated` is valid.
  if (hasTag && !(typeof data.menuTag === 'string' && MENU_TAGS.includes(data.menuTag.toLowerCase()))) {
    return `menuTag must be one of ${MENU_TAGS.join(', ')}, got ${JSON.stringify(data.menuTag)}`;
  }

  if (!hasStamp) {
    return null;
  }

  if (!hasTag) {
    return `${STAMP_KEY} without menuTag: remove the ${STAMP_KEY} line together with the tag`;
  }

  const stamp = data[STAMP_KEY];

  if (typeof stamp !== 'string' || !STAMP_PATTERN.test(stamp)) {
    return `${STAMP_KEY} must be a quoted "MAJOR.MINOR" string such as "19.1", got ${JSON.stringify(stamp)}`;
  }

  return null;
}

/**
 * Adds the stamp as the first line of a page's frontmatter. The first line
 * keeps the stamp away from the `menuTag` line, which release picks and badge
 * edits change. It can still conflict with an edit of the page's first key,
 * so `scripts/stamp-menu-tags.mjs` simulates the merge-back and takes out
 * every stamp that would conflict.
 *
 * Text-level on purpose: the rest of the file keeps its bytes. The caller
 * decides whether the page is pending (see `readMenuTag`).
 *
 * @param {string} text The whole page source.
 * @param {string} line A release line, e.g. "19.1".
 * @returns {string} The stamped source, or `text` when it has no frontmatter.
 */
export function stampSource(text, line) {
  if (!STAMP_PATTERN.test(line)) {
    throw new Error(`Not a release line: ${JSON.stringify(line)}`);
  }

  const match = /^---\r?\n/.exec(text);

  if (!match) {
    return text;
  }

  const eol = match[0].endsWith('\r\n') ? '\r\n' : '\n';

  return `${match[0]}${STAMP_KEY}: "${line}"${eol}${text.slice(match[0].length)}`;
}

/**
 * Removes the stamp from a page's frontmatter, the reverse of `stampSource`.
 * Text-level, like `stampSource`: every other byte stays.
 *
 * @param {string} text The whole page source.
 * @returns {string} The source without its `menuTagVersion` line, or `text`
 *   when the frontmatter has none.
 */
export function unstampSource(text) {
  const lines = text.split(/(?<=\n)/);

  if (!/^---\r?\n$/.test(lines[0] ?? '')) {
    return text;
  }

  for (let i = 1; i < lines.length; i++) {
    if (/^---\s*$/.test(lines[i])) {
      break;
    }

    if (lines[i].startsWith(`${STAMP_KEY}:`)) {
      lines.splice(i, 1);

      return lines.join('');
    }
  }

  return text;
}
