/**
 * Dev-only tool: derive the `cssVariable` removal rules of a migration from the stylesheets of two published
 * `handsontable` packages.
 *
 * Usage:
 *   node codemod/tools/derive-css-variables.mjs --old <extracted pkg dir> --new <extracted pkg dir>
 *     --version <semver> --out <file>
 *
 * `--old` and `--new` are the `package/` directories of two extracted `npm pack` tarballs. The tool reads every
 * `styles/*.css` file of both (the `.min.css` copies are skipped) as text, and lists the `--ht-` variables that the
 * old package declares and the new one does not. Each such variable becomes one `cssVariable` rule with
 * `removed: true` and `safe: false`: the tool found no variable of the new package that holds the same value in
 * every theme, so a rename would guess. The advice of a rule names the variables of the old package that read the
 * removed one (through other removed variables too) and that the new package still declares, because a project
 * that overrode the removed variable gets the same effect by overriding those.
 *
 * The output is a rules file (`{ "rules": [...] }`) for `include` in a manifest. Rules are ordered by variable
 * name, so a second run on the same packages writes the same bytes. This is not a runtime part of the codemod.
 * Never run anything from an extracted tarball: the tool only reads `package.json` and `.css` files as data.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';

const TOOL_NAME = 'codemod/tools/derive-css-variables.mjs';
const DECLARATION = /(--ht-[a-z0-9-]+)\s*:\s*([^;}]+)/g;
const REFERENCE = /var\(\s*(--ht-[a-z0-9-]+)/g;
const MAX_LISTED = 8;

/**
 * Read the stylesheets of an extracted package.
 *
 * @param {string} dir The `package/` directory.
 * @returns {Promise<{version: string, declarations: Map<string, Set<string>>}>} The package version, and every
 * declared variable with the variables its values read.
 */
async function readPackage(dir) {
  const { version } = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
  const stylesDir = join(dir, 'styles');
  const files = (await readdir(stylesDir)).filter(name => name.endsWith('.css') && !name.endsWith('.min.css')).sort();
  const declarations = new Map();

  for (const name of files) {
    const text = await readFile(join(stylesDir, name), 'utf8');

    for (const [, variable, value] of text.matchAll(DECLARATION)) {
      const reads = declarations.get(variable) ?? new Set();

      for (const [, read] of value.matchAll(REFERENCE)) {
        reads.add(read);
      }

      declarations.set(variable, reads);
    }
  }

  return { version, declarations };
}

/**
 * The variables of the old package that read a removed variable and that the new package still declares,
 * following the chain through other removed variables.
 *
 * @param {string} removed The removed variable.
 * @param {Map<string, Set<string>>} oldDeclarations Every variable of the old package with what it reads.
 * @param {Map<string, Set<string>>} newDeclarations Every variable of the new package.
 * @returns {string[]} The kept readers, sorted.
 */
function keptReaders(removed, oldDeclarations, newDeclarations) {
  const kept = new Set();
  const seen = new Set([removed]);
  const queue = [removed];

  while (queue.length > 0) {
    const current = queue.shift();

    for (const [variable, reads] of oldDeclarations) {
      if (!reads.has(current) || seen.has(variable)) {
        continue;
      }

      seen.add(variable);

      if (newDeclarations.has(variable)) {
        kept.add(variable);
      } else {
        queue.push(variable);
      }
    }
  }

  return [...kept].sort();
}

/**
 * The advice of one rule.
 *
 * @param {string} variable The removed variable.
 * @param {string[]} readers Its kept readers.
 * @param {string} release The major and minor of the new package, such as `17.0`.
 * @returns {string} The advice, whose first sentence says what to do.
 */
function adviceOf(variable, readers, release) {
  if (readers.length === 0) {
    return `Remove this variable, because Handsontable ${release} removed it and no variable of ${release} took its `
      + 'place. Set the color or size in the theme with the Theme API instead.';
  }

  const listed = readers.slice(0, MAX_LISTED).join(', ');
  const more = readers.length > MAX_LISTED ? `, and ${readers.length - MAX_LISTED} more` : '';

  if (readers.length === 1) {
    return 'Set the variable that reads this one in the old themes instead, because Handsontable '
      + `${release} removed it. That variable is ${listed}. The new themes read a palette of their own, so check the `
      + 'value.';
  }

  return `Set the variables that read this one in the old themes instead, because Handsontable ${release} removed it. `
    + `Those variables are ${listed}${more}. The new themes read a palette of their own, so check the values.`;
}

/**
 * Build the rules file.
 *
 * @param {object} options The parsed command line.
 * @param {string} options.old The old `package/` directory.
 * @param {string} options.new The new `package/` directory.
 * @param {string} options.version The version of the manifest, such as `17.0.0`.
 * @returns {Promise<{rules: object[]}>} The rules file.
 */
async function deriveCssVariables({ old: oldDir, new: newDir, version }) {
  const before = await readPackage(oldDir);
  const after = await readPackage(newDir);
  const release = version.split('.').slice(0, 2).join('.');
  const removed = [...before.declarations.keys()].filter(variable => !after.declarations.has(variable)).sort();

  return {
    rules: removed.map(variable => ({
      id: `${version}/css-${variable.slice('--ht-'.length)}`,
      kind: 'cssVariable',
      inGuide: false,
      safe: false,
      from: variable,
      removed: true,
      advice: adviceOf(variable, keptReaders(variable, before.declarations, after.declarations), release),
    })),
  };
}

/**
 * Run the tool.
 *
 * @param {string[]} argv The arguments after the script name.
 * @returns {Promise<number>} The exit code.
 */
async function main(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      old: { type: 'string' },
      new: { type: 'string' },
      version: { type: 'string' },
      out: { type: 'string' },
    },
  });

  if (!values.old || !values.new || !values.version || !values.out) {
    process.stderr.write(`Usage: node ${TOOL_NAME} --old <dir> --new <dir> --version <semver> --out <file>\n`);

    return 2;
  }

  const result = await deriveCssVariables(values);

  await writeFile(values.out, `${JSON.stringify(result, null, 2)}\n`);
  process.stdout.write(`${result.rules.length} removed variables written to ${values.out}\n`);

  return 0;
}

process.exitCode = await main(process.argv.slice(2));
