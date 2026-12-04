import { calleeName, unwrapNode } from '../../../src/lib/ast.mjs';
import { hotBindingsOf } from '../../../src/lib/hot-bindings.mjs';
import { addNamedImport, getImportedBindings } from '../../../src/lib/imports.mjs';
import { rewrites } from '../../../src/lib/safety.mjs';
import { findRegistrations, reportMatches } from '../../../src/transforms/detect.mjs';

const PLUGINS = 'handsontable/plugins';
const LOADING_ENTRY = 'handsontable/plugins/loading';
const DIALOG_ENTRY = 'handsontable/plugins/dialog';
const REGISTER_ALL = new Set(['registerAllPlugins', 'registerAllModules']);
const LISTS = new Set(['Program', 'BlockStatement', 'TSModuleBlock', 'StaticBlock']);

/**
 * What the argument of a `registerPlugin()` call is, when it is the `Loading` plugin: the import it came from, or
 * `null` for a shape the rewrite does not place an edit for.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {object} argument The first argument node of the call.
 * @returns {{source: string, namespace: string|null}|null} The module `Loading` was imported from, and the local name
 * of a namespace import when the plugin is read as a member of it.
 */
function loadingOrigin(ctx, argument) {
  const target = unwrapNode(argument);
  const bindings = getImportedBindings(ctx.j, ctx.root, source => source === PLUGINS || source === LOADING_ENTRY)
    .filter(binding => binding.kind === 'value');

  if (target.type === 'Identifier') {
    const binding = bindings.find(item => item.form === 'named' && item.imported === 'Loading'
      && item.local === target.name);

    return binding ? { source: String(binding.declaration.node.source.value), namespace: null, binding } : null;
  }

  if (target.type === 'MemberExpression' && !target.computed && target.object.type === 'Identifier'
    && target.property.name === 'Loading') {
    const binding = bindings.find(item => item.form === 'namespace' && item.local === target.object.name);

    return binding && String(binding.declaration.node.source.value) === PLUGINS
      ? { source: PLUGINS, namespace: target.object.name, binding } : null;
  }

  return null;
}

/**
 * Whether the file calls a function that registers every plugin.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @returns {boolean} `true` when `registerAllPlugins()` or `registerAllModules()` is called.
 */
function callsRegisterAll(ctx) {
  return ctx.root.find(ctx.j.CallExpression)
    .filter(path => REGISTER_ALL.has(calleeName(path.node.callee))).size() > 0;
}

/**
 * The one registration the file needs, when the rewrite can place it with certainty: a `registerPlugin(Loading)` call
 * of one argument that is a whole statement of a statement list, written with the plain `registerPlugin` name.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {{path: object}} registration One call the `pluginRegistration` matcher found.
 * @returns {{path: object, origin: object}|null} The statement path and where `Loading` came from, or `null`.
 */
function placeable(ctx, registration) {
  const call = registration.path;
  const statement = call.parent;
  const origin = call.node.arguments.length === 1 ? loadingOrigin(ctx, call.node.arguments[0]) : null;

  if (!origin || call.node.callee.type !== 'Identifier' || statement.node.type !== 'ExpressionStatement'
    || statement.node.expression !== call.node || !LISTS.has(statement.parent?.node.type)
    || !Array.isArray(statement.parent.node.body) || statement.node.comments?.some(item => !item.leading)) {
    return null;
  }

  return { path: statement, call, origin };
}

/**
 * Add the `Dialog` plugin next to the registration of `Loading`: the import (into the declaration that imports
 * `Loading` from `handsontable/plugins`, or a declaration of its own after the one that imports it from
 * `handsontable/plugins/loading`) and a `registerPlugin(Dialog)` statement before the `Loading` one.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {import('../../../src/types.mjs').Rule} rule The rule.
 * @returns {void}
 */
function addDialog(ctx, rule) {
  const { j, root } = ctx;
  const [registration] = findRegistrations(ctx, 'Loading').map(item => placeable(ctx, item)).filter(Boolean);

  if (!registration || findRegistrations(ctx, 'Dialog').length > 0 || callsRegisterAll(ctx)) {
    return;
  }

  const { origin } = registration;
  let reference;
  let how;

  if (origin.namespace) {
    reference = j.memberExpression(j.identifier(origin.namespace), j.identifier('Dialog'));
    how = `${origin.namespace}.Dialog`;
  } else {
    const source = origin.source === PLUGINS ? PLUGINS : DIALOG_ENTRY;
    const result = addNamedImport(j, root, {
      source,
      imported: 'Dialog',
      anchor: origin.binding.declaration,
    });

    if (result.reason === 'collision') {
      return;
    }

    reference = j.identifier(result.local);
    how = result.local;
  }

  const line = registration.call.node.loc?.start.line;
  const { call } = registration;
  const register = argument => j.expressionStatement(j.callExpression(j.identifier(call.node.callee.name), [argument]));
  const dialog = register(reference);

  // Both calls are new statements, in the place of the old one. recast keeps the blank line that stood around an old
  // statement wherever it moves, so an old `registerPlugin(Loading)` that stayed would take its blank line between the
  // two calls. The comments above the old statement stay above the pair.
  dialog.comments = registration.path.node.comments;
  registration.path.replace(dialog, register(call.node.arguments[0]));
  ctx.markChanged();
  ctx.report({
    ruleId: rule.id,
    severity: 'changed',
    line,
    message: `Registered the Dialog plugin before Loading, with registerPlugin(${how}). Handsontable 19.0 throws when `
      + 'a grid is created with Loading registered and Dialog not, because Loading shows its overlay through Dialog. '
      + 'A registerPlugin() call for a plugin that is registered already does nothing, so a file elsewhere that '
      + 'registers Dialog too is harmless.',
  });
}

/**
 * The `19.0.0/loading-without-dialog` rule. A file that imports the `Loading` plugin from a Handsontable plugins
 * module and registers it with `registerPlugin(Loading)`, with no registration of `Dialog` in the same file, gets the
 * `Dialog` import and `registerPlugin(Dialog)` before the call, when the call is a whole statement. Every other
 * registration (inside a braceless `if`, with several arguments, through a member callee or a namespace of the
 * `handsontable/plugins/loading` entry, with a `Dialog` name that another import owns, or in a file that calls
 * `registerAllPlugins()`) is reported as before. A plugin registered in another file is not known, and adding the
 * registration is harmless, because `registerPlugin()` ignores a plugin that is registered already.
 *
 * @type {{fileKinds: string[], apply: Function}}
 */
export default {
  fileKinds: ['js'],

  /**
   * @param {import('../../../src/types.mjs').Ctx} ctx Context of a js part.
   * @param {import('../../../src/types.mjs').Rule} rule The `custom` rule.
   * @returns {void}
   */
  apply(ctx, rule) {
    if (!/Loading/.test(ctx.source) || !hotBindingsOf(ctx).isHotFile) {
      return;
    }

    if (rewrites(rule)) {
      addDialog(ctx, rule);
    }

    reportMatches(ctx, rule);
  },
};
