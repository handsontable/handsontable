import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadManifests } from '../src/manifest.mjs';
import { EARLIER_GUIDES } from '../src/versions.mjs';
import {
  anchorListOf, changeAnchorsOf, changesOf, headingTextOf, slugOf, uncoveredChanges,
} from './helpers/guide-anchors.mjs';

const DIR = fileURLToPath(new URL('./helpers/site-anchors/', import.meta.url));
const fixtures = await Promise.all((await readdir(DIR)).filter(name => name.endsWith('.json')).sort()
  .map(async name => JSON.parse(await readFile(join(DIR, name), 'utf8'))));

describe('slugOf() gives the ids the built docs site gave', () => {
  it('has a fixture for every migration guide of the package, and for every earlier guide', async() => {
    // A draft with no guide (a draft whose page does not exist yet) has no page to snapshot. The draft of 20.0 has one.
    const pages = (await loadManifests()).filter(manifest => manifest.guide)
      .map(manifest => manifest.guide.source.split('/').pop().replace('.md', '').replace('migrating-', 'migration-'));

    // The step that turns an earlier guide into a manifest finds the snapshot of its page here.
    const earlier = EARLIER_GUIDES.map(([from, to]) => `migration-from-${from}-to-${to}`);

    assert.deepEqual(fixtures.map(item => item.page).sort(), [...pages, ...earlier].sort());
  });

  for (const fixture of fixtures) {
    it(`${fixture.page}: every heading, ${fixture.headings.length} of them`, () => {
      const markdown = fixture.headings.map(heading => `${'#'.repeat(heading.level)} ${heading.markdown}`).join('\n');
      const ids = anchorListOf(markdown);

      assert.equal(ids.length, fixture.headings.length);
      fixture.headings.forEach((heading, index) => {
        assert.equal(ids[index], heading.id, `"${heading.markdown}"`);
      });
    });
  }

  it('covers headings with inline tags, a double hyphen, a code span with a tag, and a repeated title', () => {
    const markdowns = fixtures.flatMap(item => item.headings.map(heading => heading.markdown));

    assert.ok(markdowns.some(text => /<kbd>/.test(text)), 'no heading with a tag');
    assert.ok(markdowns.some(text => /\w -- \w/.test(text)), 'no heading with a double hyphen');
    assert.ok(markdowns.some(text => /`[^`]*<[^`]*`/.test(text)), 'no code span with a tag');
    assert.ok(fixtures.some(item => item.headings.some(heading => /-\d+$/.test(heading.id))), 'no repeated title');
  });
});

describe('headingTextOf() and slugOf()', () => {
  it('drops a tag and keeps its text, outside a code span only', () => {
    assert.equal(headingTextOf('<kbd>**Cmd**</kbd> click'), '**Cmd** click');
    assert.equal(headingTextOf('Icons are `<i>` elements'), 'Icons are <i> elements');
  });

  it('turns a double hyphen into nothing a slug keeps, outside a code span only', () => {
    assert.equal(slugOf('A -- b'), 'a--b');
    assert.equal(slugOf('A `--b` c'), 'a---b-c');
    assert.equal(slugOf('How-to guide'), 'how-to-guide');
  });

  it('drops a step prefix, as the site does, and only at the start', () => {
    assert.equal(slugOf('Step 1: Update CSS imports'), 'update-css-imports');
    assert.equal(slugOf('Step 12. Update CSS imports'), 'update-css-imports');
    assert.equal(slugOf('3. Custom editor changes'), 'custom-editor-changes');
    assert.equal(slugOf('Step by step: 1. first'), 'step-by-step-1-first');
  });

  it('keeps a long anchor with a slash between two tags', () => {
    assert.equal(slugOf('<kbd>**Cmd**</kbd>/<kbd>**Ctrl**</kbd> + click on a selected cell'),
      'cmdctrl--click-on-a-selected-cell');
  });
});

describe('the anchors of the manifests are ids of the built site', () => {
  it('every rule and every notAutomated section of every manifest names a heading id of its guide', async(context) => {
    for (const manifest of (await loadManifests()).filter(item => item.guide)) {
      const page = manifest.guide.source.split('/').pop().replace('.md', '').replace('migrating-', 'migration-');
      const fixture = fixtures.find(item => item.page === page);
      const ids = new Set(fixture.headings.map(heading => heading.id));
      const missing = [
        ...manifest.rules.map(rule => ({ id: rule.id, guide: rule.guide })),
        ...(manifest.notAutomated ?? []).map(item => ({
          id: `notAutomated ${item.guide ?? item.title}`,
          guide: item.guide,
        })),
      ].filter(section => section.guide && !ids.has(section.guide));

      // The guide of a draft is edited by other people, and the fixture is a snapshot of it: a missing anchor is a
      // diagnostic there, as in manifest.test.mjs, and fails for a released guide.
      if (manifest.status === 'draft') {
        missing.forEach(({ id, guide }) => context.diagnostic(`draft ${manifest.version}: ${id} anchor "${guide}"`));
      } else {
        assert.deepEqual(missing, [], `${manifest.version}: anchors that are not ids of the site`);
      }
    }
  });

  it('the two rows of the 19.0 migration that name a key with tags in the heading use the id of the site', async() => {
    const released = (await loadManifests()).find(manifest => manifest.version === '19.0.0');
    const anchors = (released.notAutomated ?? []).map(item => item.guide);

    assert.ok(anchors.includes('cmdctrl--click-on-a-selected-cell-moves-the-highlight'));
    assert.ok(anchors.includes('cmdctrl--arrow-keys-on-a-row-header-expand-and-collapse-row-groups'));
    assert.equal(anchors.filter(anchor => /kbd/.test(anchor ?? '')).length, 0, 'a tag name leaked into an anchor');
  });
});

describe('changeAnchorsOf()', () => {
  const heading = (level, markdown) => ({ level, markdown, id: markdown.toLowerCase().replace(/\W+/g, '-') });

  it('reads the numbered h2 headings of a flat guide, and not their subsections', () => {
    const flat = [heading(2, '1. First'), heading(3, 'Who is affected'), heading(2, '2. Second'),
      heading(3, '1. Step')];

    assert.deepEqual(changeAnchorsOf(flat), ['1-first', '2-second']);
  });

  it('reads the numbered h3 headings under the unnumbered groups of a grouped guide', () => {
    const grouped = [
      heading(2, 'Before you upgrade'), heading(3, '1. Stop'), heading(3, '2. Check'),
      heading(2, 'Changes in every grid'), heading(3, '1. Undo'),
      heading(2, 'Also new in 19.0'), heading(3, '1. A new plugin'),
    ];

    assert.deepEqual(changeAnchorsOf(grouped), ['1-stop', '2-check', '1-undo']);
  });

  it('reads the "Step N:" headings of an older flat guide', () => {
    const steps = [heading(2, 'Step 1: Rename'), heading(3, 'Step 1: A part'), heading(2, 'Step 2: Adapt'),
      heading(2, 'Result')];

    assert.deepEqual(changeAnchorsOf(steps), ['step-1-rename', 'step-2-adapt']);
  });

  it('skips an h3 that has no number, an h3 above any group, and a guide with no change', () => {
    const loose = [heading(3, '1. Loose'), heading(2, 'Group'), heading(3, 'Who is affected')];

    assert.deepEqual(changeAnchorsOf(loose), []);
    assert.deepEqual(changeAnchorsOf([]), []);
  });

  it('finds every change of the shipped guides in their snapshots', () => {
    const counts = Object.fromEntries(fixtures.map(item => [item.page, changeAnchorsOf(item.headings).length]));

    // 62 changes in the first five groups of the 19.0 guide, and the numbered h2 headings of the flat 18.x guides.
    assert.equal(counts['migration-from-18.1-to-19.0'], 62);
    assert.ok(counts['migration-from-17.1-to-18.0'] > 0);
    assert.ok(counts['migration-from-18.0-to-18.1'] > 0);
  });

  it('finds a change in every snapshot: a guide with a change that has no number lists them', () => {
    for (const { page, headings, changes } of fixtures) {
      const ids = headings.map(item => item.id);

      assert.ok(changesOf({ headings, changes }).length > 0, `${page} has no change, so nothing checks its coverage`);

      if (changes) {
        const numbered = changeAnchorsOf(headings);

        assert.deepEqual(numbered.filter(id => !changes.includes(id)), [], `${page} leaves a numbered change out`);
        assert.ok(changes.length > numbered.length, `${page} lists only its numbered headings: drop "changes"`);
        assert.deepEqual(changes, ids.filter(id => changes.includes(id)),
          `${page}: unknown, repeated, or out of order`);
      }
    }
  });

  it('holds a guide to the changes it names', () => {
    const headings = [heading(2, 'Alpha'), heading(3, 'Part'), heading(2, 'Beta'), heading(2, 'Result')];
    const guide = { headings, changes: ['alpha', 'beta'] };

    assert.deepEqual(uncoveredChanges(guide, new Set(['part'])), ['beta']);
    assert.deepEqual(uncoveredChanges({ headings }, new Set()), []);
  });
});
