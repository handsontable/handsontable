import { findImportEquals, findImports } from '../../../src/lib/imports.mjs';

/**
 * Reports the imports of a TypeScript file, or of a Vue block in TypeScript, that rely on `export = Handsontable`, which 7.0 replaced with a default
 * export: `import * as Handsontable` and `import Handsontable = require()`. A script in JavaScript is left alone, because
 * the package exports the same values in 6.2 and 7.0.
 */
export default {
  fileKinds: ['js'],

  /**
   * @param {import('../../../src/types.mjs').Ctx} ctx The transform context.
   * @param {import('../../../src/types.mjs').Rule} rule The rule.
   */
  apply(ctx, rule) {
    if (ctx.parser === 'babylon') {
      return;
    }

    const { j, root } = ctx;
    const namespaces = findImports(j, root, 'handsontable')
      .filter(({ node }) => (node.specifiers ?? []).some(({ type }) => type === 'ImportNamespaceSpecifier'))
      .map(({ node }) => node);

    [...namespaces, ...findImportEquals(j, root, 'handsontable').map(({ node }) => node)].forEach((node) => {
      ctx.report({ ruleId: rule.id, severity: 'manual', line: node.loc?.start.line, message: rule.message });
    });
  },
};
