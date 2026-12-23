import { calleeName, memberName, stringValue, unwrapNode, unwrapPath } from '../../../src/lib/ast.mjs';
import { hotBindingsOf } from '../../../src/lib/hot-bindings.mjs';
import { createHop, isReference } from '../../../src/lib/resolve.mjs';
import { rewrites } from '../../../src/lib/safety.mjs';
import { lookup } from '../../../src/lib/scope.mjs';
import { replaceStringLiteral } from '../../../src/lib/string-literal.mjs';
import { reportMatches } from '../../../src/transforms/detect.mjs';

const MEMBERS = new Set(['MemberExpression', 'OptionalMemberExpression']);
const STRINGS = new Set(['StringLiteral', 'Literal']);
const MAPPERS = new Set(['rowIndexMapper', 'columnIndexMapper']);
const POPULATE_ARGUMENTS = 7;

/**
 * The new name of each removed `alter()` action: `end` for a call with no index, which adds at the end of the table, and
 * `at` for a call with an index, which inserts before it.
 */
const ACTIONS = {
  insert_row: { end: 'insert_row_below', at: 'insert_row_above' },
  insert_col: { end: 'insert_col_end', at: 'insert_col_start' },
};

/**
 * Functions whose result is always a number.
 */
const NUMERIC_CALLS = new Set(['Number', 'parseInt', 'parseFloat']);
const GRID_COUNTS = new Set(['countRows', 'countCols', 'countSourceRows', 'countSourceCols']);

/**
 * What the rewrites of one part share.
 *
 * @typedef {object} Part
 * @property {import('../../../src/types.mjs').Ctx} ctx The transform context.
 * @property {import('../../../src/types.mjs').Rule} rule The rule.
 * @property {object} bindings What the file binds to Handsontable.
 * @property {(path: object) => object|null} hop The one-hop resolver.
 */

/**
 * The receiver of a method call.
 *
 * @param {object} path NodePath of the call, whose callee is a member expression, also below a `!`.
 * @returns {object} NodePath of the object the method is read from.
 */
function receiverOf(path) {
  return unwrapPath(path.get('callee')).get('object');
}

/**
 * Whether an expression is empty for certain: `null`, `undefined`, or `void 0`.
 *
 * @param {object} path NodePath of the expression.
 * @returns {boolean} `true` for an empty value.
 */
function isEmpty(path) {
  const { node } = unwrapPath(path);

  return node.type === 'NullLiteral' || (node.type === 'Literal' && node.value === null && !node.regex)
    || (node.type === 'Identifier' && node.name === 'undefined' && !lookup(path, 'undefined', 'value'))
    || (node.type === 'UnaryExpression' && node.operator === 'void');
}

/**
 * The value of a number written in the code, with an optional sign.
 *
 * @param {object} expression An expression node.
 * @returns {number|null} The number, or `null` for anything else.
 */
function numberOf(expression) {
  const node = unwrapNode(expression);

  if (node.type === 'NumericLiteral' || (node.type === 'Literal' && typeof node.value === 'number')) {
    return node.value;
  }

  if (node.type === 'UnaryExpression' && node.operator === '-') {
    const value = numberOf(node.argument);

    return value === null ? null : -value;
  }

  return null;
}

/**
 * Whether an index can never be `null` or `undefined`. A name is followed one hop, to a `const` of the same file.
 *
 * @param {Part} part The part.
 * @param {object} path NodePath of the index.
 * @param {boolean} [follow] Whether a name may be followed.
 * @returns {boolean} `true` only when the file shows it.
 */
function isAlwaysSet(part, path, follow = true) {
  const target = unwrapPath(path);
  const { node } = target;

  if (numberOf(node) !== null || node.type === 'UpdateExpression' || node.type === 'BinaryExpression') {
    return true;
  }

  if (node.type === 'UnaryExpression') {
    return node.operator === '+' || node.operator === '-' || node.operator === '~';
  }

  if (node.type === 'LogicalExpression' && node.operator !== '&&') {
    return isAlwaysSet(part, target.get('right'), follow);
  }

  if (node.type === 'ConditionalExpression') {
    return isAlwaysSet(part, target.get('consequent'), follow) && isAlwaysSet(part, target.get('alternate'), follow);
  }

  if (node.type === 'CallExpression') {
    const callee = unwrapNode(node.callee);

    if (callee.type === 'Identifier') {
      return NUMERIC_CALLS.has(callee.name) && !lookup(target, callee.name, 'value');
    }

    if (callee.type !== 'MemberExpression') {
      return false;
    }

    return (callee.object.type === 'Identifier' && callee.object.name === 'Math' && !lookup(target, 'Math', 'value'))
      || (GRID_COUNTS.has(memberName(callee)) && part.bindings.isInstance(receiverOf(target)));
  }

  const held = follow && node.type === 'Identifier' ? part.hop(target) : null;

  return held !== null && isAlwaysSet(part, held, false);
}

/**
 * Whether leaving an expression out changes nothing else: it calls nothing and assigns nothing.
 *
 * @param {object} expression An expression node.
 * @returns {boolean} `true` when the expression only reads.
 */
function onlyReads(expression) {
  const node = unwrapNode(expression);

  switch (node.type) {
    case 'Identifier':
    case 'ThisExpression':
    case 'StringLiteral':
    case 'NumericLiteral':
    case 'BooleanLiteral':
    case 'NullLiteral':
    case 'Literal':
    case 'ArrowFunctionExpression':
    case 'FunctionExpression':
      return true;
    case 'MemberExpression':
    case 'OptionalMemberExpression':
      return onlyReads(node.object) && (!node.computed || onlyReads(node.property));
    case 'UnaryExpression':
      return node.operator !== 'delete' && onlyReads(node.argument);
    case 'BinaryExpression':
    case 'LogicalExpression':
      return onlyReads(node.left) && onlyReads(node.right);
    case 'ConditionalExpression':
      return [node.test, node.consequent, node.alternate].every(onlyReads);
    case 'TemplateLiteral':
      return node.expressions.every(onlyReads);
    case 'ArrayExpression':
      return node.elements.every(item => item === null || (item.type !== 'SpreadElement' && onlyReads(item)));
    default:
      return false;
  }
}

/**
 * Whether two expressions are the same code, and reading them twice gives one value.
 *
 * @param {object} a An expression node.
 * @param {object} b An expression node.
 * @returns {boolean} `true` for the same name, member chain, or number.
 */
function isSameValue(a, b) {
  const first = unwrapNode(a);
  const second = unwrapNode(b);

  if (numberOf(first) !== null) {
    return numberOf(first) === numberOf(second);
  }

  if (first.type !== second.type) {
    return false;
  }

  if (first.type === 'Identifier') {
    return first.name === second.name;
  }

  if (MEMBERS.has(first.type)) {
    return memberName(first) !== null && memberName(first) === memberName(second)
      && isSameValue(first.object, second.object);
  }

  return first.type === 'ThisExpression';
}

/**
 * Whether an expression is written as `from - step`, for a step of 1 or -1 (`row - 1`, `row + 1`, or the number).
 *
 * @param {object} expression The expression node.
 * @param {object} from Node of the index the search starts from.
 * @param {number} step `1` or `-1`.
 * @returns {boolean} `true` when it is the index one step behind.
 */
function isOneStepBehind(expression, from, step) {
  const node = unwrapNode(expression);

  if (numberOf(from) !== null) {
    return numberOf(node) === numberOf(from) - step;
  }

  if (node.type !== 'BinaryExpression' || !['+', '-'].includes(node.operator) || !isSameValue(node.left, from)) {
    return false;
  }

  const offset = numberOf(node.right);

  return offset !== null && (node.operator === '-' ? -offset : offset) === -step;
}

/**
 * Whether a comment stands in the arguments that would go. The rewrite never drops a comment.
 *
 * @param {object} call The call node.
 * @param {number} first Position of the first argument to cut.
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context.
 * @returns {boolean} `true` when one does.
 */
function hasCommentFrom(call, first, ctx) {
  let found = false;

  ctx.j(call.arguments.slice(Math.max(first - 1, 0))).find(ctx.j.Node).forEach((path) => {
    found = found || (path.node.comments ?? []).length > 0;
  });

  return found || call.arguments.slice(Math.max(first - 1, 0)).some(node => (node.comments ?? []).length > 0);
}

/**
 * Report an edit.
 *
 * @param {Part} part The part.
 * @param {object} call The call node.
 * @param {string} message What changed.
 */
function reportChange({ ctx, rule }, call, message) {
  ctx.markChanged();
  ctx.report({ ruleId: rule.id, severity: 'changed', line: call.loc?.start.line ?? null, message });
}

/**
 * Give an `alter()` call the new name of its action.
 *
 * @param {Part} part The part.
 * @param {object} path NodePath of the call.
 */
function rewriteAlter(part, path) {
  const { node } = path;
  const [action, index] = node.arguments;
  const names = action && STRINGS.has(action.type) ? ACTIONS[stringValue(action)] : undefined;

  if (!names || index?.type === 'SpreadElement' || !part.bindings.isInstance(receiverOf(path))) {
    return;
  }

  let name = null;

  if (index === undefined || isEmpty(path.get('arguments', 1))) {
    name = names.end;
  } else if (isAlwaysSet(part, path.get('arguments', 1))) {
    name = names.at;
  }

  if (name === null) {
    return;
  }

  const old = stringValue(action);

  replaceStringLiteral(part.ctx.j, path.get('arguments', 0), text => text.replace(old, name));
  reportChange(part, node, `Replaced '${old}' with '${name}' in an alter() call.`);
}

/**
 * Whether an expression is the row or column index mapper of a grid, read directly or through a `const`.
 *
 * @param {Part} part The part.
 * @param {object} path NodePath of the expression.
 * @returns {boolean} `true` when the file shows it.
 */
function isIndexMapper(part, path) {
  const target = unwrapPath(path);
  const mapper = target.node.type === 'Identifier' ? part.hop(target) : target;

  return mapper !== null && MEMBERS.has(mapper.node.type) && MAPPERS.has(memberName(mapper.node))
    && part.bindings.isInstance(mapper.get('object'));
}

/**
 * Whether the fourth argument of `getFirstNotHiddenIndex()` changes nothing. It is where the search in the other
 * direction starts, and `getNearestNotHiddenIndex()` always starts it next to the first index.
 *
 * @param {object} call The call node.
 * @param {number} step `1` or `-1`.
 * @returns {boolean} `true` when the new method gives the same result without it.
 */
function isStartNeutral(call, step) {
  const [from, , bothWays, start] = call.arguments;
  const third = unwrapNode(bothWays);
  const oneWay = (third.type === 'BooleanLiteral' || third.type === 'Literal') && third.value === false;

  return onlyReads(start) && (oneWay || isOneStepBehind(start, from, step) || (numberOf(from) === 0 && step === 1));
}

/**
 * Whether both methods read the third argument the same way. The old one searched the other way only for `true`, and
 * the new one does for every truthy value, so anything but a boolean literal can change the result.
 *
 * @param {object} [bothWays] The argument node.
 * @returns {boolean} `true` for no argument, `true`, and `false`.
 */
function isBooleanOrMissing(bothWays) {
  return bothWays === undefined || typeof unwrapNode(bothWays).value === 'boolean';
}

/**
 * Move a `getFirstNotHiddenIndex()` call to `getNearestNotHiddenIndex()`.
 *
 * @param {Part} part The part.
 * @param {object} path NodePath of the call.
 */
function rewriteHiddenIndex(part, path) {
  const { node } = path;
  const { arguments: passed } = node;
  const callee = unwrapNode(node.callee);

  if (passed.length < 2 || passed.length > 4 || passed.some(item => item.type === 'SpreadElement')
    || callee.computed || !isIndexMapper(part, receiverOf(path))) {
    return;
  }

  const step = numberOf(passed[1]);

  if (Math.abs(step) !== 1 || !isBooleanOrMissing(passed[2]) || (passed.length === 4 && (!isStartNeutral(node, step)
    || hasCommentFrom(node, 3, part.ctx)))) {
    return;
  }

  const dropped = passed.length === 4;

  callee.property.name = 'getNearestNotHiddenIndex';
  passed.length = Math.min(passed.length, 3);
  reportChange(part, node, `Replaced getFirstNotHiddenIndex() with getNearestNotHiddenIndex()${dropped
    ? ', and removed the fourth argument, which made no difference here' : ''}.`);
}

/**
 * Cut the `direction` and `deltas` arguments of a `populateFromArray()` call.
 *
 * @param {Part} part The part.
 * @param {object} path NodePath of the call.
 */
function rewritePopulate(part, path) {
  const { node } = path;
  const { arguments: passed } = node;

  if (passed.length <= POPULATE_ARGUMENTS || passed.some(item => item.type === 'SpreadElement')
    || !passed.slice(POPULATE_ARGUMENTS).every(onlyReads) || hasCommentFrom(node, POPULATE_ARGUMENTS, part.ctx)
    || !part.bindings.isInstance(receiverOf(path))) {
    return;
  }

  const names = passed.length === POPULATE_ARGUMENTS + 1 ? 'direction argument' : 'direction and deltas arguments';

  passed.length = POPULATE_ARGUMENTS;
  reportChange(part, node, `Removed the ${names} from a populateFromArray() call.`);
}

/**
 * The method each `mode` of the rule is about, and its rewrite.
 */
const MODES = {
  alter: { method: 'alter', rewrite: rewriteAlter },
  'hidden-index': { method: 'getFirstNotHiddenIndex', rewrite: rewriteHiddenIndex },
  populate: { method: 'populateFromArray', rewrite: rewritePopulate },
};

/**
 * The three calls whose arguments 13.0 changed: `alter()` with the `insert_row` and `insert_col` actions,
 * `getFirstNotHiddenIndex()`, and `populateFromArray()` with the `direction` and `deltas` arguments. The rule's `mode`
 * picks one. A call is rewritten when the file shows that it is made on the grid (or on its index mapper) and that the
 * new call does the same. Every other call is reported with the `message` of the rule.
 */
export default {
  fileKinds: ['js'],

  /**
   * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
   * @param {import('../../../src/types.mjs').Rule} rule The rule, with `mode` and the fields of a `detect` rule.
   * @returns {void}
   */
  apply(ctx, rule) {
    const { method, rewrite } = MODES[rule.mode];

    if (!ctx.source.includes(method)) {
      return;
    }

    if (rewrites(rule)) {
      const { j, root } = ctx;
      const { hop } = createHop(j, root);
      const part = {
        ctx,
        rule,
        bindings: hotBindingsOf(ctx),
        hop: path => (isReference(path.node) ? hop(path) : null),
      };

      [j.CallExpression, j.OptionalCallExpression].forEach(type => root.find(type)
        .filter(path => calleeName(path.node.callee) === method && MEMBERS.has(unwrapNode(path.node.callee).type))
        .forEach(path => rewrite(part, path)));
    }

    reportMatches(ctx, rule);
  },
};
