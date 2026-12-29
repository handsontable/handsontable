import { memberName, propertyName, unwrapPath } from '../../../src/lib/ast.mjs';
import { hotBindingsOf, receiverOfGrid } from '../../../src/lib/hot-bindings.mjs';
import { rewrites } from '../../../src/lib/safety.mjs';

const OLD = 'selectCellByProp';
const NEW = 'selectCell';

/**
 * Moves `selectCellByProp()` to `selectCell()`, which made the same selection in 6.2 and takes a property name too. A call
 * is rewritten when the file shows that its receiver is the grid. A call on another object of the file is left alone, and
 * every other use is reported: a receiver the file does not show, a name in brackets, a method that is not called where it
 * is read, and a destructured one.
 */
export default {
  fileKinds: ['js'],

  /**
   * @param {import('../../../src/types.mjs').Ctx} ctx The transform context.
   * @param {import('../../../src/types.mjs').Rule} rule The rule.
   */
  apply(ctx, rule) {
    const { j, root } = ctx;

    if (!ctx.source.includes(OLD)) {
      return;
    }

    const bindings = hotBindingsOf(ctx);
    const found = [];

    for (const type of [j.MemberExpression, j.OptionalMemberExpression]) {
      root.find(type).filter(({ node }) => node.type === type.name && memberName(node) === OLD).forEach((path) => {
        const kind = receiverOfGrid(path.get('object'), bindings);

        if (kind === 'other') {
          return;
        }

        let outer = path;

        while (outer.parent && unwrapPath(outer.parent).node === path.node) {
          outer = outer.parent;
        }

        const isCall = /^(?:Optional)?CallExpression$/.test(outer.parent?.node.type)
          && outer.parent.node.callee === outer.node;

        found.push({ node: path.node, edits: rewrites(rule) && kind === 'instance' && isCall && !path.node.computed });
      });
    }

    root.find(j.ObjectPattern).forEach(({ node }) => {
      node.properties.filter(property => propertyName(property) === OLD)
        .forEach(property => found.push({ node: property, edits: false }));
    });

    found.forEach(({ node, edits }) => {
      const line = (edits ? node.property : node.property ?? node).loc?.start.line;

      if (edits) {
        node.property.name = NEW;
      }

      ctx.report(edits ? {
        ruleId: rule.id, severity: 'changed', line, message: `Replaced ${OLD}() with ${NEW}().`,
      } : { ruleId: rule.id, severity: 'manual', line, message: rule.message });
    });

    if (found.some(({ edits }) => edits)) {
      ctx.markChanged();
    }
  },
};
