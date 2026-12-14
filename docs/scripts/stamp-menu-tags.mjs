import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import { isStampingVersion, readMenuTag, stampSource, toLine } from '../src/lib/menu-tag.mjs';

/**
 * Stamps the pending sidebar chips of a stable `X.Y.0` release, and checks
 * that the stamps survived the merge of the release back to develop.
 *
 * Stamp (the `stable-prepare` job of `.github/workflows/publish.yml`, on the
 * release branch, before its commit):
 *
 *   node docs/scripts/stamp-menu-tags.mjs <version> [--develop-ref <ref>]
 *
 * Every page with a `menuTag` and no `menuTagVersion` gets
 * `menuTagVersion: "X.Y"` as its first frontmatter line. A patch or
 * pre-release version stamps nothing. A page whose `menuTag` on develop
 * (`origin/develop` by default) is missing or different is skipped: develop
 * removed the tag, or flagged a newer change, and a stamp would undo that at
 * the merge.
 *
 * Verify (the `stable-merge` job, after the merge to develop, before the push):
 *
 *   node docs/scripts/stamp-menu-tags.mjs --verify <version> <releaseRef> [<targetRef>]
 *
 * Fails when a page stamped with the release's line on `<releaseRef>` lost the
 * stamp on `<targetRef>` (`HEAD` by default) while it keeps the same tag: a
 * conflict resolution that took develop's side of the frontmatter.
 */

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(SCRIPT_DIR, '..', '..');
const CONTENT_DIR = resolve(SCRIPT_DIR, '..', 'content');
const CONTENT_PREFIX = 'docs/content/';

/**
 * Collects every Markdown page under `contentDir` that declares a `menuTag`
 * or a `menuTagVersion`.
 *
 * @param {string} contentDir
 * @returns {Array<{ file: string, source: string, tag: string|null, stamp: unknown }>}
 *   `file` is relative to `contentDir`, with forward slashes.
 */
export function collectTaggedPages(contentDir) {
  const pages = [];

  function scan(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);

      if (entry.isDirectory()) {
        scan(full);
      } else if (entry.name.endsWith('.md')) {
        const source = readFileSync(full, 'utf8');
        const { tag, stamp } = readMenuTag(matter(source).data);

        if (tag || stamp !== undefined) {
          pages.push({ file: relative(contentDir, full).split(sep).join('/'), source, tag, stamp });
        }
      }
    }
  }

  scan(contentDir);

  return pages.sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * Decides which pending pages to stamp.
 *
 * @param {Array<{ file: string, tag: string|null, stamp: unknown }>} pages
 * @param {(file: string) => ({ tag: string|null, stamp: unknown }|undefined)} developTagOf
 *   The page on develop, or `undefined` when develop has no such page.
 * @returns {{ stamp: string[], skip: Array<{ file: string, reason: string }> }}
 */
export function planStamps(pages, developTagOf) {
  const stamp = [];
  const skip = [];

  for (const page of pages) {
    if (!page.tag || page.stamp !== undefined) {
      continue;
    }

    const develop = developTagOf(page.file);

    if (develop === undefined) {
      stamp.push(page.file);
    } else if (develop.tag !== page.tag) {
      skip.push({ file: page.file, reason: develop.tag ? `develop has menuTag: ${develop.tag}` : 'develop removed the menuTag' });
    } else if (develop.stamp !== undefined) {
      skip.push({ file: page.file, reason: `develop already has menuTagVersion: ${develop.stamp}` });
    } else {
      stamp.push(page.file);
    }
  }

  return { stamp, skip };
}

/**
 * The pages stamped with `line` in `source` that lost the stamp in `target`
 * while keeping the same tag.
 *
 * @param {Map<string, { tag: string|null, stamp: unknown }>} source
 * @param {Map<string, { tag: string|null, stamp: unknown }>} target
 * @param {string} line
 * @returns {string[]}
 */
export function findLostStamps(source, target, line) {
  const lost = [];

  for (const [file, page] of source) {
    if (page.stamp !== line) {
      continue;
    }

    const after = target.get(file);

    if (after && after.tag === page.tag && after.stamp !== line) {
      lost.push(file);
    }
  }

  return lost.sort();
}

function git(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

function assertRef(ref, cwd) {
  try {
    git(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], cwd);
  } catch {
    throw new Error(`Unknown git ref ${ref}: fetch it first`);
  }
}

/**
 * Reads one page's tag and stamp at a git ref.
 *
 * @param {string} ref
 * @param {string} file Relative to `docs/content`.
 * @param {string} cwd The repository root.
 * @returns {{ tag: string|null, stamp: unknown }|undefined} `undefined` when
 *   the page does not exist at `ref`.
 */
export function readTagAtRef(ref, file, cwd) {
  let source;

  try {
    source = git(['show', `${ref}:${CONTENT_PREFIX}${file}`], cwd);
  } catch {
    return undefined;
  }

  return readMenuTag(matter(source).data);
}

/**
 * Reads every page with a `menuTag` or `menuTagVersion` line at a git ref.
 *
 * @param {string} ref
 * @param {string} cwd The repository root.
 * @returns {Map<string, { tag: string|null, stamp: unknown }>}
 */
export function readTaggedPagesAtRef(ref, cwd) {
  let listing = '';

  try {
    listing = git(['grep', '-l', '-E', '^(menuTag|menuTagVersion):', ref, '--', `${CONTENT_PREFIX}*.md`], cwd);
  } catch (error) {
    // `git grep` exits 1 when nothing matches.
    if (error.status !== 1) {
      throw error;
    }
  }

  const pages = new Map();

  for (const hit of listing.split('\n').filter(Boolean)) {
    const file = hit.slice(ref.length + 1 + CONTENT_PREFIX.length);

    pages.set(file, readTagAtRef(ref, file, cwd));
  }

  return pages;
}

/**
 * Stamps the pending pages under `contentDir` for a stable release.
 *
 * @param {object} options
 * @param {string} options.version The release version, e.g. "19.1.0".
 * @param {string} options.contentDir
 * @param {(file: string) => ({ tag: string|null, stamp: unknown }|undefined)} options.developTagOf
 * @returns {{ line: string|null, stamp: string[], skip: Array<{ file: string, reason: string }> }}
 */
export function stampRelease({ version, contentDir, developTagOf }) {
  if (!isStampingVersion(version)) {
    return { line: null, stamp: [], skip: [] };
  }

  const line = toLine(version);
  const pages = collectTaggedPages(contentDir);
  const plan = planStamps(pages, developTagOf);
  const sources = new Map(pages.map((page) => [page.file, page.source]));

  for (const file of plan.stamp) {
    writeFileSync(join(contentDir, file), stampSource(sources.get(file), line), 'utf8');
  }

  return { line, ...plan };
}

/**
 * @param {object} options
 * @param {string} options.version
 * @param {string} options.releaseRef
 * @param {string} options.targetRef
 * @param {string} options.cwd The repository root.
 * @returns {{ line: string|null, lost: string[] }}
 */
export function verifyRelease({ version, releaseRef, targetRef, cwd }) {
  if (!isStampingVersion(version)) {
    return { line: null, lost: [] };
  }

  assertRef(releaseRef, cwd);
  assertRef(targetRef, cwd);

  const line = toLine(version);
  const lost = findLostStamps(readTaggedPagesAtRef(releaseRef, cwd), readTaggedPagesAtRef(targetRef, cwd), line);

  return { line, lost };
}

function main(argv) {
  if (argv[0] === '--verify') {
    const [, version, releaseRef, targetRef = 'HEAD'] = argv;

    if (!version || !releaseRef) {
      throw new Error('Usage: stamp-menu-tags.mjs --verify <version> <releaseRef> [<targetRef>]');
    }

    const { line, lost } = verifyRelease({ version, releaseRef, targetRef, cwd: REPO_ROOT });

    if (line === null) {
      console.log(`${version} is not a stable X.Y.0 release: it stamps nothing, so there is nothing to verify.`);

      return 0;
    }

    if (lost.length > 0) {
      console.error(`${lost.length} page(s) lost menuTagVersion: "${line}" between ${releaseRef} and ${targetRef}.`);
      console.error('Restore the line as the first frontmatter line of each page (or remove the menuTag too):');

      for (const file of lost) {
        console.error(`  ${CONTENT_PREFIX}${file}`);
      }

      return 1;
    }

    console.log(`Every menuTagVersion: "${line}" stamp of ${releaseRef} is on ${targetRef}.`);

    return 0;
  }

  const [version] = argv;
  const refIndex = argv.indexOf('--develop-ref');
  const developRef = refIndex === -1 ? 'origin/develop' : argv[refIndex + 1];

  if (!version || !developRef) {
    throw new Error('Usage: stamp-menu-tags.mjs <version> [--develop-ref <ref>]');
  }

  if (!isStampingVersion(version)) {
    console.log(`${version} is not a stable X.Y.0 release: no sidebar chip is stamped.`);

    return 0;
  }

  assertRef(developRef, REPO_ROOT);

  const { line, stamp, skip } = stampRelease({
    version,
    contentDir: CONTENT_DIR,
    developTagOf: (file) => readTagAtRef(developRef, file, REPO_ROOT),
  });

  console.log(`Stamped ${stamp.length} page(s) with menuTagVersion: "${line}".`);

  for (const file of stamp) {
    console.log(`  ${CONTENT_PREFIX}${file}`);
  }

  if (skip.length > 0) {
    console.log(`Skipped ${skip.length} pending page(s) that ${developRef} changed:`);

    for (const { file, reason } of skip) {
      console.log(`  ${CONTENT_PREFIX}${file} (${reason})`);
    }
  }

  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
