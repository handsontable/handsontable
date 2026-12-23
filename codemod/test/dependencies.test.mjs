import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import jscodeshift from 'jscodeshift';
import { planRange } from '../src/lib/dependency-range.mjs';
import { PACKAGE_FACT, addFact, hasFactFor, registerPackageDir } from '../src/lib/facts.mjs';
import { buildPlan } from '../src/manifest.mjs';
import { run, transformFile } from '../src/runner.mjs';
import dependencies, { matchesWhen } from '../src/transforms/dependencies.mjs';
import { createRegistry } from '../src/transforms/index.mjs';

/**
 * Write a project under the OS temp directory (never inside the monorepo), run the codemod on it, and hand
 * the result and a file reader to the callback. The project has no git repository, so the run may write.
 *
 * @param {Record<string, string>} files File contents by relative path.
 * @param {object} options Options for `run()`. `from` defaults to `17.1` and `to` to `18.1`.
 * @param {(outcome: {result: object, read: (name: string) => Promise<string>, dir: string}) => Promise<void>} check
 * Assertions.
 * @returns {Promise<void>}
 */
async function migrate(files, options, check) {
  const dir = await mkdtemp(join(tmpdir(), 'codemod-deps-'));

  try {
    for (const [name, content] of Object.entries(files)) {
      await mkdir(dirname(join(dir, name)), { recursive: true });
      await writeFile(join(dir, name), content);
    }

    const result = await run({ cwd: dir, from: '17.1', to: '18.1', ...options });

    await check({ result, read: name => readFile(join(dir, name), 'utf8'), dir });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Build the text of a `package.json`.
 *
 * @param {object} value The manifest.
 * @param {string|number} [indent] JSON indent.
 * @returns {string} The text with a trailing newline.
 */
function pkg(value, indent = 2) {
  return `${JSON.stringify(value, null, indent)}\n`;
}

/**
 * Names in the `dependencies` section of a `package.json` text, in file order.
 *
 * @param {string} text The `package.json` text.
 * @returns {string[]} The names.
 */
function keysOf(text) {
  return Object.keys(JSON.parse(text).dependencies);
}

describe('planRange', () => {
  it('keeps the operator the user wrote', () => {
    assert.deepEqual(planRange('^17.0.0', '18.0.0'), { action: 'rewrite', value: '^18.0.0' });
    assert.deepEqual(planRange('~17.1.0', '18.0.0'), { action: 'rewrite', value: '~18.0.0' });
    assert.deepEqual(planRange('17.1.0', '18.0.0'), { action: 'rewrite', value: '18.0.0' });
    assert.deepEqual(planRange('^17', '18.0.0'), { action: 'rewrite', value: '^18.0.0' });
    assert.deepEqual(planRange('~17.1', '18.1.0'), { action: 'rewrite', value: '~18.1.0' });
    assert.deepEqual(planRange(' ^17.1.0 ', '18.0.0'), { action: 'rewrite', value: '^18.0.0' });
  });

  it('never lowers a range', () => {
    assert.deepEqual(planRange('^18.0.0', '18.0.0'), { action: 'keep' });
    assert.deepEqual(planRange('^18.2.0', '18.1.0'), { action: 'keep' });
    assert.deepEqual(planRange('~19.0.0', '18.1.0'), { action: 'keep' });
    assert.deepEqual(planRange('20.0.0', '18.1.0'), { action: 'keep' });
  });

  it('raises a simple range whose lowest version is below the target, and keeps a compound range that admits it', () => {
    assert.deepEqual(planRange('^18.0.0', '18.1.0'), { action: 'rewrite', value: '^18.1.0' });
    assert.deepEqual(planRange('~18.0.0', '18.1.0'), { action: 'rewrite', value: '~18.1.0' });
    assert.deepEqual(planRange('18.0.0', '18.1.0'), { action: 'rewrite', value: '18.1.0' });
    assert.deepEqual(planRange('>=17.1.0 <19', '18.1.0'), { action: 'keep' });
    assert.deepEqual(planRange('*', '18.1.0'), { action: 'keep' });
  });

  it('treats a prerelease as lower than its release', () => {
    assert.deepEqual(planRange('^18.0.0-rc5', '18.0.0'), { action: 'rewrite', value: '^18.0.0' });
    assert.deepEqual(planRange('^18.1.0-rc1', '18.0.0'), { action: 'keep' });
  });

  it('does not guess a range whose upper or exact bound is a prerelease', () => {
    for (const spec of ['>=17.0.0 <=18.0.0-rc.2', '>=17.0.0 <18.0.0-0', '>=17.0.0 <18.0.1-rc.1', '<=18.0.0-rc.2',
      '=18.0.0-beta.2', '17.1.0 - 18.0.0-rc.2', '^17.0.0 || =18.0.0-rc.1']) {
      assert.equal(planRange(spec, '18.0.0').action, 'manual', spec);
    }
  });

  it('still reads a prerelease on a lower bound, and a plain prerelease pin', () => {
    assert.deepEqual(planRange('>=18.0.0-rc.1', '18.0.0'), { action: 'keep' });
    assert.deepEqual(planRange('>=17.0.0-rc.1 <19', '18.0.0'), { action: 'keep' });
    assert.deepEqual(planRange('18.0.0-beta.2', '18.0.0'), { action: 'rewrite', value: '18.0.0' });
    assert.deepEqual(planRange('~18.0.0-rc.1', '18.0.0'), { action: 'rewrite', value: '~18.0.0' });
  });

  it('leaves a repository over ssh, an scp-style repository, and a Windows path alone', () => {
    for (const spec of ['ssh://git@host:2222/x.git', 'git+ssh://git@host/x.git#17.1.0', 'git@host:org/repo.git#17.1.0',
      'C:\\libs\\hot-16.0.0', '.\\libs\\hot', '..\\libs\\hot', '\\\\server\\share\\hot']) {
      assert.deepEqual(planRange(spec, '18.0.0'), { action: 'skip' }, spec);
    }
  });

  it('leaves sources and tags alone without a report', () => {
    for (const spec of ['workspace:*', 'workspace:^17.0.0', 'file:../handsontable', 'link:../hot', 'portal:../hot',
      'git+https://github.com/handsontable/handsontable.git', 'github:handsontable/handsontable#develop',
      'https://example.com/handsontable.tgz', 'handsontable/handsontable#semver:^17', '../hot',
      'latest', 'next', 'rc']) {
      assert.deepEqual(planRange(spec, '18.0.0'), { action: 'skip' }, spec);
    }
  });

  it('reports ranges it does not rewrite', () => {
    for (const spec of ['>=17 <18', '^17.0.0 || ^16.0.0', '17.x', '17', '17.1', '1.0.0 - 17.5.0',
      'npm:handsontable@17.0.0', 'v17.0.0', '=17.0.0', 'not a range']) {
      assert.equal(planRange(spec, '18.0.0').action, 'manual', spec);
    }
  });

  it('keeps a range that already allows the target, without a report', () => {
    for (const spec of ['>=16.0.0', '>=17.0.0', '>=17.0.0 <19', '>= 17.0.0 < 19.0.0', '^17 || ^18', '*', 'x', '', '18',
      '18.x', '1.0.0 - 19.0.0', 'npm:handsontable@^18.0.0']) {
      assert.deepEqual(planRange(spec, '18.0.0'), { action: 'keep' }, spec);
    }
  });
});

describe('ranges, overrides, and aliases in a chained run', () => {
  it('reports no entry for a peer range that already allows the target', async() => {
    const input = pkg({
      peerDependencies: { handsontable: '>=16.0.0', '@handsontable/react-wrapper': '>=17.0.0 <19' },
    });

    await migrate({ 'package.json': input }, {}, async({ result, read }) => {
      assert.equal(await read('package.json'), input);
      assert.deepEqual(result.report.entries, []);
    });
  });

  it('reports a range it cannot judge once for the whole chain', async() => {
    const input = pkg({ dependencies: { handsontable: '>=17 <18' } });

    await migrate({ 'package.json': input }, {}, async({ result }) => {
      assert.equal(result.report.entries.length, 1);
      assert.match(result.report.entries[0].message, /Set it to \^18\.1\.0 by hand/);
    });
  });

  it('reports a package that was moved twice as one change from the range the user wrote', async() => {
    const input = pkg({ dependencies: { handsontable: '^17.1.0', '@handsontable/vue3': '~17.1.0' } });

    await migrate({ 'package.json': input }, {}, async({ result }) => {
      assert.deepEqual(result.report.entries.map(entry => entry.message).sort(), [
        'Updated @handsontable/vue3 in dependencies from "~17.1.0" to "~18.1.0".',
        'Updated handsontable in dependencies from "^17.1.0" to "^18.1.0".',
      ]);
    });
  });

  it('reports pins below the target in overrides and aliases, and edits none', async() => {
    const input = pkg({
      dependencies: { handsontable: '^17.1.0', hot17: 'npm:handsontable@17.1.0', hot18: 'npm:handsontable@^18.0.0' },
      overrides: { handsontable: '17.1.0', 'some-lib': { handsontable: '^17.0.0' }, other: '1.0.0' },
      resolutions: { '**/@handsontable/vue3': '17.0.0', 'handsontable@^17.0.0': '^18.0.0' },
      pnpm: { overrides: { 'a>handsontable': '~17.1.0', handsontable: 'workspace:*' } },
    });

    await migrate({ 'package.json': input }, {}, async({ result, read }) => {
      const manual = result.report.entries.filter(entry => entry.severity === 'manual').map(entry => entry.message);

      assert.equal(manual.length, 5, manual.join('\n'));
      assert.ok(manual.some(text => text.startsWith('overrides["handsontable"] pins handsontable to "17.1.0"')));
      assert.ok(manual.some(text => text.startsWith('overrides["some-lib"].handsontable pins handsontable')));
      assert.ok(manual.some(text => text.startsWith('resolutions["**/@handsontable/vue3"] pins @handsontable/vue3')));
      assert.ok(manual.some(text => text.startsWith('pnpm.overrides["a>handsontable"] pins handsontable')));
      assert.ok(manual.some(text => text.startsWith('hot17 in dependencies is an alias of handsontable@17.1.0')));
      assert.equal(manual.filter(text => text.includes('hot18')).length, 0);

      const output = JSON.parse(await read('package.json'));

      assert.deepEqual(output.overrides, JSON.parse(input).overrides);
      assert.deepEqual(output.resolutions, JSON.parse(input).resolutions);
      assert.deepEqual(output.pnpm, JSON.parse(input).pnpm);
      assert.equal(output.dependencies.hot17, 'npm:handsontable@17.1.0');
    });
  });

  it('reports an override that installs from a repository or a URL, as it does a dependency', async() => {
    const git = 'git+https://github.com/handsontable/handsontable.git#17.1.0';
    const input = pkg({
      dependencies: { handsontable: git },
      overrides: {
        handsontable: git,
        '@handsontable/vue3': 'https://example.com/vue3.tgz',
        nested: { handsontable: git },
      },
      resolutions: { handsontable: 'github:handsontable/handsontable#17.1.0' },
      pnpm: { overrides: { handsontable: 'git@github.com:handsontable/handsontable.git' } },
    });

    await migrate({ 'package.json': input }, {}, async({ result, read }) => {
      const manual = result.report.entries.filter(entry => entry.severity === 'manual').map(entry => entry.message);
      const tail = ' installs from a repository or a URL, so the tool cannot tell its version. '
        + 'Point it at 18.1.0 by hand.';

      assert.equal(manual.length, 6, manual.join('\n'));
      assert.ok(manual.some(text => text.startsWith(`handsontable "${git}" in dependencies${tail.slice(0, -1)}`)));
      assert.ok(manual.some(text => text.startsWith(`overrides["handsontable"] pins handsontable to "${git}", which`
        + `${tail}`)));
      assert.ok(manual.some(text => text.startsWith('overrides["@handsontable/vue3"] pins @handsontable/vue3 to '
        + '"https://example.com/vue3.tgz"')));
      assert.ok(manual.some(text => text.startsWith('overrides["nested"].handsontable pins handsontable')));
      assert.ok(manual.some(text => text.startsWith('resolutions["handsontable"] pins handsontable to '
        + '"github:handsontable/handsontable#17.1.0"')));
      assert.ok(manual.some(text => text.startsWith('pnpm.overrides["handsontable"] pins handsontable to '
        + '"git@github.com:handsontable/handsontable.git"')));
      assert.equal(await read('package.json'), input);
    });
  });

  it('stays silent for an override that is a reference or a workspace link', async() => {
    const input = pkg({
      dependencies: { handsontable: '^18.1.0' },
      overrides: {
        handsontable: '$handsontable',
        '@handsontable/vue3': 'workspace:*',
        '@handsontable/react-wrapper': 'file:../x',
      },
    });

    await migrate({ 'package.json': input }, {}, async({ result }) => {
      assert.equal(result.report.entries.length, 0);
    });
  });

  it('does not call an override that points at the dependency of the project a pin', async() => {
    const input = pkg({
      dependencies: { handsontable: '^17.1.0', '@handsontable/vue3': '^17.1.0' },
      overrides: {
        'a-lib': { handsontable: '$handsontable' },
        'b-lib': { handsontable: { '.': '$handsontable' } },
        '@handsontable/vue3': '$@handsontable/vue3',
        'c-lib': { handsontable: '17.0.0' },
      },
    });

    await migrate({ 'package.json': input }, {}, async({ result }) => {
      const pins = result.report.entries.filter(entry => / pins /.test(entry.message)).map(entry => entry.message);

      assert.deepEqual(pins.map(text => text.split(' pins ')[0]), ['overrides["c-lib"].handsontable'], pins.join('\n'));
    });
  });

  it('reads a yarn path to the package and ignores a scoped package that only ends in its name', async() => {
    const input = pkg({
      dependencies: { handsontable: '^17.1.0' },
      overrides: { '@acme/handsontable': '^2.1.0', '@acme/handsontable-theme': '1.0.0' },
      resolutions: {
        'some-lib/handsontable': '17.0.0',
        '@scope/lib/handsontable@^17': '17.0.0',
        '@acme/handsontable@^2': '2.0.0',
        'some-lib/@handsontable/vue3': '17.0.0',
      },
    });

    await migrate({ 'package.json': input }, {}, async({ result }) => {
      const pins = result.report.entries.filter(entry => / pins /.test(entry.message)).map(entry => entry.message);

      assert.equal(pins.length, 3, pins.join('\n'));
      assert.ok(pins.some(text => text.startsWith('resolutions["some-lib/handsontable"] pins handsontable')));
      assert.ok(pins.some(text => text.startsWith('resolutions["@scope/lib/handsontable@^17"] pins handsontable')));
      assert.ok(pins.some(text => text
        .startsWith('resolutions["some-lib/@handsontable/vue3"] pins @handsontable/vue3')));
      assert.equal(pins.some(text => text.includes('@acme')), false, pins.join('\n'));
    });
  });

  it('names the section of a pin in the sentence that says the tool does not edit it', async() => {
    const input = pkg({
      dependencies: { handsontable: '^18.1.0' },
      overrides: { handsontable: '17.1.0' },
      resolutions: { handsontable: '17.1.0' },
      pnpm: { overrides: { handsontable: '17.1.0' } },
    });

    await migrate({ 'package.json': input }, { from: '18.1', to: '19.0' }, async({ result }) => {
      const pins = result.report.entries.filter(entry => / pins handsontable /.test(entry.message));
      const ending = section => pins.find(entry => entry.message.startsWith(`${section}[`))?.message.split('. ').pop();

      assert.equal(pins.length, 3);
      assert.equal(ending('overrides'), 'The tool does not edit overrides.');
      assert.equal(ending('resolutions'), 'The tool does not edit resolutions.');
      assert.equal(ending('pnpm.overrides'), 'The tool does not edit pnpm.overrides.');
    });

    await migrate({ 'package.json': input }, {}, async({ result }) => {
      const resolutions = result.report.entries.find(entry => entry.message.startsWith('resolutions['));

      assert.match(resolutions.message, /The tool does not edit resolutions\.$/);
    });
  });

  it('reports a repository or URL spec of handsontable, and leaves a local spec and a tag alone', async() => {
    const specs = {
      '@handsontable/vue3': 'github:handsontable/handsontable#18.1.0',
      handsontable: 'git+https://github.com/handsontable/handsontable.git#18.1.0',
      '@handsontable/react-wrapper': 'https://example.com/react-wrapper.tgz',
      '@handsontable/angular-wrapper': 'handsontable/handsontable#semver:^18.1.0',
    };
    const local = {
      '@handsontable/vue3': 'workspace:*',
      handsontable: 'file:../handsontable',
      '@handsontable/react-wrapper': 'link:../react',
      '@handsontable/angular-wrapper': 'latest',
    };

    await migrate({ 'package.json': pkg({ dependencies: specs }) }, { from: '18.1', to: '19.0' },
      async({ result, read }) => {
        const manual = result.report.entries.filter(entry => entry.severity === 'manual').map(entry => entry.message);

        assert.equal(manual.length, 4, manual.join('\n'));
        assert.ok(manual.includes('handsontable "git+https://github.com/handsontable/handsontable.git#18.1.0" in '
          + 'dependencies installs from a repository or a URL, so the tool cannot tell its version. '
          + 'Point it at 19.0.0 by hand.'));
        assert.ok(manual.some(text => text.startsWith('@handsontable/vue3 "github:handsontable/handsontable#18.1.0"')));
        assert.deepEqual(JSON.parse(await read('package.json')).dependencies, specs);
      });

    await migrate({ 'package.json': pkg({ dependencies: local }) }, { from: '18.1', to: '19.0' },
      async({ result }) => {
        assert.deepEqual(result.report.entries.filter(entry => entry.severity === 'manual'), []);
      });
  });

  it('reports a repository spec once in a run that crosses two migrations, with the last target', async() => {
    const input = pkg({ dependencies: { handsontable: 'github:handsontable/handsontable#17.1.0' } });

    await migrate({ 'package.json': input }, { from: '17.1', to: '19.0' }, async({ result }) => {
      const manual = result.report.entries.filter(entry => entry.severity === 'manual'
        && entry.message.startsWith('handsontable "github:'));

      assert.equal(manual.length, 1);
      assert.match(manual[0].message, /Point it at 19\.0\.0 by hand\.$/);
    });
  });
});

describe('the 16.x to 17.0 migration', () => {
  it('reports a legacy wrapper once in a run from 16.2, from the migration that removed it', async() => {
    const input = pkg({ dependencies: { handsontable: '^16.2.0', '@handsontable/react': '^16.2.0' } });

    await migrate({ 'package.json': input }, { from: '16.2', to: '19.0' }, async({ result, read }) => {
      const replaced = result.report.entries.filter(entry => entry.message.startsWith('@handsontable/react '));

      assert.deepEqual(replaced.map(entry => [entry.ruleId, entry.severity]), [['17.0.0/dependencies', 'manual']]);
      assert.match(replaced[0].message, /was removed in 17\.0/);
      assert.match(await read('package.json'), /"handsontable": "\^19\.0\.0"/);
      assert.match(await read('package.json'), /"@handsontable\/react": "\^16\.2\.0"/);
    });
  });

  it('still reports a legacy wrapper from 18.0 in a run that starts on 17.x', async() => {
    const input = pkg({ dependencies: { handsontable: '^17.1.0', '@handsontable/vue': '^16.2.0' } });

    await migrate({ 'package.json': input }, { from: '17.1', to: '18.0' }, async({ result }) => {
      const replaced = result.report.entries.filter(entry => entry.message.startsWith('@handsontable/vue '));

      assert.deepEqual(replaced.map(entry => entry.ruleId), ['18.0.0/dependencies']);
    });
  });

  it('parses a file that only names core-js when the 17.0 migration runs, and not otherwise', async() => {
    const files = {
      'package.json': pkg({ dependencies: { handsontable: '^17.1.0' } }),
      'src/grid.js': 'import Handsontable from \'handsontable\';\n',
      'src/p.js': '// core-js\nconst = ;\n',
    };
    const failures = result => result.report.entries.filter(entry => entry.ruleId === 'parse-error');

    await migrate(files, { from: '17.1', to: '18.0' }, async({ result }) => {
      assert.deepEqual(failures(result), []);
    });
    await migrate({ ...files, 'package.json': pkg({ dependencies: { handsontable: '^16.2.0' } }) },
      { from: '16.2', to: '17.0', only: ['17.0.0/dependency-core-js'] }, async({ result }) => {
        assert.equal(failures(result).length, 1);
      });
  });

  it('reports core-js imported by a file that holds nothing of Handsontable', async() => {
    const files = {
      'package.json': pkg({ dependencies: { handsontable: '^16.2.0' } }),
      'src/polyfills.js': 'import \'core-js/stable\';\n',
      'src/grid.js': 'import Handsontable from \'handsontable\';\n',
    };

    await migrate(files, { from: '16.2', to: '17.0', only: ['17.0.0/dependency-core-js'] }, async({ result }) => {
      assert.equal(result.report.entries.length, 1);
      assert.match(result.report.entries[0].message, /src\/polyfills\.js:1 imports it/);
    });
  });

  it('reports core-js once the code imports a module of it and package.json does not declare it', async() => {
    const grid = 'import \'core-js/stable\';\nimport Handsontable from \'handsontable\';\n';
    const missing = pkg({ dependencies: { handsontable: '^16.2.0' } });
    const declared = pkg({ dependencies: { handsontable: '^16.2.0', 'core-js': '^3.37.0' } });
    const only = ['17.0.0/dependency-core-js'];

    await migrate({ 'package.json': missing, 'src/grid.js': grid }, { from: '16.2', to: '17.0', only },
      async({ result }) => {
        assert.equal(result.report.entries.length, 1);
        const [{ message }] = result.report.entries;

        assert.match(message, /^Add core-js to your dependencies\. src\/grid\.js:1 imports it, /);
        assert.match(message, /Handsontable 16\.2\.0 shipped core-js \^3\.37\.0/);
      });
    await migrate({ 'package.json': declared, 'src/grid.js': grid }, { from: '16.2', to: '17.0', only },
      async({ result }) => {
        assert.deepEqual(result.report.entries, []);
      });
    await migrate({ 'package.json': missing, 'src/grid.js': 'import Handsontable from \'handsontable\';\n' },
      { from: '16.2', to: '17.0', only }, async({ result }) => {
        assert.deepEqual(result.report.entries, []);
      });
  });
});

describe('a spec over ssh or in scp style names a repository, and a Windows path names a folder', () => {
  it('reports the repository specs once, and edits nothing, without reading a port or a tag as the version', async() => {
    const input = pkg({
      dependencies: {
        handsontable: 'ssh://git@host:2222/handsontable.git',
        '@handsontable/react-wrapper': 'git@host:org/react-wrapper.git#17.1.0',
        '@handsontable/vue3': 'C:\\libs\\vue3-16.0.0',
      },
    });

    await migrate({ 'package.json': input }, { to: '18.0', from: '17.1' }, async({ result, read }) => {
      const manual = result.report.entries.filter(entry => entry.severity === 'manual').map(entry => entry.message);

      assert.equal(await read('package.json'), input);
      assert.equal(manual.length, 2);
      assert.ok(manual.some(text => text.startsWith('handsontable "ssh://***@host:2222/handsontable.git"')));
      assert.ok(manual.some(text => text.startsWith('@handsontable/react-wrapper "git@host:org/react-wrapper.git')));
      assert.ok(result.report.entries.every(entry => entry.ruleId !== 'below-from'));
    });
  });
});

describe('facts', () => {
  const ctxFor = (filePath, facts) => ({ filePath, facts });

  it('records a global key and a directory key', () => {
    const facts = new Set();

    addFact(ctxFor('packages/a/src/x.js', facts), 'uses-formulas');
    addFact(ctxFor('app.js', facts), 'uses-formulas');

    assert.deepEqual([...facts].sort(), ['uses-formulas', 'uses-formulas@.', 'uses-formulas@packages/a/src']);
  });

  it('gives a fact to the nearest package.json only', () => {
    const facts = new Set();

    ['package.json', 'packages/a/package.json', 'packages/b/package.json']
      .forEach(file => registerPackageDir(facts, file));
    addFact(ctxFor('packages/a/src/x.js', facts), 'uses-formulas');

    assert.equal(hasFactFor(ctxFor('packages/a/package.json', facts), 'uses-formulas'), true);
    assert.equal(hasFactFor(ctxFor('packages/b/package.json', facts), 'uses-formulas'), false);
    assert.equal(hasFactFor(ctxFor('package.json', facts), 'uses-formulas'), false);

    addFact(ctxFor('tools/y.js', facts), 'uses-formulas');
    assert.equal(hasFactFor(ctxFor('package.json', facts), 'uses-formulas'), true);
  });

  it('counts every fact below the package.json when no package directories are known', () => {
    const facts = new Set();

    addFact(ctxFor('packages/a/src/x.js', facts), 'uses-formulas');

    assert.equal(hasFactFor(ctxFor('package.json', facts), 'uses-formulas'), true);
    assert.equal(hasFactFor(ctxFor('packages/b/package.json', facts), 'uses-formulas'), false);
    assert.equal(facts.has(`${PACKAGE_FACT}@.`), false);
  });

  it('does not mix fact names that share a prefix', () => {
    const facts = new Set();

    addFact(ctxFor('a.js', facts), 'uses-formulas-extra');

    assert.equal(hasFactFor(ctxFor('package.json', facts), 'uses-formulas'), false);
  });
});

describe('matchesWhen', () => {
  const j = jscodeshift.withParser('tsx');
  const matches = (source, when) => matchesWhen(j, j(source), when);

  it('matches every import form by exact module name or a file inside it', () => {
    const sources = [
      'import numbro from \'numbro\';',
      'import \'numbro/languages/de-DE\';',
      'import type { A } from \'numbro\';',
      'export * from \'numbro\';',
      'export { a } from \'numbro/dist/x\';',
      'const n = require(\'numbro\');',
      'const n = await import(\'numbro/languages/de-DE\');',
      'import n = require(\'numbro\');',
    ];

    for (const source of sources) {
      assert.equal(matches(source, { import: 'numbro' }), true, source);
    }
  });

  it('does not match a longer name, a string, or a bare identifier', () => {
    assert.equal(matches('import a from \'numbro-extra\';', { import: 'numbro' }), false);
    assert.equal(matches('const s = \'numbro\'; foo(\'numbro\'); require(name);', { import: 'numbro' }), false);
    assert.equal(matches('import a from \'@handsontable/pikaday-x\';', { import: '@handsontable/pikaday' }), false);
    assert.equal(matches('import \'@handsontable/pikaday/css/x.css\';', { import: '@handsontable/pikaday' }), true);
  });

  it('matches an object property or a JSX attribute, optionally with a key in its value', () => {
    assert.equal(matches('new H(el, { formulas: { engine: HF } });', { property: 'formulas' }), true);
    const engine = { property: 'formulas', withKey: 'engine' };

    assert.equal(matches('new H(el, { \'formulas\': { engine: HF } });', engine), true);
    assert.equal(matches('new H(el, { formulas: true });', engine), false);
    assert.equal(matches('const x = <HotTable formulas={{ engine: HF }} />;', engine), true);
    assert.equal(matches('const x = <HotTable formulas={cfg} />;', engine), false);
    assert.equal(matches('const x = { [formulas]: 1 };', { property: 'formulas' }), false);
  });

  it('never matches an empty condition', () => {
    assert.equal(matches('import a from \'b\';', {}), false);
    assert.equal(matches('import a from \'b\';', undefined), false);
  });
});

describe('dependency rules on package.json', () => {
  it('bumps each range style and keeps the key order', async() => {
    const input = pkg({
      name: 'app',
      version: '1.0.0',
      dependencies: {
        '@handsontable/react-wrapper': '~17.1.0',
        handsontable: '^17.1.0',
        react: '^19.0.0',
      },
      devDependencies: { '@handsontable/vue3': '17.1.0' },
      scripts: { build: 'vite build' },
    });

    await migrate({ 'package.json': input }, { to: '18.0' }, async({ result, read }) => {
      assert.equal(result.exitCode, 0);
      assert.equal(await read('package.json'), pkg({
        name: 'app',
        version: '1.0.0',
        dependencies: {
          '@handsontable/react-wrapper': '~18.0.0',
          handsontable: '^18.0.0',
          react: '^19.0.0',
        },
        devDependencies: { '@handsontable/vue3': '18.0.0' },
        scripts: { build: 'vite build' },
      }));
      assert.deepEqual(result.changedFiles, ['package.json']);
    });
  });

  it('bumps an optional dependency, and only reports a peer one', async() => {
    const input = pkg({
      name: 'lib',
      peerDependencies: { handsontable: '^17.0.0' },
      optionalDependencies: { '@handsontable/angular-wrapper': '^17.0.0' },
    });

    await migrate({ 'package.json': input }, { to: '18.0' }, async({ read, result }) => {
      assert.equal(await read('package.json'), pkg({
        name: 'lib',
        peerDependencies: { handsontable: '^17.0.0' },
        optionalDependencies: { '@handsontable/angular-wrapper': '^18.0.0' },
      }));
      assert.deepEqual(result.report.entries.map(entry => entry.severity).sort(), ['changed', 'manual']);
      assert.match(result.report.entries.find(entry => entry.severity === 'manual').message,
        /^handsontable "\^17\.0\.0" in peerDependencies is below \^18\.0\.0, and the tool left it/);
    });
  });

  it('chains 17.1 to 18.1: the end state is the 18.1 target', async() => {
    const input = pkg({ dependencies: { handsontable: '^17.1.0' } });

    await migrate({ 'package.json': input }, {}, async({ result, read }) => {
      assert.equal(await read('package.json'), pkg({ dependencies: { handsontable: '^18.1.0' } }));

      const changed = result.report.entries.filter(entry => entry.severity === 'changed');

      assert.deepEqual(changed.map(entry => entry.message), [
        'Updated handsontable in dependencies from "^17.1.0" to "^18.1.0".',
      ]);
    });
  });

  it('never downgrades a range that is already at or above the target', async() => {
    const input = pkg({ dependencies: { handsontable: '^18.2.0', '@handsontable/vue3': '19.0.0' } });

    await migrate({ 'package.json': input }, {}, async({ result, read }) => {
      assert.equal(await read('package.json'), input);
      assert.deepEqual(result.changedFiles, []);
    });
  });

  it('skips local and remote sources and reports ranges it cannot rewrite', async() => {
    const skipped = pkg({
      dependencies: {
        handsontable: 'workspace:*',
        '@handsontable/vue3': 'file:../vue3',
        '@handsontable/react-wrapper': 'latest',
      },
    });

    await migrate({ 'package.json': skipped }, {}, async({ result, read }) => {
      assert.equal(await read('package.json'), skipped);
      assert.equal(result.report.entries.length, 0);
    });

    const manual = pkg({ dependencies: { handsontable: '>=17 <18', '@handsontable/vue3': '^17.0.0 || ^16.0.0' } });

    await migrate({ 'package.json': manual }, {}, async({ result, read }) => {
      assert.equal(await read('package.json'), manual);

      const entries = result.report.entries.filter(entry => entry.severity === 'manual');

      assert.equal(entries.length, 2, 'one entry per package, not one per migration step');
      assert.match(entries[0].message, /handsontable ">=17 <18" in dependencies is not a plain version range/);
    });
  });

  it('reports the old wrapper packages and names the replacement without bumping them', async() => {
    const input = pkg({
      dependencies: {
        handsontable: '^17.1.0',
        '@handsontable/react': '^16.2.0',
        '@handsontable/angular': '^16.2.0',
        '@handsontable/vue': '^16.2.0',
      },
    });

    await migrate({ 'package.json': input }, { to: '18.0' }, async({ result, read }) => {
      assert.deepEqual(JSON.parse(await read('package.json')).dependencies, {
        handsontable: '^18.0.0',
        '@handsontable/react': '^16.2.0',
        '@handsontable/angular': '^16.2.0',
        '@handsontable/vue': '^16.2.0',
      });

      const messages = result.report.entries.filter(entry => entry.severity === 'manual').map(entry => entry.message);

      assert.equal(messages.length, 3);
      const about = name => messages.find(message => message.startsWith(`${name} `));

      assert.match(about('@handsontable/react'), /@handsontable\/react-wrapper/);
      assert.match(about('@handsontable/angular'), /@handsontable\/angular-wrapper/);
      assert.match(about('@handsontable/vue'), /@handsontable\/vue3/);
    });
  });

  it('leaves a package.json without Handsontable untouched, byte for byte', async() => {
    const input = '{"name":"tool",   "dependencies":{"react":"^19.0.0"}}';

    await migrate({ 'package.json': input, 'packages/ui/package.json': input }, {}, async({ result, read }) => {
      assert.equal(await read('package.json'), input);
      assert.equal(await read('packages/ui/package.json'), input);
      assert.equal(result.report.entries.length, 0);
    });
  });

  it('keeps 2-space, 4-space, and tab indents and a missing trailing newline', async() => {
    const value = { name: 'app', dependencies: { handsontable: '^17.1.0' } };
    const next = { name: 'app', dependencies: { handsontable: '^18.1.0' } };

    for (const indent of [2, 4, '\t']) {
      await migrate({ 'package.json': pkg(value, indent) }, {}, async({ read }) => {
        assert.equal(await read('package.json'), pkg(next, indent));
      });
    }

    await migrate({ 'package.json': JSON.stringify(value, null, 2) }, {}, async({ read }) => {
      assert.equal(await read('package.json'), JSON.stringify(next, null, 2));
    });
  });

  it('keeps CRLF line endings', async() => {
    const crlf = text => text.replace(/\n/g, '\r\n');
    const input = crlf(pkg({ name: 'app', dependencies: { handsontable: '^17.1.0' } }));

    await migrate({ 'package.json': input }, {}, async({ read }) => {
      assert.equal(await read('package.json'), crlf(pkg({ name: 'app', dependencies: { handsontable: '^18.1.0' } })));
    });
  });

  it('is idempotent: a second run changes nothing', async() => {
    const files = {
      'package.json': pkg({ dependencies: { handsontable: '^17.1.0' } }),
      'src/app.js': 'import Handsontable from \'handsontable\';\nimport { HyperFormula } from \'hyperformula\';\n',
    };

    await migrate(files, {}, async({ dir, result }) => {
      assert.deepEqual(result.changedFiles, ['package.json']);

      const again = await run({ cwd: dir, from: '17.1', to: '18.1' });

      assert.deepEqual(again.changedFiles, []);
    });
  });

  it('shows a diff and writes nothing on a dry run', async() => {
    const input = pkg({ dependencies: { handsontable: '^17.1.0' } });

    await migrate({ 'package.json': input }, { dryRun: true }, async({ result, read }) => {
      assert.equal(await read('package.json'), input);
      assert.deepEqual(result.changedFiles, ['package.json']);
      assert.match(result.diffs[0].diff, /-\s+"handsontable": "\^17\.1\.0"/);
      assert.match(result.diffs[0].diff, /\+\s+"handsontable": "\^18\.1\.0"/);
    });
  });
});

describe('the phase 1 scan of a phase 2 module', () => {
  const plan = buildPlan([{ version: '18.0.0', rules: [{ id: '18.0.0/d', kind: 'dependency' }] }]);

  /**
   * Build a registry with a recording phase 2 module.
   *
   * @param {object[]} calls Receives `{ fileKind, phase }` for every call.
   * @param {object} [scan] The module's `scan` field.
   * @returns {object} The registry.
   */
  function recorder(calls, scan) {
    return createRegistry([{
      kinds: ['dependency'],
      fileKinds: ['json'],
      scan,
      apply: ctx => calls.push({ fileKind: ctx.fileKind, path: ctx.filePath }),
    }]);
  }

  it('calls a module without `scan` in phase 2 only', async() => {
    const calls = [];
    const registry = recorder(calls);

    const skipped = await transformFile({ filePath: 'a.js', source: 'handsontable', plan, registry });

    assert.equal(skipped.skipped, 'no-transform');
    await transformFile({ filePath: 'package.json', source: '{"handsontable":1}', plan, registry, phase: 1 });
    assert.deepEqual(calls, []);

    await transformFile({ filePath: 'package.json', source: '{"handsontable":1}', plan, registry, phase: 2 });
    assert.deepEqual(calls, [{ fileKind: 'json', path: 'package.json' }]);
  });

  it('calls a module with `scan` in phase 1 on the scan kinds only, and in phase 2 on its own kinds', async() => {
    const calls = [];
    const registry = recorder(calls, { fileKinds: ['js'] });

    await transformFile({ filePath: 'a.js', source: 'import \'handsontable\';', plan, registry, phase: 1 });
    await transformFile({ filePath: 'package.json', source: '{"handsontable":1}', plan, registry, phase: 1 });
    await transformFile({ filePath: 'a.js', source: 'import \'handsontable\';', plan, registry, phase: 2 });
    assert.deepEqual(calls, [{ fileKind: 'js', path: 'a.js' }]);

    await transformFile({ filePath: 'package.json', source: '{"handsontable":1}', plan, registry, phase: 2 });
    assert.deepEqual(calls.at(-1), { fileKind: 'json', path: 'package.json' });
  });

  it('uses the scan precheck instead of the adapter precheck in phase 1', async() => {
    const calls = [];
    const registry = recorder(calls, { fileKinds: ['js'], precheck: /moment/ });

    await transformFile({ filePath: 'a.js', source: 'import \'handsontable\';', plan, registry });
    assert.deepEqual(calls, []);

    await transformFile({ filePath: 'b.js', source: 'import \'moment\';', plan, registry });
    assert.deepEqual(calls, [{ fileKind: 'js', path: 'b.js' }]);
  });
});

describe('adding HyperFormula', () => {
  const app = 'import Handsontable from \'handsontable\';\nimport { HyperFormula } from \'hyperformula\';\n'
    + 'new Handsontable(el, { formulas: { engine: HyperFormula } });\n';

  it('adds it, in alphabetical order, when the project uses formulas', async() => {
    const input = pkg({ dependencies: { handsontable: '^17.1.0', react: '^19.0.0' } });

    await migrate({ 'package.json': input, 'src/app.js': app }, { to: '18.0' }, async({ result, read }) => {
      assert.deepEqual(JSON.parse(await read('package.json')).dependencies, {
        handsontable: '^18.0.0',
        hyperformula: '^3.0.0',
        react: '^19.0.0',
      });
      assert.deepEqual(keysOf(await read('package.json')), ['handsontable', 'hyperformula', 'react']);

      const added = result.report.entries.find(entry => entry.ruleId === '18.0.0/dependency-hyperformula');

      assert.equal(added.severity, 'changed');
      assert.match(added.guideUrl, /#install-hyperformula-separately$/);
    });
  });

  it('appends it when the section is not sorted', async() => {
    const input = pkg({ dependencies: { react: '^19.0.0', handsontable: '^17.1.0' } });

    await migrate({ 'package.json': input, 'src/app.js': app }, { to: '18.0' }, async({ read }) => {
      assert.deepEqual(keysOf(await read('package.json')), ['react', 'handsontable', 'hyperformula']);
    });
  });

  it('adds it for a formulas option alone, a require() call, or a JSX attribute', async() => {
    const sources = {
      option: 'import H from \'handsontable\';\nnew H(el, { formulas: { engine: window.HyperFormula } });\n',
      require: 'const H = require(\'handsontable\');\nconst { HyperFormula } = require(\'hyperformula\');\n',
      jsx: 'import { HotTable } from \'@handsontable/react-wrapper\';\n'
        + 'export default () => <HotTable formulas={{ engine: hf }} />;\n',
    };

    for (const [name, source] of Object.entries(sources)) {
      await migrate({
        'package.json': pkg({ dependencies: { handsontable: '^17.1.0' } }),
        [`src/${name}.${name === 'jsx' ? 'jsx' : 'js'}`]: source,
      }, { to: '18.0' }, async({ read }) => {
        assert.equal(JSON.parse(await read('package.json')).dependencies.hyperformula, '^3.0.0', name);
      });
    }
  });

  it('does not add it when the project has no formulas', async() => {
    const input = pkg({ dependencies: { handsontable: '^17.1.0' } });
    const source = 'import Handsontable from \'handsontable\';\nnew Handsontable(el, { formulas: true, data: [] });\n';

    await migrate({ 'package.json': input, 'src/app.js': source }, { to: '18.0' }, async({ read }) => {
      assert.equal(JSON.parse(await read('package.json')).dependencies.hyperformula, undefined);
    });
  });

  it('does not add it when it is already declared in any section', async() => {
    for (const section of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      const input = pkg({ dependencies: { handsontable: '^18.0.0' }, [section]: { hyperformula: '^3.4.0' } });

      await migrate({ 'package.json': input, 'src/app.js': app }, { to: '18.0' }, async({ result, read }) => {
        assert.equal(await read('package.json'), input, section);
        assert.equal(result.report.entries.length, 0, section);
      });
    }
  });

  it('adds it to the project that uses formulas and not to its sibling in a monorepo', async() => {
    const manifest = pkg({ dependencies: { handsontable: '^17.1.0' } });

    await migrate({
      'package.json': pkg({ name: 'root', private: true }),
      'packages/a/package.json': manifest,
      'packages/a/src/grid.js': app,
      'packages/b/package.json': manifest,
      'packages/b/src/grid.js': 'import Handsontable from \'handsontable\';\nnew Handsontable(el, {});\n',
    }, { to: '18.0' }, async({ read }) => {
      assert.equal(JSON.parse(await read('packages/a/package.json')).dependencies.hyperformula, '^3.0.0');
      assert.equal(JSON.parse(await read('packages/b/package.json')).dependencies.hyperformula, undefined);
      assert.equal(await read('package.json'), pkg({ name: 'root', private: true }));
    });
  });

  it('reports instead of adding it when a package.json above declares a range that does not allow it', async() => {
    const manifest = pkg({ dependencies: { handsontable: '^17.1.0' } });

    for (const section of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      await migrate({
        'package.json': pkg({ name: 'root', private: true, [section]: { hyperformula: '^2.7.0' } }),
        'packages/b/package.json': manifest,
        'packages/b/src/grid.js': app,
      }, { to: '18.0' }, async({ result, read }) => {
        const entry = result.report.entries.find(item => item.ruleId === '18.0.0/dependency-hyperformula');

        assert.equal(JSON.parse(await read('packages/b/package.json')).dependencies.hyperformula, undefined, section);
        assert.equal(entry.severity, 'manual', section);
        assert.match(entry.message,
          /^Update hyperformula in package\.json to \^3\.0\.0\. It is declared there as "\^2\.7\.0"/);
        assert.equal(entry.file, 'packages/b/package.json');
        assert.equal(await read('package.json'),
          pkg({ name: 'root', private: true, [section]: { hyperformula: '^2.7.0' } }));
      });
    }
  });

  it('reads a package.json above that starts with a byte order mark, as npm does', async() => {
    const manifest = pkg({ dependencies: { handsontable: '^17.1.0' } });
    const root = Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]),
      Buffer.from(pkg({ name: 'root', private: true, devDependencies: { hyperformula: '^2.7.0' } }))]);

    await migrate({
      'package.json': root,
      'packages/b/package.json': manifest,
      'packages/b/src/grid.js': app,
    }, { to: '18.0' }, async({ result, read }) => {
      const entry = result.report.entries.find(item => item.ruleId === '18.0.0/dependency-hyperformula');

      assert.equal(JSON.parse(await read('packages/b/package.json')).dependencies.hyperformula, undefined);
      assert.match(entry.message,
        /^Update hyperformula in package\.json to \^3\.0\.0\. It is declared there as "\^2\.7\.0"/);
    });
  });

  it('reports a package.json above that it cannot read, and adds nothing, because it may declare the package',
    async() => {
      const manifest = pkg({ dependencies: { handsontable: '^17.1.0' } });
      const unreadable = {
        'invalid JSON': Buffer.from('{ "name": "root", '),
        'not UTF-8': Buffer.from([0x7B, 0x22, 0xFF, 0x22, 0x7D]),
        'not an object': Buffer.from('[]'),
      };

      for (const [label, content] of Object.entries(unreadable)) {
        await migrate({
          'package.json': content,
          'packages/b/package.json': manifest,
          'packages/b/src/grid.js': app,
        }, { to: '18.0', allowDirty: true }, async({ result, read }) => {
          const entry = result.report.entries.find(item => item.ruleId === '18.0.0/dependency-hyperformula');

          assert.equal(JSON.parse(await read('packages/b/package.json')).dependencies.hyperformula, undefined, label);
          assert.equal(entry.severity, 'manual', label);
          assert.match(entry.message, /^Check hyperformula in package\.json: the tool could not read it as JSON/,
            label);
          assert.equal(entry.file, 'packages/b/package.json', label);
        });
      }
    });

  it('adds it when the package.json above that it cannot read sits above one that declares it compatibly', async() => {
    const manifest = pkg({ dependencies: { handsontable: '^17.1.0' } });

    await migrate({
      'package.json': Buffer.from('{ "name": "root", '),
      'packages/package.json': pkg({ name: 'group', devDependencies: { hyperformula: '^3.4.0' } }),
      'packages/b/package.json': manifest,
      'packages/b/src/grid.js': app,
    }, { to: '18.0' }, async({ read }) => {
      assert.equal(JSON.parse(await read('packages/b/package.json')).dependencies.hyperformula, '^3.0.0');
    });
  });

  it('reports for a declaration that names no version, and takes the nearest package.json that declares it', async() => {
    const manifest = pkg({ dependencies: { handsontable: '^17.1.0' } });

    for (const range of ['catalog:', 'workspace:*', 'file:../h', '<3', '2', '~2.9']) {
      await migrate({
        'package.json': pkg({ name: 'root', devDependencies: { hyperformula: range } }),
        'packages/b/package.json': manifest,
        'packages/b/src/grid.js': app,
      }, { to: '18.0' }, async({ result }) => {
        assert.match(result.report.entries.find(item => item.ruleId === '18.0.0/dependency-hyperformula').message,
          new RegExp(`declared there as "${range.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`));
      });
    }

    await migrate({
      'package.json': pkg({ name: 'root', devDependencies: { hyperformula: '^2.7.0' } }),
      'packages/package.json': pkg({ name: 'group', devDependencies: { hyperformula: '^2.9.0' } }),
      'packages/b/package.json': manifest,
      'packages/b/src/grid.js': app,
    }, { to: '18.0' }, async({ result }) => {
      assert.match(result.report.entries.find(item => item.ruleId === '18.0.0/dependency-hyperformula').message,
        /in packages\/package\.json to \^3\.0\.0\. It is declared there as "\^2\.9\.0"/);
    });
  });

  it('still adds it when a package.json above declares a range that allows it, or none declares it', async() => {
    const manifest = pkg({ dependencies: { handsontable: '^17.1.0' } });

    for (const above of [{ hyperformula: '^3.4.0' }, { hyperformula: '~3.0.5' }, { hyperformula: '>=2.0.0' },
      { hyperformula: '>=3' }, { other: '^1.0.0' }]) {
      await migrate({
        'package.json': pkg({ name: 'root', devDependencies: above }),
        'packages/b/package.json': manifest,
        'packages/b/src/grid.js': app,
      }, { to: '18.0' }, async({ read }) => {
        assert.equal(JSON.parse(await read('packages/b/package.json')).dependencies.hyperformula, '^3.0.0',
          JSON.stringify(above));
      });
    }
  });

  it('does not read a package.json that sits beside it or below it', async() => {
    await migrate({
      'package.json': pkg({ name: 'root', private: true }),
      'packages/a/package.json': pkg({ name: 'a', dependencies: { handsontable: '^17.1.0' } }),
      'packages/a/src/grid.js': app,
      'packages/a/inner/package.json': pkg({ name: 'inner', devDependencies: { hyperformula: '^2.7.0' } }),
      'packages/c/package.json': pkg({ name: 'c', devDependencies: { hyperformula: '^2.7.0' } }),
    }, { to: '18.0' }, async({ read }) => {
      assert.equal(JSON.parse(await read('packages/a/package.json')).dependencies.hyperformula, '^3.0.0');
    });
  });

  it('credits a root package.json with its own files only, not those of a nested package', async() => {
    await migrate({
      'package.json': pkg({ dependencies: { handsontable: '^17.1.0' } }),
      'src/grid.js': 'import Handsontable from \'handsontable\';\n',
      'packages/a/package.json': pkg({ name: 'a' }),
      'packages/a/src/grid.js': app,
    }, { to: '18.0' }, async({ read }) => {
      assert.equal(JSON.parse(await read('package.json')).dependencies.hyperformula, undefined);
    });
  });

  it('puts it next to Handsontable in devDependencies, and reports a peer-only host', async() => {
    await migrate({
      'package.json': pkg({ name: 'app', devDependencies: { handsontable: '^17.1.0' } }),
      'src/app.js': app,
    }, { to: '18.0' }, async({ read }) => {
      assert.deepEqual(JSON.parse(await read('package.json')).devDependencies, {
        handsontable: '^18.0.0',
        hyperformula: '^3.0.0',
      });
      assert.equal(JSON.parse(await read('package.json')).dependencies, undefined);
    });

    await migrate({
      'package.json': pkg({ name: 'lib', peerDependencies: { handsontable: '^17.1.0' } }),
      'src/app.js': app,
    }, { to: '18.0' }, async({ result, read }) => {
      assert.equal(JSON.parse(await read('package.json')).dependencies, undefined);
      assert.ok(result.report.entries
        .some(entry => entry.severity === 'manual' && /Add hyperformula@\^3\.0\.0/.test(entry.message)));
    });
  });

  it('creates the dependencies section before devDependencies when the host is only optional', async() => {
    await migrate({
      'package.json': pkg({
        name: 'app',
        optionalDependencies: { handsontable: '^17.1.0' },
        devDependencies: { vite: '^6.0.0' },
      }),
      'src/app.js': app,
    }, { to: '18.0' }, async({ read }) => {
      assert.deepEqual(Object.keys(JSON.parse(await read('package.json'))), [
        'name', 'optionalDependencies', 'dependencies', 'devDependencies',
      ]);
    });
  });

  it('adds it for a project that lists only a wrapper package', async() => {
    await migrate({
      'package.json': pkg({ dependencies: { '@handsontable/react-wrapper': '^17.1.0' } }),
      'src/app.js': app,
    }, { to: '18.0' }, async({ read }) => {
      assert.deepEqual(JSON.parse(await read('package.json')).dependencies, {
        '@handsontable/react-wrapper': '^18.0.0',
        hyperformula: '^3.0.0',
      });
    });
  });

  it('scans TypeScript files', async() => {
    await migrate({
      'package.json': pkg({ dependencies: { handsontable: '^17.1.0' } }),
      'src/app.ts': 'import Handsontable from \'handsontable\';\n'
        + 'import type { HyperFormula } from \'hyperformula\';\nlet n: number = 1;\n',
    }, { to: '18.0' }, async({ read }) => {
      assert.equal(JSON.parse(await read('package.json')).dependencies.hyperformula, '^3.0.0');
    });
  });
});

describe('reportMissing and reportPresent', () => {
  const rule = fields => ({ id: 'x/r', kind: 'dependency', version: 'x', safe: false, guideUrl: null, ...fields });

  /**
   * Run one rule over a package.json in phase 2.
   *
   * @param {object} dependencyRule The rule.
   * @param {object} manifest The manifest.
   * @param {string[]} [facts] Facts present before the run.
   * @returns {Promise<string[]>} The messages of the report entries.
   */
  async function messages(dependencyRule, manifest, facts = []) {
    const plan = {
      versions: [{ version: 'x', rules: [dependencyRule] }],
      rulesById: new Map([[dependencyRule.id, dependencyRule]]),
    };
    const result = await transformFile({
      filePath: 'package.json',
      source: pkg({ name: 'handsontable-app', ...manifest }),
      plan,
      phase: 2,
      facts: new Set(facts),
    });

    return result.entries.map(entry => entry.message);
  }

  it('reportPresent reports a declared package, with an optional fact and host condition', async() => {
    const present = rule({
      reportPresent: [{ name: 'moment', message: 'Drop moment.', onlyIfDependsOn: 'handsontable' }],
    });
    const gated = rule({ reportPresent: [{ name: 'moment', message: 'Drop moment.', whenFact: 'imports-moment' }] });
    const declared = { dependencies: { handsontable: '^17.1.0', moment: '^2' } };

    assert.deepEqual(await messages(present, declared), ['Drop moment.']);
    assert.deepEqual(await messages(present, { dependencies: { moment: '^2' } }), []);
    assert.deepEqual(await messages(present, { dependencies: { handsontable: '^17.1.0' } }), []);
    assert.deepEqual(await messages(gated, declared), []);
    assert.deepEqual(await messages(gated, declared, ['imports-moment@.']), ['Drop moment.']);
  });

  it('reportPresent leaves out a package whose every range can resolve to unlessRange', async() => {
    const present = rule({ reportPresent: [{ name: 'hyperformula', message: 'Raise it.', unlessRange: '^3.0.0' }] });
    const reported = async sections => (await messages(present, sections)).length === 1;

    for (const range of ['^3.0.0', '^3.1.0', '~3.2.0', '3.0.1', '>=2.0.0', '^2.6.2 || ^3.0.0', '*',
      'npm:hyperformula@^3']) {
      assert.equal(await reported({ dependencies: { hyperformula: range } }), false, range);
    }
    for (const range of ['^2.6.2', '2.x', '>=2 <3', '^4.0.0', 'latest', 'catalog:', 'workspace:*',
      'github:handsontable/hyperformula#3.0.0', 'npm:hyperformula@^2']) {
      assert.equal(await reported({ dependencies: { hyperformula: range } }), true, range);
    }
    assert.equal(await reported({
      dependencies: { hyperformula: '^3.0.0' },
      peerDependencies: { hyperformula: '^2.6.2' },
    }), true);

    const orLater = rule({ reportPresent: [{ name: 'hyperformula', message: 'Raise it.', unlessRange: '>=3.0.0' }] });

    for (const [range, count] of [['^4.0.0', 0], ['^3.1.0', 0], ['^2.6.2 || ^3.0.0', 0], ['^2.6.2', 1], ['<3', 1]]) {
      assert.equal((await messages(orLater, { dependencies: { hyperformula: range } })).length, count, range);
    }
  });

  it('reportPresent stays quiet when phase 1 found the fact named by unlessFact', async() => {
    const present = rule({
      reportPresent: [{ name: '@handsontable/react', message: 'Register the modules.', unlessFact: 'registers-all' }],
    });
    const declared = { dependencies: { '@handsontable/react': '^11.0.0' } };

    assert.deepEqual(await messages(present, declared), ['Register the modules.']);
    assert.deepEqual(await messages(present, declared, ['registers-all@.']), []);
    assert.deepEqual(await messages(present, declared, ['registers-all@src']), []);
    // A fact of a nested package belongs to that package.
    assert.deepEqual(await messages(present, declared, ['registers-all@packages/a/src', 'package-json@packages/a',
      'package-json@.']), ['Register the modules.']);
  });

  it('reports two reportPresent items with one mergeKey once, with the text of the later migration', async() => {
    const item = (id, message, mergeKey) => ({
      ...rule({ reportPresent: [{ name: 'hyperformula', message, ...(mergeKey ? { mergeKey } : {}) }] }), id,
    });
    const reported = async(key) => {
      const rules = [item('1.0.0/hf', 'Raise it to 2.', key), item('2.0.0/hf', 'Raise it to 3.', key)];
      const result = await transformFile({
        filePath: 'package.json',
        source: pkg({ name: 'handsontable-app', dependencies: { hyperformula: '^1.0.0' } }),
        plan: {
          versions: rules.map(entry => ({ version: entry.id.split('/')[0], rules: [entry] })),
          rulesById: new Map(rules.map(entry => [entry.id, entry])),
        },
        phase: 2,
        facts: new Set(),
      });

      return result.entries.map(entry => [entry.ruleId, entry.message]);
    };

    assert.deepEqual(await reported('present:hyperformula'), [['2.0.0/hf', 'Raise it to 3.']]);
    assert.deepEqual(await reported(null), [['1.0.0/hf', 'Raise it to 2.'], ['2.0.0/hf', 'Raise it to 3.']]);
  });

  it('reportMissing reports a package that is not declared', async() => {
    const missing = rule({ reportMissing: [{ name: 'numbro', message: 'Add numbro.' }] });

    assert.deepEqual(await messages(missing, { dependencies: {} }), ['Add numbro.']);
    assert.deepEqual(await messages(missing, { dependencies: { numbro: '^2' } }), []);
  });

  it('validates the items of every list when the manifests load', () => {
    const problems = fields => createRegistry([dependencies]).validate(rule(fields));

    assert.deepEqual(problems({ reportPresent: [{ name: 'a', message: 'm' }] }), []);
    assert.match(problems({ reportPresent: [{ name: 'a' }] })[0], /"reportPresent\[0\]\.message" must be a string/);
    assert.deepEqual(problems({ reportPresent: [{ name: 'a', message: 'm', unlessRange: '^3' }] }), []);
    assert.match(problems({ reportPresent: [{ name: 'a', message: 'm', unlessRange: 3 }] })[0],
      /"reportPresent\[0\]\.unlessRange" must be a range/);
    assert.match(problems({ reportMissing: [{ name: 'a', unlessRange: '^3' }] })[0],
      /"reportMissing\[0\]\.unlessRange" must be a range/);

    for (const field of ['unlessFact', 'mergeKey']) {
      assert.deepEqual(problems({ reportPresent: [{ name: 'a', message: 'm', [field]: 'x' }] }), []);

      for (const [list, value] of [['reportPresent', ''], ['reportPresent', 1], ['reportMissing', 'x']]) {
        const [problem] = problems({ [list]: [{ name: 'a', message: 'm', [field]: value }] });

        assert.ok(problem?.includes(`"${list}[0].${field}" must be a name in a reportPresent item`), problem);
      }
    }
    for (const when of [{ registersAllModules: false }, { registersAllModules: 'yes' }]) {
      assert.match(problems({ facts: [{ name: 'a', when }] })[0],
        /"facts\[0\]\.when\.registersAllModules" must be true/);
    }
    assert.deepEqual(problems({ facts: [{ name: 'a', when: { registersAllModules: true } }] }), []);
    assert.match(problems({ reportMissing: [{ message: 'm' }] })[0], /"reportMissing\[0\]\.name" must be a string/);
    assert.match(problems({ add: [{ name: 'a' }] })[0], /"add\[0\]\.range" must be a string/);
    assert.deepEqual(problems({ add: [{ name: 'a', range: '^1', onlyIfDependsOn: 'handsontable' }] }), []);
    assert.deepEqual(problems({ add: [{ name: 'a', range: '^1', onlyIfDependsOn: ['handsontable', 'x'] }] }), []);
    assert.deepEqual(problems({ reportMissing: [{ name: 'a' }] }), []);
    assert.match(problems({ reportOnly: [{ name: 'a' }] })[0], /"reportOnly" is now "reportMissing"/);
  });

  it('wants onlyIfDependsOn on an add item, because it picks the section, and a valid one wherever it is set', () => {
    const problems = fields => createRegistry([dependencies]).validate(rule(fields));

    for (const onlyIfDependsOn of [undefined, '', [], [''], [1], 1, null]) {
      assert.match(problems({ add: [{ name: 'a', range: '^1', onlyIfDependsOn }] })[0],
        /"add\[0\]\.onlyIfDependsOn" must be a package name or a non-empty list/, JSON.stringify(onlyIfDependsOn));
    }

    for (const list of ['reportMissing', 'reportPresent']) {
      const [problem] = problems({ [list]: [{ name: 'a', message: 'm', onlyIfDependsOn: [] }] });

      assert.ok(problem.includes(`"${list}[0].onlyIfDependsOn" must be`), problem);
    }
  });
});

describe('the registersAllModules fact', () => {
  const rule = {
    id: 'x/r',
    kind: 'dependency',
    version: 'x',
    safe: false,
    guideUrl: null,
    facts: [{ name: 'registers-all', when: { registersAllModules: true } }],
  };
  const found = async(source, filePath = 'src/app.ts') => {
    const facts = new Set();
    const { entries } = await transformFile({
      filePath,
      source,
      plan: { versions: [{ version: 'x', rules: [rule] }], rulesById: new Map([[rule.id, rule]]) },
      phase: 1,
      facts,
    });

    assert.deepEqual(entries, []);

    return facts.has('registers-all');
  };

  it('is not set by a test or a story, because the application never loads it', async() => {
    const source = 'import Handsontable from \'handsontable\';\n\nconsole.log(Handsontable.version);\n';

    assert.equal(await found(source, 'src/latest.ts'), true);

    for (const file of ['src/Grid.test.js', 'src/grid.spec.ts', 'src/__tests__/grid.js', 'tests/grid.js',
      'cypress/grid.js', 'src/Grid.stories.tsx', 'test.js', 'src/tests.ts', 'src/spec.js', 'src/setupTests.js',
      'src/setup-tests.ts', 'jest.setup.js', 'vitest.setup.mts']) {
      assert.equal(await found(source, file), false, file);
    }

    for (const file of ['src/latest.js', 'src/contest.js', 'src/testimonials.js', 'src/inspect.js', 'src/setup.js']) {
      assert.equal(await found(source, file), true, file);
    }
  });

  it('is set by registerAllModules() of Handsontable and by a load of the full package', async() => {
    for (const source of [
      'import { registerAllModules } from \'handsontable/registry\';\nregisterAllModules();\n',
      'import { registerAllModules as all } from \'handsontable/registry\';\nall();\n',
      'import * as registry from \'handsontable/registry\';\nregistry.registerAllModules();\n',
      'const { registerAllModules } = require(\'handsontable/registry\');\nregisterAllModules();\n',
      'import \'handsontable\';\n',
      'const Handsontable = require(\'handsontable\');\n',
      'import Handsontable from \'handsontable\';\nHandsontable.renderers.registerRenderer(\'x\', () => {});\n',
    ]) {
      assert.equal(await found(source), true, source);
    }
    assert.equal(await found('<script>\nimport { registerAllModules } from \'handsontable/registry\';\n'
      + 'registerAllModules();\n</script>\n', 'src/App.vue'), true);
  });

  it('is not set by a call that registers a part of the modules, or by a type', async() => {
    for (const source of [
      'import { registerAllPlugins } from \'handsontable/plugins\';\nregisterAllPlugins();\n',
      'import { registerLanguageDictionary, deDE } from \'handsontable/i18n\';\nregisterLanguageDictionary(deDE);\n',
      'import { registerRenderer } from \'handsontable/renderers\';\nregisterRenderer(\'x\', () => {});\n',
      'import { registerPlugin, Filters } from \'handsontable/plugins\';\nregisterPlugin(Filters);\n',
      'import type Handsontable from \'handsontable\';\nlet a: Handsontable.GridSettings;\n',
      'import Handsontable from \'handsontable\';\nlet a: Handsontable.GridSettings;\n',
      'import Handsontable from \'handsontable/base\';\nnew Handsontable(el, {});\n',
      'import \'handsontable/dist/handsontable.full.css\';\n',
      'import { registerAllModules } from \'./handsontable-setup\';\nregisterAllModules();\n',
      '// registerAllModules() of handsontable/registry\n',
    ]) {
      assert.equal(await found(source), false, source);
    }
  });
});

describe('reporting packages Handsontable no longer installs', () => {
  const importAll = [
    'import Handsontable from \'handsontable\';',
    'import numbro from \'numbro\';',
    'import \'numbro/languages/de-DE\';',
    'import moment from \'moment\';',
    'import Pikaday from \'@handsontable/pikaday\';',
    'import DOMPurify from \'dompurify\';',
    '',
  ].join('\n');

  it('reports each imported package that the package.json does not declare, and adds nothing', async() => {
    const input = pkg({ dependencies: { handsontable: '^17.1.0' } });

    await migrate({ 'package.json': input, 'src/app.js': importAll }, { to: '18.0' }, async({ result, read }) => {
      assert.deepEqual(Object.keys(JSON.parse(await read('package.json')).dependencies), ['handsontable']);

      const messages = result.report.entries.filter(entry => entry.severity === 'manual').map(entry => entry.message);

      // The file and line of the first import, and the range Handsontable 17.1.0 shipped. No hedge.
      const expected = [
        ['@handsontable/pikaday', 'src/app.js:5', '^1.0.0'],
        ['dompurify', 'src/app.js:6', '^3.1.7'],
        ['moment', 'src/app.js:4', '2.30.1'],
        ['numbro', 'src/app.js:2', '2.5.0'],
      ].map(([name, site, range]) => `Add ${name} to your dependencies. ${site} imports it, and Handsontable no `
        + `longer installs it. Handsontable 17.1.0 shipped ${name} ${range}, so that range is a safe start. `
        + 'The tool never adds it.');

      assert.deepEqual(messages.sort(), expected.sort());
      assert.equal(messages.some(message => /if you still import/.test(message)), false);
    });
  });

  it('names the first importing file, not a later one', async() => {
    await migrate({
      'package.json': pkg({ dependencies: { handsontable: '^17.1.0' } }),
      'src/a.js': 'import Handsontable from \'handsontable\';\n\nimport numbro from \'numbro\';\n',
      'src/b.js': 'import numbro from \'numbro\';\n',
    }, { to: '18.0' }, async({ result }) => {
      const [entry] = result.report.entries.filter(item => item.severity === 'manual');

      assert.match(entry.message, /^Add numbro to your dependencies\. src\/a\.js:3 imports it, /);
    });
  });

  it('links each report to its own guide section', async() => {
    await migrate({
      'package.json': pkg({ dependencies: { handsontable: '^17.1.0' } }),
      'src/app.js': importAll,
    }, { to: '18.0' }, async({ result }) => {
      const anchor = (name) => {
        const entry = result.report.entries.find(item => item.message.startsWith(`Add ${name} `));

        return entry.guideUrl.split('#')[1];
      };

      assert.equal(anchor('numbro'), 'migrate-numeric-format-from-numbrojs-pattern-and-culture-to-intlnumberformat');
      assert.equal(anchor('moment'), 'migrate-date-and-time-cells-to-iso-8601-format');
      assert.equal(anchor('@handsontable/pikaday'), 'migrate-date-and-time-cells-to-iso-8601-format');
      assert.equal(anchor('dompurify'), 'replace-built-in-dompurify-with-a-custom-sanitizer');
    });
  });

  it('stays quiet when the package is declared or never imported', async() => {
    const declared = pkg({
      dependencies: {
        handsontable: '^18.0.0',
        moment: '^2.30.1',
        numbro: '2.5.0',
        dompurify: '^3.1.7',
        '@handsontable/pikaday': '^1.0.0',
      },
    });

    await migrate({ 'package.json': declared, 'src/app.js': importAll }, { to: '18.0' }, async({ result }) => {
      assert.equal(result.report.entries.length, 0);
    });

    await migrate({
      'package.json': pkg({ dependencies: { handsontable: '^18.0.0' } }),
      'src/app.js': 'import Handsontable from \'handsontable\';\nconst moment = \'a moment\';\n',
    }, { to: '18.0' }, async({ result }) => {
      assert.equal(result.report.entries.length, 0);
    });
  });

  it('finds an import in a file that never names Handsontable', async() => {
    await migrate({
      'package.json': pkg({ dependencies: { handsontable: '^18.0.0' } }),
      'src/dates.js': 'import moment from \'moment\';\nexport const day = () => moment().format();\n',
    }, { to: '18.0' }, async({ result }) => {
      assert.equal(result.report.entries.filter(entry => entry.message.startsWith('Add moment ')).length, 1);
    });
  });

  it('does not report a project that does not use Handsontable', async() => {
    await migrate({
      'package.json': pkg({ dependencies: { react: '^19.0.0' } }),
      'src/dates.js': 'import moment from \'moment\';\n',
    }, { to: '18.0' }, async({ result }) => {
      assert.equal(result.report.entries.length, 0);
    });
  });

  it('reports an entry on every run, but writes nothing the second time', async() => {
    await migrate({
      'package.json': pkg({ dependencies: { handsontable: '^17.1.0' } }),
      'src/app.js': importAll,
    }, { to: '18.0' }, async({ dir }) => {
      const again = await run({ cwd: dir, from: '17.1', to: '18.0' });

      assert.deepEqual(again.changedFiles, []);
      assert.equal(again.report.entries.filter(entry => entry.severity === 'manual').length, 4);
    });
  });
});
