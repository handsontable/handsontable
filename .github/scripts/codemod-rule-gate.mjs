#!/usr/bin/env node
/**
 * Codemod rule gate CLI.
 *
 * Runs the pure evaluator (lib/codemod-rule-gate.mjs) on the current pull request: a breaking or deprecating
 * change, or a new heading in the draft migration guide, also changes the draft codemod or says why not with
 * `[no codemod rule: <reason>]` in the description. Prints the verdict as Markdown for the step summary.
 *
 * Env:
 *   GATE_MODE      'warn' (default) exits 0 always; 'block' exits 1 on a red verdict.
 *   GATE_BASE      Base ref or SHA to diff against. In CI, the base branch's LIVE tip
 *                  (`origin/<base.ref>`), never the payload's frozen `base.sha` (the blocking-gate rule in
 *                  .ai/CI.md). Unset: skipped. An unresolvable base, or none shared with the head, is a
 *                  tooling gap: skipped with a warning. Any other git failure fails the run.
 *   GATE_BASE_REF  The base branch name, for the skipped bases (`master`, `release/*`, `prod-docs/*`).
 *                  Defaults to GATE_BASE without its `origin/` prefix.
 *   GATE_HEAD      The commit to judge (default HEAD).
 *   GATE_PR_FILE   A JSON file with the LIVE pull request: `{ "body": "...", "labels": ["name", ...] }`
 *                  (labels may also be `{ "name": "..." }` objects, as `gh` prints them). The `codemod-rule`
 *                  job in checks.yml writes it from the API. Outside Actions, with no file, the CLI asks
 *                  `gh pr view` for the current branch's pull request, so an agent can run the gate before
 *                  it pushes: `GATE_BASE=origin/develop node .github/scripts/codemod-rule-gate.mjs`.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { evaluateCodemodRuleGate, renderVerdict } from './lib/codemod-rule-gate.mjs';

const base = process.env.GATE_BASE;
const head = process.env.GATE_HEAD || 'HEAD';
const mode = process.env.GATE_MODE === 'block' ? 'block' : 'warn';
const inActions = process.env.GITHUB_ACTIONS === 'true';

if (!base) {
  console.log('codemod-rule-gate: no GATE_BASE (branch push) – skipped.');
  process.exit(0);
}

/**
 * Run git and return stdout, with paths unquoted and a buffer that fits a large diff.
 *
 * @param {string[]} args Git arguments.
 * @returns {string} Stdout.
 */
function git(args) {
  return execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/**
 * Run git, returning null instead of throwing.
 *
 * @param {string[]} args Git arguments.
 * @returns {string|null} Stdout, or null when git failed.
 */
function tryGit(args) {
  try {
    return git(args);
  } catch {
    return null;
  }
}

/**
 * Parse NUL-separated `--name-status -z` output into `{ status, oldPath, path }` entries.
 *
 * @param {string} out The `-z` output.
 * @returns {{status: string, oldPath: string, path: string}[]} Parsed entries.
 */
function parseNameStatus(out) {
  const tokens = out.split('\0');
  const entries = [];
  let i = 0;

  while (i < tokens.length) {
    const status = tokens[i].trim();

    if (!status) {
      i += 1;
    } else if (status[0] === 'R' || status[0] === 'C') {
      entries.push({ status: status[0], oldPath: tokens[i + 1], path: tokens[i + 2] });
      i += 3;
    } else {
      entries.push({ status: status[0], oldPath: tokens[i + 1], path: tokens[i + 1] });
      i += 2;
    }
  }

  return entries;
}

/**
 * The draft manifests at a commit: every `codemod/versions/<version>/manifest.json` with `"status": "draft"`.
 *
 * @param {string} commit The commit.
 * @param {string} where The commit's name in a warning ("the head", "the merge-base").
 * @returns {{dir: string, version: string, guideSource?: string}[]} The drafts.
 */
function readDrafts(commit, where) {
  const listed = tryGit(['ls-tree', '-r', '--name-only', commit, '--', 'codemod/versions']) ?? '';

  return listed.split('\n')
    .filter(path => /^codemod\/versions\/[^/]+\/manifest\.json$/.test(path))
    .flatMap((path) => {
      try {
        const manifest = JSON.parse(git(['show', `${commit}:${path}`]));
        const guideSource = typeof manifest.guide?.source === 'string' ? manifest.guide.source : undefined;

        return manifest.status === 'draft'
          ? [{ dir: path.replace(/\/manifest\.json$/, ''), version: manifest.version, guideSource }]
          : [];
      } catch (error) {
        console.error(`${inActions ? '::warning::' : ''}codemod-rule-gate: could not parse ${path} at ${where} `
          + `(${error.message}); it is not read as a draft.`);

        return [];
      }
    });
}

/**
 * JSON with its object keys sorted, so a reformatted or reordered file reads the same.
 *
 * @param {*} value A parsed JSON value.
 * @returns {string} The canonical text.
 */
function canonical(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonical).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }

  return JSON.stringify(value);
}

/**
 * The rules and `notAutomated` entries of a draft at a commit, by canonical text: the inline `rules` of its
 * manifest, the rules of every file its `include` names, and its entries.
 *
 * @param {string} commit The commit.
 * @param {string} dir The draft's directory.
 * @returns {Map<string, string>} Canonical text to a name (a rule id, or an entry's anchor or title).
 */
function draftItems(commit, dir) {
  const items = new Map();
  const read = (file) => {
    try {
      return JSON.parse(git(['show', `${commit}:${posix.normalize(`${dir}/${file}`)}`]));
    } catch {
      return null;
    }
  };
  // The shapes the codemod's loader accepts: an included file is an object with a `rules` array, and a rule is
  // an object. Anything else fails the codemod tests, so here it is no answer, and never a crash.
  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const manifest = read('manifest.json');

  if (!manifest) {
    return items;
  }

  const rules = [...(Array.isArray(manifest.rules) ? manifest.rules : [])];

  for (const file of Array.isArray(manifest.include) ? manifest.include : []) {
    const included = typeof file === 'string' ? read(file) : null;

    if (isObject(included) && Array.isArray(included.rules)) {
      rules.push(...included.rules);
    }
  }
  for (const rule of rules.filter(isObject)) {
    items.set(canonical(rule), String(rule.id ?? 'a rule'));
  }
  for (const entry of (Array.isArray(manifest.notAutomated) ? manifest.notAutomated : []).filter(isObject)) {
    items.set(canonical(entry), `notAutomated: ${entry.guide ?? entry.title ?? 'an entry'}`);
  }

  return items;
}

/**
 * The live pull request: from GATE_PR_FILE, else (outside Actions) from `gh pr view`.
 *
 * @returns {{body: string, labels: string[]}} The description and the label names.
 */
function readPullRequest() {
  const normalize = data => ({
    body: String(data?.body ?? ''),
    labels: (data?.labels ?? []).map(label => (typeof label === 'string' ? label : label?.name)).filter(Boolean),
  });
  const file = process.env.GATE_PR_FILE;

  if (file) {
    try {
      return normalize(JSON.parse(readFileSync(file, 'utf8')));
    } catch (error) {
      // In Actions the previous step wrote this file from the live API. A gate that could not read the label
      // must not pass for want of it, so an unreadable file fails the run there.
      if (inActions) {
        console.error(`::error::codemod-rule-gate: could not read ${file} (${error.message}).`);
        process.exit(1);
      }
      console.error(`codemod-rule-gate: could not read ${file} (${error.message}); judging with no labels and `
        + 'no description.');

      return normalize({});
    }
  }
  if (inActions || head !== 'HEAD') {
    return normalize({});
  }
  try {
    return normalize(JSON.parse(execFileSync('gh', ['pr', 'view', '--json', 'body,labels'], {
      encoding: 'utf8',
      timeout: 15_000,
      stdio: ['ignore', 'pipe', 'ignore'],
    })));
  } catch {
    console.error('codemod-rule-gate: could not read the pull request with `gh pr view` (none yet, or no `gh`); '
      + 'judging with no labels and no description. The label and the marker count once the pull request exists.');

    return normalize({});
  }
}

const baseCommit = tryGit(['rev-parse', '--verify', '--quiet', `${base}^{commit}`])?.trim();
const headCommit = tryGit(['rev-parse', '--verify', '--quiet', `${head}^{commit}`])?.trim();
const mergeBase = baseCommit && headCommit ? tryGit(['merge-base', baseCommit, headCommit])?.trim() : null;

if (!mergeBase) {
  const why = !baseCommit ? 'unknown revision' : !headCommit ? `unknown head "${head}"` : 'no merge-base';

  console.log(`codemod-rule-gate: could not read the diff against "${base}" (${why}) – skipped.`);
  if (inActions) {
    console.error(`::warning title=Codemod rule gate skipped::could not read the diff against ${base} (${why})`);
  }
  process.exit(0);
}

const changes = parseNameStatus(git(['diff', '-z', '--name-status', '-M', `${base}...${head}`]));
// A draft at the merge-base still counts when the head deletes it, breaks its JSON, or marks it released: the
// pull request must not switch the gate off for itself.
// A draft at the merge-base still counts when the head deletes it, breaks its JSON, marks it released, or drops or
// repoints its guide: the pull request must not switch the gate off for itself.
const baseDrafts = new Map(readDrafts(mergeBase, 'the merge-base').map(draft => [draft.dir, draft]));
const headDrafts = new Map(readDrafts(headCommit, 'the head').map(draft => [draft.dir, draft]));
const drafts = [...new Set([...baseDrafts.keys(), ...headDrafts.keys()])].map((dir) => {
  const baseSource = baseDrafts.get(dir)?.guideSource;
  const headSource = headDrafts.get(dir)?.guideSource ?? baseSource;
  const before = draftItems(mergeBase, dir);
  const answered = [...draftItems(headCommit, dir)].filter(([text]) => !before.has(text)).map(([, name]) => name);

  return {
    ...(headDrafts.get(dir) ?? baseDrafts.get(dir)),
    guideSource: headSource,
    guideSources: [...new Set([baseSource, headSource].filter(Boolean))],
    baseSource: baseSource ?? headSource,
    answered,
  };
});
const changelogEntries = changes
  .filter(change => change.status !== 'D' && /^\.changelogs\/[^/]+\.json$/.test(change.path))
  .map((change) => {
    try {
      return { path: change.path, entry: JSON.parse(git(['show', `${headCommit}:${change.path}`])) };
    } catch {
      return { path: change.path, entry: null };
    }
  });
// Each draft's guide, read by the path its manifest names at each end: the merge-base's guide against the head's.
// A rename (or a delete plus an add that git does not pair) then compares the same text, and a guide the head
// drops from its manifest is still read at its old path.
const guides = drafts.flatMap(({ baseSource, guideSource: headSource }) => {
  const touched = changes.some(entry => [entry.path, entry.oldPath].some(file => file === baseSource || file === headSource));

  if (!baseSource || (!touched && baseSource === headSource)) {
    return [];
  }

  return [{
    source: headSource,
    base: tryGit(['show', `${mergeBase}:${baseSource}`]),
    head: tryGit(['show', `${headCommit}:${headSource}`]),
    ...(baseSource === headSource ? {} : { oldHead: tryGit(['show', `${headCommit}:${baseSource}`]) }),
  }];
});
const { body, labels } = readPullRequest();
const baseRef = process.env.GATE_BASE_REF || base.replace(/^origin\//, '');
const result = evaluateCodemodRuleGate({ baseRef, labels, body, changes, changelogEntries, drafts, guides });

console.log(renderVerdict(result, { baseRef }));

if (!result.pass && mode === 'block') {
  process.exitCode = 1;
}
