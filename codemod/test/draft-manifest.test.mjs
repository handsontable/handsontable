import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { main, renderList } from '../src/cli.mjs';
import { UsageError } from '../src/errors.mjs';
import { RULE_KINDS, buildPlan, loadManifest, loadManifests } from '../src/manifest.mjs';
import { modeOf } from '../src/lib/safety.mjs';
import { resolvePlan } from '../src/runner.mjs';
import {
  STEP_PREFIX, anchorListOf, changesOf, checkAnchors, missingAnchors, uncoveredChanges,
} from './helpers/guide-anchors.mjs';
import { listFixtures, parseReport, readOptional } from './helpers/fixtures.mjs';
import { guidePath } from './helpers/guide-source.mjs';

const GUIDE = '## 1. Keep this\n\n## Rename me later\n';

/**
 * Write one version directory with a manifest into a temporary versions directory.
 *
 * @param {string} root Versions directory.
 * @param {string} version Version directory name.
 * @param {object} manifest Fields that replace the defaults of a valid manifest.
 * @returns {Promise<string>} The version directory.
 */
async function writeVersion(root, version, manifest) {
  const dir = join(root, version);

  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'manifest.json'), JSON.stringify({
    version,
    from: String(Number(version.split('.')[0]) - 1),
    status: 'released',
    guide: { url: 'https://example.com/guide', source: 'docs/guide.md' },
    rules: [],
    ...manifest,
  }));

  return dir;
}

/**
 * Run a callback with a fresh temporary directory.
 *
 * @param {(root: string) => Promise<void>} callback Test body.
 * @returns {Promise<void>}
 */
async function withTempDir(callback) {
  const root = await mkdtemp(join(tmpdir(), 'codemod-draft-'));

  try {
    await callback(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

/**
 * Run the CLI in process and capture its output.
 *
 * @param {string[]} argv Arguments.
 * @param {string} [cwd] Working directory. A run reads every file in it, so a run gets a directory of its own.
 * @returns {Promise<{code: number, out: string, err: string}>} Exit code and captured streams.
 */
async function cli(argv, cwd = tmpdir()) {
  let out = '';
  let err = '';
  const code = await main(argv, { cwd,
    stdout: (text) => {
      out += text;
    },
    stderr: (text) => {
      err += text;
    } });

  return { code, out, err };
}

describe('a draft manifest', () => {
  const rule = { id: '19.0.0/a', kind: 'optionRemove', name: 'a', safe: true };

  it('stays out of a default run and of the default --to, and runs with includeDraft', async() => {
    await withTempDir(async(root) => {
      await writeVersion(root, '18.1.0', { from: '18.0', rules: [{ ...rule, id: '18.1.0/a' }] });
      await writeVersion(root, '19.0.0', { from: '18.1', status: 'draft', rules: [rule] });

      const normal = await resolvePlan({ cwd: root, from: '18.0', versionsDir: root });
      const upTo = await resolvePlan({ cwd: root, from: '18.0', to: '19.0', versionsDir: root });
      const drafts = await resolvePlan({ cwd: root, from: '18.0', includeDraft: true, versionsDir: root });

      assert.deepEqual(normal.selected.map(manifest => manifest.version), ['18.1.0']);
      assert.equal(normal.toText, '18.1.0');
      assert.deepEqual(upTo.selected.map(manifest => manifest.version), ['18.1.0']);
      assert.ok(upTo.notes.some(note => /Skipped draft migrations: 19\.0\.0/.test(note)));
      assert.deepEqual(drafts.selected.map(manifest => manifest.version), ['18.1.0', '19.0.0']);
      await assert.rejects(resolvePlan({ cwd: root, from: '18.1', to: '19.0', versionsDir: root }),
        error => error instanceof UsageError && /Only draft migrations are in range, add --include-draft/
          .test(error.message));
    });
  });

  it('targets the newest draft that has rules with includeDraft and no --to, and the help and the README say so', async() => {
    await withTempDir(async(root) => {
      await writeVersion(root, '18.1.0', { from: '18.0', rules: [{ ...rule, id: '18.1.0/a' }] });
      await writeVersion(root, '19.0.0', { from: '18.1', status: 'draft', rules: [rule] });

      const plan = await resolvePlan({ cwd: root, from: '18.0', includeDraft: true, versionsDir: root });

      assert.equal(plan.toText, '19.0.0');
    });

    const help = (await cli(['--help'])).out.replace(/\s+/g, ' ');
    const readme = (await readFile(new URL('../README.md', import.meta.url), 'utf8')).replace(/\s+/g, ' ');

    assert.match(help, /--to <version> .*or to the latest draft that has rules with --include-draft/);
    assert.match(help, new RegExp('--include-draft Run migrations that are still drafts\\. Without --to, the run goes '
      + 'up to the newest draft that has rules'));
    assert.match(readme,
      /`--to` defaults to the newest released migration, or to the newest draft that has rules with/);
  });

  it('says a --to on a draft line was skipped as a draft, not that no migration is known', async() => {
    await withTempDir(async(root) => {
      await writeVersion(root, '18.1.0', { from: '18.0', rules: [{ ...rule, id: '18.1.0/a' }] });
      await writeVersion(root, '19.0.0', { from: '18.1', status: 'draft', rules: [rule] });

      for (const to of ['19', '19.0', '19.0.0']) {
        const { notes, reportNotes } = await resolvePlan({ cwd: root, from: '18.0', to, versionsDir: root });

        assert.deepEqual(reportNotes, [`${to} is a draft migration${to === '19.0.0' ? '' : ' (19.0.0)'} and was `
          + 'skipped. The run stops at 18.1.0. Add --include-draft to run it.'], to);
        assert.ok(notes.some(note => /Skipped draft migrations: 19\.0\.0/.test(note)), to);
        assert.ok(!notes.some(note => /is known/.test(note)), to);
      }

      const beyond = await resolvePlan({ cwd: root, from: '18.0', to: '20', versionsDir: root });

      assert.deepEqual(beyond.reportNotes, ['No migration for 20 is known. Migrated up to 18.1.0.']);
    });
  });

  it('names the draft and --include-draft for a --only that selects a rule of a draft', async() => {
    await withTempDir(async(root) => {
      await writeVersion(root, '18.1.0', { from: '18.0', rules: [{ ...rule, id: '18.1.0/a' }] });
      await writeVersion(root, '19.0.0', { from: '18.1', status: 'draft', rules: [rule] });

      const only = ['19.0.0/*'];
      const error = await resolvePlan({ cwd: root, from: '18.0', only, versionsDir: root }).catch(failure => failure);

      assert.ok(error instanceof UsageError);
      assert.match(error.message, /^Unknown rule id: 19\.0\.0\/\*\. That rule belongs to the draft migration 19\.0\.0/);
      assert.match(error.message, /Add --include-draft to run it\./);

      // From 18.1 the range is empty, and the hint must still name the draft and the flag.
      for (const from of ['18.1', '18.1.0']) {
        const empty = await resolvePlan({ cwd: root, from, only, versionsDir: root }).catch(failure => failure);

        assert.ok(empty instanceof UsageError, from);
        assert.match(empty.message,
          /^Unknown rule id: 19\.0\.0\/\*\. That rule belongs to the draft migration 19\.0\.0/, from);
        assert.match(empty.message, /Add --include-draft to run it\./, from);
      }

      const exact = await resolvePlan({ cwd: root, from: '18.0', only: ['19.0.0/a'], versionsDir: root })
        .catch(failure => failure);

      assert.match(exact.message, /draft migration 19\.0\.0/);

      const typo = await resolvePlan({ cwd: root, from: '18.0', only: ['19.0.0/no-such-rule'], versionsDir: root })
        .catch(failure => failure);

      assert.match(typo.message, /^Unknown rule id: 19\.0\.0\/no-such-rule\. Run with --list/);
      assert.doesNotMatch(typo.message, /draft/);

      const stale = await resolvePlan({ cwd: root,
        from: '18.1',
        to: '19.0',
        includeDraft: true,
        only,
        versionsDir: root });

      assert.ok(stale.plan.versions.length === 1);
    });
  });

  it('keeps every shipped draft out of a default run, and selects it with includeDraft', async() => {
    const manifests = await loadManifests();
    const drafts = manifests.filter(manifest => manifest.status === 'draft');

    for (const draft of drafts) {
      // A default run with nothing released in range is a usage error, which also keeps the draft out.
      const normal = await resolvePlan({ cwd: tmpdir(), from: draft.from }).catch(error => error);
      const included = await resolvePlan({ cwd: tmpdir(), from: draft.from, to: draft.version, includeDraft: true });

      assert.ok(normal instanceof UsageError || !normal.selected.some(manifest => manifest.version === draft.version),
        draft.version);
      assert.ok(included.selected.some(manifest => manifest.version === draft.version), draft.version);
    }
  });
});

describe('a draft manifest with no guide yet', () => {
  const rule = { id: '20.0.0/a', kind: 'optionRemove', name: 'a', safe: true };
  const draft = { from: '19.0', status: 'draft', guide: undefined };

  it('loads as a draft with a null guide, no rules, and rules with no guide link', async() => {
    await withTempDir(async(root) => {
      const empty = await loadManifest(await writeVersion(root, '20.0.0', draft));
      const withRule = await loadManifest(await writeVersion(join(root, 'b'), '20.0.0', {
        ...draft,
        rules: [rule, { ...rule, id: '20.0.0/b', inGuide: false }],
        notAutomated: [{ title: 'A change the page will describe', kind: 'behavior', reason: 'No pattern shows it.' }],
      }));

      assert.equal(empty.guide, null);
      assert.equal(empty.status, 'draft');
      assert.deepEqual(empty.rules, []);
      assert.deepEqual(withRule.rules.map(item => item.guideUrl), [null, null]);
      assert.equal(withRule.notAutomated.length, 1);
    });
  });

  it('is rejected as released, whether the guide is missing or null', async() => {
    await withTempDir(async(root) => {
      const missing = await writeVersion(root, '20.0.0', { ...draft, status: 'released' });
      const none = await writeVersion(join(root, 'b'), '20.0.0', { ...draft, status: 'released', guide: null });

      for (const dir of [missing, none]) {
        await assert.rejects(loadManifest(dir),
          /"guide" must be an object with string fields "url" and "source" \(only a draft manifest may leave it out\)/);
      }
    });
  });

  it('is rejected when a draft names a guide that is not an object', async() => {
    await withTempDir(async(root) => {
      const dir = await writeVersion(root, '20.0.0', { ...draft, guide: 'docs/guide.md' });

      await assert.rejects(loadManifest(dir), /"guide" must be an object with string fields "url" and "source"$/m);
    });
  });

  it('is rejected when a rule or a notAutomated item names an anchor, with a message that says why', async() => {
    await withTempDir(async(root) => {
      const ruleDir = await writeVersion(root, '20.0.0', { ...draft, rules: [{ ...rule, guide: 'some-section' }] });
      const itemDir = await writeVersion(join(root, 'b'), '20.0.0', {
        ...draft,
        notAutomated: [{ guide: 'some-section', kind: 'behavior', reason: 'It is a behavior change.' }],
      });

      await assert.rejects(loadManifest(ruleDir),
        /20\.0\.0\/a\): names the guide anchor "some-section", but the manifest has no "guide"/);
      await assert.rejects(loadManifest(itemDir),
        /notAutomated\[0\]: names the guide anchor "some-section", but the manifest has no "guide"/);
    });
  });

  it('takes the anchor once the manifest names a guide', async() => {
    await withTempDir(async(root) => {
      const dir = await writeVersion(root, '20.0.0', {
        ...draft,
        guide: { url: 'https://example.com/guide', source: 'docs/guide.md' },
        rules: [{ ...rule, guide: 'some-section' }],
      });

      assert.equal((await loadManifest(dir)).rules[0].guideUrl, 'https://example.com/guide#some-section');
    });
  });

  it('accepts `published` on a draft only, and only as a boolean', async() => {
    await withTempDir(async(root) => {
      assert.equal((await loadManifest(await writeVersion(root, '20.0.0', { ...draft, published: true }))).published,
        true);
      assert.equal((await loadManifest(await writeVersion(join(root, 'b'), '20.0.0', draft))).published, false);
      await assert.rejects(loadManifest(await writeVersion(join(root, 'c'), '20.0.0', { ...draft, published: 'yes' })),
        /"published" must be a boolean and belongs to a draft manifest only/);
      await assert.rejects(loadManifest(await writeVersion(join(root, 'd'), '20.0.0', {
        ...draft,
        status: 'released',
        published: true,
        guide: { url: 'https://example.com/guide', source: 'docs/guide.md' },
      })), /"published" must be a boolean and belongs to a draft manifest only/);
    });
  });

  it('is what the shipped 20.0.0 manifest is: a draft from 19.0 with its guide, its rules, and its sections', async() => {
    const manifest = (await loadManifests()).find(item => item.version === '20.0.0');

    assert.equal(manifest.status, 'draft');
    assert.equal(manifest.from, '19.0');
    assert.equal(manifest.guide.url, 'https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0');
    assert.match(manifest.guide.source, /migrating-from-19\.0-to-20\.0\.md$/);
    // The draft grows with every pull request that changes what users of 20.0 have to do (the codemod rule gate in
    // checks.yml asks each one for a rule or an entry), so this pins the rules that shipped first and the shape of the
    // rest, never a count: a count here would make every such pull request edit the same line. The map test below
    // holds every change of the guide snapshot to a rule or an entry. The rules that shipped first stay report
    // rules; a new rule may rewrite, and the order of the list is free.
    const ids = manifest.rules.map(item => item.id);

    for (const id of [
      '20.0.0/list-editor-textarea-selector',
      '20.0.0/multi-select-search-field-id',
      '20.0.0/type-under-higher-type',
      '20.0.0/editor-shortcut-context',
      '20.0.0/page-size-select-field',
      '20.0.0/sheets-bar-tab-button',
      '20.0.0/filters-value-list-checkboxes',
      '20.0.0/multi-select-editor-shared-controls',
      '20.0.0/comment-textarea-field',
      '20.0.0/overlay-close-shared-button',
      '20.0.0/filters-condition-select-list',
      '20.0.0/broad-ht-button-selector',
      '20.0.0/bar-button-shared-rules',
      '20.0.0/autocomplete-list-selector',
      '20.0.0/multi-select-editor-holder-class',
      '20.0.0/list-editor-nested-grid-members',
      '20.0.0/menu-item-predefined-key',
      '20.0.0/dropdown-menu-entry-render',
      '20.0.0/filters-panel-menu-keys',
    ]) {
      assert.equal(manifest.rules.find(item => item.id === id)?.kind, 'detect', `the draft lost the report rule ${id}`);
    }
    assert.ok(ids.every(id => id.startsWith('20.0.0/')), 'every rule id of the draft starts with its version');
    assert.equal(new Set(ids).size, ids.length, 'two rules share an id');
    assert.ok(manifest.rules.every(item => Object.hasOwn(RULE_KINDS, item.kind)), 'a draft rule has an unknown kind');
    // Every entry may go once rules cover its sections, and the schema then drops the key with it. A change with no
    // section of its own (a row of the deprecation table) names it by `title` instead of `guide` and `heading`.
    assert.ok((manifest.notAutomated ?? []).every(item => ((item.guide && item.heading) || item.title)
      && item.kind && item.reason),
    'every entry names its guide section and heading, or its title, and its kind and the reason the tool has no rule');
  });

  it('has, for every rule of the 20.0.0 draft, a fixture it reports in and a negative fixture it stays silent in', async() => {
    // The recipe of the `codemod-rule` skill asks for both, and a selector copied from a rule of another shape
    // reports nothing: the positive fixture would then be a second negative one.
    // Read like the fixture runner reads them: `report.json` may be a list or `{ exact, entries }`, and
    // `options.json` may be missing.
    const manifest = (await loadManifests()).find(item => item.version === '20.0.0');
    const counts = new Map();

    for (const fixture of (await listFixtures()).filter(item => item.version === '20.0.0')) {
      const options = JSON.parse(await readOptional(join(fixture.dir, 'options.json')) ?? '{}');
      const { entries } = parseReport(await readOptional(join(fixture.dir, 'report.json')));

      for (const id of options.only ?? []) {
        counts.set(id, [...(counts.get(id) ?? []), entries.length]);
      }
    }
    for (const { id } of manifest.rules) {
      const found = counts.get(id) ?? [];

      assert.ok(found.some(count => count > 0), `${id} has no fixture that reports it`);
      assert.ok(found.includes(0), `${id} has no negative fixture`);
    }
  });

  it('stays out of a default run, and a draft with no rules is never the end of a run', async() => {
    await withTempDir(async(root) => {
      await writeVersion(root, '19.0.0', { from: '18.1', rules: [{ ...rule, id: '19.0.0/a' }] });
      const guide = { url: 'https://example.com/guide', source: 'docs/guide.md' };

      await writeVersion(root, '20.0.0', { ...draft, guide });

      const plan = options => resolvePlan({ cwd: root, versionsDir: root, ...options }).catch(error => error);
      const normal = await plan({ from: '19.0' });
      const upTo = await plan({ from: '19.0', to: '20' });
      const noMigration = await plan({ from: '19.0', to: '19.1', includeDraft: true });
      const withDraft = await plan({ from: '19.0', includeDraft: true });

      assert.ok(normal instanceof UsageError);
      assert.match(normal.message, /Nothing to migrate from 19\.0 to 19\.0\.0\./);
      assert.match(normal.message, /Known migrations: .*20\.0\.0 \(draft, no rules yet\)/);
      assert.ok(upTo instanceof UsageError);
      assert.match(upTo.message, /Only draft migrations are in range, add --include-draft to run them\./);
      // 19.1 names no migration of its own, and the draft of 20.0.0 is above it, so the flag changes nothing.
      assert.ok(noMigration instanceof UsageError);
      assert.match(noMigration.message, /Nothing to migrate from 19\.0 to 19\.1\./);
      assert.doesNotMatch(noMigration.message, /Only draft migrations/);
      // The default target of --include-draft skips the empty draft, so from 19.0 there is nothing in range.
      assert.ok(withDraft instanceof UsageError);
      assert.match(withDraft.message, /Nothing to migrate from 19\.0 to 19\.0\.0\./);
      assert.doesNotMatch(withDraft.message, /to 20\.0\.0/);

      const explicit = await plan({ from: '19.0', to: '20', includeDraft: true });

      assert.deepEqual(explicit.selected.map(manifest => manifest.version), ['20.0.0']);
      const noRules = /The draft migration 20\.0\.0 has no rules yet, so it changes and reports nothing\./;

      assert.ok(explicit.notes.some(note => noRules.test(note)), explicit.notes.join('\n'));
    });
  });

  it('selects the shipped 20.0.0 draft with --include-draft, and lists its rules and its sections', async() => {
    const normal = await resolvePlan({ cwd: tmpdir(), from: '19.0' }).catch(error => error);
    const withDraft = await resolvePlan({ cwd: tmpdir(), from: '19.0', includeDraft: true });

    assert.ok(normal instanceof UsageError);
    assert.match(normal.message, /Known migrations: .*20\.0\.0 \(draft\)/);
    assert.deepEqual(withDraft.selected.map(manifest => manifest.version), ['20.0.0']);
    assert.equal(withDraft.endsAt, '20.0.0');

    const listed = await cli(['migrate', '--list', '--from', '19.0', '--to', '20', '--include-draft']);

    assert.equal(listed.code, 0);
    assert.match(listed.out, /^20\.0\.0\/list-editor-textarea-selector +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/editor-shortcut-context +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/page-size-select-field +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/sheets-bar-tab-button +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/multi-select-editor-shared-controls +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/comment-textarea-field +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/overlay-close-shared-button +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/filters-condition-select-list +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/broad-ht-button-selector +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/bar-button-shared-rules +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/autocomplete-list-selector +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/multi-select-editor-holder-class +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/list-editor-nested-grid-members +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/menu-item-predefined-key +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/dropdown-menu-entry-render +detect +report$/m);
    assert.match(listed.out, /^20\.0\.0\/filters-panel-menu-keys +detect +report$/m);
    // Counted from the manifest and the listed rows, not written down: the draft grows (see the test above).
    const manifest = withDraft.selected[0];
    const rows = listed.out.split('\n').filter(line => /^20\.0\.0\//.test(line));
    const rewrite = manifest.rules.filter(item => modeOf(item) === 'rewrite').length;
    const entries = manifest.notAutomated?.length ?? 0;
    const noRule = entries > 0 ? `Changes with no rule, to read in the guide: ${entries} in 20.0.0.\n\n` : '';
    const counts = `${manifest.rules.length} rules: ${rewrite} rewrite, ${manifest.rules.length - rewrite} report.`;

    assert.equal(rows.length, manifest.rules.length);
    assert.ok(listed.out.endsWith(`${noRule}${counts}\n`), listed.out);
    assert.doesNotMatch(listed.err, /has no rules yet/);
  });

  it('says in the notes that a draft with no rules yet changes and reports nothing', async() => {
    await withTempDir(async(root) => {
      await writeVersion(root, '18.1.0', { from: '18.0', rules: [{ ...rule, id: '18.1.0/a' }] });
      await writeVersion(root, '20.0.0', { ...draft, from: '18.1' });

      const { notes } = await resolvePlan({ cwd: root, from: '18.0', to: '20', includeDraft: true, versionsDir: root });

      assert.ok(notes.some(note => /The draft migration 20\.0\.0 has no rules yet, so it changes and reports nothing\./
        .test(note)), notes.join('\n'));
    });
  });

  it('ends a default --include-draft run at the newest migration that has rules', async() => {
    await withTempDir(async(root) => {
      await writeVersion(root, '18.1.0', { from: '18.0', rules: [{ ...rule, id: '18.1.0/a' }] });
      await writeVersion(root, '20.0.0', { ...draft, from: '18.1' });

      const plan = await resolvePlan({ cwd: root, from: '18.0', includeDraft: true, versionsDir: root });

      assert.equal(plan.toText, '18.1.0');
      assert.deepEqual(plan.selected.map(manifest => manifest.version), ['18.1.0']);

      // An explicit --to may select the empty draft, and says it has no rules. The run still ends at the last
      // migration that does something.
      const explicit = await resolvePlan({
        cwd: root, from: '18.0', to: '20', includeDraft: true, versionsDir: root,
      });

      assert.deepEqual(explicit.selected.map(manifest => manifest.version), ['18.1.0', '20.0.0']);
      assert.equal(explicit.endsAt, '18.1.0');
      assert.ok(explicit.notes.some(note => /20\.0\.0 has no rules yet/.test(note)));

      const beyond = await resolvePlan({ cwd: root, from: '18.0', to: '21', includeDraft: true, versionsDir: root });

      assert.equal(beyond.endsAt, '18.1.0');
      assert.ok(beyond.notes.some(note => /Migrated up to 18\.1\.0\./.test(note)), beyond.notes.join('\n'));
      assert.ok(!beyond.notes.some(note => /Migrated up to 20\.0\.0/.test(note)));
    });
  });

  it('ends a real run with --include-draft at the shipped 20.0.0 draft, which has rules', async() => {
    await withTempDir(async(root) => {
      await writeFile(join(root, 'package.json'), '{ "dependencies": { "handsontable": "^18.1.0" } }\n');

      // 21 is above every migration, 20 names the draft: the run ends at 20.0.0 for both, and only
      // the line with no migration of its own says where the run stopped.
      const notesFor = {
        21: ['No migration for 21 is known. Migrated up to 20.0.0.'],
        20: [],
      };

      for (const [to, notes] of Object.entries(notesFor)) {
        const document = JSON.parse((await cli(
          ['migrate', '--from', '18.1', '--to', to, '--include-draft', '--dry-run', '--json'], root,
        )).out);

        assert.equal(document.to, '20.0.0', to);
        assert.deepEqual(document.notes, notes, to);
      }
    });
  });
});

describe('the guide anchors of a manifest', () => {
  const rules = [
    { id: 'x/kept', guide: 'keep-this' },
    { id: 'x/renamed', guide: 'old-heading' },
    { id: 'x/no-section' },
  ];

  /**
   * A manifest like the loader returns it, with the given status.
   *
   * @param {string} status `released` or `draft`.
   * @returns {object} The manifest.
   */
  const manifestOf = status => ({ version: '19.0.0', status, rules, guide: { source: 'docs/guide.md' } });

  it('lists the rules whose anchor is no heading of the guide', () => {
    assert.deepEqual(missingAnchors(manifestOf('released'), GUIDE), [{ id: 'x/renamed', guide: 'old-heading' }]);
    assert.deepEqual(missingAnchors({ rules: [rules[0], rules[2]] }, GUIDE), []);
  });

  it('fails for a released manifest', () => {
    const messages = [];

    assert.throws(() => checkAnchors(manifestOf('released'), GUIDE, { diagnostic: text => messages.push(text) }),
      /x\/renamed/);
    assert.deepEqual(messages, []);
  });

  it('only reports a draft manifest through a test diagnostic', () => {
    const messages = [];
    const missing = checkAnchors(manifestOf('draft'), GUIDE, { diagnostic: text => messages.push(text) });

    assert.deepEqual(missing, [{ id: 'x/renamed', guide: 'old-heading' }]);
    assert.equal(messages.length, 1);
    assert.match(messages[0], /draft 19\.0\.0: x\/renamed anchor "old-heading" is not a heading of docs\/guide\.md/);
  });

  it('keeps a loaded temporary manifest on the same policy', async() => {
    await withTempDir(async(root) => {
      const guideFile = join(root, 'guide.md');
      const body = { rules: [{ id: '19.0.0/a', kind: 'optionRemove', name: 'a', safe: true, guide: 'gone' }] };

      await writeFile(guideFile, GUIDE);

      for (const status of ['released', 'draft']) {
        const dir = await writeVersion(join(root, status), '19.0.0', { ...body, status, from: '18.1' });
        const manifest = await loadManifest(dir);
        const messages = [];
        const outcome = () => checkAnchors(manifest, GUIDE, { diagnostic: text => messages.push(text) });

        if (status === 'released') {
          assert.throws(outcome, /19\.0\.0\/a/);
        } else {
          assert.equal(outcome().length, 1);
          assert.equal(messages.length, 1);
        }
      }
    });
  });
});

describe('notAutomated', () => {
  it('is loaded, collected by the plan, and printed by --list as one line before the counts', async() => {
    await withTempDir(async(root) => {
      await writeVersion(root, '18.1.0', { from: '18.0' });
      await writeVersion(root, '19.0.0', {
        from: '18.1',
        status: 'draft',
        rules: [{ id: '19.0.0/a', kind: 'optionRemove', name: 'a', safe: true }],
        notAutomated: [{ guide: 'some-section', kind: 'behavior', reason: 'It is a behavior change.' },
          { title: 'A row of the deprecation table', kind: 'deprecation', reason: 'The guide has no section for it.' }],
      });

      const manifests = await loadManifests(root);
      const plan = buildPlan(manifests.filter(manifest => manifest.version === '19.0.0'));

      assert.equal(manifests[1].notAutomated.length, 2);
      assert.deepEqual(manifests[0].notAutomated, []);
      assert.deepEqual(plan.notAutomated.map(item => item.version), ['19.0.0', '19.0.0']);
      assert.deepEqual(plan.notAutomated.map(item => item.kind), ['behavior', 'deprecation']);
    });
  });

  it('is rejected when an item has no reason, no name, both names, no known kind, a misplaced heading or partial, or repeats a name', async() => {
    const bad = [
      [{ guide: 'a', kind: 'behavior' }, /"notAutomated\[0\]" must be an object with a string "reason"/],
      [{ kind: 'behavior', reason: 'Why.' }, /"notAutomated\[0\]" must be an object with a string "reason"/],
      [{ guide: 'a', title: 'b', kind: 'behavior', reason: 'Why.' },
        /exactly one of the string fields "guide" and "title"/],
      [{ guide: 'a', reason: 'Why.' }, /"notAutomated\[0\]" must have a "kind": one of behavior, compiler, default/],
      [{ guide: 'a', kind: 'bug-fix', reason: 'Why.' }, /"notAutomated\[0\]" must have a "kind"/],
      [{ title: 'b', heading: 'B', kind: 'behavior', reason: 'Why.' }, /a string "heading" only next to "guide"/],
      [{ guide: 'a', heading: 1, kind: 'behavior', reason: 'Why.' }, /a string "heading" only next to "guide"/],
      [{ title: 'b', partial: true, kind: 'behavior', reason: 'Why.' }, /"partial": true only next to "guide"/],
      [{ guide: 'a', partial: false, kind: 'behavior', reason: 'Why.' }, /"partial": true only next to "guide"/],
      [[{ guide: 'a', kind: 'behavior', reason: 'Why.' }, { guide: 'a', kind: 'behavior', reason: 'Why.' }],
        /repeats "a"/],
      [[], /"notAutomated" must be a non-empty array/],
    ];

    for (const [value, pattern] of bad) {
      await withTempDir(async(root) => {
        const dir = await writeVersion(root, '19.0.0', { notAutomated: Array.isArray(value) ? value : [value] });

        await assert.rejects(loadManifest(dir), pattern);
      });
    }
  });

  it('prints its summary line before the counts, so the last line stays the counts', async() => {
    const { code, out } = await cli(['migrate', '--list', '--from', '18.1', '--to', '19.0', '--include-draft']);
    const lines = out.trimEnd().split('\n');

    assert.equal(code, 0);
    assert.match(lines.at(-1), /^\d+ rules: \d+ rewrite, \d+ report\.$/);
    assert.match(lines.at(-3), /^Changes with no rule, to read in the guide: \d+ in 19\.0\.0\.$/);
    assert.equal(lines.at(-2), '');

    const none = await cli(['migrate', '--list', '--from', '18.0', '--to', '18.1']);
    const old = await cli(['migrate', '--list', '--from', '17', '--to', '18.1']);

    // Every released manifest lists the changes of its guide that no rule covers: 18.0 one, 18.1 two.
    assert.match(none.out, /^Changes with no rule, to read in the guide: 2 in 18\.1\.0\.$/m);
    assert.match(old.out, /^Changes with no rule, to read in the guide: 1 in 18\.0\.0, 2 in 18\.1\.0\.$/m);

    // A range whose manifests list nothing prints no line, and the last line is still the counts.
    const rows = [{ id: '19.0.0/a', kind: 'detect', mode: 'report', implemented: true }];

    assert.equal(renderList(rows, []), '19.0.0/a  detect  report\n\n1 rules: 0 rewrite, 1 report.\n');
  });

  describe('the map of each guide: every change has a rule or a notAutomated entry, and nothing is listed twice',
    () => {
      // The headings of each guide as the docs build gave them (see guide-anchors.test.mjs). The live guide is edited by
      // other people, and a new change there must not fail this package's CI, so the checks below read the snapshot,
      // which only changes when someone refreshes it. A refresh that adds a change then needs a rule or an entry.
      // A flat guide (16.2 to 17.0, 17.1 to 18.0, 18.0 to 18.1) has a numbered `##` heading per change. A grouped one (18.1 to 19.0) has
      // unnumbered `##` groups that hold the numbered `###` changes, and the snapshot of an older one with no number in
      // its headings lists the changes (`changesOf()`).
      const GUIDES = {
        '7.0.0': { snapshot: 'migration-from-6.2-to-7.0.json', changes: 6 },
        '8.0.0': { snapshot: 'migration-from-7.4-to-8.0.json', changes: 17 },
        '9.0.0': { snapshot: 'migration-from-8.4-to-9.0.json', changes: 6 },
        '10.0.0': { snapshot: 'migration-from-9.0-to-10.0.json', changes: 5 },
        '11.0.0': { snapshot: 'migration-from-10.0-to-11.0.json', changes: 3 },
        '12.0.0': { snapshot: 'migration-from-11.1-to-12.0.json', changes: 5 },
        '13.0.0': { snapshot: 'migration-from-12.4-to-13.0.json', changes: 6 },
        '14.0.0': { snapshot: 'migration-from-13.1-to-14.0.json', changes: 4 },
        '15.0.0': { snapshot: 'migration-from-14.6-to-15.0.json', changes: 4 },
        '16.0.0': { snapshot: 'migration-from-15.3-to-16.0.json', changes: 5 },
        '16.1.0': { snapshot: 'migration-from-16.0-to-16.1.json', changes: 1 },
        '17.0.0': { snapshot: 'migration-from-16.2-to-17.0.json', changes: 8 },
        '18.0.0': { snapshot: 'migration-from-17.1-to-18.0.json', changes: 10 },
        '18.1.0': { snapshot: 'migration-from-18.0-to-18.1.json', changes: 7 },
        '19.0.0': { snapshot: 'migration-from-18.1-to-19.0.json', changes: 63 },
        // The draft of 20.0 is held to the same map: the guide page exists, and each section has a rule or an entry.
        '20.0.0': { snapshot: 'migration-from-19.0-to-20.0.json', changes: 24 },
      };

      /**
       * A released manifest and the ids of the headings in the snapshot of its guide.
       *
       * @param {string} version The manifest version.
       * @returns {Promise<{manifest: object, snapshot: object, headings: string[], covered: Set<string>}>} The data.
       */
      async function mapOf(version) {
        const manifest = (await loadManifests()).find(item => item.version === version);
        const snapshot = JSON.parse(await readFile(new URL(`./helpers/site-anchors/${GUIDES[version].snapshot}`,
          import.meta.url), 'utf8'));
        const headings = snapshot.headings.map(heading => heading.id);
        const covered = new Set([
          ...manifest.rules.map(rule => rule.guide),
          ...(manifest.notAutomated ?? []).map(item => item.guide),
        ].filter(Boolean));

        return { manifest, snapshot, headings, covered };
      }

      it('covers every manifest that has a guide', async() => {
        const withGuide = (await loadManifests()).filter(item => item.guide).map(item => item.version);

        assert.deepEqual(Object.keys(GUIDES).sort(), withGuide.sort(),
          'a manifest with a guide needs an entry here, so the map is checked for it');
      });

      for (const version of Object.keys(GUIDES)) {
        describe(`${version}`, () => {
          it('has a rule or a notAutomated entry for every change of the guide', async() => {
            const { snapshot, covered } = await mapOf(version);
            const changes = changesOf(snapshot);

            assert.equal(changes.length >= GUIDES[version].changes, true, 'the snapshot holds the guide changes');
            assert.equal(new Set(changes).size, changes.length, 'two changes share an anchor');
            assert.deepEqual(uncoveredChanges(snapshot, covered), [],
              'changes with neither a rule nor a notAutomated entry (the map of what the tool leaves to the user)');
          });

          it('names no section that the guide does not have, in a rule or in an entry', async() => {
            const { headings, covered } = await mapOf(version);

            assert.deepEqual([...covered].filter(anchor => !headings.includes(anchor)), []);
          });

          it('lists no section twice, and none that a rule covers', async() => {
            const { manifest } = await mapOf(version);
            const entries = manifest.notAutomated ?? [];
            const withRule = new Set(manifest.rules.map(rule => rule.guide).filter(Boolean));
            const listed = entries.map(item => item.guide).filter(Boolean);
            const titled = entries.filter(item => !item.guide).map(item => item.title);

            // A partial entry lists the part of a section that its rule cannot see, so it names a section with a rule.
            const partial = entries.filter(item => item.partial === true).map(item => item.guide);

            assert.deepEqual(listed.filter(anchor => withRule.has(anchor) && !partial.includes(anchor)), []);
            assert.deepEqual(partial.filter(anchor => !withRule.has(anchor)), [], 'a partial entry names a section no '
              + 'rule covers');
            assert.equal(new Set(listed).size, listed.length, 'a section is listed twice');
            assert.equal(new Set(titled).size, titled.length, 'a change without a section is listed twice');
            assert.equal(entries.every(item => Boolean(item.guide) !== Boolean(item.title)), true,
              'an entry names a guide section or a title, not both and not neither');
            assert.ok(entries.every(item => item.reason.endsWith('.') && !/[\u2013\u2014]/.test(item.reason)));
          });

          it('names each section entry by the text of its heading in the snapshot', async() => {
            const { manifest } = await mapOf(version);
            const snapshot = JSON.parse(await readFile(new URL(`./helpers/site-anchors/${
              manifest.guide.url.split('/').at(-1)}.json`, import.meta.url), 'utf8'));
            const plain = markdown => markdown.replace(STEP_PREFIX, '').replace(/<\/?kbd>/g, '')
              .replaceAll('**', '').replaceAll('`', '');

            (manifest.notAutomated ?? []).filter(item => item.guide).forEach((item) => {
              const heading = snapshot.headings.find(entry => entry.id === item.guide);

              assert.equal(item.heading, plain(heading.markdown), item.guide);
            });
          });

          it('says, as a diagnostic, how far the guide file has moved from the snapshot', async(context) => {
            const { manifest, headings, covered } = await mapOf(version);

            context.diagnostic(`${(manifest.notAutomated ?? []).length} entries, ${covered.size} sections with a rule `
              + 'or an entry');

            if (!existsSync(guidePath(manifest))) {
              return;
            }

            const live = anchorListOf(await readFile(guidePath(manifest), 'utf8'));
            const added = live.filter(anchor => !headings.includes(anchor) && !covered.has(anchor));

            // Not an assertion: another team edits the guide. Refresh the snapshot and cover what is new.
            context.diagnostic(`${added.length} headings of the guide file are not in the snapshot and have no rule or `
              + `entry${added.length > 0 ? `: ${added.join(', ')}` : ''}`);
          });
        });
      }
    });
});
