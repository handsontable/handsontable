import { anchorForProperty } from '../lib/anchor.mjs';
import { calleeName, propertyName, stringValue, unwrapNode, unwrapPath } from '../lib/ast.mjs';
import { collectHotBindings } from '../lib/hot-bindings.mjs';
import { removalAdvice, renameKey } from '../lib/rename-key.mjs';
import { reportInstead, rewrites } from '../lib/safety.mjs';
import { invalidateScope, lookup } from '../lib/scope.mjs';
import { suggestFor } from '../lib/suggest/index.mjs';
import { assertRenameOrRemoval, problemsOf } from '../lib/validate.mjs';

/**
 * Callee names that take a theme config or params object. `registerTheme(name, config)` and
 * `reinitTheme(name, config)` are the functions exported by `handsontable/themes`, and `.params(object)` is
 * the method of a registered theme (`getTheme('main')?.params({ tokens: {...} })`). `createTheme` is not
 * public API, so it is not listed.
 */
const DEFAULT_CALLEES = ['registerTheme', 'reinitTheme', 'params'];

const NON_TOKEN_SECTIONS = new Set(['colors', 'icons', 'sizing', 'density']);
const HANDSONTABLE_SOURCE = /^(?:@handsontable\/|handsontable(?:\/|$))/;
const THEMES_SOURCE = /^handsontable\/themes(?:\/|$)/;

/**
 * Collect the module names a file imports or requires.
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The file's Collection.
 * @returns {string[]} Module specifiers.
 */
function moduleSources(j, root) {
  const sources = root.find(j.ImportDeclaration).nodes().map(node => node.source.value);

  root.find(j.CallExpression, { callee: { type: 'Identifier', name: 'require' } }).forEach((path) => {
    const [argument] = path.node.arguments;

    if (typeof argument?.value === 'string') {
      sources.push(argument.value);
    }
  });

  return sources;
}

/**
 * Callee names that are methods and so need a theme receiver (`x.params(...)`). The other callees are the functions
 * of `handsontable/themes`, which are recognized by name.
 */
const METHOD_CALLEES = new Set(['params']);

/**
 * Collect the identifiers a file binds to `handsontable/themes`: default, named, and namespace imports, and the
 * result of `require('handsontable/themes')` (whole or destructured).
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The file's Collection.
 * @returns {Set<object>} The declaring `Identifier` nodes.
 */
function themeIdentifiers(j, root) {
  const ids = new Set();

  root.find(j.ImportDeclaration)
    .filter(path => THEMES_SOURCE.test(String(path.node.source.value)))
    .forEach(path => path.node.specifiers.forEach(specifier => ids.add(specifier.local)));

  root.find(j.VariableDeclarator).forEach((path) => {
    const init = unwrapNode(path.node.init);
    const isRequire = init?.type === 'CallExpression' && init.callee.type === 'Identifier'
      && init.callee.name === 'require' && THEMES_SOURCE.test(String(init.arguments[0]?.value));

    if (!isRequire) {
      return;
    }

    if (path.node.id.type === 'Identifier') {
      ids.add(path.node.id);
    } else if (path.node.id.type === 'ObjectPattern') {
      path.node.id.properties.forEach((property) => {
        if (property.value?.type === 'Identifier') {
          ids.add(property.value);
        }
      });
    }
  });

  return ids;
}

/**
 * Whether an expression is a theme: a binding of `handsontable/themes` (or a variable that holds a theme, see
 * `addThemeVariables`), a call of such a function or method, or a member of one.
 *
 * @param {object} path NodePath of the expression.
 * @param {Set<object>} ids Declaring identifiers of theme bindings.
 * @param {import('../lib/hot-bindings.mjs').HotBindings} bindings Result of `collectHotBindings`, which knows the
 * `Handsontable` namespace.
 * @returns {boolean} `true` when the expression is rooted at the theme API.
 */
function isThemeReceiver(path, ids, bindings) {
  const target = unwrapPath(path);
  const { node } = target;

  switch (node.type) {
    case 'Identifier': {
      const binding = lookup(target, node.name, 'value');

      return Boolean(binding) && ids.has(binding.idNode);
    }
    case 'CallExpression':
    case 'OptionalCallExpression':
      return isThemeReceiver(target.get('callee'), ids, bindings);
    case 'MemberExpression':
    case 'OptionalMemberExpression':
      // `Handsontable.themes` is the registry that `handsontable/themes` exports, set on the namespace at run time.
      return bindings.resolveNamespaceMember(target) === 'themes'
        || isThemeReceiver(target.get('object'), ids, bindings);
    default:
      return false;
  }
}

/**
 * Add the variables that hold a theme to the theme bindings of a file, one hop: `const theme = registerTheme(...)`.
 * A variable counts only when every value it can hold is a theme: the initializer and every assignment, in any
 * scope. A `require('handsontable/themes')` binding that the file sets again stops counting too.
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The file's Collection.
 * @param {Set<object>} ids Declaring identifiers of `handsontable/themes` bindings. The variables are added.
 * @param {import('../lib/hot-bindings.mjs').HotBindings} bindings Result of `collectHotBindings`.
 * @returns {void}
 */
function addThemeVariables(j, root, ids, bindings) {
  const found = [];
  const dropped = [];

  root.find(j.VariableDeclarator).forEach((path) => {
    const id = path.node.id;

    if (id.type !== 'Identifier') {
      return;
    }

    const history = bindings.valuesOf(path.get('id'));

    if (ids.has(id)) {
      if (history && (history.opaque || history.values.length > 1)) {
        dropped.push(id);
      }

      return;
    }

    if (path.node.init && history?.variable && !history.opaque && history.values.length > 0
      && history.values.every(value => isThemeReceiver(value, ids, bindings))) {
      found.push(id);
    }
  });
  dropped.forEach(id => ids.delete(id));
  found.forEach(id => ids.add(id));
}

/**
 * The theme config objects an argument stands for: the object itself, through a type assertion, and both branches of a
 * conditional or a logical expression. Anything else (a call, a name) is not read.
 *
 * @param {object} path NodePath of an argument.
 * @returns {object[]} NodePaths of object literals.
 */
function configObjects(path) {
  const target = unwrapPath(path);

  switch (target.node.type) {
    case 'ObjectExpression':
      return [target];
    case 'ConditionalExpression':
      return [...configObjects(target.get('consequent')), ...configObjects(target.get('alternate'))];
    case 'LogicalExpression':
      return [...configObjects(target.get('left')), ...configObjects(target.get('right'))];
    default:
      return [];
  }
}

/**
 * The properties that name a theme token in the argument of a theme call. The theme API takes
 * `{ name, sizing, density, icons, colors, tokens, colorScheme }` and holds every token in `tokens`
 * (`handsontable/src/themes/types.ts`, `ThemeParams`), so a key of `colors`, `icons`, `sizing`, or `density` that
 * spells a token name is a palette entry, an icon slot, or a size, and no token.
 *
 * @param {object} argument NodePath of an argument of a theme call.
 * @returns {object[]} NodePaths of the properties of every `tokens` object.
 */
function tokenProperties(argument) {
  const found = [];

  for (const config of configObjects(argument)) {
    config.node.properties.forEach((property, index) => {
      if (!['ObjectProperty', 'Property'].includes(property.type) || propertyName(property) !== 'tokens') {
        return;
      }

      for (const tokens of configObjects(config.get('properties', index, 'value'))) {
        tokens.node.properties.forEach((token, position) => {
          if (['ObjectProperty', 'Property'].includes(token.type)) {
            found.push(tokens.get('properties', position));
          }
        });
      }
    });
  }

  return found;
}

/**
 * Whether a property is a value of `colors`, `icons`, `sizing`, or `density`, the parts of a theme config that hold no
 * token.
 *
 * @param {object} property NodePath of a property.
 * @returns {boolean} `true` when an enclosing property has one of those names.
 */
function inNonTokenSection(property) {
  for (let current = property.parent?.parent; current; current = current.parent) {
    if (['ObjectProperty', 'Property'].includes(current.node.type)
      && NON_TOKEN_SECTIONS.has(propertyName(current.node))) {
      return true;
    }
  }

  return false;
}

/**
 * The name a `registerTheme()` call gives its theme: its first argument when that is a string, else the `name` of the
 * config object it takes. Any other call, or a name the tool cannot read, gives `null`.
 *
 * @param {object} call NodePath of the call.
 * @returns {string|null} The name.
 */
function themeNameOf(call) {
  if (calleeName(call.node.callee) !== 'registerTheme') {
    return null;
  }

  const [first] = call.node.arguments.map(argument => unwrapNode(argument));
  const name = stringValue(first);

  if (name !== null || first?.type !== 'ObjectExpression') {
    return name;
  }

  const key = first.properties.find(property => propertyName(property) === 'name');

  return key ? stringValue(unwrapNode(key.value)) : null;
}

/**
 * The tokens an object literal sets, each as a string, a list of strings (`[light, dark]`), or `null` for a value
 * the tool cannot read. An object with a spread, a computed key, or a method or accessor gives `null`: it may set any
 * token, before or after.
 *
 * @param {object} tokens An `ObjectExpression` node.
 * @returns {Map<string, string|string[]|null>|null} The tokens.
 */
function tokenValuesOf(tokens) {
  const values = new Map();
  const properties = tokens.properties ?? [];

  if (properties.some(property => !['ObjectProperty', 'Property'].includes(property.type)
    || (property.kind !== undefined && property.kind !== 'init') || property.method === true
    || typeof propertyName(property) !== 'string')) {
    return null;
  }

  properties.forEach((property) => {
    const name = propertyName(property);

    const value = unwrapNode(property.value);
    const items = value?.type === 'ArrayExpression' ? value.elements.map(item => stringValue(unwrapNode(item))) : null;

    if (items) {
      values.set(name, items.length > 0 && items.every(item => item !== null) ? items : null);
    } else {
      values.set(name, stringValue(value));
    }
  });

  return values;
}

/**
 * Renames and removes theme tokens (`wrapperBorderRadius` to `borderRadius`, removal of `wrapperBorderWidth`).
 *
 * It rewrites a property key only in the `tokens` object of an object that is an argument of a call to
 * `registerTheme`, `reinitTheme`, or `.params()` (a rule may list other names in `callees`). A `.params()` call
 * needs a theme receiver: a call chain rooted at a binding of `handsontable/themes`, or a variable that holds
 * one. The call must sit
 * in a file that imports a `handsontable` module or mentions the `Handsontable` global. The same key anywhere
 * else is never rewritten. It is only reported (`manual`) when the file imports `handsontable/themes`, because
 * the object may reach the theme API through a variable.
 *
 * - Rename: the key changes and the value stays. A shorthand property turns into `to: from`. When the object
 *   already has the new key, nothing changes and a `manual` entry is reported.
 * - Removal (`removed: true`): the property stays and gets a TODO comment with the rule's advice, once. The comment
 *   goes before the property when it has lines of its own, else before the enclosing statement.
 *
 * A rule whose `safe` is not `true` never edits code. It reports `manual` entries instead, and leaves a TODO comment
 * when the rule asks for one (see `lib/safety.mjs`).
 *
 * @type {import('../types.mjs').Transform}
 */
const themeTokens = {
  kinds: ['themeToken'],
  fileKinds: ['js'],

  /**
   * @param {import('../types.mjs').Rule} rule A `themeToken` rule.
   * @returns {string[]} The problems of the rule.
   */
  validate(rule) {
    return problemsOf(() => assertRenameOrRemoval(rule));
  },

  /**
   * @param {import('../types.mjs').Ctx} ctx Context of a `js` part.
   * @param {import('../types.mjs').Rule[]} rules `themeToken` rules.
   * @returns {void}
   */
  apply(ctx, rules) {
    const { j, root } = ctx;
    const entries = rules.filter((rule) => {
      assertRenameOrRemoval(rule);

      return ctx.source.includes(rule.from);
    });

    if (entries.length === 0) {
      return;
    }

    const sources = moduleSources(j, root);
    const knowsHandsontable = sources.some(source => HANDSONTABLE_SOURCE.test(source))
      || /\bHandsontable\b/.test(ctx.source);
    const importsThemes = sources.some(source => THEMES_SOURCE.test(source));
    const handled = new Set();
    const propertiesIn = path => [...j(path).find(j.ObjectProperty).paths(), ...j(path).find(j.Property).paths()];

    const handle = (rule, property, call) => {
      handled.add(property.node);

      if (rule.removed === true) {
        const tokens = tokenValuesOf(property.parent.node);
        const code = tokens === null ? null : suggestFor(rule, { themeName: themeNameOf(call), tokens });

        ctx.todo(anchorForProperty(property), rule.id, removalAdvice(rule, rule.from), undefined,
          code === null ? {} : { suggestions: [{ code }] });

        return;
      }

      if (!rewrites(rule)) {
        reportInstead(ctx, rule, property.node.loc?.start?.line, `Rename the ${rule.from} token to ${rule.to}.`);

        return;
      }

      const siblings = property.parent.node.properties ?? [];

      if (siblings.some(sibling => sibling !== property.node && propertyName(sibling) === rule.to)) {
        ctx.report({
          ruleId: rule.id,
          severity: 'manual',
          line: property.node.loc?.start?.line,
          message: `Both ${rule.from} and ${rule.to} are set in this object. Remove ${rule.from} by hand.`,
        });

        return;
      }

      renameKey(j, property, rule.from, rule.to);
      ctx.markChanged();
      ctx.report({
        ruleId: rule.id,
        severity: 'changed',
        line: property.node.loc?.start?.line,
        message: `Renamed the ${rule.from} token to ${rule.to}.`,
      });
    };

    if (knowsHandsontable) {
      const calls = [...root.find(j.CallExpression).paths(), ...root.find(j.OptionalCallExpression).paths()];

      invalidateScope();

      const themeIds = themeIdentifiers(j, root);
      const bindings = collectHotBindings(j, root);

      addThemeVariables(j, root, themeIds, bindings);

      for (const call of calls) {
        const name = calleeName(call.node.callee);
        const onTheme = !METHOD_CALLEES.has(name) || (call.node.callee.type !== 'Identifier'
          && isThemeReceiver(unwrapPath(call.get('callee')).get('object'), themeIds, bindings));

        if (!onTheme) {
          continue;
        }

        for (const rule of entries.filter(entry => (entry.callees ?? DEFAULT_CALLEES).includes(name))) {
          for (const argument of call.get('arguments').map(path => path)) {
            tokenProperties(argument)
              .filter(property => propertyName(property.node) === rule.from && !handled.has(property.node))
              .forEach(property => handle(rule, property, call));
          }
        }
      }
    }

    if (!importsThemes) {
      return;
    }

    for (const property of propertiesIn(root.paths()[0])) {
      const name = propertyName(property.node);
      const rule = entries.find(entry => entry.from === name);

      if (!rule || handled.has(property.node) || inNonTokenSection(property)) {
        continue;
      }

      ctx.report({
        ruleId: rule.id,
        severity: 'manual',
        line: property.node.loc?.start?.line,
        message: rule.removed === true
          ? (rule.advice ?? `${rule.from} was removed.`)
          : `Rename the ${rule.from} token to ${rule.to} if this object is passed to the theme API.`,
      });
    }
  },
};

export default themeTokens;
