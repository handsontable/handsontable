/**
 * Codemod rule gate: pure decision logic.
 *
 * A pull request that users of the next release have to react to also changes the draft codemod: a rule
 * in `codemod/versions/<draft>/rules/`, or a `notAutomated` entry in its `manifest.json` for a change no
 * pattern in user code can find. When neither fits, the description says why with
 * `[no codemod rule: <reason>]`. The rules and the recipe: `.ai/BREAKING-CHANGES.md` → Codemod rule, and
 * the `codemod-rule` skill.
 *
 * It fires on any of:
 * - the `Breaking change` label;
 * - a `.changelogs/*.json` the pull request adds or edits with `"breaking": true` or `"type": "deprecated"`;
 * - a heading (`##` or `###`, outside a code fence) the pull request adds, removes, or rewords in the
 *   migration guide of a draft manifest (`guide.source`).
 *
 * A rename that keeps the old name working is in the convention too, but nothing marks one reliably, so it
 * stays a convention. The gate is skipped (it passes) for a base the change cannot be fixed on: `master`,
 * `release/*` and `prod-docs/*` (cherry-picks and docs syncs, which carry another pull request's change),
 * and for a head with no draft manifest (no version takes a new rule).
 *
 * No network, git, or filesystem access lives here; the CLI (`../codemod-rule-gate.mjs`) feeds it.
 */

import { bodyMarkerReason } from './presence-gate.mjs';

/**
 * The marker, as the docs and the red verdict spell it.
 */
export const MARKER = '[no codemod rule: <reason>]';

/**
 * The label that marks a breaking pull request (the `pr-creation` skill applies it).
 */
export const BREAKING_LABEL = 'Breaking change';

const MARKER_PATTERN = /\[no codemod rule:\s*((?:[^[\]]|\[[^[\]]*\])*?\S)\s*\]/gi;
const SKIPPED_BASE = /^(master$|release\/|prod-docs\/)/;
const CHANGELOG_ENTRY = /^\.changelogs\/[^/]+\.json$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}(#{2,3})\s+(.*?)(?:\s+#+)?\s*$/;
// The number of a change (`### 7. Title`) is not part of its anchor, so a renumbering is no new section.
const NUMBER = /^\d+\.\s+/;

/**
 * Is the gate skipped for a pull request into this branch?
 *
 * @param {string|undefined} baseRef The base branch name (`develop`, `release/20.0.0`).
 * @returns {boolean} True for `master`, `release/*`, and `prod-docs/*`.
 */
export function isSkippedBase(baseRef) {
  return SKIPPED_BASE.test(String(baseRef ?? ''));
}

/**
 * The reason a description gives in `[no codemod rule: <reason>]`, read like the presence gate's
 * `[refactor-only: <reason>]`: prose only (not code, not an HTML comment), at least three words, and no
 * placeholder.
 *
 * @param {string|undefined|null} body The live PR description.
 * @returns {string|null} The reason, or null.
 */
export function markerReason(body) {
  return bodyMarkerReason(body, MARKER_PATTERN);
}

/**
 * The `##` and `###` headings of a Markdown guide, in order, outside fenced code blocks, without the number of
 * a change. A code example may hold a line that starts with `##` (a shell comment), which is not a heading,
 * and a section inserted above renumbers every change below it without changing their anchors.
 *
 * @param {string|null|undefined} text The guide text, or null when the file does not exist.
 * @returns {string[]} One `## Title` line per heading, trimmed.
 */
export function guideHeadings(text) {
  const headings = [];
  let fence = null;

  for (const line of String(text ?? '').split(/\r?\n/)) {
    const open = line.match(FENCE);

    if (fence) {
      if (open && open[1][0] === fence[0] && open[1].length >= fence.length && line.trim() === open[1]) {
        fence = null;
      }
    } else if (open) {
      fence = open[1];
    } else {
      const heading = line.match(HEADING);

      if (heading) {
        headings.push(`${heading[1]} ${heading[2].replace(NUMBER, '')}`);
      }
    }
  }

  return headings;
}

/**
 * Does a change add or edit a draft's rules or manifest? A deleted rule, or one moved out of the draft,
 * answers nothing, so only the path a change leaves behind counts.
 *
 * @param {{status: string, path: string}} change A diff entry.
 * @param {{dir: string}[]} drafts The draft manifests.
 * @returns {boolean} True when the change adds or edits a rule or an entry of a draft.
 */
function touchesDraftRules(change, drafts) {
  return change.status !== 'D' && drafts.some(
    ({ dir }) => change.path === `${dir}/manifest.json` || String(change.path).startsWith(`${dir}/rules/`),
  );
}

/**
 * The triggers that fire for a pull request.
 *
 * @param {object} pr The gate's inputs (see evaluateCodemodRuleGate).
 * @returns {{type: string, detail: string}[]} One entry per trigger, in a fixed order.
 */
function triggersOf({ labels, changes, changelogEntries, drafts, guides }) {
  const triggers = [];

  if (labels.some(label => label.toLowerCase() === BREAKING_LABEL.toLowerCase())) {
    triggers.push({ type: 'label', detail: `the \`${BREAKING_LABEL}\` label` });
  }

  const own = new Set(changes.filter(c => c.status !== 'D' && CHANGELOG_ENTRY.test(c.path)).map(c => c.path));

  for (const { path, entry } of changelogEntries) {
    if (own.has(path) && entry && entry.breaking === true) {
      triggers.push({ type: 'breaking', detail: `\`${path}\` says \`"breaking": true\`` });
    } else if (own.has(path) && entry && entry.type === 'deprecated') {
      triggers.push({ type: 'deprecated', detail: `\`${path}\` says \`"type": "deprecated"\`` });
    }
  }

  const draftGuides = new Set(drafts.map(draft => draft.guideSource).filter(Boolean));

  for (const { source, base, head } of guides) {
    const before = guideHeadings(base);
    const after = guideHeadings(head);

    if (draftGuides.has(source) && before.join('\n') !== after.join('\n')) {
      const added = after.filter(line => !before.includes(line));
      const removed = before.filter(line => !after.includes(line));
      const named = [...added.map(line => `+ ${line}`), ...removed.map(line => `- ${line}`)];

      triggers.push({ type: 'heading', detail: `the headings of \`${source}\` changed (${named.join('; ') || 'order'})` });
    }
  }

  return triggers;
}

/**
 * Evaluate the gate for a pull request.
 *
 * @param {object} pr The gate's inputs.
 * @param {string} [pr.baseRef] The base branch name.
 * @param {string[]} [pr.labels] The live label names.
 * @param {string} [pr.body] The live description.
 * @param {{status: string, oldPath: string, path: string}[]} [pr.changes] The diff, as `--name-status`.
 * @param {{path: string, entry: object|null}[]} [pr.changelogEntries] Each changed `.changelogs/*.json`
 *   at the head, `entry: null` when it does not parse.
 * @param {{dir: string, version: string, guideSource?: string}[]} [pr.drafts] The draft manifests at the head.
 * @param {{source: string, base: string|null, head: string|null}[]} [pr.guides] Each draft guide the diff
 *   changed, at the base and the head (null when absent).
 * @returns {{pass: boolean, reason: string, triggers: {type: string, detail: string}[],
 *   drafts: object[], markerReason: string|null}} The verdict. `reason` is one of 'skipped-base',
 *   'no-draft', 'no-trigger', 'rule-changed', 'marker', or 'missing-rule'.
 */
export function evaluateCodemodRuleGate({
  baseRef, labels = [], body = '', changes = [], changelogEntries = [], drafts = [], guides = [],
}) {
  const verdict = (pass, reason, triggers = [], reasonText = null) => ({
    pass, reason, triggers, drafts, markerReason: reasonText,
  });

  if (isSkippedBase(baseRef)) {
    return verdict(true, 'skipped-base');
  }
  if (drafts.length === 0) {
    return verdict(true, 'no-draft');
  }

  const triggers = triggersOf({ labels, changes, changelogEntries, drafts, guides });

  if (triggers.length === 0) {
    return verdict(true, 'no-trigger');
  }
  if (changes.some(change => touchesDraftRules(change, drafts))) {
    return verdict(true, 'rule-changed', triggers);
  }

  const reason = markerReason(body);

  return reason ? verdict(true, 'marker', triggers, reason) : verdict(false, 'missing-rule', triggers);
}

/**
 * The verdict as GitHub-flavored Markdown, for the step summary and the console. The red verdict is what an
 * agent reads when the job fails, so it names what fired, where the rule goes, both ways to pass, and
 * where to read more.
 *
 * @param {ReturnType<typeof evaluateCodemodRuleGate>} result The verdict.
 * @param {{baseRef?: string}} [context] Extra context for the skip lines.
 * @returns {string} The Markdown.
 */
export function renderVerdict(result, { baseRef } = {}) {
  const lines = ['## Codemod rule gate', ''];
  const fired = result.triggers.map(trigger => `- ${trigger.detail}`);
  const dirs = result.drafts.map(draft => `\`${draft.dir}/\``).join(', ');

  switch (result.reason) {
    case 'skipped-base':
      lines.push(`✅ Skipped: a pull request into \`${baseRef ?? 'this branch'}\` carries a change made on develop.`);
      break;
    case 'no-draft':
      lines.push('✅ Skipped: no `codemod/versions/*/manifest.json` has `"status": "draft"`, so no version takes a new rule.');
      break;
    case 'no-trigger':
      lines.push('✅ Pass: no `Breaking change` label, no breaking or deprecated changelog entry, and no new or changed heading in the draft migration guide.');
      break;
    case 'rule-changed':
      lines.push(`✅ Pass: the pull request changes the draft codemod (${dirs}). It fired on:`, '', ...fired);
      break;
    case 'marker':
      lines.push(`✅ Pass: the description says no codemod rule fits: \`[no codemod rule: ${result.markerReason}]\`. `
        + 'A reviewer should agree that no rule and no `notAutomated` entry can express the change. It fired on:', '', ...fired);
      break;
    default:
      lines.push('❌ This pull request changes something users of the next release have to react to, and it adds no '
        + 'codemod rule and says no reason. It fired on:', '', ...fired, '');
      lines.push(`Do one of these (rules and recipe: the \`codemod-rule\` skill, \`.ai/BREAKING-CHANGES.md\` → Codemod rule):`, '');
      lines.push(`1. **Add a rule** to \`rules/*.json\` of the draft (${result.drafts.map(d => `\`${d.dir}/rules/\``).join(', ')}): `
        + 'a rewrite rule when the old and the new form behave the same, otherwise a report (`detect`) rule. Add a '
        + 'fixture and a negative fixture, and run `npm run test --prefix codemod`.');
      lines.push('2. **Add a `notAutomated` entry** to the draft `manifest.json` when no pattern in user code can find the '
        + 'change (a behavior or timing change), with the guide anchor and the reason. A new guide section also needs '
        + 'its heading in the snapshot of `codemod/test/helpers/site-anchors/`.');
      lines.push(`3. **Say why the codemod needs nothing**, only when users have nothing to find in their code and the `
        + 'guide has no section for it, or a rule or entry of an earlier pull request already covers it (name it): '
        + `write \`${MARKER}\` in the pull request description, outside an HTML comment and outside code, with a reason `
        + 'of at least three words. Then re-run the Checks run (Re-run all jobs): it reads the live description, so no '
        + 'push is needed.');
      lines.push('', 'A label or description changed after the run starts no new run: re-run the Checks run after it.');
  }

  return lines.join('\n');
}
