import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { main } from '../src/cli.mjs';
import { run } from '../src/runner.mjs';

/**
 * Write a project under the OS temp directory (never inside the monorepo), run the codemod on it, and hand the
 * result and a file reader to the callback.
 *
 * @param {Record<string, string>} files File contents by relative path.
 * @param {object} options Options for `run()`.
 * @param {(outcome: {result: object, read: (name: string) => Promise<string>}) => Promise<void>} check Assertions.
 * @returns {Promise<void>}
 */
async function migrate(files, options, check) {
  const dir = await mkdtemp(join(tmpdir(), 'codemod-below-'));

  try {
    for (const [name, content] of Object.entries(files)) {
      await mkdir(dirname(join(dir, name)), { recursive: true });
      await writeFile(join(dir, name), content);
    }

    const result = await run({ cwd: dir, to: '18.1', ...options });

    await check({ result, read: name => readFile(join(dir, name), 'utf8') });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Build the text of a `package.json`.
 *
 * @param {object} value The manifest.
 * @returns {string} The text.
 */
function pkg(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

const MONOREPO = {
  'package.json': pkg({ name: 'root', private: true }),
  'packages/old/package.json': pkg({
    name: 'old',
    dependencies: { handsontable: '~17.1.0', '@handsontable/react-wrapper': '~17.1.0' },
  }),
  'packages/old/src/grid.js': 'import Handsontable from \'handsontable\';\nnew Handsontable(el, {});\n',
  'packages/new/package.json': pkg({ name: 'new', dependencies: { handsontable: '18.0.0' } }),
};

describe('a peer range that sits below the target', () => {
  it('stays as it is and gets one manual entry that says how to widen it', async() => {
    await migrate({
      'package.json': pkg({ name: 'lib', peerDependencies: { handsontable: '^17.1.0' } }),
    }, { from: '17.1' }, async({ result, read }) => {
      assert.equal(JSON.parse(await read('package.json')).peerDependencies.handsontable, '^17.1.0');
      assert.deepEqual(result.changedFiles, []);
      assert.equal(result.report.entries.filter(entry => entry.severity === 'changed').length, 0);

      const notes = result.report.entries.filter(entry => entry.severity === 'manual');

      assert.equal(notes.length, 1);
      assert.equal(notes[0].message, 'handsontable "^17.1.0" in peerDependencies is below ^18.1.0, and the tool left '
        + 'it. Raising a peer range drops the older versions for every consumer of this package, so widen it by hand '
        + 'to cover the versions you still support, or set it to ^18.1.0 when you do not. '
        + 'For example "^17.1.0 || ^18.1.0".');
    });
  });

  it('is left alone and not mentioned when it already admits the target', async() => {
    const input = pkg({
      name: 'lib',
      peerDependencies: { handsontable: '^17.1.0 || ^18.0.0', '@handsontable/react-wrapper': '>=17.0.0 <19' },
    });

    await migrate({ 'package.json': input }, { from: '17.1' }, async({ result, read }) => {
      assert.equal(await read('package.json'), input);
      assert.equal(result.report.entries.length, 0);
    });
  });

  it('is not mentioned for a dependency', async() => {
    await migrate({
      'package.json': pkg({ name: 'app', dependencies: { handsontable: '^17.1.0' } }),
    }, { from: '17.1' }, async({ result }) => {
      assert.equal(result.report.entries.filter(entry => entry.severity === 'manual').length, 0);
    });
  });
});

describe('the CLI', () => {
  it('prints the below-from warning on stderr and exits 0', async() => {
    const dir = await mkdtemp(join(tmpdir(), 'codemod-below-cli-'));

    try {
      await mkdir(join(dir, 'packages/old'), { recursive: true });
      await writeFile(join(dir, 'packages/old/package.json'), pkg({ dependencies: { handsontable: '~17.1.0' } }));

      let err = '';
      const code = await main(['migrate', '--from', '18.0', '--to', '18.1', '--allow-dirty'], {
        cwd: dir,
        stdout: () => {},
        stderr: (text) => {
          err += text;
        },
      });

      assert.equal(code, 0);
      assert.match(err, /^Warning: packages\/old\/package\.json declares handsontable ~17\.1\.0, which is below /m);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe('a package below --from', () => {
  it('is not bumped, and gets one warning that names the package and --from', async() => {
    await migrate(MONOREPO, { from: '18.0' }, async({ result, read }) => {
      assert.equal(JSON.parse(await read('packages/old/package.json')).dependencies.handsontable, '~17.1.0');
      assert.equal(JSON.parse(await read('packages/old/package.json')).dependencies['@handsontable/react-wrapper'],
        '~17.1.0');
      assert.equal(JSON.parse(await read('packages/new/package.json')).dependencies.handsontable, '18.1.0');

      const warnings = result.report.entries.filter(entry => entry.ruleId === 'below-from');

      assert.equal(warnings.length, 1);
      assert.equal(warnings[0].severity, 'warning');
      assert.equal(warnings[0].file, 'packages/old/package.json');
      assert.match(warnings[0].message, /^packages\/old\/package\.json declares handsontable ~17\.1\.0 and /);
      assert.match(warnings[0].message, /which are below --from 18\.0\. It was not changed\. /);
      assert.match(warnings[0].message, /Run the tool on that package with --from 17\.1\.$/);
      assert.equal(result.exitCode, 0);
    });
  });

  it('is bumped when --from is below its line, with no warning', async() => {
    await migrate(MONOREPO, { from: '17.1' }, async({ result, read }) => {
      assert.equal(JSON.parse(await read('packages/old/package.json')).dependencies.handsontable, '~18.1.0');
      assert.equal(result.report.entries.filter(entry => entry.ruleId === 'below-from').length, 0);
    });
  });

  it('is not flagged when the range is on the same line as --from', async() => {
    await migrate({
      'package.json': pkg({ dependencies: { handsontable: '^18.0.0' } }),
    }, { from: '18.0' }, async({ result, read }) => {
      assert.equal(JSON.parse(await read('package.json')).dependencies.handsontable, '^18.1.0');
      assert.equal(result.report.entries.filter(entry => entry.ruleId === 'below-from').length, 0);
    });
  });

  it('is reported once for a chained run that selects two migrations', async() => {
    await migrate({
      'package.json': pkg({ dependencies: { handsontable: '^16.2.0' } }),
    }, { from: '17.1', allowUncovered: true }, async({ result, read }) => {
      assert.equal(JSON.parse(await read('package.json')).dependencies.handsontable, '^16.2.0');
      assert.equal(result.report.entries.filter(entry => entry.ruleId === 'below-from').length, 1);
    });
  });

  it('names the page that pins a CDN URL below --from, and says the earlier steps were not checked', async() => {
    await migrate({
      'legacy.htm': '<script src="https://unpkg.com/handsontable@17.1.0/dist/handsontable.full.min.js"></script>\n',
    }, { from: '18.0' }, async({ result }) => {
      const [entry] = result.report.entries.filter(item => item.file === 'legacy.htm' && item.severity === 'manual');

      assert.match(entry.message, /below --from 18\.0/);
      assert.match(entry.message, /earlier steps were not checked/);
    });
  });
});

describe('a wrapper with a version number of its own, before 8.4.0', () => {
  const OLD_WRAPPERS = [['@handsontable/react', '^3.1.3'], ['@handsontable/angular', '^5.1.1'],
    ['@handsontable/vue', '^4.1.1']];
  const belowOf = result => result.report.entries.filter(entry => entry.ruleId === 'below-from');

  for (const [name, range] of OLD_WRAPPERS) {
    it(`raises ${name} ${range} next to a grid on the line of --from`, async() => {
      await migrate({
        'package.json': pkg({ dependencies: { handsontable: '^7.4.2', [name]: range } }),
      }, { from: '7.4', to: '8.0' }, async({ result, read }) => {
        assert.deepEqual(JSON.parse(await read('package.json')).dependencies, {
          handsontable: '^8.0.0', [name]: '^8.4.0',
        });
        assert.deepEqual(belowOf(result), []);
      });
    });
  }

  it('raises a wrapper that stands alone, because its range cannot say which grid it runs with', async() => {
    await migrate({
      'package.json': pkg({ dependencies: { '@handsontable/react': '^3.1.3' } }),
    }, { from: '7.4', to: '8.0' }, async({ result, read }) => {
      assert.equal(JSON.parse(await read('package.json')).dependencies['@handsontable/react'], '^8.4.0');
      assert.deepEqual(belowOf(result), []);
    });
  });

  it('leaves the wrapper next to a grid below --from, and names the version of the grid in the advice', async() => {
    await migrate({
      'package.json': pkg({ name: 'root', private: true }),
      'packages/old/package.json': pkg({
        dependencies: { '@handsontable/react': '^3.1.3', handsontable: '^7.4.2' },
      }),
      'packages/new/package.json': pkg({ dependencies: { handsontable: '^8.4.0' } }),
    }, { from: '8.4', to: '9.0' }, async({ result, read }) => {
      assert.deepEqual(JSON.parse(await read('packages/old/package.json')).dependencies, {
        '@handsontable/react': '^3.1.3', handsontable: '^7.4.2',
      });
      assert.equal(JSON.parse(await read('packages/new/package.json')).dependencies.handsontable, '^9.0.0');
      assert.equal(belowOf(result).length, 1);
      assert.match(belowOf(result)[0].message, /@handsontable\/react \^3\.1\.3/);
      assert.match(belowOf(result)[0].message, /Run the tool on that package with --from 7\.4\.$/);
    });
  });

  it('tells how to widen a peer range of the wrapper and does not change it', async() => {
    await migrate({
      'package.json': pkg({ peerDependencies: { handsontable: '^7.4.2', '@handsontable/react': '^3.1.3' } }),
    }, { from: '7.4', to: '8.0' }, async({ result, read }) => {
      assert.equal(JSON.parse(await read('package.json')).peerDependencies['@handsontable/react'], '^3.1.3');
      assert.deepEqual(belowOf(result), []);
      assert.equal(result.report.entries.filter(entry => entry.severity === 'manual').length, 2);
    });
  });

  it('does not call a CDN URL of the wrapper below --from', async() => {
    await migrate({
      'page.html': '<script src="https://unpkg.com/@handsontable/react@3.1.3/dist/react-handsontable.js"></script>\n',
    }, { from: '7.4', to: '8.0' }, async({ result }) => {
      const [entry] = result.report.entries.filter(item => item.file === 'page.html');

      assert.ok(entry, 'the pinned URL is reported');
      assert.doesNotMatch(entry.message, /below --from/);
    });
  });

  it('judges the wrapper by the installed grid, not by a peer range', async() => {
    await migrate({
      'package.json': pkg({
        peerDependencies: { handsontable: '^7.0.0' },
        devDependencies: { handsontable: '^8.4.0', '@handsontable/react': '^4.0.0' },
      }),
    }, { from: '8.4', to: '9.0' }, async({ result, read }) => {
      assert.deepEqual(JSON.parse(await read('package.json')).devDependencies, {
        handsontable: '^9.0.0', '@handsontable/react': '^9.0.0',
      });
      assert.doesNotMatch(belowOf(result).map(entry => entry.message).join('\n'), /@handsontable\/react/);
    });
  });

  // From 10.0 on such a wrapper is always too old, and its own number is no version the tool can run from.
  for (const [title, dependencies, line] of [
    ['the grid next to it', { handsontable: '^7.4.0', '@handsontable/react': '^3.0.0' }, '7.4'],
    ['the grid next to it, not the number of the wrapper',
      { handsontable: '^8.4.0', '@handsontable/angular': '^7.0.0' }, '8.4'],
    ['7.0 when the grid next to it is not below',
      { handsontable: '^11.0.0', '@handsontable/react': '^3.1.3' }, '7.0'],
    ['7.0 when it stands alone at the release that came with 7.0', { '@handsontable/react': '^3.0.0' }, '7.0'],
    ['the oldest version when it stands alone below that release', { '@handsontable/angular': '^3.0.0' }, '6'],
  ]) {
    it(`names ${title} in the advice of a run from 11.0`, async() => {
      await migrate({
        'package.json': pkg({ dependencies }),
      }, { from: '11.0', to: '12.0' }, async({ result, read }) => {
        const wrapper = Object.keys(dependencies).find(name => name !== 'handsontable');

        assert.equal(JSON.parse(await read('package.json')).dependencies[wrapper], dependencies[wrapper]);
        assert.equal(belowOf(result).length, 1);
        assert.ok(belowOf(result)[0].message.endsWith(`--from ${line}.`), belowOf(result)[0].message);
      });
    });
  }
});
