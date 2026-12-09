import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../../.github/scripts/lib/repo-root.mjs';
import { EVIDENCE_CHECKS } from '../../tests/lib/a11y-evidence.mjs';
import { SITE_CHECK_KINDS } from '../../tests/lib/a11y-site-checks.mjs';
import {
  BUDGET, CLASSES_FILE, DOCS_SECTION, HOME_FILES, POINTER_FILES, SITE_FINDING_KINDS, SKILL_FILE, classRow, classTags,
  collectSkillProblems, knownChecks, lineCount, readSkillInputs, sectionBullets,
} from '../a11y-skill-rules.mjs';

// The accessibility skill binds its rules to defect classes (`.claude/skills/handsontable-a11y/rules.json`), and every
// cluster of the findings catalog names one (`defectClass` in tests/a11y/issues.json). This test keeps the places that
// name a class or point at a rule in step, and keeps SKILL.md within its budget, so the learning routine and a person
// editing by hand meet the same gate: the committed tree first, then one planted failure per rule on a copy of the real
// inputs, so a check that stops firing fails here rather than passing everything.
//
// The learning routine writes strikes, `notPreventable` entries and `defectClass` values, and edits the rules, so no
// plant here may lean on what the files hold today: a plant adds what it needs (a strike, a check), and finds its
// target in the inputs (the class that owns a cluster, the first tag of the build rules, a quoted rule).

const committed = () => structuredClone(readSkillInputs(repoRoot()));
const classOf = (inputs, id) => inputs.rules.classes.find(entry => entry.id === id);
const clusterOf = (inputs, id) => inputs.catalog.clusters.find(entry => entry.id === id);
const ownerOf = (inputs, id) => clusterOf(inputs, id).defectClass;
const skillClassIds = inputs => inputs.rules.classes.filter(entry => entry.home === 'skill').map(entry => entry.id);
// A file path goes into a RegExp as literal text: every metacharacter is escaped, the backslash included, so a
// Windows separator or a dot in a name cannot widen what the pattern matches.
const escapeRegExp = text => text.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
const BUILD_RULES = '## Build rules';
const TAG = / \[C\d{2}(?:, C\d{2})*\]/;

/**
 * Runs the checks on a copy of the committed inputs after a change.
 *
 * @param {(inputs: object) => void} plant Changes the copy.
 * @returns {string[]} The problems.
 */
function plantedProblems(plant) {
  const inputs = committed();

  plant(inputs);

  return collectSkillProblems(inputs);
}

/**
 * Runs the checks on a copy of the committed inputs after a change, and asserts that a problem names what was planted.
 *
 * @param {(inputs: object) => void} plant Changes the copy.
 * @param {RegExp} expected What one of the problems must say.
 */
function assertPlanted(plant, expected) {
  const problems = plantedProblems(plant);

  assert.ok(problems.some(problem => expected.test(problem)),
    `expected a problem matching ${expected}; got:\n${problems.join('\n')}`);
}

/**
 * Adds lines at the end of the build rules, before the heading that follows them, whatever it is.
 *
 * @param {string} skill The text of `SKILL.md`.
 * @param {string} text The lines to add.
 * @returns {string} The new text.
 */
function addToBuildRules(skill, text) {
  const lines = skill.split('\n');
  const start = lines.findIndex(line => line.trim() === BUILD_RULES);
  const end = lines.findIndex((line, index) => index > start && /^#{1,2} /.test(line));

  lines.splice(end, 0, ...text.split('\n'), '');

  return lines.join('\n');
}

/**
 * A pointer file that quotes a build rule by its lead, and the lead it quotes.
 *
 * @param {object} inputs The inputs.
 * @returns {{file: string, lead: string}} The first such quote.
 */
function quotedRule(inputs) {
  for (const [file, text] of Object.entries(inputs.pointers)) {
    const match = text.match(/`handsontable-a11y`\s+skill,\s+"([^"]+)"/);

    if (match) {
      return { file, lead: match[1].replace(/\s+/g, ' ') };
    }
  }

  throw new Error('no pointer file quotes a build rule');
}

test('the committed skill, its class table, rules.json, the home files and the catalog agree', () => {
  const inputs = committed();

  assert.ok(inputs.rules.classes.length > 10 && inputs.catalog.clusters.length > 50,
    'read the classes and the clusters');
  assert.deepEqual(collectSkillProblems(inputs), []);
});

test('SKILL.md stays within its line budget and its build-rule budget, and rules.json cannot raise either', () => {
  const { skill } = committed();
  const rules = sectionBullets(skill, BUILD_RULES);

  assert.ok(lineCount(skill) <= BUDGET.skillLines && rules.length > 0 && rules.length <= BUDGET.buildRules,
    `the committed SKILL.md: ${lineCount(skill)} lines, ${rules.length} build rules`);
  assert.equal(lineCount('a\nb\n'), 2, 'lines are counted as wc -l counts them');

  // Lines added after the build rules leave the rule count alone and break the line budget only.
  assertPlanted((inputs) => {
    inputs.skill += 'filler\n'.repeat(BUDGET.skillLines);
  }, /SKILL\.md has \d+ lines, over the budget of 120/);
  // More tagged rules than the budget, at the end of the section.
  assertPlanted((inputs) => {
    const [tag] = skillClassIds(inputs);
    const extra = Array.from({ length: BUDGET.buildRules + 1 }, (_, index) => `- **Rule ${index}.** Planted. [${tag}]`);

    inputs.skill = addToBuildRules(inputs.skill, extra.join('\n'));
  }, /SKILL\.md has \d+ build rules, over the budget of 20/);

  // A line the rule count cannot see would escape the budget and the tags, so it is refused: another list marker, a
  // list item indented under a rule, a dash and a tab, and prose after the rules.
  for (const line of ['* Star rule.', '+ Plus rule.', '1. Numbered rule.', '  - Nested rule.', '-\tTabbed rule.',
    'Prose after the rules.']) {
    assertPlanted((inputs) => {
      inputs.skill = addToBuildRules(inputs.skill, line);
    }, new RegExp(`the line "${escapeRegExp(line.trim().slice(0, 60))}…" in "## Build rules" is not a rule`));
  }

  // The section's own introduction, before the first rule, stays allowed: the committed tree has one.
  const intro = skill.split(`${BUILD_RULES}\n`)[1].split('\n- ')[0].trim();

  assert.ok(intro.length > 0, 'the committed build rules open with an introduction');

  // Without the section, the one problem is the missing section: no list item elsewhere reads as a stray rule.
  const missing = plantedProblems((inputs) => {
    inputs.skill = 'An introduction.\n* A list item outside any section.\n';
  });

  assert.ok(missing.some(problem => problem.includes('has no "## Build rules" section')), missing.join('\n'));
  assert.ok(!missing.some(problem => problem.includes('is not a rule')), missing.join('\n'));

  // A section with no rule yet is all introduction: its prose is not stray, and another list marker still is.
  const withSection = body => (inputs) => {
    const lines = inputs.skill.split('\n');
    const start = lines.findIndex(line => line.trim() === BUILD_RULES);
    const end = lines.findIndex((line, index) => index > start && /^#{1,2} /.test(line));

    lines.splice(start + 1, end - start - 1, '', ...body, '');
    inputs.skill = lines.join('\n');
  };
  const noRules = plantedProblems(withSection(['An introduction.', 'A second line of it.']));

  assert.ok(!noRules.some(problem => problem.includes('is not a rule')), noRules.join('\n'));
  assertPlanted(withSection(['An introduction.', '* Star rule.']),
    /the line "\* Star rule\.…" in "## Build rules" is not a rule/);

  // The routine may edit rules.json, never this test's module: a raised budget there is refused.
  assertPlanted((inputs) => {
    inputs.rules.budget.skillLines = 200;
  }, /"budget" must be \{"skillLines":120,"buildRules":20\}/);
});

test('a class has a rule unless it is record-only, and a record-only class has none', () => {
  assertPlanted((inputs) => {
    classOf(inputs, 'C09').rule = null;
  }, /class C09 has no rule and is not record-only/);
  assertPlanted((inputs) => {
    classOf(inputs, 'C09').rule = '  ';
  }, /class C09 has no rule and is not record-only/);
  assertPlanted((inputs) => {
    classOf(inputs, 'C16').rule = 'A screen reader reads everything.';
  }, /class C16 is record-only, so its "rule" is null/);
});

test('every enforcing check is a known check id, and runs where the class says it does', () => {
  const checks = knownChecks();

  assert.ok(checks.has('keyboard-walker') && checks.has('docs-structure') && checks.has('axe') && checks.has('none'),
    'the known checks hold the evidence checks, the site checks, the scans and the tiers');

  // The short suite's flag decides where a check beyond axe runs, so a check that joins or leaves it moves its classes.
  for (const [id, check] of Object.entries(EVIDENCE_CHECKS)) {
    assert.deepEqual(checks.get(id), check.pullRequest === true ? ['pull-request'] : ['weekly', 'none'], id);
  }

  assert.ok(checks.get('pointer').includes('pull-request') && checks.get('forced-colors-motion').includes('weekly'),
    'the registry has a check in the short suite and one outside it');

  assertPlanted((inputs) => {
    classOf(inputs, 'C09').enforcedBy.push({ check: 'pointr', runs: 'weekly' });
  }, /class C09, enforcedBy \d+ names "pointr", which is not a known check/);
  // A check of the short suite reports on the pull request: a class that calls it weekly sends a fix to the audit.
  assertPlanted((inputs) => {
    classOf(inputs, 'C09').enforcedBy.push({ check: 'pointer', runs: 'weekly' });
  }, /class C09, enforcedBy \d+: "pointer" runs pull-request, not "weekly"/);
  // A check outside the short suite runs in the weekly audit only: a class that says the pull request misleads a fix.
  assertPlanted((inputs) => {
    classOf(inputs, 'C11').enforcedBy.push({ check: 'forced-colors-motion', runs: 'pull-request' });
  }, /class C11, enforcedBy \d+: "forced-colors-motion" runs weekly or none, not "pull-request"/);
  assertPlanted((inputs) => {
    classOf(inputs, 'C09').enforcedBy.push({ check: 'none', runs: 'none' });
  }, /class C09: "none" says no check enforces the rule, so it stands alone/);
  assertPlanted((inputs) => {
    classOf(inputs, 'C09').enforcedBy = [];
  }, /class C09: "enforcedBy" must list at least one check/);

  // An entry that is not an object is reported once, as itself, and never stops the other checks.
  for (const entry of [null, 'pointer', ['pointer']]) {
    const problems = plantedProblems((inputs) => {
      classOf(inputs, 'C09').enforcedBy.push(entry);
    });

    assert.ok(problems.some(problem => /^class C09, enforcedBy \d+ is not an object/.test(problem)),
      `${JSON.stringify(entry)}:\n${problems.join('\n')}`);
    assert.equal(problems.length, 1, `${JSON.stringify(entry)}:\n${problems.join('\n')}`);
  }
});

test('classes.md and rules.json list the same classes, row for row', () => {
  const { rules, classesDoc } = committed();

  assert.ok(classesDoc.includes(classRow(classOf({ rules }, 'C09'))), 'a class reads as its row');

  assertPlanted((inputs) => {
    inputs.classesDoc = inputs.classesDoc.split('\n').filter(line => !line.startsWith('| C09 |')).join('\n');
  }, /classes\.md has no row for C09, which .*rules\.json lists/);
  assertPlanted((inputs) => {
    inputs.classesDoc += '| C99 | Planted | none | skill | A rule. | none | 0 |\n';
  }, /classes\.md has a row for C99, which .*rules\.json does not list/);
  // A second row for a class: a map keyed by id keeps the last, so a stale copy below the right one would read as the row.
  assertPlanted((inputs) => {
    inputs.classesDoc += `${classRow(classOf(inputs, 'C09'))}\n`;
  }, /classes\.md has more than one row for C09/);
  // A rule edited in rules.json alone: the table shows the old text, and the message prints the row to copy.
  assertPlanted((inputs) => {
    classOf(inputs, 'C09').rule = 'A control acts on release.';
  }, /the row of C09 differs from .*rules\.json; it reads\n\| C09 \|.*A control acts on release\. \|/);
});

test('every catalog cluster names a class rules.json lists, and a record-only one only when it is not a defect', () => {
  const { catalog } = committed();
  const defect = catalog.clusters.find(entry => entry.notDefect === undefined).id;
  const notDefect = catalog.clusters.find(entry => entry.notDefect !== undefined).id;

  assertPlanted((inputs) => {
    delete clusterOf(inputs, defect).defectClass;
  }, new RegExp(`cluster "${defect}" has no "defectClass"`));
  assertPlanted((inputs) => {
    clusterOf(inputs, defect).defectClass = 'C99';
  }, new RegExp(`cluster "${defect}" names the class "C99", which .*rules\\.json does not list`));
  assertPlanted((inputs) => {
    clusterOf(inputs, notDefect).defectClass = 'C02';
  }, new RegExp(`cluster "${notDefect}" is not a defect \\(notDefect\\), so its class is a record-only one, not C02`));
  assertPlanted((inputs) => {
    clusterOf(inputs, defect).defectClass = 'C16';
  }, new RegExp(`cluster "${defect}" names the record-only class C16, which is for a cluster with notDefect`));
});

test('every build rule names its classes, and every class names the file that holds its rule', () => {
  const { skill, rules } = committed();
  const [firstRule] = sectionBullets(skill, BUILD_RULES);
  const firstTag = firstRule.match(TAG)[0];
  const docsClass = rules.classes.find(entry => entry.home === 'docs').id;

  assert.deepEqual(classTags('Acts on release. [C06, C09] and [C03]'), ['C06', 'C09', 'C03']);
  assert.ok(sectionBullets(skill, BUILD_RULES).every(rule => classTags(rule).length > 0));
  assert.deepEqual(Object.keys(HOME_FILES), ['skill', 'docs']);

  assertPlanted((inputs) => {
    inputs.skill = inputs.skill.replace(firstTag, '');
  }, new RegExp(`the build rule "${escapeRegExp(firstRule.slice(2, 60))}…" names no class`));
  assertPlanted((inputs) => {
    inputs.skill = inputs.skill.replace(firstTag, ` [${docsClass}]`);
  }, new RegExp(`names ${docsClass}, which is not a class whose home is the skill`));
  // A class of the skill taken out of every tag is left without a rule in the skill.
  assertPlanted((inputs) => {
    const [dropped, other] = skillClassIds(inputs);
    const tags = new RegExp(TAG.source, 'g');

    inputs.skill = inputs.skill.replace(tags, (tag) => {
      const kept = classTags(tag).filter(id => id !== dropped);

      return ` [${(kept.length > 0 ? kept : [other]).join(', ')}]`;
    });
  }, new RegExp(`no build rule names ${skillClassIds(committed())[0]}, a class whose home is the skill`));
  assertPlanted((inputs) => {
    inputs.homes.docs = inputs.homes.docs.replaceAll(`[${docsClass}]`, '');
  }, new RegExp(`docs/AGENTS\\.md does not name ${docsClass}, a class whose home is "docs"`));
});

test('the skill, its class table and the not-preventable reasons hold rules, not records: no task id, no date', () => {
  assertPlanted((inputs) => {
    inputs.skill += 'Fixed in DEV-1234.\n';
  }, new RegExp(`${escapeRegExp(SKILL_FILE)}:\\d+ names a task id \\(DEV-1234\\)`));
  assertPlanted((inputs) => {
    inputs.classesDoc += 'Seen on 2026-11-17.\n';
  }, new RegExp(`${escapeRegExp(CLASSES_FILE)}:\\d+ holds a date \\(2026-11-17\\)`));
  // A name shaped like a task id that is none passes, as it does in the learning routine's guard (`taskIdsIn()`).
  const names = plantedProblems((inputs) => {
    inputs.skill += 'Text is UTF-8, hashed with SHA-256, dated in ISO-8601.\n';
  });

  assert.ok(!names.some(problem => problem.includes('names a task id')), names.join('\n'));

  for (const expected of [/notPreventable \d+, "reason" names a task id \(DEV-1234\)/,
    /notPreventable \d+, "reason" holds a date \(2026-11-17\)/]) {
    assertPlanted((inputs) => {
      const cluster = inputs.catalog.clusters[0].id;

      inputs.rules.notPreventable.push({ cluster, reason: 'See DEV-1234 on 2026-11-17.' });
    }, expected);
  }
});

test('rules.json keeps its shape: ids, homes, criteria, strikes and the not-preventable list', () => {
  assertPlanted((inputs) => {
    classOf(inputs, 'C09').home = 'grid';
  }, /class C09: "home" must be one of skill, docs, website, record-only/);
  assertPlanted((inputs) => {
    classOf(inputs, 'C09').wcag.push('4.1.1');
  }, /class C09: "wcag" must list WCAG 2\.2 criteria/);
  assertPlanted((inputs) => {
    classOf(inputs, 'C10').id = 'C09';
  }, /class C09: the id is used twice/);
  assertPlanted((inputs) => {
    classOf(inputs, 'C09').name = 'Press | release';
  }, /class C09: "name" must say what the class is, with no pipe/);
  assertPlanted((inputs) => {
    const cluster = inputs.catalog.clusters.find(entry => entry.defectClass === 'C09').id;

    classOf(inputs, 'C09').strikes.push({ cluster, audit: '17 November', pullRequest: 1 });
  }, /class C09, strike \d+: "audit" must be the date of the audit that found it/);
  assertPlanted((inputs) => {
    inputs.rules.notPreventable.push({ cluster: inputs.catalog.clusters[0].id });
  }, /notPreventable \d+: "reason" must be why no rule can prevent it/);
  assertPlanted((inputs) => {
    inputs.rules.classes.push({
      id: 'C18',
      name: 'Planted',
      wcag: [],
      home: 'skill',
      rule: 'A rule.',
      enforcedBy: [{ check: 'none', runs: 'none' }],
      strikes: [],
      extra: true,
    });
  }, /class C18 has an unknown field "extra"/);
});

test('the classes account for the catalog: every check a cluster is found by, and every cluster a record names', () => {
  const start = committed();
  const without = (inputs, owner, drop) => {
    classOf(inputs, owner).enforcedBy = classOf(inputs, owner).enforcedBy.filter(item => !drop(item.check));
  };

  // `grid-roles` is found by the grid's axe scan and by the docs and website scans of the pages that embed a grid.
  const gridRoles = ownerOf(start, 'grid-roles');

  assertPlanted((inputs) => {
    without(inputs, gridRoles, check => check === 'docs-axe');
  }, new RegExp(`class ${gridRoles}: its cluster "grid-roles" is found by docs-axe, which its "enforcedBy" does not`));

  // A match that lists several checks is satisfied by any one of them, and the triage run counts for none.
  const helpPanel = ownerOf(start, 'formula-help-panel-focus-stop');
  const oneLeft = plantedProblems((inputs) => {
    without(inputs, helpPanel, check => check === 'keyboard-walker');
  });

  assert.ok(!oneLeft.some(problem => problem.includes('"formula-help-panel-focus-stop"')), oneLeft.join('\n'));
  assertPlanted((inputs) => {
    without(inputs, helpPanel, check => check === 'keyboard-walker' || check === 'tree-snapshots');
  }, new RegExp(`class ${helpPanel}: its cluster "formula-help-panel-focus-stop" is found by tree-snapshots or `
    + 'keyboard-walker'));

  // A strike names a cluster of the catalog, of its own class.
  const menus = ownerOf(start, 'menu-semantics');
  const elsewhere = skillClassIds(start).find(id => id !== menus);

  assertPlanted((inputs) => {
    classOf(inputs, 'C09').strikes.push({ cluster: 'no-such-cluster', audit: '2026-11-23', pullRequest: 1 });
  }, /class C09, strike \d+ names "no-such-cluster", which tests\/a11y\/issues\.json does not hold/);
  assertPlanted((inputs) => {
    classOf(inputs, elsewhere).strikes.push({ cluster: 'menu-semantics', audit: '2026-11-23', pullRequest: 1 });
  }, new RegExp(`class ${elsewhere}, strike \\d+ names "menu-semantics", a cluster of ${menus}`));
  assertPlanted((inputs) => {
    inputs.rules.notPreventable.push({ cluster: 'no-such-cluster', reason: 'Planted.' });
  }, /notPreventable \d+ names "no-such-cluster", which tests\/a11y\/issues\.json does not hold/);

  // A site match that names its finding kinds and no check holds its class to the site check that writes them.
  for (const [cluster, check] of [['docs-focus-indicator-contrast', 'docs-focus-contrast'],
    ['docs-content-reflow', 'docs-reflow'], ['website-newsletter-label', 'website-forms']]) {
    const owner = ownerOf(start, cluster);

    assertPlanted((inputs) => {
      without(inputs, owner, listed => listed === check);

      if (classOf(inputs, owner).enforcedBy.length === 0) {
        classOf(inputs, owner).enforcedBy = [{ check: 'none', runs: 'none' }];
      }
    }, new RegExp(`class ${owner}: its cluster "${cluster}" is found by ${check}`));
  }
  // A finding kind the map does not know would let its cluster's class off, so the catalog may not name one.
  assertPlanted((inputs) => {
    clusterOf(inputs, 'docs-heading-skips').match[0].kinds = ['heading-order-planted'];
  }, /cluster "docs-heading-skips" matches the site finding kind "heading-order-planted", which SITE_FINDING_KINDS/);

  // A cluster moved to another class carries its checks' demands with it.
  const target = start.rules.classes.find(entry => entry.home !== 'record-only'
    && !entry.enforcedBy.some(item => item.check === 'pointer')).id;

  assertPlanted((inputs) => {
    clusterOf(inputs, 'drag-and-press-activation').defectClass = target;
  }, new RegExp(`class ${target}: its cluster "drag-and-press-activation" is found by pointer`));
});

test('every pointer line still points, a build rule it quotes exists, and so does the docs section', () => {
  const start = committed();
  const { file, lead } = quotedRule(start);
  const name = escapeRegExp(file.split('/').slice(-2).join('/'));

  assert.equal(Object.keys(POINTER_FILES).length, 10, 'the pointer files: eight point at the skill, two at the docs');
  assert.ok(Object.values(start.pointers).every(text => text.length > 0), 'read every pointer file');

  assertPlanted((inputs) => {
    inputs.pointers[file] = inputs.pointers[file].replace(`"${lead}"`, '"Never move the focus"');
  }, new RegExp(`${name} quotes the build rule "Never move the focus", which .*SKILL\\.md does not have`));
  // A rule renamed in the skill orphans every quote of its old lead.
  assertPlanted((inputs) => {
    inputs.skill = inputs.skill.replace(`**${lead}`, '**A renamed rule');
  }, new RegExp(`quotes the build rule "${escapeRegExp(lead)}"`));
  // A quote wrapped onto the next line is read as one, and still names its rule.
  const wrapped = plantedProblems((inputs) => {
    inputs.pointers[file] = inputs.pointers[file].replace(/(`handsontable-a11y`) skill, "/, '$1\n  skill,\n  "');
  });

  assert.ok(!wrapped.some(problem => problem.includes(file)), wrapped.join('\n'));
  assertPlanted((inputs) => {
    const pointer = '.claude/skills/visual-testing/SKILL.md';

    inputs.pointers[pointer] = inputs.pointers[pointer].replaceAll(/`handsontable-a11y`\s+skill/g, 'a11y skill');
  }, /visual-testing\/SKILL\.md does not point at the `handsontable-a11y` skill/);
  assertPlanted((inputs) => {
    const pointer = '.claude/skills/writing-docs-pages/SKILL.md';

    inputs.pointers[pointer] = inputs.pointers[pointer].replace(/"Accessible\s+pages"/, '"Accessibility"');
  }, /writing-docs-pages\/SKILL\.md does not point at `docs\/AGENTS\.md`, "Accessible pages"/);
  // The docs skills point at the section by its title, so a renamed section leaves them pointing at nothing.
  assertPlanted((inputs) => {
    inputs.homes.docs = inputs.homes.docs.replace(new RegExp(`^(## [\\d.]+) ${DOCS_SECTION}$`, 'm'), '$1 Page rules');
  }, /docs\/AGENTS\.md has no "## <number> Accessible pages" section/);
});

test('every site finding kind maps to a site check whose spec can write it', () => {
  const root = repoRoot();
  const read = file => readFileSync(path.join(root, file), 'utf8');
  // A spec writes a kind itself or through a `tests/lib` module it imports; a kind several specs can reach (the shared
  // contrast and layout modules) is mapped to the check whose criteria it evidences.
  const reachable = (spec) => {
    const text = read(`tests/a11y/sites/${spec}`);
    const modules = [...text.matchAll(/from '\.\.\/\.\.\/lib\/([^']+)'/g)].map(([, file]) => read(`tests/lib/${file}`));

    return [text, ...modules].join('\n');
  };

  for (const [kind, siteKind] of Object.entries(SITE_FINDING_KINDS)) {
    assert.ok(Object.hasOwn(SITE_CHECK_KINDS, siteKind), `${kind} maps to "${siteKind}", not a site check kind`);
    assert.ok(reachable(SITE_CHECK_KINDS[siteKind].spec).includes(`'${kind}'`),
      `${kind}: ${SITE_CHECK_KINDS[siteKind].spec} and the modules it imports never write it`);
  }

  const { catalog } = committed();
  const siteKinds = catalog.clusters.flatMap(entry => entry.match)
    .filter(match => ['docs-checks', 'website-checks'].includes(match.source)).flatMap(match => match.kinds ?? []);

  assert.ok(siteKinds.length > 30, 'the catalog matches site findings by kind');
  assert.deepEqual(siteKinds.filter(kind => !Object.hasOwn(SITE_FINDING_KINDS, kind)), []);
});
