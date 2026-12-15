import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compareViolations } from '../a11y-baseline.mjs';
import {
  CHECK_RUN_NAME,
  DOCS_SCAN,
  PRODUCT_SCAN,
  annotationBatches,
  baselineLines,
  buildCheckRun,
  WEBSITE_SCAN,
  docsPageLines,
  websitePageLines,
  pageLines,
  pageLinesOf,
} from '../a11y-check-run.mjs';
import { AXE_SCAN_CHECK, DOCS_SCAN_CHECK, ISSUES_FILE, compileIssuesCatalog, trackedBy } from '../a11y-issues.mjs';
import { auditLedgerOf, ledgerIndex, ledgerKey } from '../a11y-pr-ledger.mjs';
import { renderComment } from '../a11y-pr-comment.mjs';
import { DOCS_BASELINE_FILE, suiteFor } from '../a11y-suites.mjs';
import { A11Y_PAGES } from '../../a11y/pages.mjs';
import { DOCS_PAGES, EXTRA_PAGES } from '../../a11y/docs/pages.mjs';

const TESTS_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ISSUES = [{ id: 'grid-roles', title: 'The grid root holds children its role does not allow' }, { id: 'menu-roles', title: 'Menu items' }];
const ENTRIES = [
  { page: 'grid', theme: 'main', rule: 'aria-required-children', target: 'div.ht-wrapper[role="treegrid"]', impact: 'critical', nodes: 1, issue: 'grid-roles' },
  { page: 'context-menu', theme: 'main', rule: 'aria-required-parent', target: 'td[role="menuitem"]', impact: 'critical', nodes: 3, issue: 'menu-roles' },
];
const BASELINE_SOURCE = `{\n  "axeCoreVersion": "4.14.0",\n  "issues": [],\n  "entries": [\n${ENTRIES.map(item => `    ${JSON.stringify(item)}`).join(',\n')}\n  ]\n}\n`;
const PAGES_SOURCE = "export const A11Y_PAGES = [\n  // comment\n  { id: 'grid', fixture: 'grid.html' },\n  { id: 'context-menu', fixture: 'grid.html',\n    state: 'context-menu' },\n];\n";

/**
 * A comparison as the reporter writes it.
 *
 * @param {object[]} violations The findings.
 * @param {object} [extra] Mode, problems, notes.
 * @returns {object} The comparison.
 */
function comparison(violations, { mode = 'warn', problems = [], notes = [] } = {}) {
  const scanned = [{ page: 'grid', theme: 'main' }, { page: 'context-menu', theme: 'main' }];

  return { ...compareViolations({ baseline: ENTRIES, issues: ISSUES, violations, scanned, mode }), problems, notes };
}

const finding = overrides => ({ page: 'grid', theme: 'main', rule: 'aria-required-children', target: 'div.ht-wrapper[role="treegrid"]',
  impact: 'critical', help: 'h', helpUrl: 'https://dequeuniversity.com/x', nodes: 1, ...overrides });
const matchedAll = [finding(), ...Array.from({ length: 3 }, () => finding({ page: 'context-menu', rule: 'aria-required-parent', target: 'td[role="menuitem"]' }))];
const build = (value, extra = {}) => buildCheckRun({ comparison: value, pages: pageLines(PAGES_SOURCE), baseline: baselineLines(BASELINE_SOURCE),
  reportUrl: 'https://github.com/o/r/actions/runs/1/artifacts/2', runUrl: 'https://github.com/o/r/actions/runs/1', ...extra });

test('pageLines and baselineLines find the line to annotate', () => {
  assert.deepEqual([...pageLines(PAGES_SOURCE)], [['grid', 3], ['context-menu', 4]]);
  assert.deepEqual([...baselineLines(BASELINE_SOURCE).values()], [5, 6]);
  assert.equal(baselineLines(BASELINE_SOURCE).get('context-menu|main|aria-required-parent|td[role="menuitem"]'), 6);
});

test('the line indexes read the committed files: every page and every baseline entry has a line', () => {
  const pages = pageLines(readFileSync(path.join(TESTS_ROOT, 'a11y/pages.mjs'), 'utf8'));
  const baseline = JSON.parse(readFileSync(path.join(TESTS_ROOT, 'a11y/axe-baseline.json'), 'utf8'));
  const lines = baselineLines(readFileSync(path.join(TESTS_ROOT, 'a11y/axe-baseline.json'), 'utf8'));
  assert.deepEqual(A11Y_PAGES.filter(page => !pages.has(page.id)).map(page => page.id), [],
    'every page entry opens with `{ id: \'…\'` on its own line, which is where a new finding is annotated');
  assert.equal(lines.size, baseline.entries.length, 'one entry per line, every one found');
});

const RULE = '(critical/serious = red, moderate/minor = warning)';

test('a change run with nothing new is a success, titled with the known count: the baseline is known debt', () => {
  const payload = build(comparison(matchedAll));

  assert.equal(payload.name, CHECK_RUN_NAME);
  assert.equal(payload.conclusion, 'success');
  assert.equal(payload.title, `✔ Green: 0 critical, 0 serious, 0 moderate, 0 minor ${RULE} · No new accessibility findings: 2 known, in 2 known issues`);
  assert.deepEqual(payload.annotations, []);
  assert.match(payload.summary, /^\*\*Verdict: green\.\*\*/);
  assert.match(payload.summary, /\*\*Change run\*\* \(a pull request or a push\): only a finding that is new or grown against the baseline counts;/);
  assert.match(payload.summary, /\*\*Warn mode:\*\* the job never fails on a finding; this check run's verdict says what the scan found, and it never blocks a merge\./);
  assert.match(payload.summary, /📊 \[Open the HTML report\]\(https:\/\/github\.com\/o\/r\/actions\/runs\/1\/artifacts\/2\)/);
  assert.match(payload.summary, /\[The workflow run\]\(https:\/\/github\.com\/o\/r\/actions\/runs\/1\)/);
});

test('a new critical finding on a change run is red, annotated on the line to change; an improved count is advisory', () => {
  const payload = build(comparison([finding(), finding({ rule: 'label', target: 'textarea' }), finding({ page: 'context-menu', rule: 'aria-required-parent', target: 'td[role="menuitem"]' })]));

  assert.equal(payload.conclusion, 'failure');
  assert.equal(payload.title, `✖ Red: 1 critical, 0 serious, 0 moderate, 0 minor ${RULE} · 1 advisory · 1 new, 1 improved (warn mode)`);
  assert.deepEqual(payload.annotations.map(item => [item.path, item.start_line, item.annotation_level, item.title]), [
    ['tests/a11y/pages.mjs', 3, 'failure', 'New accessibility finding (critical): label'],
    ['tests/a11y/axe-baseline.json', 6, 'notice', 'Improved: lower the recorded node count'],
  ]);
  assert.match(payload.annotations[0].message, /^grid on main: label on textarea\. fix it, or add it to/);
});

test('a new minor or moderate finding on a change run is neutral, with a warning annotation', () => {
  const minor = build(comparison([...matchedAll, finding({ rule: 'label', target: 'textarea', impact: 'minor' })]));

  assert.equal(minor.conclusion, 'neutral');
  assert.equal(minor.title, `⚠ Warning: 0 critical, 0 serious, 0 moderate, 1 minor ${RULE} · 1 new (warn mode)`);
  assert.deepEqual(minor.annotations.map(item => [item.annotation_level, item.title]), [['warning', 'New accessibility finding (minor): label']]);

  // axe gives one impact per rule, so every node of a grown key carries the same one.
  const grown = build(comparison([finding({ impact: 'moderate' }), finding({ impact: 'moderate' }), ...matchedAll.slice(1)]));

  assert.equal(grown.conclusion, 'neutral', 'a grown finding counts at its impact too');
  assert.deepEqual(grown.annotations.map(item => [item.annotation_level, item.title]), [['warning', 'Grown accessibility finding (moderate): aria-required-children']]);
});

test('a new finding on the classic theme, a legacy theme, is a warning at most on a change run and on an audit', () => {
  const classic = finding({ theme: 'classic', rule: 'color-contrast', target: 'a.ht-link', impact: 'serious' });
  const change = build(comparison([...matchedAll, classic]));
  const audit = build(comparison([classic]), { scope: 'audit' });

  assert.equal(change.conclusion, 'neutral', 'a change run');
  assert.deepEqual(change.annotations.map(item => item.annotation_level), ['warning']);
  assert.equal(audit.conclusion, 'neutral', 'an audit');
  assert.match(change.summary, /the classic theme is accepted as legacy/);

  const onMain = { ...classic, theme: 'main' };

  assert.equal(build(comparison([...matchedAll, onMain])).conclusion, 'failure', 'the positive control: the same finding on main is red on a change run');
  assert.equal(build(comparison([onMain]), { scope: 'audit' }).conclusion, 'failure', 'and on an audit');
});

test('on a change run a new finding whose cluster has a tracker is a warning, never red', () => {
  const seen = [];
  const tracked = (source, check, item) => {
    seen.push([source, check, item.rule]);

    return item.rule === 'label';
  };
  const payload = build(comparison([...matchedAll, finding({ rule: 'label', target: 'textarea' })]), { tracked });

  assert.deepEqual(seen, [['axe', 'axe', 'label']], 'only what counts is looked up, as the ledger reads the scan: source axe, check axe');
  assert.equal(payload.conclusion, 'neutral');
  assert.equal(payload.annotations[0].annotation_level, 'warning');
  assert.match(payload.title, /· 1 warning only ·/);
  assert.doesNotMatch(payload.summary, /accepted theme|accepted as legacy/, 'a warning for another reason names no accepted theme');
});

test('an audit run counts every open finding: the known ones too, annotated on their baseline entry', () => {
  const tracked = () => true;
  const payload = build(comparison(matchedAll), { scope: 'audit', tracked });

  assert.equal(payload.conclusion, 'failure', 'an audit says the truth: known debt, tracked or not, is red when it is critical or serious');
  assert.equal(payload.title, `✖ Red: 2 critical, 0 serious, 0 moderate, 0 minor ${RULE} · No new accessibility findings: 2 known, in 2 known issues`);
  assert.deepEqual(payload.annotations.map(item => [item.path, item.start_line, item.annotation_level, item.title]), [
    ['tests/a11y/axe-baseline.json', 5, 'failure', 'Known accessibility finding (critical): aria-required-children'],
    ['tests/a11y/axe-baseline.json', 6, 'failure', 'Known accessibility finding (critical): aria-required-parent'],
  ]);
  assert.match(payload.summary, /\*\*Audit run\*\* \(a schedule or a dispatch\): every open finding counts, tracked or not\./);
});

// tests/AGENTS.md, "A11y: the verdict of a check run": on an audit the scan reads the findings ledger as the audit before
// left it. Every open finding stays listed; known debt is a warning at most, and a new finding or a regression counts.
const AXE_LEDGER = {
  latest: { a11y: { runId: '100', seenAt: '2026-11-17T12:09:26Z' } },
  nights: [{ source: 'a11y', runId: '100', coverage: { checks: {}, axe: true, reader: [], golden: [] } }],
  rows: [
    { source: 'axe', key: ledgerKey('axe', 'axe', finding()), status: 'persisting', firstRun: '90', lastRun: '100', gaps: 0, seenSinceGap: 2 },
    { source: 'axe', key: ledgerKey('axe', 'axe', finding({ page: 'context-menu', rule: 'aria-required-parent', target: 'td[role="menuitem"]' })),
      status: 'resolved', firstRun: '90', lastRun: '90', gaps: 1, seenSinceGap: 0 },
  ],
};
const axeAudit = (ledger = AXE_LEDGER) => auditLedgerOf({ index: ledgerIndex(ledger, 'axe'), source: 'axe', runId: '200' });

test('on an audit known debt is a warning at most, and a regression or a new finding of the scan counts, every one listed with its class', () => {
  const known = build(comparison([finding()]), { scope: 'audit', auditLedger: axeAudit() });

  assert.equal(known.conclusion, 'neutral', 'reading 1: a known critical finding never turns the audit red');
  assert.match(known.title, /^⚠ Warning: 0 critical, 0 serious, 0 moderate, 0 minor .* · 1 warning only, 1 advisory · ledger: 0 new, 0 regressions, 1 known · /,
    'the context menu\'s baseline entry is stale here: advisory, never classified');
  assert.equal(known.annotations[0].title, 'Known accessibility finding (critical): aria-required-children · ledger: known');
  assert.match(known.summary, /#### New and known, by the findings ledger/);

  const regressed = build(comparison(matchedAll), { scope: 'audit', auditLedger: axeAudit() });

  assert.equal(regressed.conclusion, 'failure', 'reading 3: a resolved row that came back counts');
  assert.match(regressed.title, /^✖ Red: 1 critical, .* · 1 warning only · ledger: 0 new, 1 regression, 1 known · No new accessibility findings: 2 known/,
    'the context menu\'s three nodes are one baseline entry, one ledger row');
  assert.ok(regressed.summary.includes('| Regression | critical | context-menu | main | aria-required-parent | <code>td\\[role="menuitem"\\]</code> |'),
    'the regression is listed with its element, escaped for the table');

  const fresh = build(comparison([finding(), finding({ rule: 'label', target: 'textarea', impact: 'serious' })]), { scope: 'audit', auditLedger: axeAudit() });

  assert.equal(fresh.conclusion, 'failure', 'reading 2: a finding with no row counts');
  assert.match(fresh.title, /ledger: 1 new, 0 regressions, 1 known · /);

  const unmeasured = build(comparison([finding({ rule: 'label', target: 'textarea', impact: 'serious' })]), { scope: 'audit',
    auditLedger: axeAudit({ ...AXE_LEDGER, nights: [{ source: 'a11y', runId: '100', coverage: { checks: {}, axe: false, reader: [], golden: [] } }] }) });

  assert.equal(unmeasured.conclusion, 'neutral', 'reading 6: the audit before did not complete its scan, so a finding with no row is a warning');
  assert.match(unmeasured.title, /ledger: 0 new, 0 regressions, 1 not measured before, 0 known · /);
});

test('on an audit a finding of the scan whose row was resolved while it was flapping is a warning at most, and says so', () => {
  const seenAt = AXE_LEDGER.latest.a11y.seenAt;
  const ledger = {
    ...AXE_LEDGER,
    flapNights: 5,
    nights: [{ ...AXE_LEDGER.nights[0], seenAt }],
    rows: [AXE_LEDGER.rows[0], { ...AXE_LEDGER.rows[1], gaps: 2, resolvedAt: seenAt, resolvedWhileFlapping: true }],
  };
  const flapping = build(comparison(matchedAll), { scope: 'audit', auditLedger: axeAudit(ledger) });

  assert.equal(flapping.conclusion, 'neutral', 'the critical finding that came back is a warning: its reading varies between runs');
  assert.match(flapping.title, /^⚠ Warning: 0 critical, .* · 2 warning only · ledger: 0 new, 0 regressions, 1 flapping, 1 known · /);
  assert.ok(flapping.annotations.some(item => item.annotation_level === 'warning'
    && item.title === 'Known accessibility finding (critical): aria-required-parent · ledger: flapping'));
  assert.match(flapping.summary, /\| New \| Regressions \| Flapping \| Not measured before \| Known \|\n\| --: \| --: \| --: \| --: \| --: \|\n\| 0 \| 0 \| 1 \| 0 \| 1 \|/);
  assert.ok(flapping.summary.includes('| Flapping | critical | context-menu | main | aria-required-parent |'));
});

test('on an audit a scan that could not measure stays red, and a ledger that did not load counts every open finding', () => {
  const broken = build(comparison([finding()], { problems: ['grid on main: the scan did not run'] }), { scope: 'audit', auditLedger: axeAudit() });

  assert.equal(broken.conclusion, 'failure', 'reading 4: a tooling failure is red whatever the ledger says');
  assert.equal(broken.title, '✖ Tooling failure: grid on main: the scan did not run');

  const unread = build(comparison([finding()]), { scope: 'audit', auditLedger: { problem: 'the findings ledger did not load from x (HTTP 503)' } });

  assert.equal(unread.conclusion, 'failure');
  assert.match(unread.summary, /> Known and new findings were not told apart, so every open finding counts: the findings ledger did not load/);
  assert.equal(build(comparison([finding()]), { scope: 'change', auditLedger: axeAudit() }).conclusion, 'success',
    'a change run never reads the audit\'s ledger: a known baseline entry is not counted there');
});

test('a violation axe gave no impact counts as serious', () => {
  const payload = build(comparison([...matchedAll, finding({ rule: 'label', target: 'textarea', impact: null })]));

  assert.equal(payload.conclusion, 'failure');
  assert.match(payload.title, /^✖ Red: 0 critical, 1 serious,/);
});

test('block mode fails the check when a finding needs action', () => {
  const payload = build(comparison([], { mode: 'block' }));

  assert.equal(payload.conclusion, 'failure');
  assert.match(payload.title, /^✖ 2 stale \(block mode\)$/);
  assert.ok(payload.annotations.every(item => item.annotation_level === 'failure'));
  assert.match(payload.summary, /\*\*Block mode:\*\*/);
});

test('in block mode a new or grown classic finding fails nothing, while one on main and a stale classic entry still fail', () => {
  const classic = finding({ theme: 'classic', rule: 'color-contrast', target: 'a.ht-link', impact: 'serious' });
  const accepted = build(comparison([...matchedAll, classic], { mode: 'block' }));

  assert.equal(accepted.conclusion, 'neutral', 'a classic finding is a warning at most in block mode too');
  assert.deepEqual(accepted.annotations.map(item => item.annotation_level), ['warning']);
  assert.doesNotMatch(accepted.summary, /Verdict: red, block mode/);
  assert.match(accepted.summary, /\*\*Block mode:\*\* these findings fail nothing, because each is on an accepted theme/);
  assert.doesNotMatch(accepted.summary, /fails this check and the job/);
  assert.match(accepted.title, /1 new \(block mode, none blocks: accepted theme\)/);

  const onMain = build(comparison([...matchedAll, { ...classic, theme: 'main' }], { mode: 'block' }));

  assert.equal(onMain.conclusion, 'failure', 'the positive control: the same finding on main fails block mode');
  assert.match(onMain.summary, /\*\*Block mode:\*\* a finding that needs action fails this check and the job\./);
  assert.match(onMain.title, /1 new \(block mode\)$/);

  // A clean block run fails nothing too, but not because of a theme: it names none.
  const clean = build(comparison(matchedAll, { mode: 'block' }));

  assert.match(clean.summary, /\*\*Block mode:\*\* a finding that needs action fails this check and the job\./);
  assert.doesNotMatch(clean.summary, /accepted theme/);

  const classicEntry = { page: 'grid', theme: 'classic', rule: 'color-contrast', target: 'a.ht-link', impact: 'serious', nodes: 1, issue: 'grid-roles' };
  const stale = buildCheckRun({
    comparison: { ...compareViolations({ baseline: [...ENTRIES, classicEntry], issues: ISSUES, violations: matchedAll,
      scanned: [{ page: 'grid', theme: 'main' }, { page: 'context-menu', theme: 'main' }, { page: 'grid', theme: 'classic' }], mode: 'block' }), problems: [], notes: [] },
    pages: pageLines(PAGES_SOURCE), baseline: baselineLines(BASELINE_SOURCE),
  });

  assert.equal(stale.conclusion, 'failure', 'a stale classic entry still fails: the baseline stays true');

  const comment = renderComment(comparison([...matchedAll, classic], { mode: 'block' }));

  assert.match(comment, /Block mode: these findings fail nothing, because each is on an accepted theme \(the classic theme is accepted as legacy/);
  assert.doesNotMatch(comment.split('\n')[1], /❌/);
  assert.match(renderComment(comparison([...matchedAll, { ...classic, theme: 'main' }], { mode: 'block' })),
    /Block mode: these findings fail the job until the code or the baseline changes\./, 'the positive control on main');
});

test('on an audit with the findings ledger a classic finding the ledger does not hold as open is a warning at most', () => {
  const classic = finding({ theme: 'classic', rule: 'color-contrast', target: 'a.ht-link', impact: 'serious' });
  const auditLedger = { classify: () => ({ ledger: 'new' }) };

  assert.equal(build(comparison([classic]), { scope: 'audit', auditLedger }).conclusion, 'neutral');
  assert.equal(build(comparison([{ ...classic, theme: 'main' }]), { scope: 'audit', auditLedger }).conclusion, 'failure',
    'the positive control: a new finding on main is red on an audit');
});

test('a tooling problem fails the check whatever the mode, and a missing comparison does too', () => {
  const broken = build(comparison(matchedAll, { problems: ['tests/a11y/axe-baseline.json: entry 3 is not an object'] }));

  assert.equal(broken.conclusion, 'failure');
  assert.equal(broken.title, '✖ Tooling failure: tests/a11y/axe-baseline.json: entry 3 is not an object');
  assert.match(broken.summary, /> Tooling problem: tests\/a11y\/axe-baseline\.json: entry 3 is not an object/);

  const missing = build(null);

  assert.equal(missing.conclusion, 'failure');
  assert.match(missing.title, /wrote no comparison/);
});

test('an unsafe run or report URL is never linked', () => {
  const payload = build(comparison(matchedAll), { reportUrl: 'javascript:alert(1)', runUrl: 'javascript:alert(2)' });

  assert.doesNotMatch(payload.summary, /javascript:/);
});

test('annotationBatches splits by the Checks API limit and always yields one batch', () => {
  assert.deepEqual(annotationBatches([]), [[]]);
  assert.deepEqual(annotationBatches([1, 2, 3], 2), [[1, 2], [3]]);
  assert.equal(annotationBatches(Array.from({ length: 120 }, (_, index) => index)).map(batch => batch.length).join(','), '50,50,20');
});

// The docs site scan's check run, `A11y / docs-axe report`: the same builder over the docs comparison, with its own
// name, files and catalog source (tests/AGENTS.md, "A11y: the docs site scan").
const DOCS = DOCS_SCAN;
const DOCS_ISSUES = [{ id: 'framework-tab-name', title: 'Framework tabs' }, { id: 'prose-link-color-only', title: 'Prose links' }];
const DOCS_ENTRIES = [
  { page: 'js-introduction', theme: 'dark', rule: 'link-in-text-block', target: 'a', impact: 'serious', nodes: 2, issue: 'prose-link-color-only' },
  { page: 'js-introduction', theme: 'light', rule: 'label-content-name-mismatch', target: 'button[role="tab"]', impact: 'serious', nodes: 1,
    issue: 'framework-tab-name' },
];
const DOCS_BASELINE_SOURCE = `{\n  "axeCoreVersion": "4.14.0",\n  "issues": [],\n  "entries": [\n${DOCS_ENTRIES.map(item => `    ${JSON.stringify(item)}`).join(',\n')}\n  ]\n}\n`;
const DOCS_PAGES_SOURCE = [
  "import { DOCS_THEMES } from './constants.mjs';",
  '',
  'export function guidePages(frameworks = DOCS_FRAMEWORKS) {',
  '  return [];',
  '}',
  '',
  'export const EXTRA_PAGES = [',
  "  { id: 'chrome-versions-menu', path: '/javascript-data-grid/', state: 'versions-menu',",
  "    surface: 'the version menu' },",
  '];',
].join('\n');
import { WEBSITE_PAGES } from '../../a11y/website/pages.mjs';

/**
 * A docs comparison as the reporter writes it with `suite: 'docs'`.
 *
 * @param {object[]} violations The findings.
 * @returns {object} The comparison.
 */
function docsComparison(violations) {
  const scanned = [{ page: 'js-introduction', theme: 'dark' }, { page: 'js-introduction', theme: 'light' }, { page: 'chrome-versions-menu', theme: 'dark' }];

  return { ...compareViolations({ baseline: DOCS_ENTRIES, issues: DOCS_ISSUES, violations, scanned, mode: 'warn', baselineFile: DOCS_BASELINE_FILE }),
    problems: [], notes: [] };
}

const docsFinding = overrides => ({ page: 'js-introduction', theme: 'dark', rule: 'link-in-text-block', target: 'a', impact: 'serious',
  help: 'h', helpUrl: 'https://dequeuniversity.com/x', wcag: ['1.4.1'], nodes: 1, ...overrides });
const docsKnown = [docsFinding(), docsFinding(),
  docsFinding({ theme: 'light', rule: 'label-content-name-mismatch', target: 'button[role="tab"]', wcag: ['2.5.3'] })];
const buildDocs = (value, extra = {}) => buildCheckRun({ comparison: value, pages: docsPageLines(DOCS_PAGES_SOURCE, ['js-introduction', 'chrome-versions-menu']),
  baseline: baselineLines(DOCS_BASELINE_SOURCE), runUrl: 'https://github.com/o/r/actions/runs/1', scan: DOCS, ...extra });

test('each scan names the files lib/a11y-suites.mjs gives it, and reads its findings under the ledger\'s source', () => {
  for (const [id, scan] of [['product', PRODUCT_SCAN], ['docs', DOCS_SCAN]]) {
    const suite = suiteFor(id);

    assert.equal(scan.title, suite.title, `${id}: the summary's heading is the job summary's`);
    assert.equal(scan.pagesFile, suite.pagesFile, `${id}: a new finding is annotated on the scan's page list`);
    assert.equal(scan.baselineFile, `tests/${suite.baselineFile}`, `${id}: a known finding is annotated on the scan's baseline`);
    assert.equal(scan.comparison, `${suite.outputDir}/comparison.json`, `${id}: the poster reads what the reporter wrote`);
  }
  assert.deepEqual([PRODUCT_SCAN.name, PRODUCT_SCAN.source, PRODUCT_SCAN.check], [CHECK_RUN_NAME, 'axe', AXE_SCAN_CHECK]);
  assert.deepEqual([DOCS.name, DOCS.source, DOCS.check], ['A11y / docs-axe report', 'docs', DOCS_SCAN_CHECK],
    'a docs finding is read the way the ledger reads it (source docs, check docs-axe), never as the product scan\'s');
});

test('websitePageLines finds every website page on its page() call, by the id it names or its route gives', () => {
  const source = readFileSync(path.join(TESTS_ROOT, 'a11y/website/pages.mjs'), 'utf8');
  const lines = websitePageLines(source);
  const text = source.split('\n');

  assert.deepEqual(WEBSITE_PAGES.filter(page => !lines.has(page.id)).map(page => page.id), [], 'every website page has a line to annotate');
  for (const page of WEBSITE_PAGES) {
    assert.ok(text[lines.get(page.id) - 1].includes(`page('${page.route}'`), `${page.id}: annotated on its own entry`);
  }
  assert.equal(WEBSITE_SCAN.name, 'A11y / website-axe report');
  assert.equal(WEBSITE_SCAN.source, 'website');
  // Every report reads a list's lines through pageLinesOf(): the product's `id:` lines would find 21 of the 53
  // website ids and put the rest on line 1.
  assert.deepEqual(pageLinesOf('website', source), lines);
  assert.ok(WEBSITE_PAGES.filter(page => !pageLines(source).has(page.id)).length > 0, 'most website ids have no `id:` line');
  assert.deepEqual(pageLinesOf('product', PAGES_SOURCE), pageLines(PAGES_SOURCE));
  assert.deepEqual(pageLinesOf('docs', DOCS_PAGES_SOURCE, ['js-introduction']), docsPageLines(DOCS_PAGES_SOURCE, ['js-introduction']));
});

test('docsPageLines finds every docs page: an extra page on its entry, a guide page on the function that builds it', () => {
  const lines = docsPageLines(DOCS_PAGES_SOURCE, ['js-introduction', 'chrome-versions-menu']);

  assert.deepEqual([...lines].sort(), [['chrome-versions-menu', 8], ['js-introduction', 3]]);

  const source = readFileSync(path.join(TESTS_ROOT, 'a11y/docs/pages.mjs'), 'utf8');
  const committed = docsPageLines(source, DOCS_PAGES.map(page => page.id));
  const text = source.split('\n');
  const baseline = JSON.parse(readFileSync(path.join(TESTS_ROOT, DOCS_BASELINE_FILE), 'utf8'));

  assert.deepEqual(DOCS_PAGES.filter(page => !committed.has(page.id)).map(page => page.id), [], 'every docs page has a line to annotate');
  for (const page of EXTRA_PAGES) {
    assert.match(text[committed.get(page.id) - 1], new RegExp(`\\{ id: '${page.id}'`), `${page.id}: annotated on its own entry`);
  }
  for (const page of DOCS_PAGES.filter(entry => !EXTRA_PAGES.includes(entry))) {
    assert.match(text[committed.get(page.id) - 1], /^export function guidePages\(/, `${page.id}: a guide page is built by guidePages()`);
  }
  assert.equal(baselineLines(readFileSync(path.join(TESTS_ROOT, DOCS_BASELINE_FILE), 'utf8')).size, baseline.entries.length,
    'one docs baseline entry per line, every one found');
});

test('the docs check run on a change run counts only what is new or grown, annotated on the docs files', () => {
  const clean = buildDocs(docsComparison(docsKnown));

  assert.equal(clean.name, 'A11y / docs-axe report');
  assert.equal(clean.conclusion, 'success', 'the docs baseline is known debt on a pull request');
  assert.deepEqual(clean.annotations, []);
  assert.match(clean.summary, /^\*\*Verdict: green\.\*\*/);
  assert.match(clean.summary, /^## A11y \/ docs axe$/m, 'the summary is the docs scan\'s');

  const changed = buildDocs(docsComparison([...docsKnown, docsFinding(), docsFinding({ page: 'chrome-versions-menu', rule: 'aria-allowed-attr',
    target: 'button.version-select', impact: 'critical', wcag: ['4.1.2'] })]));

  assert.equal(changed.conclusion, 'failure');
  assert.equal(changed.title, `✖ Red: 1 critical, 1 serious, 0 moderate, 0 minor ${RULE} · 1 new, 1 grown (warn mode)`);
  assert.deepEqual(changed.annotations.map(item => [item.path, item.start_line, item.annotation_level, item.title]), [
    ['tests/a11y/docs/pages.mjs', 3, 'failure', 'Grown accessibility finding (serious): link-in-text-block'],
    ['tests/a11y/docs/pages.mjs', 8, 'failure', 'New accessibility finding (critical): aria-allowed-attr'],
  ]);
  assert.match(changed.annotations[1].message, /tests\/a11y\/docs\/docs-baseline\.json/, 'the remedy names the docs baseline');
});

test('a docs audit counts every open finding, annotated on its docs baseline entry', () => {
  const payload = buildDocs(docsComparison(docsKnown), { scope: 'audit', tracked: () => true });

  assert.equal(payload.conclusion, 'failure', 'a dispatch on develop says the truth about the docs site');
  assert.equal(payload.title, `✖ Red: 0 critical, 2 serious, 0 moderate, 0 minor ${RULE} · No new accessibility findings: 2 known, in 2 known issues`);
  assert.deepEqual(payload.annotations.map(item => [item.path, item.start_line, item.title]), [
    ['tests/a11y/docs/docs-baseline.json', 5, 'Known accessibility finding (serious): link-in-text-block'],
    ['tests/a11y/docs/docs-baseline.json', 6, 'Known accessibility finding (serious): label-content-name-mismatch'],
  ]);
  assert.match(payload.summary, /\*\*Audit run\*\* \(a schedule or a dispatch\): every open finding counts, tracked or not\./);
});

test('a docs finding is tracked through the docs source, never through a product cluster', () => {
  const seen = [];
  const recorded = buildDocs(docsComparison([...docsKnown, docsFinding({ rule: 'color-contrast', target: 'code' })]), {
    tracked: (source, check, item) => {
      seen.push([source, check, item.rule]);

      return false;
    },
  });

  assert.deepEqual(seen, [['docs', DOCS_SCAN_CHECK, 'color-contrast']]);
  assert.equal(recorded.conclusion, 'failure');

  // A product cluster with a tracker for the same rule: read as the product scan's, the docs finding would
  // borrow it and turn a warning. Through the docs source it meets the docs cluster, which has none.
  const catalog = compileIssuesCatalog({
    schema: 1,
    triageLimit: 0,
    clusters: [
      { id: 'product-contrast', title: 'Product contrast', tracker: 'TASK-1', match: [{ source: 'axe', rules: ['color-contrast'] }] },
      { id: 'docs-contrast', title: 'Docs contrast', match: [{ source: 'docs', rules: ['color-contrast'] }] },
      { id: 'docs-tabs', title: 'Docs tabs', tracker: 'TASK-2', match: [{ source: 'docs', axeIssues: ['framework-tab-name'] }] },
    ],
  });
  const contrast = buildDocs(docsComparison([...docsKnown, docsFinding({ rule: 'color-contrast', target: 'code' })]), { tracked: trackedBy(catalog) });

  assert.equal(contrast.conclusion, 'failure', 'the docs cluster has no tracker, so the serious finding stays red');
  assert.equal(contrast.annotations[0].annotation_level, 'failure');

  const tabs = buildDocs(docsComparison([...docsKnown, docsFinding({ page: 'chrome-versions-menu', theme: 'light', rule: 'label-content-name-mismatch',
    target: 'button[role="tab"]', wcag: ['2.5.3'] })]), { tracked: trackedBy(catalog) });

  assert.equal(tabs.conclusion, 'neutral', 'a new location of a tracked docs issue is a warning on a change run');
  assert.match(tabs.title, /· 1 warning only ·/);
});

test('the committed catalog reads a docs finding through its docs rules', () => {
  const catalog = compileIssuesCatalog(JSON.parse(readFileSync(path.join(TESTS_ROOT, ISSUES_FILE), 'utf8')));
  const tracked = trackedBy(catalog);
  const grid = { page: 'js-introduction', theme: 'light', rule: 'aria-required-children', target: 'div.ht-wrapper[role="treegrid"]',
    wcag: ['1.3.1'], issue: 'example-grid-roles' };

  assert.equal(tracked(DOCS.source, DOCS.check, grid), true, 'the example grids\' roles are the product\'s tracked grid-roles cluster, through its docs rule');
  assert.equal(tracked(DOCS.source, DOCS.check, { ...grid, issue: 'prose-link-color-only', rule: 'link-in-text-block', target: 'a' }), true,
    'a docs cluster with a tracker (its debt task) is a warning at most on a change run');
  assert.equal(tracked(DOCS.source, DOCS.check, { ...grid, issue: 'issue-the-catalog-lacks', rule: 'a-rule-no-cluster-reads', target: 'a' }), false,
    'a docs finding no cluster reads is in needs-triage and counts at its severity');
});

test('a docs run that wrote no comparison is a red tooling failure that names the docs file', () => {
  const payload = buildDocs(null);

  assert.equal(payload.name, DOCS.name);
  assert.equal(payload.conclusion, 'failure');
  assert.match(payload.summary, /The docs axe job ended without `tests\/test-results\/a11y-docs\/comparison\.json`/);
});
