import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeMarkdownText } from '../a11y-baseline.mjs';
import {
  EVIDENCE_CHECKS,
  EVIDENCE_MODE,
  EVIDENCE_SCHEMA,
  SEVERITIES,
  WCAG_CRITERIA,
  buildEvidenceCheckRun,
  checkRunName,
  checksForRun,
  checksForSuite,
  compareCriteria,
  criterionInfo,
  evidenceHeadline,
  findingId,
  isTriageCheck,
  measuredText,
  mergeEvidence,
  renderEvidenceSummary,
  runCommit,
  targetFileName,
  validateEvidence,
  validatePart,
} from '../a11y-evidence.mjs';

// tests/AGENTS.md ("A11y: the checks beyond axe"): every check writes one evidence document in this
// shape, the conformance report generator cites it per criterion, and the check run that reports it
// follows the severity verdict (lib/a11y-verdict.mjs). Plain `node --test`, no packages: the root `test:tooling` installs nothing.

const CHECKS = {
  'demo-check': { title: 'Demo check', criteria: ['2.4.3', '2.1.2'] },
  'demo-triage': { title: 'Demo triage', criteria: [], triage: true },
};

/**
 * One evidence part, as a check's test attaches it.
 *
 * @param {object} [overrides] Fields to replace.
 * @returns {object} The part.
 */
function part(overrides = {}) {
  return {
    schema: EVIDENCE_SCHEMA,
    target: { page: 'grid', theme: 'main', state: 'none', url: '/tests/fixtures/demo/grid.html?theme=main' },
    durationMs: 812.4,
    environment: { browser: 'chromium', browserVersion: '140.0', handsontableVersion: '18.2.0', handsontableBuildDate: '27/10/2026' },
    findings: [],
    ...overrides,
  };
}

const TRAP = {
  kind: 'keyboard-trap',
  criteria: ['2.1.2'],
  severity: 'serious',
  selector: 'td.current',
  measured: { presses: 40 },
  reason: 'Tab never left the grid',
};
const ORDER = {
  kind: 'tab-order-changed',
  criteria: ['2.4.3'],
  severity: 'advisory',
  step: 'Tab 3',
  reason: 'The tab order differs from the golden',
};

test('the tier is report-only, and the mode is one pinned constant', () => {
  assert.equal(EVIDENCE_MODE, 'report', 'flipping a check to gating changes EVIDENCE_MODE, this test and tests/AGENTS.md together');
  assert.deepEqual(SEVERITIES, ['critical', 'serious', 'moderate', 'minor', 'advisory']);
});

test('every registered check names a spec that exists, criteria from the table, and whether pull requests run it', () => {
  const specs = readdirSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../a11y/checks'));

  for (const [id, check] of Object.entries(EVIDENCE_CHECKS)) {
    assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    assert.ok(specs.includes(check.spec), `${id}: a11y/checks/${check.spec} exists`);
    assert.ok((check.criteria.length > 0 || check.triage === true) && check.criteria.every(criterion => criterionInfo(criterion)),
      `${id}: WCAG 2.2 criteria, or none for a triage check`);
    assert.equal(typeof check.pullRequest, 'boolean', `${id}: says whether pull requests run it`);
  }
});

test('a suite picks its checks: pull requests run the quick ones, the nightly and a local run every one', () => {
  const checks = { quick: { pullRequest: true }, slow: { pullRequest: false } };

  assert.deepEqual(checksForSuite('pull-request', checks), ['quick']);
  assert.deepEqual(checksForSuite('nightly', checks), ['quick', 'slow']);
  assert.deepEqual(checksForSuite(undefined, checks), ['quick', 'slow']);
  assert.throws(() => checksForSuite('pr', checks), /must be one of pull-request, nightly/);
});

test('a subset dispatch names its checks: A11Y_CHECKS wins over the suite, in registry order, and an unknown id is refused before a test runs', () => {
  const checks = { quick: { pullRequest: true }, slow: { pullRequest: false }, other: { pullRequest: false } };

  assert.deepEqual(checksForRun({ A11Y_CHECKS: 'slow', HOT_A11Y_CHECKS_SUITE: 'pull-request' }, checks), ['slow'],
    'the named checks run, whatever the suite says');
  assert.deepEqual(checksForRun({ A11Y_CHECKS: 'other,quick,quick' }, checks), ['quick', 'other'], 'deduplicated, in registry order');
  assert.deepEqual(checksForRun({ HOT_A11Y_CHECKS_SUITE: 'pull-request' }, checks), ['quick'], 'no subset: the suite');
  assert.deepEqual(checksForRun({ A11Y_CHECKS: '' }, checks), ['quick', 'slow', 'other'], 'an empty subset is no subset');
  assert.deepEqual(checksForRun({}, checks), ['quick', 'slow', 'other']);
  assert.throws(() => checksForRun({ A11Y_CHECKS: 'quick,sloww' }, checks), /A11Y_CHECKS names no check "sloww" \(comma-separated, no spaces\); the checks are quick, slow, other\./);
  assert.throws(() => checksForRun({ A11Y_CHECKS: ' other,quick' }, checks), /A11Y_CHECKS names no check " other"/,
    'a space is no check: an entry is a whole id, the way the lane workflow matches a project, so every reader of a subset refuses the same input');
  assert.throws(() => checksForRun({ A11Y_CHECKS: ',' }, checks), /A11Y_CHECKS names no check ""/);
  assert.throws(() => checksForRun({ HOT_A11Y_CHECKS_SUITE: 'pr' }, checks), /must be one of pull-request, nightly/);
});

test('the WCAG table is WCAG 2.2: 31 A, 24 AA and 31 AAA criteria, without the obsolete 4.1.1', () => {
  const levels = Object.values(WCAG_CRITERIA).reduce((counts, { level }) => ({ ...counts, [level]: (counts[level] ?? 0) + 1 }), {});

  assert.deepEqual(levels, { A: 31, AA: 24, AAA: 31 });
  assert.equal(criterionInfo('4.1.1'), null, '4.1.1 Parsing is obsolete in WCAG 2.2');
  assert.deepEqual(criterionInfo('2.4.11'), { id: '2.4.11', name: 'Focus Not Obscured (Minimum)', level: 'AA' });
  assert.equal(criterionInfo('constructor'), null, 'an inherited property is not a criterion');
  assert.deepEqual(['1.4.10', '1.4.9', '1.4.1', '2.1.1', '1.10.1'].sort(compareCriteria), ['1.4.1', '1.4.9', '1.4.10', '1.10.1', '2.1.1']);
});

test('the names a check writes under: the check run, the detail file, the finding id', () => {
  assert.equal(checkRunName('keyboard-walker'), 'A11y / keyboard-walker report');
  assert.equal(targetFileName({ page: 'grid', theme: 'main' }), 'grid--main.json');
  assert.equal(targetFileName({ page: 'grid', theme: 'main', variant: 'dark' }), 'grid--main--dark.json');
  assert.equal(findingId('demo-check', { ...TRAP, page: 'grid', theme: 'main' }), 'demo-check|keyboard-trap|grid|main||td.current');
  assert.equal(findingId('demo-check', { ...ORDER, page: 'grid', theme: 'main', variant: 'rtl' }), 'demo-check|tab-order-changed|grid|main|rtl|Tab 3');
  assert.equal(findingId('demo-check', { ...TRAP, step: 'Shift+Tab 2', page: 'grid', theme: 'main' }), 'demo-check|keyboard-trap|grid|main||td.current|Shift+Tab 2',
    'a finding that names an element and a step keys on both');
  assert.equal(findingId('demo-triage', { kind: 'axe-needs-review', rule: 'color-contrast', cause: 'color-contrast:bgImage', reason: 'a background image (12px)',
    selector: 'th', page: 'grid', theme: 'main' }), 'demo-triage|axe-needs-review|color-contrast|color-contrast:bgImage|grid|main||th',
    'a record that names its rule and cause adds them, never its reason, whose text can carry per-node values');
});

test('run.commit is the pull request\'s head, never the merge commit', () => {
  const readHead = () => 'checkout-head';

  assert.equal(runCommit({ A11Y_HEAD_SHA: 'head', GITHUB_SHA: 'merge', GITHUB_EVENT_NAME: 'pull_request' }, readHead), 'head');
  assert.equal(runCommit({ GITHUB_SHA: 'merge', GITHUB_EVENT_NAME: 'pull_request' }, readHead), null,
    'on a pull request GITHUB_SHA and the checkout are the merge commit');
  assert.equal(runCommit({ GITHUB_SHA: 'base', GITHUB_EVENT_NAME: 'pull_request_target' }, readHead), null);
  assert.equal(runCommit({ GITHUB_SHA: 'tip', GITHUB_EVENT_NAME: 'schedule' }, readHead), 'tip');
  assert.equal(runCommit({}, readHead), 'checkout-head');
});

test('a well-formed part has no problems, and every malformed field is named', () => {
  assert.deepEqual(validatePart(part({ findings: [TRAP, ORDER] })), []);
  assert.deepEqual(validatePart(part({ criteria: ['2.4.3'] })), []);

  const problems = validatePart(part({
    schema: 2,
    target: { page: '', theme: 'main', state: 3 },
    durationMs: -1,
    criteria: ['9.9.9'],
    findings: [
      { ...TRAP, severity: 'blocker' },
      { ...TRAP, criteria: ['4.1.1'] },
      { ...TRAP, criteria: [] },
      { kind: 'Not Kebab', criteria: ['2.1.1'], severity: 'minor', reason: ' ' },
      { ...TRAP, measured: 'forty' },
      { ...TRAP, file: '../outside.json', line: 0 },
    ],
  }));

  assert.deepEqual(problems, [
    'schema is 2, not 1',
    'target.page is not a non-empty string',
    'target.state is not a string',
    'durationMs is not a non-negative number',
    'criteria names "9.9.9", which is not a WCAG 2.2 criterion',
    'findings[0].severity is "blocker", not one of critical, serious, moderate, minor, advisory',
    'findings[1].criteria names "4.1.1", which is not a WCAG 2.2 criterion',
    'findings[2].criteria is not a non-empty array',
    'findings[3].kind is not a kebab-case id',
    'findings[3].reason is empty',
    'findings[3] names neither a selector nor a step',
    'findings[4].measured is not an object',
    'findings[5].file is not a path under tests/',
    'findings[5].line is not a positive integer',
  ]);
  assert.deepEqual(validatePart(null), ['the part is not an object']);
});

test('merging the parts counts every criterion a measured target evaluated, findings or none', () => {
  const doc = mergeEvidence({
    check: 'demo-check',
    checks: CHECKS,
    parts: [
      part({ findings: [ORDER, TRAP] }),
      part({ target: { page: 'grid', theme: 'horizon', state: 'none' }, findings: [] }),
      part({ target: { page: 'dialog', theme: 'main', state: 'none' }, criteria: ['2.1.2'], findings: [], detail: { stops: [] } }),
    ],
    run: { commit: 'abc123', ref: 'develop', startedAt: '2026-10-27T10:00:00.000Z', durationMs: 4000 },
  });

  assert.deepEqual(validateEvidence(doc, { checks: CHECKS }), []);
  assert.equal(doc.schema, EVIDENCE_SCHEMA);
  assert.equal(doc.mode, 'report');
  assert.deepEqual(doc.criteria, ['2.4.3', '2.1.2']);
  assert.deepEqual(doc.run, {
    commit: 'abc123', ref: 'develop', runUrl: null, startedAt: '2026-10-27T10:00:00.000Z', durationMs: 4000, project: 'demo-check',
    browser: 'chromium', browserVersion: '140.0', handsontableVersion: '18.2.0', handsontableBuildDate: '27/10/2026',
  });
  assert.deepEqual(doc.targets.map(target => [target.page, target.theme, target.status, target.criteria, target.findings, target.detail]), [
    ['dialog', 'main', 'measured', ['2.1.2'], 0, 'demo-check/dialog--main.json'],
    ['grid', 'horizon', 'measured', ['2.1.2', '2.4.3'], 0, null],
    ['grid', 'main', 'measured', ['2.1.2', '2.4.3'], 2, null],
  ]);
  assert.deepEqual(doc.findings.map(finding => [finding.severity, finding.kind, finding.page, finding.id]), [
    ['serious', 'keyboard-trap', 'grid', 'demo-check|keyboard-trap|grid|main||td.current'],
    ['advisory', 'tab-order-changed', 'grid', 'demo-check|tab-order-changed|grid|main||Tab 3'],
  ], 'worst first');
  assert.equal(doc.findings[0].url, '/tests/fixtures/demo/grid.html?theme=main', 'a finding carries its target, so it locates on its own');
  assert.deepEqual(doc.summary.byCriterion, {
    '2.1.2': { name: 'No Keyboard Trap', level: 'A', evaluated: 3, findings: 1, pages: ['grid'] },
    '2.4.3': { name: 'Focus Order', level: 'A', evaluated: 2, findings: 1, pages: ['grid'] },
  });
  assert.deepEqual(doc.summary.bySeverity, { critical: 0, serious: 1, moderate: 0, minor: 0, advisory: 1 });
  assert.deepEqual(doc.summary.byKind, { 'keyboard-trap': 1, 'tab-order-changed': 1 });
  assert.deepEqual(doc.problems, []);
});

test('a check is triage only when its registry entry says so', () => {
  assert.equal(isTriageCheck('axe-discovery'), true, 'the registry\'s own triage check');
  assert.deepEqual(Object.keys(EVIDENCE_CHECKS).filter(check => check !== 'axe-discovery' && isTriageCheck(check)), [],
    'every other registered check evidences criteria');
  assert.equal(isTriageCheck('demo-triage', CHECKS), true);
  assert.equal(isTriageCheck('demo-check', CHECKS), false);
  assert.equal(isTriageCheck('missing-check', CHECKS), false, 'an unknown check is not triage');
  assert.equal(isTriageCheck('constructor', CHECKS), false, 'an inherited property is not a check');
});

test('only a triage check\'s finding may map to no WCAG criterion (an axe best practice), and it is counted apart', () => {
  const practice = { kind: 'axe-violation', criteria: [], severity: 'moderate', selector: 'div.x', reason: 'region' };
  const doc = mergeEvidence({ check: 'demo-triage', checks: CHECKS, parts: [part({ findings: [practice, TRAP] })] });

  assert.deepEqual(validatePart(part({ findings: [practice] }), { triage: true }), []);
  assert.deepEqual(validateEvidence(doc, { checks: CHECKS }), []);
  assert.equal(doc.summary.withoutCriterion, 1);
  assert.match(renderEvidenceSummary(doc), /\| moderate \| — \| grid \|/);
  assert.deepEqual(validatePart(part({ findings: [practice] })), ['findings[0].criteria is not a non-empty array'],
    'a check that evidences criteria names one on every finding');
  assert.deepEqual(mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings: [practice] })] }).targets, [],
    'on a check that is not triage the part is malformed and dropped');
  assert.deepEqual(validateEvidence({ ...doc, check: 'demo-check', triage: false }, { checks: CHECKS }), ['findings[1].criteria is not a non-empty array']);
});

test('a triage check\'s document says so and evidences no criterion, whatever its records name', () => {
  const record = { kind: 'axe-violation', rule: 'color-contrast', criteria: ['1.4.3'], severity: 'serious', selector: 'td', reason: 'contrast' };
  const doc = mergeEvidence({ check: 'demo-triage', checks: CHECKS, parts: [part({ findings: [record] })] });
  const summary = renderEvidenceSummary(doc);

  assert.equal(doc.triage, true);
  assert.deepEqual(doc.summary.byCriterion, {}, 'the conformance report cites byCriterion, and a triage record is not evidence');
  assert.deepEqual(doc.findings[0].criteria, ['1.4.3'], 'a record keeps its criteria for sorting');
  assert.deepEqual(validateEvidence(doc, { checks: CHECKS }), []);
  assert.doesNotMatch(summary, /\| Criterion \|/);
  assert.match(summary, /Triage, not evidence/);
  assert.equal(mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part()] }).triage, false);
});

test('a finding outside the check\'s criteria is counted under its own criterion, evaluated by none', () => {
  const unnamed = { kind: 'focus-stop-unnamed', criteria: ['4.1.2'], severity: 'serious', selector: 'button', reason: 'no name' };
  const doc = mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings: [unnamed] })] });

  assert.deepEqual(doc.summary.byCriterion['4.1.2'], { name: 'Name, Role, Value', level: 'A', evaluated: 0, findings: 1, pages: ['grid'] });
});

test('a test that did not measure is an error target and a problem; one that measured on a retry is flagged', () => {
  const doc = mergeEvidence({
    check: 'demo-check',
    checks: CHECKS,
    parts: [part()],
    failures: [
      { title: 'dialog on main', target: { page: 'dialog', theme: 'main', state: 'none' }, error: '\u001b[31mError: the menu did not open\u001b[39m\n    at spec.ts:10' },
      { title: 'grid on main', target: { page: 'grid', theme: 'main' }, error: 'Timeout 20000ms exceeded', flaky: true },
      { title: 'a test with no target', target: null, error: '' },
    ],
  });

  assert.deepEqual(doc.targets.map(target => [target.page, target.status, target.flaky, target.error]), [
    ['dialog', 'error', false, 'Error: the menu did not open'],
    ['grid', 'measured', true, undefined],
    [null, 'error', false, 'unknown error'],
  ], 'a target the reporter could not name sorts last');
  assert.deepEqual(doc.problems, [
    'dialog on main did not measure: Error: the menu did not open',
    'a test with no target did not measure: unknown error',
    'grid on main measured only on a retry (a flaky check is a finding against the check): Timeout 20000ms exceeded',
  ]);
  assert.deepEqual([doc.summary.targets, doc.summary.measured, doc.summary.errors, doc.summary.flaky], [3, 1, 2, 1]);
  assert.deepEqual(validateEvidence(doc, { checks: CHECKS }), [], 'an error target is part of a valid document');
});

test('a part that measured can report a step it could not take as a problem, and keep its findings', () => {
  const doc = mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings: [TRAP], problems: ['probe Ctrl+M: the range was not selected'] })] });

  assert.deepEqual(doc.problems, ['grid on main: probe Ctrl+M: the range was not selected']);
  assert.equal(doc.findings.length, 1);
  assert.deepEqual(validatePart(part({ problems: [3] })), ['problems is not an array of strings']);
});

test('a target with a step it could not take is measured, but is not counted as evaluating its criteria', () => {
  // Every probe of a target can fail to set up and leave no finding: that is no evidence of a pass.
  const doc = mergeEvidence({
    check: 'demo-check',
    checks: CHECKS,
    parts: [
      part({ problems: ['probe Ctrl+M: the range was not selected', 'probe Ctrl+Z: the editor did not open'] }),
      part({ target: { page: 'dialog', theme: 'main', state: 'none' } }),
    ],
  });

  assert.deepEqual(doc.targets.map(target => [target.page, target.status, target.problems]), [['dialog', 'measured', 0], ['grid', 'measured', 2]]);
  assert.deepEqual(doc.summary.byCriterion['2.1.2'], { name: 'No Keyboard Trap', level: 'A', evaluated: 1, findings: 0, pages: [] });
  assert.equal(doc.summary.measured, 2, 'the target still measured what it could');
  assert.deepEqual(validateEvidence(doc, { checks: CHECKS }), []);
});

test('a finding cannot move itself to another target or take another id', () => {
  const stray = { ...TRAP, id: 'focus-visible', page: 'dialog', theme: 'horizon', variant: 'rtl', url: '/elsewhere.html' };
  const doc = mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings: [stray] })] });

  assert.deepEqual([doc.findings[0].id, doc.findings[0].page, doc.findings[0].theme, doc.findings[0].variant, doc.findings[0].url],
    ['demo-check|keyboard-trap|grid|main||td.current', 'grid', 'main', null, '/tests/fixtures/demo/grid.html?theme=main']);
  assert.deepEqual(doc.summary.byCriterion['2.1.2'].pages, ['grid']);
});

test('two findings that share an id are a problem; one element at two steps is two findings', () => {
  const doc = mergeEvidence({
    check: 'demo-check',
    checks: CHECKS,
    parts: [part({ findings: [{ ...TRAP, step: 'Tab 2' }, { ...TRAP, step: 'ArrowDown from (1, 1)' }, ORDER, ORDER] })],
  });

  assert.deepEqual(doc.findings.map(finding => finding.id), [
    'demo-check|keyboard-trap|grid|main||td.current|ArrowDown from (1, 1)',
    'demo-check|keyboard-trap|grid|main||td.current|Tab 2',
    'demo-check|tab-order-changed|grid|main||Tab 3',
    'demo-check|tab-order-changed|grid|main||Tab 3',
  ]);
  assert.deepEqual(doc.problems, ['2 findings share the id demo-check|tab-order-changed|grid|main||Tab 3: give each its own selector or step']);
});

test('two parts for one target: the first is kept, the second is a problem, and the target counts once', () => {
  const doc = mergeEvidence({
    check: 'demo-check',
    checks: CHECKS,
    parts: [
      part({ findings: [TRAP], detail: { first: true } }),
      part({ target: { page: 'grid', theme: 'main', state: 'context-menu' }, findings: [ORDER] }),
      part({ target: { page: 'grid', theme: 'main', variant: 'rtl' } }),
    ],
  });

  assert.deepEqual(doc.targets.map(target => [target.page, target.variant, target.state, target.findings]), [
    ['grid', null, 'none', 1],
    ['grid', 'rtl', null, 0],
  ]);
  assert.deepEqual(doc.findings.map(finding => finding.kind), ['keyboard-trap']);
  assert.deepEqual(doc.problems, ['two evidence parts name grid on main: the second is dropped; give each target its own variant']);
  assert.equal(doc.summary.byCriterion['2.1.2'].evaluated, 2);
});

test('a malformed part and an unknown check are problems, never a crash', () => {
  const doc = mergeEvidence({ check: 'not-registered', checks: CHECKS, parts: [part({ findings: [{ ...TRAP, severity: 'blocker' }] }), part()] });

  assert.equal(doc.targets.length, 1, 'the malformed part is dropped');
  assert.deepEqual(doc.problems, [
    '"not-registered" is not a check of EVIDENCE_CHECKS (tests/lib/a11y-evidence.mjs); add its entry with its criteria',
    'an evidence part of grid on main is malformed: findings[0].severity is "blocker", not one of critical, serious, moderate, minor, advisory',
  ]);
  assert.deepEqual(validateEvidence(doc, { checks: CHECKS }), ['check "not-registered" is not in EVIDENCE_CHECKS']);
});

test('validateEvidence names what a generator could not read', () => {
  const doc = mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings: [TRAP] })] });

  assert.deepEqual(validateEvidence({ ...doc, schema: 0, mode: 'gate', criteria: ['2.4.3', '1.9.9'] }, { checks: CHECKS }), [
    'schema is 0, not 1',
    'mode is "gate", not "report"',
    'criteria names "1.9.9", which is not a WCAG 2.2 criterion',
  ]);
  assert.deepEqual(validateEvidence({ ...doc, findings: [{ ...doc.findings[0], id: '', page: undefined }] }, { checks: CHECKS }), [
    'findings[0].page is not a non-empty string',
    'findings[0].id is missing',
  ]);
  assert.deepEqual(validateEvidence({ ...doc, targets: [{ status: 'skipped' }] }, { checks: CHECKS }),
    ['targets[0].status is "skipped", not one of measured, error']);
  assert.deepEqual(validateEvidence({ ...doc, triage: undefined }, { checks: CHECKS }), ['triage is not a boolean']);
  assert.deepEqual(validateEvidence([], { checks: CHECKS }), ['the document is not an object']);
});

test('validateEvidence refuses a summary the headline and the summary table cannot read', () => {
  const doc = mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings: [TRAP] })] });
  const withoutSeverity = { ...doc.summary };

  delete withoutSeverity.bySeverity;

  assert.deepEqual(validateEvidence({ ...doc, summary: withoutSeverity }, { checks: CHECKS }),
    ['summary.bySeverity does not count every severity (critical, serious, moderate, minor, advisory)']);
  assert.deepEqual(validateEvidence({ ...doc, title: undefined, summary: { ...doc.summary, measured: '1', byCriterion: { '2.1.2': null } } }, { checks: CHECKS }), [
    'title is not a non-empty string',
    'summary.measured is not a non-negative integer',
    'summary.byCriterion["2.1.2"] does not count its evaluated targets and findings',
  ]);
  assert.deepEqual(validateEvidence({ ...doc, summary: null }, { checks: CHECKS }), ['summary is not an object']);
  assert.throws(() => evidenceHeadline({ ...doc, summary: withoutSeverity }), TypeError, 'what validation lets through, the headline reads');
});

test('the headline counts findings by severity and the targets measured', () => {
  const clean = mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part()] });
  const found = mergeEvidence({
    check: 'demo-check',
    checks: CHECKS,
    parts: [part({ findings: [TRAP, ORDER] }), part({ target: { page: 'dialog', theme: 'main' } })],
    failures: [{ title: 'menu on main', target: { page: 'menu', theme: 'main' }, error: 'x' }],
  });

  assert.equal(evidenceHeadline(clean), 'No findings on 1 target measured');
  assert.equal(evidenceHeadline(found), '2 findings (1 serious, 1 advisory) on 2 targets measured, 1 not measured');
});

const RULE = '(critical/serious = red, moderate/minor = warning)';

test('the check run follows the severity verdict: red on serious, a warning on moderate or minor, green on advisory alone or nothing', () => {
  const pages = new Map([['grid', 12], ['dialog', 40]]);
  const run = findings => buildEvidenceCheckRun({ doc: mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings })] }), pages });
  const clean = run([]);
  const advisory = run([ORDER]);
  const moderate = run([{ ...TRAP, severity: 'moderate' }, ORDER]);
  const serious = run([TRAP, { ...TRAP, severity: 'minor', selector: 'td.other' }]);

  assert.deepEqual([clean.conclusion, clean.title], ['success', `✔ Green: 0 critical, 0 serious, 0 moderate, 0 minor ${RULE} · No findings on 1 target measured`]);
  assert.equal(advisory.conclusion, 'success', 'an advisory difference (a golden that moved) never raises the verdict');
  assert.equal(advisory.title, `✔ Green: 0 critical, 0 serious, 0 moderate, 0 minor ${RULE} · 1 advisory · 1 finding (1 advisory) on 1 target measured`);
  assert.equal(moderate.conclusion, 'neutral');
  assert.match(moderate.title, /^⚠ Warning: 0 critical, 0 serious, 1 moderate, 0 minor /);
  assert.equal(serious.conclusion, 'failure');
  assert.match(serious.title, /^✖ Red: 0 critical, 1 serious, 0 moderate, 1 minor /);
  assert.match(serious.summary, /^\*\*Verdict: red\.\*\* Red on a critical or serious finding/);
  assert.match(serious.summary, /### Demo check \(`demo-check`\)/, 'the verdict leads, the evidence summary follows');
});

test('a check that measured nothing, or not everything, is a tooling failure: red, and titled as one', () => {
  const pages = new Map([['grid', 12]]);
  const errored = buildEvidenceCheckRun({
    doc: mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings: [ORDER] })], failures: [{ title: 'x', target: null, error: 'boom' }] }), pages,
  });
  const missing = buildEvidenceCheckRun({ doc: null, check: 'demo-check' });
  const unreadable = buildEvidenceCheckRun({ doc: {}, check: 'demo-check', problems: ['demo-check.json is not valid JSON'] });

  assert.equal(errored.conclusion, 'failure');
  assert.match(errored.title, /^✖ Tooling failure: /);
  assert.match(errored.summary, /^\*\*Verdict: red, a tooling failure\.\*\*/);
  assert.deepEqual([missing.name, missing.conclusion, missing.title], ['A11y / demo-check report', 'failure', '✖ Tooling failure: the check left no evidence document']);
  assert.deepEqual([unreadable.conclusion, unreadable.title], ['failure', '✖ Tooling failure: demo-check.json is not valid JSON']);
  assert.match(unreadable.summary, /- demo-check\.json is not valid JSON/);
});

test('a finding that names no WCAG 2.2 A or AA criterion is a warning at most: the target is A and AA', () => {
  const aaa = { ...TRAP, kind: 'motion-on-interaction', criteria: ['2.3.3'], severity: 'serious', selector: 'div.ht-dialog' };
  const bestPractice = { kind: 'axe-violation', rule: 'region', criteria: [], severity: 'critical', selector: 'div.region', reason: 'region' };
  const aaaOnly = buildEvidenceCheckRun({ doc: mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings: [aaa] })] }) });
  const triage = buildEvidenceCheckRun({ doc: mergeEvidence({ check: 'demo-triage', checks: CHECKS, parts: [part({ findings: [bestPractice] })] }) });
  const both = buildEvidenceCheckRun({ doc: mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings: [{ ...aaa, criteria: ['2.3.3', '2.4.3'] }] })] }) });

  assert.equal(aaaOnly.conclusion, 'neutral', 'a serious AAA-only finding is a warning: AAA is not the target level');
  assert.equal(aaaOnly.annotations[0].annotation_level, 'warning');
  assert.equal(triage.conclusion, 'neutral', 'a best-practice record maps to no criterion, so it is a warning at most');
  assert.match(triage.title, /· 1 warning only ·/);
  assert.equal(both.conclusion, 'failure', 'a finding that also names an A or AA criterion counts at its severity');
});

test('a finding on the classic theme, a legacy theme, is a warning at most on a change run and on an audit', () => {
  const contrast = { kind: 'icon-contrast', criteria: ['1.4.11'], severity: 'serious', selector: 'span.htUISelectCaption', reason: 'The icon stands 1.9:1 from its background' };
  const onTheme = theme => mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({
    target: { page: 'grid', theme, state: 'none', url: `/tests/fixtures/demo/grid.html?theme=${theme}` }, findings: [contrast] })] });
  const classic = onTheme('classic');

  assert.equal(buildEvidenceCheckRun({ doc: classic, scope: 'change' }).conclusion, 'neutral', 'a change run');
  assert.equal(buildEvidenceCheckRun({ doc: classic, scope: 'audit' }).conclusion, 'neutral', 'an audit');
  assert.equal(buildEvidenceCheckRun({ doc: classic }).annotations[0].annotation_level, 'warning');
  assert.equal(buildEvidenceCheckRun({ doc: onTheme('horizon'), scope: 'change' }).conclusion, 'failure', 'the positive control: the same finding on horizon is red');
  assert.equal(buildEvidenceCheckRun({ doc: onTheme('horizon'), scope: 'audit' }).conclusion, 'failure', 'and on an audit');
});

test('a classic finding the findings ledger does not hold as open is a warning at most, on a pull request and on an audit', () => {
  const contrast = { kind: 'icon-contrast', criteria: ['1.4.11'], severity: 'serious', selector: 'span.htUISelectCaption', reason: 'The icon stands 1.9:1 from its background' };
  const onTheme = theme => mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({
    target: { page: 'grid', theme, state: 'none', url: `/tests/fixtures/demo/grid.html?theme=${theme}` }, findings: [contrast] })] });
  const prLedger = { classify: () => ({ ledger: 'regression', untouched: false }) };
  const auditLedger = { classify: () => ({ ledger: 'new' }) };

  assert.equal(buildEvidenceCheckRun({ doc: onTheme('classic'), scope: 'change', prLedger }).conclusion, 'neutral', 'a pull request');
  assert.equal(buildEvidenceCheckRun({ doc: onTheme('classic'), scope: 'audit', auditLedger }).conclusion, 'neutral', 'an audit');
  assert.match(buildEvidenceCheckRun({ doc: onTheme('classic'), scope: 'change', prLedger }).summary, /a finding on an accepted theme \(the classic theme is accepted as legacy/);
  assert.equal(buildEvidenceCheckRun({ doc: onTheme('horizon'), scope: 'change', prLedger }).conclusion, 'failure', 'the positive control on a pull request');
  assert.equal(buildEvidenceCheckRun({ doc: onTheme('horizon'), scope: 'audit', auditLedger }).conclusion, 'failure', 'and on an audit');
  // A horizon finding that is a warning for another reason (on a page the pull request did not change) names no
  // accepted theme: the clause shows only when a finding on one is there.
  const untouchedLedger = { classify: () => ({ ledger: 'new', untouched: true }) };
  const untouched = buildEvidenceCheckRun({ doc: onTheme('horizon'), scope: 'change', prLedger: untouchedLedger });

  assert.equal(untouched.conclusion, 'neutral', 'the horizon finding is a warning only');
  assert.doesNotMatch(untouched.summary, /accepted theme/, 'the accepted-theme clause shows only when such a finding is there');
});

test('on a change run a finding whose cluster has a tracker is a warning; on an audit every open finding counts', () => {
  const doc = mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings: [TRAP] })] });
  const seen = [];
  const tracked = (source, check, finding) => {
    seen.push([source, check, finding.kind]);

    return finding.kind === 'keyboard-trap';
  };
  const change = buildEvidenceCheckRun({ doc, scope: 'change', tracked });
  const audit = buildEvidenceCheckRun({ doc, scope: 'audit', tracked });

  assert.deepEqual(seen[0], ['checks', 'demo-check', 'keyboard-trap'], 'the predicate gets the source, the check and the finding');
  assert.equal(change.conclusion, 'neutral', 'tracked debt shows as a warning, never red');
  assert.match(change.summary, /\*\*Change run\*\* \(a pull request or a push\): every finding counts;/);
  assert.equal(audit.conclusion, 'failure', 'an audit says the truth');
  assert.match(audit.summary, /\*\*Audit run\*\*/);
  assert.equal(buildEvidenceCheckRun({ doc }).conclusion, 'failure', 'no predicate, no tracked finding');
});

test('an annotation sits on the page\'s line in pages.mjs, or on the file and line the finding names', () => {
  const pages = new Map([['grid', 12]]);
  const inventory = { ...TRAP, kind: 'no-drag-alternative', criteria: ['2.5.7'], file: 'tests/a11y/drag-alternatives.mjs', line: 30 };
  const payload = buildEvidenceCheckRun({
    doc: mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings: [TRAP, ORDER, inventory] })] }),
    pages,
  });

  assert.deepEqual(payload.annotations.map(item => [item.path, item.start_line, item.annotation_level, item.title]), [
    ['tests/a11y/pages.mjs', 12, 'failure', '2.1.2 keyboard-trap'],
    ['tests/a11y/drag-alternatives.mjs', 30, 'failure', '2.5.7 no-drag-alternative'],
    ['tests/a11y/pages.mjs', 12, 'notice', '2.4.3 tab-order-changed'],
  ]);
  assert.equal(payload.annotations[0].message,
    'grid on main: Tab never left the grid (presses=40). Element: td.current. Fixture: /tests/fixtures/demo/grid.html?theme=main');
});

test('a check run carries at most a hundred annotations; the summary lists sixty findings and says how many more', () => {
  const findings = Array.from({ length: 130 }, (_, index) => ({ ...TRAP, selector: `td:nth-child(${index + 1})` }));
  const doc = mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings })] });
  const payload = buildEvidenceCheckRun({ doc });

  assert.equal(payload.annotations.length, 100);
  assert.match(payload.summary, /… and 70 more in `test-results\/a11y-checks\/demo-check\.json`\./);
});

test('every value the summary renders is escaped the scan\'s way, and only a plain https link is linked', () => {
  const hostile = { ...TRAP, selector: 'td|<img src=x onerror=alert(1)>', reason: 'a `code` **bold** [link](javascript:alert(1)) {#+!} reason' };
  const summary = renderEvidenceSummary(mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings: [hostile] })] }), {
    runUrl: 'javascript:alert(1)',
    artifactUrl: 'https://github.com/o/r/actions/runs/1/artifacts/2',
  });

  assert.ok(summary.includes(`<code>${escapeMarkdownText(hostile.selector)}</code>`), 'the selector is escaped by escapeMarkdownText()');
  assert.ok(summary.includes(escapeMarkdownText(hostile.reason)), 'the reason is escaped by escapeMarkdownText()');
  assert.match(summary, /<code>td\\\|\\<img src=x onerror=alert\(1\)\\><\/code>/);
  assert.doesNotMatch(summary, /\[The workflow run\]/, 'an unsafe URL is never a link');
  assert.match(summary, /\[The evidence JSON\]\(https:\/\/github\.com\/o\/r\/actions\/runs\/1\/artifacts\/2\)/);
  assert.match(summary, /\| 2\.1\.2 No Keyboard Trap \| A \| 1 \| 1 \|/);
  assert.doesNotMatch(renderEvidenceSummary(mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part()] }), {
    artifactUrl: 'https://github.com/o/r/a|b',
  }), /\[The evidence JSON\]/, 'a URL with a pipe would end the table cell, so it is not linked');
});

test('a tooling check run lists twenty problems and stays under the Checks API limit', () => {
  const problems = Array.from({ length: 5000 }, (_, index) => `targets[${index}].status is "skipped", not one of measured, error`);
  const many = buildEvidenceCheckRun({ doc: null, check: 'demo-check', problems });
  const huge = buildEvidenceCheckRun({ doc: null, check: 'demo-check', problems: [`targets[0].status is "${'x'.repeat(70000)}"`] });

  assert.equal(many.summary.match(/^- targets/gm).length, 20);
  assert.match(many.summary, /^- … and 4980 more\.$/m);
  assert.ok(huge.summary.length <= 65535, `${huge.summary.length} characters`);
  assert.match(huge.summary, /… cut at 65000 characters/);
});

test('a check whose records name a rule summarizes them by rule and kind, so one rule among thousands of records is found', () => {
  const record = (rule, severity, kind = 'axe-violation') => ({ kind, rule, criteria: [], severity, selector: `td.${rule}`, reason: rule });
  const findings = [
    ...Array.from({ length: 70 }, (_, index) => ({ ...record('aria-required-children', 'critical'), selector: `td.n${index}` })),
    ...Array.from({ length: 5 }, (_, index) => ({ ...record('color-contrast', 'advisory', 'axe-needs-review'), selector: `th.n${index}` })),
    record('color-contrast', 'serious'),
  ];
  const doc = mergeEvidence({ check: 'demo-triage', checks: CHECKS, parts: [part({ findings })] });
  const summary = renderEvidenceSummary(doc);

  assert.deepEqual(doc.problems, [], 'every record names its own element, so no two share an id');
  assert.match(summary, /\| Rule \| Kind \| Records \| Worst \|/);
  assert.match(summary, /\| aria-required-children \| axe-violation \| 70 \| critical \|\n\| color-contrast \| axe-needs-review \| 5 \| advisory \|\n/);
  assert.match(summary, /\| color-contrast \| axe-needs-review \| 5 \| advisory \|\n\| color-contrast \| axe-violation \| 1 \| serious \|/,
    'what axe decided is counted apart from what it could not decide');
  assert.doesNotMatch(renderEvidenceSummary(mergeEvidence({ check: 'demo-check', checks: CHECKS, parts: [part({ findings: [TRAP] })] })), /\| Rule \|/,
    'a check whose findings name no rule has no rule table');
});

test('measured values read as key=value pairs, numbers to two decimals', () => {
  assert.equal(measuredText({ ratio: 2.4567, presses: 3, color: 'rgb(0, 0, 0)', box: { x: 1 } }), 'ratio=2.46, presses=3, color=rgb(0, 0, 0), box={"x":1}');
});
