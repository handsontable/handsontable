import { calleeName, unwrapNode } from '../../../src/lib/ast.mjs';
import { hotBindingsOf } from '../../../src/lib/hot-bindings.mjs';
import { addNamedImport, getImportedBindings } from '../../../src/lib/imports.mjs';
import { lookup } from '../../../src/lib/scope.mjs';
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
 * @returns {{source: string, namespace: string|null, binding: object}|null} The module `Loading` was imported from,
 * the local name of a namespace import when the plugin is read as a member of it, and the import binding.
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
 * Whether the file registers every plugin in some other way than `registerPlugin()` calls: it calls
 * `registerAllPlugins()` or `registerAllModules()`, or it imports the full `handsontable` package, which registers
 * `Dialog` and `Loading` together.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @returns {boolean} `true` when `Dialog` is registered whatever the calls say.
 */
function registersEverything(ctx) {
  return ctx.root.find(ctx.j.CallExpression)
    .filter(path => REGISTER_ALL.has(calleeName(path.node.callee))).size() > 0
    || getImportedBindings(ctx.j, ctx.root, 'handsontable').some(binding => binding.kind === 'value');
}

/**
 * Whether the callee of a registration is the `registerPlugin` of Handsontable: the name is not declared in the file
 * (the global), or it is the import of `registerPlugin` from a Handsontable module. A `registerPlugin` that the file
 * imports from another module, declares, or takes as a parameter may do anything with the plugin, so the call is
 * reported and not edited.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {object} call NodePath of the call, whose callee is an identifier.
 * @returns {boolean} `true` when the callee is Handsontable's or a global.
 */
function calleeIsHandsontable(ctx, call) {
  const bound = lookup(call.get('callee'), call.node.callee.name);

  return bound === null || getImportedBindings(ctx.j, ctx.root,
    source => source === 'handsontable' || source.startsWith('handsontable/'))
    .some(binding => binding.form === 'named' && binding.imported === 'registerPlugin'
      && binding.specifier.node.local === bound.idNode);
}

/**
 * The one place a registration can be edited: a `registerPlugin(Loading)` call of one argument that is a whole
 * statement of a statement list, written with the plain `registerPlugin` name.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {{path: object}} registration One call the `pluginRegistration` matcher found.
 * @returns {{path: object, call: object, origin: object}|null} The statement path, the call, and where `Loading`
 * came from, or `null`.
 */
function placeable(ctx, registration) {
  const call = registration.path;
  const statement = call.parent;
  const origin = call.node.arguments.length === 1 ? loadingOrigin(ctx, call.node.arguments[0]) : null;

  if (!origin || call.node.callee.type !== 'Identifier' || call.node.type === 'OptionalCallExpression'
    || call.node.optional || !calleeIsHandsontable(ctx, call) || statement.node.type !== 'ExpressionStatement'
    || statement.node.expression !== call.node || !LISTS.has(statement.parent?.node.type)
    || !Array.isArray(statement.parent.node.body) || statement.node.comments?.some(item => !item.leading)) {
    return null;
  }

  return { path: statement, call, origin };
}

/**
 * Whether a statement stands at the top level of the module.
 *
 * @param {object} path NodePath of a call.
 * @returns {boolean} `true` when the statement of the call is an item of the program body.
 */
function isModuleLevel(path) {
  return path.parent?.parent?.node.type === 'Program';
}

/**
 * The statement list that holds the statement of a call.
 *
 * @param {object} path NodePath of a call.
 * @returns {object[]|null} The array of statements, or `null` when the call is not a whole statement.
 */
function listOf(path) {
  const statement = path.parent;

  return statement?.node.type === 'ExpressionStatement' && Array.isArray(statement.parent?.node.body)
    ? statement.parent.node.body : null;
}

/**
 * Whether the name `Dialog` may belong to the plugin in this part. A Vue file shares its names between its blocks and
 * its template: another block that mentions `Dialog`, or a template that uses a `<Dialog>` or `<dialog>` element, would
 * lose that name to the import.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @returns {boolean} `false` when another block or the template of a Vue file may use the name.
 */
function nameIsFree(ctx) {
  if (!/\.vue$/i.test(ctx.filePath)) {
    return true;
  }

  const others = ctx.fileSource.replace(ctx.source, '');

  return !/\bDialog\b|<\s*dialog\b/i.test(others);
}

/**
 * The module the `Dialog` import of a registration is added to: `handsontable/plugins` for a `Loading` that came from
 * it, else the own entry of the plugin.
 *
 * @param {{source: string}} origin Where `Loading` came from.
 * @returns {string} The module name.
 */
function dialogSource(origin) {
  return origin.source === PLUGINS ? PLUGINS : DIALOG_ENTRY;
}

/**
 * Whether a binding of another kind owns a name at the place of a statement: a local, a parameter, a catch parameter,
 * a function, or a class in a scope below the module. The name the call would use (`Dialog`, the local name of the
 * import `addNamedImport()` finds in the module it adds to, or the namespace of `ns.Dialog`) would then mean something
 * else there. A binding at the top of the module is the import itself or a collision that `addNamedImport()` reports.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {{path: object, origin: object}} target The place and where `Loading` came from.
 * @returns {boolean} `true` when a nearer scope declares the name.
 */
function isShadowed(ctx, { path, origin }) {
  const existing = origin.namespace ? null : getImportedBindings(ctx.j, ctx.root, dialogSource(origin))
    .find(binding => binding.form === 'named' && binding.imported === 'Dialog' && binding.kind === 'value');
  const name = origin.namespace ?? existing?.local ?? 'Dialog';
  const bound = lookup(path.get('expression'), name);

  return bound !== null && bound.scope?.type !== 'Program';
}

/**
 * Add the `Dialog` plugin next to the registration of `Loading`: the import (into the declaration that imports
 * `Loading` from `handsontable/plugins`, or a declaration of its own after the one that imports it from
 * `handsontable/plugins/loading`) and a `registerPlugin(Dialog)` statement before the `Loading` one. Every `Loading`
 * registration that stands where it can be edited gets one, unless a registration of `Dialog` at the top of the module
 * (one that the file has, or one this pass adds) already covers it. A registration that cannot be edited and is not
 * covered is reported. The order of the two registrations does not matter: 19.0 throws when a grid is created
 * (`initializePlugins()` checks `PLUGIN_DEPS`), not when `Loading` is registered, so `Dialog` covers `Loading` when both
 * run before the first grid. The tool cannot see the first grid, so `registerPlugin(Loading); new Handsontable(...);
 * registerPlugin(Dialog)` in one block stays silent.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {import('../../../src/types.mjs').Rule} rule The rule.
 * @returns {void}
 */
function addDialog(ctx, rule) {
  const { j, root } = ctx;
  const registrations = findRegistrations(ctx, 'Loading')
    .sort((a, b) => (a.path.node.start ?? 0) - (b.path.node.start ?? 0));

  if (registrations.length === 0) {
    return;
  }

  const dialogs = findRegistrations(ctx, 'Dialog');
  // A registration of `Dialog` covers the `Loading` registrations of the same statement list, before or after it, and
  // every one in the file when it stands at the top of the module.
  const lists = new Set(dialogs.map(item => listOf(item.path)).filter(Boolean));
  let atTop = dialogs.some(item => isModuleLevel(item.path));
  const edits = [];
  const left = [];

  for (const registration of registrations) {
    const list = listOf(registration.path);

    if (atTop || (list && lists.has(list))) {
      continue;
    }

    const target = placeable(ctx, registration);

    if (target && nameIsFree(ctx) && !isShadowed(ctx, target)) {
      edits.push(target);
      lists.add(list);
      atTop = atTop || isModuleLevel(registration.path);
    } else {
      left.push(registration);
    }
  }

  // The last edit first, so the paths of the edits before it stay where they were.
  for (const target of [...edits].reverse()) {
    const { origin, call } = target;
    let reference;
    let how;

    if (origin.namespace) {
      reference = j.memberExpression(j.identifier(origin.namespace), j.identifier('Dialog'));
      how = `${origin.namespace}.Dialog`;
    } else {
      const result = addNamedImport(j, root, {
        source: dialogSource(origin),
        imported: 'Dialog',
        anchor: origin.binding.declaration,
      });

      if (result.reason === 'collision') {
        left.push({ path: call, line: call.node.loc?.start.line });

        continue;
      }

      reference = j.identifier(result.local);
      how = result.local;
    }

    const register = argument => j.expressionStatement(j.callExpression(j.identifier(call.node.callee.name),
      [argument]));
    const dialog = register(reference);

    // Both calls are new statements, in the place of the old one. recast keeps the blank line that stood around an old
    // statement wherever it moves, so an old `registerPlugin(Loading)` that stayed would take its blank line between
    // the two calls. The comments above the old statement stay above the pair.
    dialog.comments = target.path.node.comments;

    const line = call.node.loc?.start.line;

    target.path.replace(dialog, register(call.node.arguments[0]));
    ctx.markChanged();
    ctx.report({
      ruleId: rule.id,
      severity: 'changed',
      line,
      message: `Registered the Dialog plugin before Loading, with registerPlugin(${how}). Handsontable 19.0 throws `
        + 'when a grid is created with Loading registered and Dialog not, because Loading shows its overlay through '
        + 'Dialog. A registerPlugin() call for a plugin that is registered already does nothing, so a file elsewhere '
        + 'that registers Dialog too is harmless.',
    });
  }

  for (const registration of left) {
    ctx.report({
      ruleId: rule.id,
      severity: 'manual',
      line: registration.line ?? registration.path.node.loc?.start.line,
      message: rule.message,
    });
  }
}

/**
 * The `19.0.0/loading-without-dialog` rule. A file that imports the `Loading` plugin from a Handsontable plugins
 * module and registers it with `registerPlugin(Loading)`, with no registration of `Dialog` at the top of the module,
 * gets the `Dialog` import and `registerPlugin(Dialog)` before each call that is a whole statement. Every other
 * registration (inside a braceless `if`, with several arguments, through a member callee or a namespace of the
 * `handsontable/plugins/loading` entry, with a `Dialog` name that another import or another block of a Vue file owns,
 * or in a file that calls `registerAllPlugins()` or imports the full package) is reported as before. A plugin
 * registered in another file is not known, and adding the registration is harmless, because `registerPlugin()` ignores
 * a plugin that is registered already.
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

    if (rewrites(rule) && !registersEverything(ctx)) {
      addDialog(ctx, rule);

      return;
    }

    reportMatches(ctx, rule);
  },
};
