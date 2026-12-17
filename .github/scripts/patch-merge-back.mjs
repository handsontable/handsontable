#!/usr/bin/env node

/**
 * Builds the commit that brings a released patch back to develop, and the pull request text for it.
 *
 * A patch holds fixes picked from develop, often adapted to the older code. Merging its branch into
 * develop as text conflicts on those files and on the changelogs, and the answer is always the same:
 * develop keeps its own code, and takes the release data. So this script starts from develop and adds
 * only that data: the version bumps and the release date, the changelog sections, and the removal of
 * the changelog entries the release published.
 *
 * Keeping develop's code has one risk: a fix made only on the release branch. The description lists
 * every release commit with no counterpart on develop, and a person merges the pull request.
 *
 * For a patch of the newest line the commit has both branches as parents. The next release is cut
 * from develop and merges into master, where this patch already is, so without the second parent that
 * merge conflicts. An LTS patch never reaches master, so it gets a normal commit and no version bump.
 * Its section goes to the docs pages only. In develop's CHANGELOG.md it would mark its fixes as
 * published, and the next minor, which brings them to the newest line, could not list them.
 *
 * Usage: patch-merge-back.mjs <version> <true|false: is LTS> <body file>
 * Reads origin/develop and origin/release/<version>. Prints the commit and writes the body file.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareVersions, previousRelease } from './release-line.mjs';

const { findRepublishedEntries, formatRepublishedEntry } = createRequire(import.meta.url)('../../bin/lib/published-entries.js');

const DOCS_DIR = 'docs/content/guides/upgrade-and-migration';
const VERSION_HEADING = /^## \[?(\d+\.\d+\.\d+)(?:-rc\d+)?\]?(?=\s|$)/;
const VERSION_LINE = /^(\s*"version":\s*")([^"]*)(",)/m;
const HOT_CONFIG = 'hot.config.js';
// The prefixes of the ClickUp spaces. A wider pattern would also cut `UTF-8` or `CVE-2026-1234`.
const TASK_ID = /\b(?:DEV|PRO|SU|RELEASE|IT|MRK|HOT)-\d+\b:?\s*/g;
const HOT_CONFIG_LINES = /^\s*(HOT_VERSION|HOT_RELEASE_DATE): '([^']*)',$/gm;
const BUMP_AUTHOR = 'github-actions[bot]';

/**
 * Finds the lines a version's section takes.
 *
 * @param {string[]} lines The changelog lines.
 * @param {string} version The version.
 * @returns {{start: number, end: number}|null} The range, end exclusive, or null without the section.
 */
function sectionRange(lines, version) {
  const start = lines.findIndex(line => VERSION_HEADING.exec(line)?.[1] === version);

  if (start === -1) {
    return null;
  }

  const next = lines.findIndex((line, i) => i > start && VERSION_HEADING.test(line));

  return { start, end: next === -1 ? lines.length : next };
}

/**
 * Reads a version's section from a changelog, either `## [X.Y.Z] - date` or `## X.Y.Z` style.
 *
 * @param {string} text The changelog.
 * @param {string} version The version.
 * @returns {string|null} The section with its heading, or null when the changelog has none.
 */
export function extractSection(text, version) {
  const lines = text.split('\n');
  const range = sectionRange(lines, version);

  return range && lines.slice(range.start, range.end).join('\n');
}

/**
 * Puts a section above the first lower version, replacing a section of the same version.
 *
 * @param {string} text The changelog.
 * @param {string} section The section with its heading.
 * @param {string} version The section's version.
 * @returns {string} The new changelog.
 */
export function insertSection(text, section, version) {
  const lines = text.split('\n');
  const existing = sectionRange(lines, version);

  if (existing) {
    lines.splice(existing.start, existing.end - existing.start);
  }

  const lower = lines.findIndex((line) => {
    const [, found] = VERSION_HEADING.exec(line) ?? [];

    return found !== undefined && compareVersions(found, version) < 0;
  });

  lines.splice(lower === -1 ? lines.length : lower, 0, ...`${section.trimEnd()}\n`.split('\n'));

  return lines.join('\n');
}

/**
 * Raises level 4 category headings (`#### Fixed`) to level 3, the level develop's pages use. Branches cut
 * before that change still have level 4 right under the version heading, which skips a heading level.
 *
 * @param {string} section The section with its heading.
 * @returns {string} The section. Unchanged when it has level 3 headings, because then level 4 skips nothing.
 */
export function raiseCategoryHeadings(section) {
  return /^### /m.test(section) ? section : section.replace(/^#### /gm, '### ');
}

/**
 * The pull requests a commit is, or is a pick of. A squash adds its number at the end, so a pick ends
 * with `(#1) (#2)`, and a written one says "backport of #1". A number anywhere else is a mention:
 * "Fix the regression from #1 (#2)" is not on develop because #1 is.
 *
 * @param {string} subject The commit subject.
 * @returns {string[]} The numbers.
 */
function pullRequestsOf(subject) {
  const [squashed = ''] = /(?:\s*\(#\d+\))+\s*$/.exec(subject) ?? [];
  const [backport = ''] = /backport of #\d+/i.exec(subject) ?? [];

  return [...`${squashed} ${backport}`.matchAll(/#(\d+)/g)].map(([, number]) => number);
}

/**
 * The release commits with no counterpart on develop. The workflow's own version bumps are skipped.
 *
 * @param {Array<{sha: string, author: string, subject: string}>} commits The release commits.
 * @param {string[]} developSubjects The subjects of develop's commits.
 * @returns {Array<{sha: string, author: string, subject: string}>} The commits with no match.
 */
export function unmatchedCommits(commits, developSubjects) {
  const known = new Set(developSubjects.map(subject => /\(#(\d+)\)\s*$/.exec(subject)?.[1]).filter(Boolean));
  const isBump = ({ author, subject }) => author === BUMP_AUTHOR && /^\d+\.\d+\.\d+(-rc\d+)?$/.test(subject);

  return commits.filter(commit => !isBump(commit) && !pullRequestsOf(commit.subject).some(number => known.has(number)));
}

/**
 * Writes the pull request description.
 *
 * @param {object} input What the description depends on.
 * @param {string} input.version The released version.
 * @param {boolean} input.isLts Whether it is an LTS patch.
 * @param {Array<{sha: string, subject: string}>} input.unmatched The commits with no counterpart on develop.
 * @param {string[]} input.notes What the script could not do.
 * @returns {string} The description.
 */
function describe({ version, isLts, unmatched, notes }) {
  // A task ID in a pull request attaches that task to it permanently, so subjects lose theirs.
  const clean = subject => subject.replace(TASK_ID, '');
  const contents = isLts
    ? 'It adds the release to the docs changelog pages. `CHANGELOG.md`, the pending changelog entries and the versions '
      + 'stay as they are, because `develop` is on a newer line: its next release lists the same fixes again.'
    : 'It adds the version bumps and the changelog sections of the release, and removes the changelog entries it published.';
  const landing = isLts
    ? 'Merge it with "Squash and merge", as usual.'
    : 'Merge it with **"Create a merge commit"**, not with a squash. The repository allows squash merges only, so an '
      + 'admin has to turn merge commits on for this merge. The merge commit records that `develop` contains this '
      + 'release. Without it, the next release conflicts with `master`.';
  const check = unmatched.length === 0
    ? ['Every commit of the release has a counterpart on `develop`.']
    : [
      'These commits of the release have no counterpart on `develop`. Check each one before you merge, because this '
        + 'pull request does not bring its code:',
      '',
      ...unmatched.map(({ sha, subject }) => `- [ ] ${sha.slice(0, 10)} ${clean(subject)}`),
    ];

  return [
    '### Context',
    '',
    `The release workflow prepared this pull request after ${version} was merged. ${contents} `
      + 'All other files stay as they are on `develop`.',
    '',
    landing,
    '',
    '[skip changelog]',
    '',
    '### Release commits to check',
    '',
    ...check,
    ...(notes.length > 0 ? ['', '### To do by hand', '', ...notes.map(note => `- [ ] ${note}`)] : []),
    '',
  ].join('\n');
}

/**
 * Builds the merge-back commit. It writes git objects only: no branch, index or checkout changes.
 *
 * @param {object} options The input.
 * @param {string} options.version The released version.
 * @param {boolean} options.isLts Whether it is an LTS patch.
 * @param {string} [options.releaseRef] The release branch.
 * @param {string} [options.developRef] The develop branch.
 * @param {string} [options.cwd] The repository.
 * @param {object} [options.env] The environment for git, which holds the committer.
 * @returns {{commit: string, body: string}} The commit and the pull request description.
 */
export function buildMergeBack({
  version, isLts, releaseRef = `origin/release/${version}`, developRef = 'origin/develop', cwd = process.cwd(), env = process.env,
}) {
  const run = (dir, ...args) => execFileSync('git', args, {
    cwd: dir, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
  });
  const git = (...args) => run(cwd, ...args).trim();
  const readRelease = file => run(cwd, 'show', `${releaseRef}:${file}`);
  const previous = previousRelease(version, git('tag', '--list').split('\n'));
  const tree = mkdtempSync(path.join(tmpdir(), 'merge-back-'));
  const inTree = file => path.join(tree, file);
  const notes = [];

  rmSync(tree, { recursive: true });
  git('worktree', 'add', '--quiet', '--detach', tree, developRef);

  try {
    const [major] = version.split('.');
    const pages = [...(isLts ? [] : ['CHANGELOG.md']), `${DOCS_DIR}/changelog/changelog.md`, `${DOCS_DIR}/changelog-${major}/changelog-${major}.md`];
    const onRelease = new Set(git('ls-tree', '-r', '--name-only', releaseRef, '--', ...pages).split('\n'));

    for (const page of pages) {
      const section = onRelease.has(page) ? extractSection(readRelease(page), version) : null;

      if (section === null) {
        notes.push(`\`${page}\` has no ${version} section on the release branch. Write it here by hand.`);
      } else if (!existsSync(inTree(page))) {
        notes.push(`\`${page}\` does not exist on \`develop\`, so its ${version} section was not added.`);
      } else {
        const source = readFileSync(inTree(page), 'utf8');

        writeFileSync(inTree(page), insertSection(source, raiseCategoryHeadings(section), version));
      }
    }

    if (!isLts) {
      const published = extractSection(readFileSync(inTree('CHANGELOG.md'), 'utf8'), version) ?? '';
      const pending = existsSync(inTree('.changelogs'))
        ? readdirSync(inTree('.changelogs')).filter(file => file.endsWith('.json'))
          .map(file => ({ file, entry: JSON.parse(readFileSync(inTree(`.changelogs/${file}`), 'utf8')) }))
        : [];

      findRepublishedEntries(pending, published).forEach((record) => {
        if (record.severity === 'error') {
          rmSync(inTree(`.changelogs/${record.file}`));
        } else {
          // A public issue number or a title can match another, unreleased change, so a person decides.
          notes.push(`${formatRepublishedEntry({ ...record, file: `\`.changelogs/${record.file}\`` })}. `
            + 'Delete the file if it describes the same change, or the next release lists it again.');
        }
      });

      git('diff', '--name-only', previous, releaseRef, '--', 'package.json', '*/package.json')
        .split('\n')
        .filter(file => file && existsSync(inTree(file)) && VERSION_LINE.exec(readRelease(file))?.[2] === version)
        .forEach((file) => {
          const source = readFileSync(inTree(file), 'utf8');
          const current = VERSION_LINE.exec(source)?.[2].replace(/-.*$/, '');

          if (current && compareVersions(current, version) < 0) {
            writeFileSync(inTree(file), source.replace(VERSION_LINE, `$1${version}$3`));
          }
        });

      if (existsSync(inTree(HOT_CONFIG))) {
        const source = readFileSync(inTree(HOT_CONFIG), 'utf8');
        const read = text => Object.fromEntries([...text.matchAll(HOT_CONFIG_LINES)].map(([, name, value]) => [name, value]));
        const released = read(readRelease(HOT_CONFIG));

        if (compareVersions(read(source).HOT_VERSION.replace(/-.*$/, ''), version) < 0) {
          writeFileSync(inTree(HOT_CONFIG), source.replace(HOT_CONFIG_LINES, (line, name, value) => line.replace(value, released[name])));
        }
      }
    }

    run(tree, 'add', '--all');

    const treeSha = run(tree, 'write-tree').trim();
    const parents = isLts ? [developRef] : [developRef, releaseRef];
    const message = isLts ? `Add the ${version} release notes to develop` : `Merge ${version} into develop`;
    const commit = git('commit-tree', treeSha, ...parents.flatMap(ref => ['-p', git('rev-parse', ref)]), '-m', message);
    const exclude = [`^${developRef}`, `^refs/tags/${previous}`];
    const commits = git('log', '--no-merges', '--format=%H%x09%an%x09%s', releaseRef, ...exclude)
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [sha, author, ...subject] = line.split('\t');

        return { sha, author, subject: subject.join('\t') };
      });
    const unmatched = unmatchedCommits(commits, git('log', '--format=%s', developRef).split('\n'));

    return { commit, body: describe({ version, isLts, unmatched, notes }) };
  } finally {
    git('worktree', 'remove', '--force', tree);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [version, isLts, bodyFile] = process.argv.slice(2);

  if (!version || !['true', 'false'].includes(isLts) || !bodyFile) {
    console.error('Usage: patch-merge-back.mjs <version> <true|false: is LTS> <body file>');
    process.exitCode = 1;
  } else {
    const { commit, body } = buildMergeBack({ version, isLts: isLts === 'true' });

    writeFileSync(bodyFile, body);
    console.log(commit);
  }
}
