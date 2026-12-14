import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ANNOTATION_CAP,
  AUDIT_EVENTS,
  AUDIT_WARNING_CLASSES,
  LEDGER_LABELS,
  RED_SEVERITIES,
  VERDICT_SEVERITIES,
  WARNING_SEVERITIES,
  annotationLevel,
  capAnnotations,
  countingScope,
  renderAuditLedger,
  ledgerCounts,
  ledgerLine,
  renderRunVerdict,
  renderVerdict,
  runVerdict,
  severityOfImpact,
  verdictOf,
  verdictTitle,
} from '../a11y-verdict.mjs';

// tests/AGENTS.md, "A11y: the verdict of a check run": one rule for every accessibility check run (the axe
// scan, the checks beyond axe, the screen reader lanes). Red on a critical or serious finding, neutral with a
// warning on a moderate or minor one, green on none; advisory rows never raise it; a tooling failure is red
// for its own reason and says so.

const at = (severity, extra = {}) => ({ severity, ...extra });

test('the severities are axe\'s four plus advisory, and the rule splits them into red and warning', () => {
  assert.deepEqual(VERDICT_SEVERITIES, ['critical', 'serious', 'moderate', 'minor', 'advisory']);
  assert.deepEqual(RED_SEVERITIES, ['critical', 'serious']);
  assert.deepEqual(WARNING_SEVERITIES, ['moderate', 'minor']);
});

test('a critical or a serious finding is red, whatever else the run found', () => {
  for (const severity of RED_SEVERITIES) {
    const verdict = verdictOf({ findings: [at('minor'), at(severity), at('advisory')] });

    assert.equal(verdict.conclusion, 'failure', `${severity} turns the check red`);
    assert.equal(verdict.reason, 'red');
  }
});

test('a moderate or minor finding as the worst is neutral, a warning', () => {
  for (const severity of WARNING_SEVERITIES) {
    const verdict = verdictOf({ findings: [at(severity), at('advisory')] });

    assert.equal(verdict.conclusion, 'neutral', `${severity} turns the check neutral`);
    assert.equal(verdict.reason, 'warning');
  }
});

test('no finding is green, and advisory rows never raise the verdict', () => {
  assert.equal(verdictOf({ findings: [] }).conclusion, 'success');

  const advisory = verdictOf({ findings: [at('advisory'), at('advisory')] });

  assert.equal(advisory.conclusion, 'success', 'a golden that moved or a result axe could not decide is never a warning');
  assert.equal(advisory.reason, 'clean');
  assert.equal(advisory.advisory, 2);
});

test('a finding marked warning-only (tracked debt, a record below the target level) is a warning at most', () => {
  const tracked = verdictOf({ findings: [at('critical', { warningOnly: true }), at('serious', { warningOnly: true })] });

  assert.equal(tracked.conclusion, 'neutral', 'tracked debt shows as a warning, never red');
  assert.deepEqual(tracked.counted, { critical: 0, serious: 0, moderate: 0, minor: 0 });
  assert.deepEqual(tracked.warningOnly, { critical: 1, serious: 1, moderate: 0, minor: 0 });

  const mixed = verdictOf({ findings: [at('critical', { warningOnly: true }), at('serious')] });

  assert.equal(mixed.conclusion, 'failure', 'a counted serious finding beside tracked debt is still red');

  const advisoryOnly = verdictOf({ findings: [at('advisory', { warningOnly: true })] });

  assert.equal(advisoryOnly.conclusion, 'success', 'an advisory row stays advisory when it is also tracked');
});

test('a tooling failure is red for its own reason, apart from the findings', () => {
  const verdict = verdictOf({ findings: [at('minor')], tooling: ['the run left no transcript'] });

  assert.equal(verdict.conclusion, 'failure');
  assert.equal(verdict.reason, 'tooling');
  assert.deepEqual(verdict.tooling, ['the run left no transcript']);
  assert.deepEqual(verdict.counted, { critical: 0, serious: 0, moderate: 0, minor: 1 }, 'the findings it did measure are still counted');
  assert.equal(verdictTitle(verdict, 'ignored'), '✖ Tooling failure: the run left no transcript');
});

test('an unknown severity is a bug in the caller, never a silent green', () => {
  assert.throws(() => verdictOf({ findings: [at('blocker')] }), /unknown severity "blocker"/);
  assert.throws(() => verdictOf({ findings: [at(undefined)] }), /unknown severity/);
});

test('an axe impact is the severity; a violation axe gave no impact counts as serious', () => {
  assert.equal(severityOfImpact('critical'), 'critical');
  assert.equal(severityOfImpact('minor'), 'minor');
  assert.equal(severityOfImpact(null), 'serious');
  assert.equal(severityOfImpact(undefined), 'serious');
});

test('the title states the verdict, the counts per severity and the rule, then the check\'s own headline', () => {
  assert.equal(
    verdictTitle(verdictOf({ findings: [at('critical'), at('critical'), at('serious'), at('minor', { warningOnly: true }), at('advisory')] }), '5 findings on 9 targets measured'),
    '✖ Red: 2 critical, 1 serious, 0 moderate, 0 minor (critical/serious = red, moderate/minor = warning) · 1 warning only, 1 advisory · 5 findings on 9 targets measured',
  );
  assert.equal(
    verdictTitle(verdictOf({ findings: [at('moderate')] }), 'headline'),
    '⚠ Warning: 0 critical, 0 serious, 1 moderate, 0 minor (critical/serious = red, moderate/minor = warning) · headline',
  );
  assert.equal(
    verdictTitle(verdictOf({ findings: [] }), 'No findings on 3 targets measured'),
    '✔ Green: 0 critical, 0 serious, 0 moderate, 0 minor (critical/serious = red, moderate/minor = warning) · No findings on 3 targets measured',
  );
  assert.ok(verdictTitle(verdictOf({ findings: [] }), 'x'.repeat(400)).length <= 250, 'the Checks API takes a title of 255 characters at most');
});

test('the summary block states the rule, what the run counted, and the counts per severity', () => {
  const verdict = verdictOf({ findings: [at('serious'), at('moderate', { warningOnly: true }), at('advisory')] });
  const audit = renderVerdict(verdict, { scope: 'audit' });

  assert.match(audit, /^\*\*Verdict: red\.\*\* Red on a critical or serious finding, neutral with a warning on a moderate or minor one, green on none; advisory rows never raise it\./);
  assert.match(audit, /\*\*Audit run\*\* \(a schedule or a dispatch\): every open finding counts, tracked or not\./);
  assert.match(audit, /\| serious \| 1 \| 0 \|/);
  assert.match(audit, /\| moderate \| 0 \| 1 \|/);
  assert.match(audit, /1 advisory row, never counted\./);

  const change = renderVerdict(verdict, { scope: 'change', counting: 'only a finding that is new or grown against the baseline counts' });

  assert.match(change, /\*\*Change run\*\* \(a pull request or a push\): only a finding that is new or grown against the baseline counts; a finding whose cluster in `tests\/a11y\/issues\.json` has a tracker is a warning at most\./);

  const tooling = renderVerdict(verdictOf({ findings: [], tooling: ['scenario grid-core stopped at step arrow-down: timeout'] }), { scope: 'audit' });

  assert.match(tooling, /^\*\*Verdict: red, a tooling failure\.\*\* The run did not measure what it should/);
  assert.match(tooling, /- scenario grid-core stopped at step arrow-down: timeout/);
});

test('the counting scope comes from the event: a schedule or a dispatch is an audit, anything else a change', () => {
  assert.deepEqual(AUDIT_EVENTS, ['schedule', 'workflow_dispatch']);
  assert.equal(countingScope('schedule'), 'audit');
  assert.equal(countingScope('workflow_dispatch'), 'audit');
  assert.equal(countingScope('pull_request'), 'change');
  assert.equal(countingScope('push'), 'change');
  assert.equal(countingScope(undefined), 'change', 'a local run counts as a change unless it says otherwise');
});

test('the annotation level follows the verdict: red findings fail, warnings warn, advisory rows notify', () => {
  assert.equal(annotationLevel(at('critical')), 'failure');
  assert.equal(annotationLevel(at('serious')), 'failure');
  assert.equal(annotationLevel(at('moderate')), 'warning');
  assert.equal(annotationLevel(at('minor')), 'warning');
  assert.equal(annotationLevel(at('critical', { warningOnly: true })), 'warning');
  assert.equal(annotationLevel(at('advisory')), 'notice');
});

test('annotations are capped, the worst first, and the cap says how many it left out', () => {
  const make = (level, index) => ({ annotation_level: level, title: `${level} ${index}` });
  const list = [
    ...Array.from({ length: ANNOTATION_CAP }, (_, index) => make('notice', index)),
    make('warning', 0),
    make('failure', 0),
  ];
  const { annotations, omitted } = capAnnotations(list);

  assert.equal(annotations.length, ANNOTATION_CAP);
  assert.equal(omitted, 2);
  assert.deepEqual(annotations.slice(0, 2).map(item => item.title), ['failure 0', 'warning 0']);
  assert.deepEqual(capAnnotations([make('notice', 1)]), { annotations: [make('notice', 1)], omitted: 0 });
});

const RUN = 4242;
const posted = (name, conclusion, extra = {}) => ({
  id: extra.id ?? 1, name, conclusion, external_id: String(extra.run ?? RUN), html_url: `https://github.com/o/r/runs/${extra.id ?? 1}`,
  output: { title: `${conclusion} title` },
});

test('the run verdict follows its worst check run, read from the ones this run posted', () => {
  const runs = [
    posted('A11y / axe report', 'success', { id: 1 }),
    posted('A11y / reflow report', 'neutral', { id: 2 }),
    posted('A11y / pointer report', 'failure', { id: 3 }),
    posted('A11y / pointer report', 'failure', { id: 4, run: 1 }),
    posted('E2E / something', 'failure', { id: 5 }),
  ];
  const red = runVerdict({ checkRuns: runs, runId: RUN, prefixes: ['A11y / '] });

  assert.equal(red.conclusion, 'failure');
  assert.deepEqual(red.rows.map(row => [row.name, row.conclusion]), [
    ['A11y / axe report', 'success'],
    ['A11y / pointer report', 'failure'],
    ['A11y / reflow report', 'neutral'],
  ], 'one row per name, from this run only, and only under the prefixes');

  const warn = runVerdict({ checkRuns: runs.filter(run => run.id !== 3), runId: RUN, prefixes: ['A11y / '] });

  assert.equal(warn.conclusion, 'neutral');
});

test('a re-run check run replaces the earlier one of its name', () => {
  const runs = [posted('A11y / reflow report', 'failure', { id: 7 }), posted('A11y / reflow report', 'success', { id: 9 })];

  assert.equal(runVerdict({ checkRuns: runs, runId: RUN, prefixes: ['A11y / '] }).conclusion, 'success');
});

test('a check run the run should have posted and did not is red, and so is a run that posted none', () => {
  const missing = runVerdict({
    checkRuns: [posted('A11y / axe report', 'success')], runId: RUN, prefixes: ['A11y / '], expected: ['A11y / axe report', 'A11y / reflow report'],
  });

  assert.equal(missing.conclusion, 'failure');
  assert.deepEqual(missing.missing, ['A11y / reflow report']);

  const none = runVerdict({ checkRuns: [], runId: RUN, prefixes: ['Screen reader / '] });

  assert.equal(none.conclusion, 'failure');
  assert.match(none.problems[0], /posted no check run/);

  const odd = runVerdict({ checkRuns: [posted('A11y / axe report', 'cancelled')], runId: RUN, prefixes: ['A11y / '] });

  assert.equal(odd.conclusion, 'failure', 'a conclusion the posters never write is not read as a pass');
});

test('the run verdict renders a table a reader can scan, escaped', () => {
  const result = runVerdict({ checkRuns: [posted('A11y / axe report', 'failure'), posted('A11y / <b>x</b> report', 'success', { id: 2 })], runId: RUN, prefixes: ['A11y / '] });
  const markdown = renderRunVerdict(result);

  assert.match(markdown, /^## Run verdict: red/m);
  assert.match(markdown, /\| ✖ red \| \[A11y \/ axe report\]\(https:\/\/github\.com\/o\/r\/runs\/1\) \| failure title \|/);
  assert.doesNotMatch(markdown, /<b>/);
});

test('the ledger line names a finding not measured before only when there is one, so a pull request\'s title is what it was', () => {
  assert.equal(ledgerLine({ new: 1, regression: 1, unmeasured: 0, known: 3 }), 'ledger: 1 new, 1 regression, 3 known');
  assert.equal(ledgerLine({ new: 0, regression: 2, known: 0 }), 'ledger: 0 new, 2 regressions, 0 known');
  assert.equal(ledgerLine({ new: 0, regression: 0, unmeasured: 4, known: 9 }), 'ledger: 0 new, 0 regressions, 4 not measured before, 9 known');
});

test('an audit\'s ledger section lists what is not known debt, regressions first, and cuts the list at thirty', () => {
  const classified = [
    ...Array.from({ length: 31 }, (_, index) => ({ ledger: 'new', id: `n${index}` })),
    { ledger: 'unmeasured', id: 'u' }, { ledger: 'known', id: 'k' }, { ledger: 'regression', id: 'r' },
  ];
  const markdown = renderAuditLedger({ auditLedger: { auditAt: '2026-11-17T12:09:26Z', auditRun: '44077688383' }, classified, columns: ['Id'], cellsOf: item => [item.id] });
  const rows = markdown.split('\n').filter(line => /^\| (New|Regression|Known|Not measured before) \| [a-z]\d* \|$/.test(line));

  assert.match(markdown, /as the audit of 2026-11-17 \(run 44077688383\) left it/);
  assert.match(markdown, /\| 31 \| 1 \| 0 \| 1 \| 1 \|/);
  assert.equal(rows.length, 30);
  assert.deepEqual([rows[0], rows[1], rows[29]], ['| Regression | r |', '| New | n0 |', '| New | n28 |'], 'regressions, then new, then not measured before');
  assert.match(markdown, /…and 3 more in the annotations and the run's artifacts\.$/);
  assert.doesNotMatch(markdown, /\| Known \| k \|/, 'known debt is counted, not listed');
  assert.match(renderAuditLedger({ auditLedger: {}, classified: [], columns: ['Id'], cellsOf: () => [] }), /as the latest audit left it/);
});

test('a finding whose ledger row was resolved while it was flapping is a warning at most on an audit, and the ledger line names it', () => {
  assert.ok(AUDIT_WARNING_CLASSES.includes('flapping'));
  assert.ok(!AUDIT_WARNING_CLASSES.includes('regression'), 'a regression still counts');
  assert.equal(LEDGER_LABELS.flapping, 'Flapping');
  assert.deepEqual(ledgerCounts([{ ledger: 'flapping' }, { ledger: 'regression' }]), { regression: 1, new: 0, unmeasured: 0, flapping: 1, known: 0 });
  assert.equal(ledgerLine({ new: 0, regression: 1, unmeasured: 2, flapping: 3, known: 4 }), 'ledger: 0 new, 1 regression, 2 not measured before, 3 flapping, 4 known');
  assert.equal(ledgerLine({ new: 0, regression: 0, flapping: 0, known: 4 }), 'ledger: 0 new, 0 regressions, 4 known');

  const markdown = renderAuditLedger({ auditLedger: {}, classified: [{ ledger: 'new', id: 'n' }, { ledger: 'flapping', id: 'f' }, { ledger: 'regression', id: 'r' }],
    columns: ['Id'], cellsOf: item => [item.id] });

  assert.match(markdown, /\| New \| Regressions \| Flapping \| Not measured before \| Known \|/);
  assert.match(markdown, /\| 1 \| 1 \| 1 \| 0 \| 0 \|/);
  assert.match(markdown, /\| Regression \| r \|\n\| New \| n \|\n\| Flapping \| f \|/,
    'regressions, then new findings, then flapping ones: a counted finding is listed before a warning when the list is cut');
  assert.match(markdown, /resolved while it was \*\*flapping\*\*/);
  assert.match(renderVerdict(verdictOf({ findings: [{ severity: 'serious', warningOnly: true }] }), { scope: 'audit' }), /a return of a finding the ledger resolved while it was flapping/);

  const titled = { ...posted('Screen reader / vo-chromium editors report', 'neutral', { id: 1 }),
    output: { title: `⚠ Warning · ${ledgerLine({ new: 0, regression: 0, flapping: 2, known: 0 })}` } };

  assert.doesNotMatch(renderRunVerdict(runVerdict({ checkRuns: [titled], runId: RUN, prefixes: ['Screen reader / '] }), { scope: 'audit' }), /no ledger counts/,
    'a title that counts flapping rows still reads as one that read the ledger');
});

test('an audit\'s run verdict says the run turns red on what changed since the audit before; a change run\'s says nothing of it', () => {
  const titled = (name, conclusion, title, id) => ({ ...posted(name, conclusion, { id }), output: { title } });
  const read = titled('A11y / axe report', 'neutral', `⚠ Warning: 0 critical · ${ledgerLine({ new: 0, regression: 0, known: 4 })} · 4 known`, 1);
  const unread = titled('A11y / reflow report', 'failure', '✖ Red: 0 critical, 3 serious, 0 moderate, 0 minor · 3 findings', 2);
  const regressed = titled('A11y / pointer report', 'failure', `✖ Red: 1 serious · ${ledgerLine({ new: 0, regression: 1, known: 2 })}`, 3);
  const all = runVerdict({ checkRuns: [read, regressed], runId: RUN, prefixes: ['A11y / '] });
  const some = runVerdict({ checkRuns: [read, unread, regressed], runId: RUN, prefixes: ['A11y / '] });
  const none = runVerdict({ checkRuns: [unread], runId: RUN, prefixes: ['A11y / '] });

  assert.match(renderRunVerdict(all, { scope: 'audit' }), /On an audit a check run that read the findings ledger \(its title carries the ledger counts\) counts what the ledger does not hold as open/);
  assert.doesNotMatch(renderRunVerdict(all, { scope: 'audit' }), /no ledger counts|carries ledger counts/, 'every check run read the ledger');
  assert.match(renderRunVerdict(some, { scope: 'audit' }),
    /1 of the 3 check runs carries no ledger counts: such a check run could not read the ledger and counted every open finding, debt included, or is a tooling failure/);
  assert.match(renderRunVerdict(none, { scope: 'audit' }), /The check run carries no ledger counts: such a check run could not read the ledger/);
  assert.match(renderRunVerdict(runVerdict({ checkRuns: [unread, { ...unread, id: 4, name: 'A11y / pointer report' }], runId: RUN, prefixes: ['A11y / '] }),
    { scope: 'audit' }), /None of the 2 check runs carries ledger counts/);
  assert.doesNotMatch(renderRunVerdict(some), /findings ledger/);
});
