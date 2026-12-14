import { unwrapNode } from '../../../src/lib/ast.mjs';
import { hotBindingsOf } from '../../../src/lib/hot-bindings.mjs';
import { addNamedImport, getImportedBindings, isNameTaken } from '../../../src/lib/imports.mjs';
import { lookup } from '../../../src/lib/scope.mjs';
import { rewrites } from '../../../src/lib/safety.mjs';
import {
  findRegistrations,
  importsFullPackage,
  registersEverything,
  reportMatches,
} from '../../../src/transforms/detect.mjs';

const PLUGINS = 'handsontable/plugins';
const LOADING_ENTRY = 'handsontable/plugins/loading';
const DIALOG_ENTRY = 'handsontable/plugins/dialog';
const LISTS = new Set(['Program', 'BlockStatement', 'TSModuleBlock', 'StaticBlock']);
const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'ObjectMethod',
  'ClassMethod', 'ClassPrivateMethod']);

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
 * Whether a call that registers `Dialog` can be attributed to Handsontable, so that it may stand for the registration a
 * `Loading` call needs: a plain callee that is the `registerPlugin` of Handsontable or the global
 * (`calleeIsHandsontable()`), the `registerPlugin` key destructured from a `require()` of a Handsontable module, or
 * the `registerPlugin` member of a name that holds a Handsontable module (`plugins.registerPlugin(plugins.Dialog)`
 * after `import * as plugins` or `const plugins = require(...)`). Any other callee (`registry.registerPlugin(Dialog)`, a `registerPlugin` of another module)
 * may do anything with the plugin, so it covers nothing.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {object} call NodePath of the call.
 * @returns {boolean} `true` when the call registers the plugin with Handsontable.
 */
function registrarIsHandsontable(ctx, call) {
  const { callee } = call.node;
  const isHot = source => typeof source === 'string'
    && (source === 'handsontable' || source.startsWith('handsontable/'));
  const requiredFrom = (init) => {
    const required = init?.type === 'CallExpression' && init.callee.type === 'Identifier'
      && init.callee.name === 'require';

    return required ? init.arguments[0]?.value : null;
  };
  const declarators = () => ctx.root.find(ctx.j.VariableDeclarator).paths().map(path => path.node);

  if (callee.type === 'MemberExpression') {
    const object = callee.object;
    const named = !callee.computed && callee.property.type === 'Identifier'
      && callee.property.name === 'registerPlugin';

    if (!named || object.type !== 'Identifier') {
      return false;
    }

    // The name before the dot must hold a Handsontable module: a namespace or default import, or a `require()`.
    const bound = lookup(call.get('callee', 'object'), object.name);

    return bound !== null && (getImportedBindings(ctx.j, ctx.root, isHot)
      .some(binding => binding.form !== 'named' && binding.specifier.node.local === bound.idNode)
      || declarators().some(node => node.id === bound.idNode && isHot(requiredFrom(node.init))));
  }

  if (callee.type !== 'Identifier') {
    return false;
  }

  if (calleeIsHandsontable(ctx, call)) {
    return true;
  }

  // `const { registerPlugin } = require('handsontable/plugins')`, also under another local name. The key must be
  // `registerPlugin`: any other export under that name registers nothing.
  const bound = lookup(call.get('callee'), callee.name);
  const keyOf = property => (property.key?.type === 'Identifier' ? property.key.name : property.key?.value);

  return bound !== null && declarators().some(node => node.id.type === 'ObjectPattern' && isHot(requiredFrom(node.init))
    && node.id.properties.some(property => !property.computed && keyOf(property) === 'registerPlugin'
      && (property.value === bound.idNode || property.key === bound.idNode)));
}

/**
 * Whether a comment would be lost when the statement of a registration is replaced by two new ones. A comment above the
 * statement moves to the pair. A comment anywhere else cannot move without a choice about which of the two calls it
 * belongs to: one after the statement on its line, one between the call and its semicolon, or one among the callee,
 * the parentheses, and the argument. The statement is then reported and left alone.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {object} statement NodePath of the expression statement.
 * @param {object} call NodePath of the call.
 * @returns {boolean} `true` when a comment would not survive the rewrite.
 */
function hasLooseComment(ctx, statement, call) {
  const attached = [statement.node, call.node, call.node.callee].flatMap(node => node.comments ?? []);

  if (attached.some(item => !item.leading)) {
    return true;
  }

  const [argument] = call.node.arguments;
  const { loc } = statement.node;
  const lines = loc?.lines;

  if (!lines || !loc.start || !loc.end || !argument.loc?.start || !argument.loc?.end) {
    return true;
  }

  // What is left of the statement once its argument and the comments attached to it are cut out holds a name,
  // parentheses, and a semicolon, so a slash is a comment. The argument node moves to the new call with its comments.
  // The text is read by line and column from the lines of the parse, never by offset: the offsets of the parser count
  // the line breaks of the platform and the leading tabs as spaces, so they are not offsets of the text of the part.
  const before = (a, b) => a.line < b.line || (a.line === b.line && a.column <= b.column);
  const cuts = [argument, ...(argument.comments ?? [])].filter(node => node.loc?.start && node.loc?.end)
    .sort((a, b) => (before(a.loc.start, b.loc.start) ? -1 : 1));
  let rest = '';
  let at = loc.start;

  for (const cut of cuts) {
    if (before(at, cut.loc.start) && before(cut.loc.end, loc.end)) {
      rest += lines.sliceString(at, cut.loc.start);
      at = cut.loc.end;
    }
  }

  return /\//.test(rest + lines.sliceString(at, loc.end));
}

/**
 * The one place a registration can be edited: a `registerPlugin(Loading)` call of one argument that is a whole
 * statement of a statement list, written with the plain `registerPlugin` name, with no comment that the rewrite
 * would lose.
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
    || !Array.isArray(statement.parent.node.body) || hasLooseComment(ctx, statement, call)) {
    return null;
  }

  return { path: statement, call, origin };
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
 * The statement lists a call runs in, from the one that holds its statement outward: the blocks around it up to the
 * body of the function (or class static block, or module) that holds it, never across a function or a static block,
 * which is another execution context. Each item names the statement of that list the call is inside of (`holder`): the
 * statement of the call itself for the innermost list, the statement that holds the nested block for the others.
 *
 * @param {object} path NodePath of a call.
 * @returns {Array<{list: object[], holder: object}>} The lists and holders, innermost first.
 */
function enclosingLists(path) {
  const lists = [];
  let child = path.parent;

  for (let current = child?.parent; current; child = current, current = current.parent) {
    if (Array.isArray(current.node.body) && LISTS.has(current.node.type) && current.node.body.includes(child.node)) {
      lists.push({ list: current.node.body, holder: child.node });
    }

    if (FUNCTIONS.has(current.node.type) || current.node.type === 'StaticBlock') {
      break;
    }
  }

  return lists;
}

/**
 * Whether an expression is a literal that evaluates with no code: a number, string, boolean, `null`, bigint, regular
 * expression, or a template with no substitution.
 *
 * @param {object} node An expression node.
 * @returns {boolean} `true` for a literal.
 */
function isLiteralValue(node) {
  const target = unwrapNode(node);

  return target.type === 'TemplateLiteral' ? target.expressions.length === 0 : /Literal$/.test(target.type);
}

/**
 * Whether an argument is a literal or an identifier. A member read is not plain: a getter may run code or throw.
 *
 * @param {object} node An expression node.
 * @returns {boolean} `true` for a plain value.
 */
function isPlainValue(node) {
  const target = unwrapNode(node);

  return isLiteralValue(target) || target.type === 'Identifier';
}

/**
 * Whether a statement between a `Loading` registration and a `Dialog` one can neither leave the list early nor run
 * other code: a function or type declaration, a variable with literal values, or a plain
 * `registerPlugin(value)` call under one of the names the two registrations use.
 *
 * @param {object} statement A statement node.
 * @param {Set<string>} callees The names of the callees of the two registrations.
 * @returns {boolean} `true` when the statement only declares or registers.
 */
function isInertStatement(statement, callees) {
  switch (statement.type) {
    case 'FunctionDeclaration':
    case 'TSTypeAliasDeclaration':
    case 'TSInterfaceDeclaration':
      return true;
    case 'VariableDeclaration':
      return statement.declarations.every(item => item.id.type === 'Identifier' && (!item.init
        || isLiteralValue(item.init)));
    case 'ExpressionStatement': {
      const call = statement.expression;

      return call.type === 'CallExpression' && call.callee.type === 'Identifier' && callees.has(call.callee.name)
        && call.arguments.every(isPlainValue);
    }
    default:
      return false;
  }
}

/**
 * Where a registration of `Dialog` stands: in a statement list, before the statement `node` (a registration the pass
 * is about to add) or as the statement `node`.
 *
 * @typedef {{list: object[], node: object, added: boolean, callee: string|null}} DialogSite
 */

/**
 * Whether a registration of `Dialog` certainly runs whenever a registration of `Loading` does, in the same function (or
 * module, or static block). The `Dialog` statement must stand in a statement list that holds the `Loading` statement or
 * a block around it. A `Dialog` statement before the statement that holds the `Loading` call has run when control gets
 * to it. One after it covers only when the `Loading` call is a statement of that very list and only inert statements
 * (`isInertStatement()`) stand between: a `return`, `throw`, `break`, `await`, or any call that may throw could skip
 * the `Dialog`, and a `Loading` nested in a block of the list could run on a path that skips it. Two statements of one
 * module that no such statement separates cover each other whatever their order, because Handsontable 19.0 checks the
 * plugin dependencies when a grid is created, not when the plugin is registered.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {DialogSite} site The `Dialog` registration.
 * @param {object} registration One `Loading` call the finder returned.
 * @returns {boolean} `true` when the `Dialog` registration is certain to run.
 */
function covers(ctx, site, registration) {
  const chain = enclosingLists(registration.path);
  const level = chain.findIndex(item => item.list === site.list);

  if (level === -1) {
    return false;
  }

  const { list, holder } = chain[level];
  const at = list.indexOf(site.node);
  const from = list.indexOf(holder);

  if (at < from || (site.added && at <= from)) {
    return true;
  }

  // Only a `Loading` call that is a statement of this very list: a call inside a braceless statement, or inside an
  // expression, has code of its own after it in the statement that holds it.
  if (level !== 0 || listOf(registration.path) !== list) {
    return false;
  }

  const between = list.slice(from + 1, at);

  if (between.length === 0) {
    return true;
  }

  // The statements between are judged by the name of their callee, so that name must be the `registerPlugin` of
  // Handsontable (or the global) here: one that the file declares or takes from another module may run any code.
  const callee = registration.path.node.callee;

  if (callee?.type !== 'Identifier' || site.callee !== callee.name || !calleeIsHandsontable(ctx, registration.path)) {
    return false;
  }

  const callees = new Set([callee.name]);

  return between.every(statement => isInertStatement(statement, callees));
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
 * Whether adding `Dialog` to the imports would find the name taken: another declaration of the module (or a global use)
 * owns it, or an edit of this pass already took it for the import of another module. The imports of the file are read
 * before any edit, so the answer is the one `addNamedImport()` gives when it runs.
 *
 * @param {import('../../../src/types.mjs').Ctx} ctx The transform context of a `js` part.
 * @param {{origin: object}} target The place and where `Loading` came from.
 * @param {Set<string>} claimed The modules an edit of this pass adds the import to.
 * @param {{taken: boolean}} name The answer of the file for the name `Dialog`, read once.
 * @returns {boolean} `true` when the import cannot be added.
 */
function importWouldCollide(ctx, { origin }, claimed, name) {
  if (origin.namespace) {
    return false;
  }

  const source = dialogSource(origin);

  if (claimed.has(source) || getImportedBindings(ctx.j, ctx.root, source)
    .some(binding => binding.form === 'named' && binding.imported === 'Dialog' && binding.kind === 'value')) {
    return false;
  }

  return claimed.size > 0 || name.taken;
}

/**
 * Add the `Dialog` plugin next to the registration of `Loading`: the import (into the declaration that imports
 * `Loading` from `handsontable/plugins`, or a declaration of its own after the one that imports it from
 * `handsontable/plugins/loading`) and a `registerPlugin(Dialog)` statement before the `Loading` one. Every `Loading`
 * registration that stands where it can be edited gets one, unless a registration of `Dialog` is certain to run
 * whenever it does (`covers()`: one the file has, or one this pass adds in front of an earlier registration). A
 * registration that cannot be edited and is not covered is reported. A registration that was left out because an
 * added `Dialog` covers it is reported when that edit cannot be made after all, so none ends with no rewrite and no
 * entry. The order of two registrations that nothing separates does not matter: 19.0 throws when a grid is created
 * (`initializePlugins()` checks `PLUGIN_DEPS`), not when `Loading` is registered. A `Dialog` registration that stands
 * where the tool cannot show it runs first (after a `return`, a `throw`, a call, or in a block that the `Loading`
 * statement is not part of) covers nothing, and the `Loading` registration gets its own.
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

  /** @type {DialogSite[]} */
  const sites = findRegistrations(ctx, 'Dialog').filter(item => registrarIsHandsontable(ctx, item.path)).map(item => ({
    list: listOf(item.path),
    node: item.path.parent.node,
    added: false,
    callee: item.path.node.callee?.name ?? null,
  })).filter(site => site.list);
  const claimed = new Set();
  const name = { taken: isNameTaken(j, root, 'Dialog', null) };
  const edits = [];
  const left = [];
  const dependents = [];

  for (const registration of registrations) {
    const covering = sites.filter(site => covers(ctx, site, registration));

    if (covering.some(site => !site.added)) {
      continue;
    }

    if (covering.length > 0) {
      dependents.push({ registration, relies: covering.map(site => site.edit) });

      continue;
    }

    const target = placeable(ctx, registration);

    if (target && nameIsFree(ctx) && !isShadowed(ctx, target) && !importWouldCollide(ctx, target, claimed, name)) {
      const edit = { ...target, failed: false };

      edits.push(edit);
      sites.push({ list: listOf(registration.path), node: target.path.node, added: true, callee: null, edit });

      if (!target.origin.namespace) {
        claimed.add(dialogSource(target.origin));
      }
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
        target.failed = true;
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
    dialog.comments = [...new Set([target.path.node, call.node, call.node.callee]
      .flatMap(node => node.comments ?? []))];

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

  // A registration left out because an added Dialog covers it has nothing covering it when every such edit failed.
  for (const { registration, relies } of dependents) {
    if (relies.every(edit => edit.failed)) {
      left.push(registration);
    }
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
 * module and registers it with `registerPlugin(Loading)` gets the `Dialog` import and `registerPlugin(Dialog)` before
 * each call that is a whole statement, unless a registration of `Dialog` is certain to run whenever the call does
 * (`covers()`: one before the call in the same function, or one after it with only inert statements between). Every
 * other registration (inside a braceless `if`, with several arguments, through a member callee or a namespace of the
 * `handsontable/plugins/loading` entry, with a comment inside or after it, with a `Dialog` name that another import or
 * another block of a Vue file owns, or taken with `require()`) is reported as before. A part that registers every
 * plugin (`registerAllPlugins()`, `registerAllModules()`, or the full package in use) gets no entry. A plugin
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

    if (registersEverything(ctx)) {
      return;
    }

    // An import of the full package that no code reads may be dropped by a bundler: the tool cannot tell, so it reports.
    if (rewrites(rule) && !importsFullPackage(ctx)) {
      addDialog(ctx, rule);

      return;
    }

    reportMatches(ctx, rule);
  },
};
