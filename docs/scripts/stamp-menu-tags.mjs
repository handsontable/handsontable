import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import matter from 'gray-matter';
import { isStampingVersion, readMenuTag, stampSource, toLine, unstampSource } from '../src/lib/menu-tag.mjs';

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
 * pre-release version stamps nothing. Two kinds of pending page are skipped,
 * and stay pending, so their chip shows one release longer at worst:
 *
 * - a page whose `menuTag` on develop (`origin/develop` by default) is
 *   missing or different: develop removed the tag, or flagged a newer change,
 *   and a stamp would undo that at the merge;
 * - a page develop has no file for at that path: develop moved or deleted it,
 *   and git would carry the stamp to a page whose tag it cannot check;
 * - a page whose stamp would conflict when the release merges back into
 *   develop (develop deleted the page, or edited a line next to the stamp).
 *   The script simulates that merge with `git merge-tree` and takes those
 *   stamps out again, so the stamp never sends the merge-back to a manual
 *   conflict resolution.
 *
 * Unstamp, then verify (the `stable-merge` job, after the merge to develop,
 * before the push):
 *
 *   node docs/scripts/stamp-menu-tags.mjs --unstamp-replaced <version> <releaseRef>
 *   node docs/scripts/stamp-menu-tags.mjs --verify <version> <releaseRef> [<targetRef>]
 *
 * Develop keeps moving between the stamp and the merge-back. A pull request
 * that changed or removed a stamped page's `menuTag` in that window merges
 * cleanly and leaves the release's stamp on develop's new tag, or on no tag,
 * which fails the docs build. `--unstamp-replaced` removes those stamps in the
 * working tree, for the job to commit.
 *
 * `--verify` fails when a page stamped with the release's line on
 * `<releaseRef>` lost the stamp on `<targetRef>` (`HEAD` by default) while it
 * keeps the same tag (a conflict resolution that took develop's side of the
 * frontmatter), or still has the stamp on a tag the target changed or removed.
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
      skip.push({ file: page.file, reason: 'develop has no page at this path' });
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
 * The pages that carry the `line` stamp in both `source` and `target`, but
 * whose `menuTag` the target changed or removed after the stamp was decided.
 * A develop pull request that merged between the stamp and the merge-back does
 * that, and git merges it cleanly: the stamp then sits on develop's new tag
 * (hiding a re-flag too early) or on no tag at all (which fails the docs
 * build). Those stamps belong to the release's tag, not develop's, so they go.
 *
 * @param {Map<string, { tag: string|null, stamp: unknown }>} source
 * @param {Map<string, { tag: string|null, stamp: unknown }>} target
 * @param {string} line
 * @returns {string[]}
 */
export function findReplacedStamps(source, target, line) {
  const replaced = [];

  for (const [file, page] of source) {
    const after = target.get(file);

    if (page.stamp === line && after && after.stamp === line && after.tag !== page.tag) {
      replaced.push(file);
    }
  }

  // A stamp with no tag at all is never right, wherever it came from (a page
  // develop moved after the stamp carries it to a path the source lacks).
  for (const [file, page] of target) {
    if (page.stamp === line && !page.tag && !replaced.includes(file)) {
      replaced.push(file);
    }
  }

  return replaced.sort();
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

function git(args, cwd, env = process.env) {
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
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
    listing = git(['grep', '-l', '-z', '-E', '^(menuTag|menuTagVersion):', ref, '--', `${CONTENT_PREFIX}*.md`], cwd);
  } catch (error) {
    // `git grep` exits 1 when nothing matches.
    if (error.status !== 1) {
      throw error;
    }
  }

  const pages = new Map();

  for (const hit of listing.split('\0').filter(Boolean)) {
    const file = hit.slice(ref.length + 1 + CONTENT_PREFIX.length);

    pages.set(file, readTagAtRef(ref, file, cwd));
  }

  return pages;
}

/**
 * The `docs/content` pages that conflict when the working tree's
 * `docs/content` (on top of `HEAD`) is merged into `targetRef`. Builds a
 * throwaway commit from a temporary index, so `HEAD`, the index, and the
 * working tree stay as they are, and merges it with `git merge-tree`.
 *
 * @param {string} targetRef The branch the release merges back into.
 * @param {string} cwd The repository root.
 * @returns {Set<string>} Paths relative to `docs/content`.
 */
export function mergeConflictsWith(targetRef, cwd) {
  const indexDir = mkdtempSync(join(tmpdir(), 'menu-tag-index-'));
  const env = {
    ...process.env,
    GIT_INDEX_FILE: join(indexDir, 'index'),
    GIT_AUTHOR_NAME: 'menu-tag-stamp',
    GIT_AUTHOR_EMAIL: 'menu-tag-stamp@localhost',
    GIT_COMMITTER_NAME: 'menu-tag-stamp',
    GIT_COMMITTER_EMAIL: 'menu-tag-stamp@localhost',
  };

  try {
    git(['read-tree', 'HEAD'], cwd, env);
    git(['add', '-A', '--', CONTENT_PREFIX], cwd, env);

    const tree = git(['write-tree'], cwd, env).trim();
    const commit = git(['commit-tree', tree, '-p', 'HEAD', '-m', 'Preview of the sidebar chip stamps'], cwd, env).trim();
    let output;

    try {
      git(['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', targetRef, commit], cwd);

      return new Set();
    } catch (error) {
      // `git merge-tree` exits 1 when the merge has conflicts.
      if (error.status !== 1) {
        throw error;
      }
      output = error.stdout;
    }

    // The first entry is the merged tree, the rest are the conflicted paths.
    return new Set(output.split('\0').slice(1)
      .filter(path => path.startsWith(CONTENT_PREFIX))
      .map(path => path.slice(CONTENT_PREFIX.length)));
  } finally {
    rmSync(indexDir, { recursive: true, force: true });
  }
}

/**
 * Stamps the pending pages under `contentDir` for a stable release.
 *
 * @param {object} options
 * @param {string} options.version The release version, e.g. "19.1.0".
 * @param {string} options.contentDir
 * @param {(file: string) => ({ tag: string|null, stamp: unknown }|undefined)} options.developTagOf
 * @param {() => Set<string>} [options.conflicts] Called after the stamps are
 *   written: the pages that would conflict at the merge-back. Their stamps are
 *   taken out again.
 * @returns {{ line: string|null, stamp: string[], skip: Array<{ file: string, reason: string }> }}
 */
export function stampRelease({ version, contentDir, developTagOf, conflicts }) {
  if (!isStampingVersion(version)) {
    return { line: null, stamp: [], skip: [] };
  }

  const line = toLine(version);
  const pages = collectTaggedPages(contentDir);
  const plan = planStamps(pages, developTagOf);
  const sources = new Map(pages.map(page => [page.file, page.source]));

  for (const file of plan.stamp) {
    writeFileSync(join(contentDir, file), stampSource(sources.get(file), line), 'utf8');
  }

  if (!conflicts) {
    return { line, ...plan };
  }

  const conflicting = conflicts();
  const stamp = [];
  const skip = [...plan.skip];

  for (const file of plan.stamp) {
    if (conflicting.has(file)) {
      writeFileSync(join(contentDir, file), sources.get(file), 'utf8');
      skip.push({ file, reason: 'the stamp would conflict at the merge into develop' });
    } else {
      stamp.push(file);
    }
  }

  return { line, stamp, skip };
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
    return { line: null, lost: [], replaced: [] };
  }

  assertRef(releaseRef, cwd);
  assertRef(targetRef, cwd);

  const line = toLine(version);
  const source = readTaggedPagesAtRef(releaseRef, cwd);
  const target = readTaggedPagesAtRef(targetRef, cwd);

  return { line, lost: findLostStamps(source, target, line), replaced: findReplacedStamps(source, target, line) };
}

/**
 * Removes, in the working tree, the stamps of the release that `HEAD` (the
 * merge of the release into develop) put on a `menuTag` develop changed or
 * removed after the stamp was decided (see `findReplacedStamps`).
 *
 * @param {object} options
 * @param {string} options.version The release version, e.g. "19.1.0".
 * @param {string} options.releaseRef
 * @param {string} options.cwd The repository root.
 * @param {string} options.contentDir
 * @returns {string[]} The pages unstamped, relative to `contentDir`.
 */
export function unstampReplaced({ version, releaseRef, cwd, contentDir }) {
  const { replaced } = verifyRelease({ version, releaseRef, targetRef: 'HEAD', cwd });

  for (const file of replaced) {
    const path = join(contentDir, file);

    writeFileSync(path, unstampSource(readFileSync(path, 'utf8')), 'utf8');
  }

  return replaced;
}

/**
 * Runs the command line.
 *
 * @param {string[]} argv The arguments after the script path.
 * @returns {number} The exit code.
 */
export function main(argv) {
  if (argv[0] === '--unstamp-replaced') {
    const [, version, releaseRef] = argv;

    if (!version || !releaseRef) {
      throw new Error('Usage: stamp-menu-tags.mjs --unstamp-replaced <version> <releaseRef>');
    }

    const replaced = unstampReplaced({ version, releaseRef, cwd: REPO_ROOT, contentDir: CONTENT_DIR });

    console.log(`Removed ${replaced.length} menuTagVersion stamp(s) whose menuTag develop changed after the release stamped it.`);

    for (const file of replaced) {
      console.log(`  ${CONTENT_PREFIX}${file}`);
    }

    return 0;
  }

  if (argv[0] === '--verify') {
    const [, version, releaseRef, targetRef = 'HEAD'] = argv;

    if (!version || !releaseRef) {
      throw new Error('Usage: stamp-menu-tags.mjs --verify <version> <releaseRef> [<targetRef>]');
    }

    const { line, lost, replaced } = verifyRelease({ version, releaseRef, targetRef, cwd: REPO_ROOT });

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

    if (replaced.length > 0) {
      console.error(`${replaced.length} page(s) keep menuTagVersion: "${line}" on a menuTag that ${targetRef} changed or removed.`);
      console.error(`Remove the stamp line from each page (node docs/scripts/stamp-menu-tags.mjs --unstamp-replaced <version> ${releaseRef} does it):`);

      for (const file of replaced) {
        console.error(`  ${CONTENT_PREFIX}${file}`);
      }

      return 1;
    }

    console.log(`Every menuTagVersion: "${line}" stamp of ${releaseRef} is on ${targetRef}, on the tag it was written for.`);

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
    developTagOf: file => readTagAtRef(developRef, file, REPO_ROOT),
    conflicts: () => mergeConflictsWith(developRef, REPO_ROOT),
  });

  console.log(`Stamped ${stamp.length} page(s) with menuTagVersion: "${line}".`);

  for (const file of stamp) {
    console.log(`  ${CONTENT_PREFIX}${file}`);
  }

  if (skip.length > 0) {
    console.log(`Left ${skip.length} pending page(s) unstamped:`);

    for (const { file, reason } of skip) {
      console.log(`  ${CONTENT_PREFIX}${file} (${reason})`);
    }
  }

  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
