import { pathToFileURL } from 'node:url';

const moduleCache = new Map();

/**
 * Import a custom rule module once.
 *
 * @param {import('../types.mjs').Rule} rule A `custom` rule with `modulePath`.
 * @returns {Promise<{fileKinds: string[], apply: Function}>} The module's default export.
 */
export async function loadCustomModule(rule) {
  if (!moduleCache.has(rule.modulePath)) {
    const imported = await import(pathToFileURL(rule.modulePath).href);
    const custom = imported.default;

    if (!custom || !Array.isArray(custom.fileKinds) || typeof custom.apply !== 'function') {
      throw new Error(`${rule.id}: ${rule.module} must default-export { fileKinds: string[], apply(ctx, rule) }.`);
    }

    moduleCache.set(rule.modulePath, custom);
  }

  return moduleCache.get(rule.modulePath);
}

/**
 * Runs the modules named by `custom` rules. A custom module default-exports `{ fileKinds, apply(ctx, rule) }`
 * and receives the same `ctx` as a generic transform, with its own single rule. The module is skipped for
 * parts whose kind is not in its `fileKinds`.
 *
 * @type {import('../types.mjs').Transform}
 */
const custom = {
  kinds: ['custom'],
  fileKinds: ['js', 'css', 'vue', 'json', 'template'],

  /**
   * Check the fields that the rules of a `custom` module share. A rule that moves several things together (`joint`)
   * needs the version it moves them to (`needsVersion`) and the `mode` that says which of them it moves.
   *
   * @param {import('../types.mjs').Rule} rule A `custom` rule.
   * @returns {string[]} The problems of the rule.
   */
  validate(rule) {
    const problems = [];

    if (rule.needsVersion !== undefined && !/^\d+\.\d+\.\d+$/.test(String(rule.needsVersion))) {
      problems.push('"needsVersion" must be a full version such as 19.0.0');
    }

    if (rule.joint !== undefined && rule.needsVersion === undefined) {
      problems.push('"joint" needs "needsVersion": the rule moves its uses only for a project that has that version');
    }

    if (rule.joint !== undefined && rule.mode === undefined) {
      problems.push('"joint" needs a "mode" that says which uses the rule moves');
    }

    if (rule.matchAfterRewrite !== undefined && rule.match === undefined) {
      problems.push('"matchAfterRewrite" goes with "match"');
    }

    return problems;
  },

  /**
   * @param {import('../types.mjs').Ctx} ctx Context of any part.
   * @param {import('../types.mjs').Rule[]} rules `custom` rules.
   * @returns {Promise<void>}
   */
  async apply(ctx, rules) {
    for (const rule of rules) {
      const loaded = await loadCustomModule(rule);

      if (loaded.fileKinds.includes(ctx.fileKind)) {
        await loaded.apply(ctx, rule);
      }
    }
  },
};

export default custom;
