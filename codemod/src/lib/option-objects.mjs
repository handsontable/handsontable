/**
 * Finds the object literals in a file that hold Handsontable options (grid, column, and cell settings), with a
 * confidence for each, and the JSX attributes of the wrapper components that act as options. Option rules use
 * it to decide whether a key such as `correctFormat` is Handsontable's before they touch it.
 *
 * A match is `high` when the file shows it: the second argument of `new <namespace>(...)`, the argument of
 * `.updateSettings()`, `settings={...}` on a wrapper component, a `GridSettings` (or similar) annotation, and
 * what hangs below those (`columns`, `cell`, `cells`, also as props of a wrapper component). The elements of an
 * array annotated `ColumnSettings[]` (also `readonly ColumnSettings[]`, `Array<ColumnSettings>`, and `satisfies` one
 * of them) are column objects of the same confidence, and an object annotated `Events` is a map of hooks (role
 * `hooks`). It is `medium` when only the keys suggest it.
 *
 * @module lib/option-objects
 */

import { readFileSync } from 'node:fs';
import {
  calleeName,
  isFunctionNode,
  memberName,
  propertyName,
  stringValue,
  typeArguments,
  unwrapNode,
  unwrapPath,
} from './ast.mjs';
import { receiverOfGrid } from './hot-bindings.mjs';
import { boundOptionSites, templateDeclaredNames, templateWrittenNames } from './option-sites.mjs';
import { blankHtmlComments } from './tool-comments.mjs';
import { findReferences, invalidateScope, lookup } from './scope.mjs';

/**
 * One option object found in a file.
 *
 * @typedef {object} OptionObject
 * @property {object} path NodePath of the `ObjectExpression`.
 * @property {'high'|'medium'} confidence How sure the finder is that this is a Handsontable options object.
 * @property {'grid'|'column'|'cell'|'hooks'} role Which level of the cascade the object configures, or `hooks` for
 * a map of hook callbacks (an object annotated `Events`). A `medium` object that is not below another match is
 * reported as `grid`.
 * @property {string} origin Where the match came from: `new`, `updateSettings`, `jsx-settings`, `annotation`,
 * `columns`, `columns()`, `cell`, `cells()`, `spread`, `settings-binding` (a `settings` binding of a component
 * template), or `heuristic`. A `:identifier` suffix means the object was reached through a variable in the same file.
 * @property {string[]} [keys] For a `heuristic` object: the known option names it sets, in source order.
 * @property {boolean} annotated A type annotation, `as`, or `satisfies` names the object itself as Handsontable's
 * (`GridSettings`, `ColumnSettings`), whichever pass found it first.
 * @property {BoundTag[]} [boundBy] For an object below a `columns`, `cell`, or `cells` option that a template of the
 * component binds to a name of the script: each `<hot-table>` that binds it, which is the level above the object.
 */

/**
 * A `<hot-table>` of a component template that binds names of the script (`analyzeOptionObjects()`).
 *
 * @typedef {object} BoundTag
 * @property {import('./option-sites.mjs').TagAttribute[]} attributes Every attribute of the tag.
 * @property {object[]} settings NodePaths of the objects its `settings` binding holds, when it binds a name the tool
 * follows (empty otherwise).
 */

/**
 * One option given as a JSX attribute of a wrapper component, or as a property of a spread object.
 *
 * @typedef {object} JsxOptionAttribute
 * @property {string} name Attribute or property name.
 * @property {object} attributePath NodePath of the `JSXAttribute`, or of the property for a spread object.
 * @property {object|null} valuePath NodePath of the value expression or string literal, `null` for a bare
 * boolean attribute (`<HotTable colHeaders />`), and the method itself for an object method.
 * @property {'grid'|'column'} elementRole `grid` for `HotTable`, `column` for `HotColumn`.
 * @property {boolean} viaSpread `true` for a property of a `{...settings}` spread that resolved to an object
 * literal in the same file.
 */

/**
 * Every known grid option name, from `known-options.json`.
 *
 * @type {Set<string>}
 */
export const KNOWN_OPTIONS = new Set(
  JSON.parse(readFileSync(new URL('./known-options.json', import.meta.url), 'utf8'))
);

/**
 * How strong a confidence is, for the upgrade of an object that two passes reach.
 *
 * @type {Record<'high'|'medium', number>}
 */
const CONFIDENCE_RANK = { medium: 0, high: 1 };
const MEMBER_NODE_TYPES = new Set(['MemberExpression', 'OptionalMemberExpression']);

/**
 * Option names too common in unrelated objects to count as evidence on their own. The `medium` heuristic needs
 * at least two known keys and at least one that is not in this set, so `{ width, height }` never matches.
 *
 * @type {Set<string>}
 */
export const GENERIC_OPTIONS = new Set([
  'data', 'type', 'title', 'label', 'width', 'height', 'className', 'source', 'language', 'locale', 'layout',
  'theme', 'themeName', 'density', 'colorScheme', 'search', 'filter', 'filters', 'dialog', 'loading',
  'notification', 'comments', 'undo', 'strict', 'editor', 'renderer', 'validator', 'placeholder', 'sanitizer',
  'tableClassName', 'headerClassName', 'initialState', 'pagination', 'selectionMode', 'rowId',
]);

/**
 * The renderer names that Handsontable registers (`RENDERER_TYPE` of every built-in renderer in the 17.1 and 18.x
 * packages). A string `renderer` outside this set names a renderer the project registered itself.
 *
 * @type {Set<string>}
 */
export const BUILT_IN_RENDERERS = new Set([
  'autocomplete', 'base', 'checkbox', 'date', 'dropdown', 'handsontable', 'html', 'intl-date', 'intl-datetime',
  'intl-time', 'multiselect', 'numeric', 'password', 'select', 'text', 'time',
]);

/**
 * The editor names that Handsontable registers (`EDITOR_TYPE` of every built-in editor in the 17.1, 18.x, and
 * `develop` sources).
 *
 * @type {Set<string>}
 */
export const BUILT_IN_EDITORS = new Set([
  'autocomplete', 'base', 'checkbox', 'date', 'dropdown', 'handsontable', 'intl-date', 'intl-datetime', 'intl-time',
  'multiselect', 'numeric', 'password', 'select', 'text', 'time',
]);

/**
 * The validator names that Handsontable registers (`VALIDATOR_TYPE` of every built-in validator in the 17.1, 18.x,
 * and `develop` sources).
 *
 * @type {Set<string>}
 */
export const BUILT_IN_VALIDATORS = new Set([
  'autocomplete', 'checkbox', 'date', 'dropdown', 'intl-date', 'intl-datetime', 'intl-time', 'multiselect', 'numeric',
  'time',
]);

/**
 * The cell type names that Handsontable registers (`CELL_TYPE` of every built-in cell type in the 17.1, 18.x, and
 * `develop` sources).
 *
 * @type {Set<string>}
 */
export const BUILT_IN_CELL_TYPES = new Set([
  'autocomplete', 'checkbox', 'date', 'dropdown', 'handsontable', 'intl-date', 'intl-datetime', 'intl-time',
  'multiselect', 'numeric', 'password', 'select', 'text', 'time',
]);

const IGNORED_ATTRIBUTES = new Set(['settings', 'ref', 'key']);
const TYPE_WRAPPERS = new Set(['Partial', 'Readonly', 'Required', 'Omit', 'Pick']);
const HOT_TYPE_ROLES = new Map([
  ['GridSettings', 'grid'],
  ['ColumnSettings', 'column'],
  ['CellProperties', 'cell'],
  ['CellMeta', 'cell'],
  ['Events', 'hooks'],
]);
const PROPERTY_TYPES = new Set(['ObjectProperty', 'Property', 'ObjectMethod']);

/**
 * The options of a `<hot-table>` that hold option objects, read from a template binding: the settings of the grid,
 * and the objects of a lower level.
 */
const BOUND_OPTIONS = ['settings', 'columns', 'cell', 'cells'];

/**
 * The functions of `vue` that wrap a value in a reactive holder: `ref([...])` holds the array it is given.
 */
const VUE_HOLDERS = new Set(['ref', 'shallowRef', 'reactive', 'shallowReactive']);
const MAX_RESOLVE_DEPTH = 4;

/**
 * Own named properties of an object literal.
 *
 * @param {object} objectPath NodePath of an `ObjectExpression`.
 * @returns {Array<{name: string, path: object}>} Properties with a plain or string-literal key, in source order.
 * Computed keys and spreads are left out.
 */
export function getProperties(objectPath) {
  const properties = [];

  objectPath.node.properties.forEach((node, index) => {
    const name = PROPERTY_TYPES.has(node.type) ? propertyName(node) : null;

    if (name !== null) {
      properties.push({ name, path: objectPath.get('properties', index) });
    }
  });

  return properties;
}

/**
 * Find a property of an object literal by name. Identifier and string-literal keys match, computed keys and
 * spreads are ignored. When the key appears twice, the last one wins, as it does at run time.
 *
 * @param {object} objectPath NodePath of an `ObjectExpression`.
 * @param {string} key Property name.
 * @returns {object|null} NodePath of the property (`ObjectProperty` or `ObjectMethod`), or `null`.
 */
export function getProperty(objectPath, key) {
  const matches = getProperties(objectPath).filter(property => property.name === key);

  return matches.length > 0 ? matches[matches.length - 1].path : null;
}

/**
 * Whether an object literal has a spread (`{...rest}`). When it does, a missing key may still come from the
 * spread, so a rule that needs to know a key is absent must not conclude it from `getProperty`.
 *
 * @param {object} objectPath NodePath of an `ObjectExpression`.
 * @returns {boolean} `true` when any property is a spread.
 */
export function hasSpread(objectPath) {
  return objectPath.node.properties.some(node => node.type === 'SpreadElement' || node.type === 'SpreadProperty'
    || node.type === 'ExperimentalSpreadProperty');
}

/**
 * The value of a property: its value expression, or the property itself for an object method.
 *
 * @param {object} propertyPath NodePath of an `ObjectProperty` or `ObjectMethod`.
 * @returns {object} NodePath of the value.
 */
export function getPropertyValue(propertyPath) {
  return propertyPath.node.type === 'ObjectMethod' ? propertyPath : propertyPath.get('value');
}

/**
 * Find a nested property by a dotted path, such as `numericFormat.culture`. Each step must be a plain object
 * literal (a type assertion or `satisfies` around it is fine).
 *
 * @param {object} objectPath NodePath of an `ObjectExpression`.
 * @param {string} dottedPath Property names joined by dots.
 * @returns {object|null} NodePath of the last property, or `null` when a step is missing or not an object
 * literal.
 */
export function getNestedProperty(objectPath, dottedPath) {
  const keys = dottedPath.split('.');
  let current = objectPath;

  for (let index = 0; index < keys.length; index++) {
    const property = getProperty(current, keys[index]);

    if (!property) {
      return null;
    }

    if (index === keys.length - 1) {
      return property;
    }

    const next = unwrapPath(getPropertyValue(property));

    if (next.node.type !== 'ObjectExpression') {
      return null;
    }

    current = next;
  }

  return null;
}

/**
 * Build the resolver that follows one identifier hop and function returns inside one file.
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The parsed Collection.
 * @param {import('./hot-bindings.mjs').HotBindings} bindings Result of `collectHotBindings`.
 * @returns {object} The resolver functions.
 */
function createResolver(j, root, bindings) {
  const declarators = new Map();
  const declarations = new Map();

  invalidateScope();

  root.find(j.VariableDeclarator).forEach((path) => {
    declarators.set(path.node, path);
  });
  root.find(j.FunctionDeclaration).forEach((path) => {
    declarations.set(path.node, path);
  });

  /**
   * The expressions a function returns, without entering nested functions.
   *
   * @param {object} functionPath NodePath of a function.
   * @returns {object[]} NodePaths of the returned expressions.
   */
  const returned = (functionPath) => {
    const body = functionPath.get('body');

    if (body.node.type !== 'BlockStatement') {
      return [body];
    }

    return j(body).find(j.ReturnStatement)
      .filter((path) => {
        let current = path.parent;

        while (current && !isFunctionNode(current.node)) {
          current = current.parent;
        }

        return current?.node === functionPath.node;
      })
      .paths()
      .filter(path => path.node.argument)
      .map(path => path.get('argument'));
  };

  /**
   * The value behind an identifier or `this.name`: one hop. The name must hold that one value for its whole
   * life: an initializer or a single assignment, and no other write anywhere in the file. A name the file sets
   * twice, or sets in a way it does not show, stands for no known object.
   *
   * @param {object} path NodePath of the reference.
   * @returns {object|null} NodePath of the value, or `null`.
   */
  const hop = (path) => {
    const node = path.node;

    if (node.type !== 'Identifier' && !((node.type === 'MemberExpression' || node.type === 'OptionalMemberExpression')
      && node.object.type === 'ThisExpression')) {
      return null;
    }

    const history = bindings.valuesOf(path);

    return history?.variable && !history.opaque && history.values.length === 1 ? history.values[0] : null;
  };

  /**
   * Resolve an expression to the object literals it stands for.
   *
   * @param {object} path NodePath of an expression.
   * @param {boolean} [hopped] Whether an identifier hop was already taken.
   * @param {number} [depth] Recursion guard.
   * @returns {Array<{objectPath: object, viaIdentifier: boolean}>} The literals.
   */
  const resolveObjects = (path, hopped = false, depth = 0) => {
    if (depth > MAX_RESOLVE_DEPTH) {
      return [];
    }

    const target = unwrapPath(path);
    const node = target.node;

    if (node.type === 'ObjectExpression') {
      return [{ objectPath: target, viaIdentifier: hopped }];
    }

    if (!hopped && (node.type === 'Identifier' || node.type === 'MemberExpression')) {
      const initializer = hop(target);

      return initializer ? resolveObjects(initializer, true, depth + 1) : [];
    }

    if (node.type === 'ConditionalExpression') {
      return [target.get('consequent'), target.get('alternate')]
        .flatMap(branch => resolveObjects(branch, hopped, depth + 1));
    }

    if ((node.type === 'CallExpression' || node.type === 'OptionalCallExpression')
      && calleeName(node.callee) === 'useMemo' && node.arguments[0] && isFunctionNode(node.arguments[0])) {
      return returned(target.get('arguments', 0)).flatMap(item => resolveObjects(item, hopped, depth + 1));
    }

    return [];
  };

  /**
   * The function an expression is: written there, or the callback of a `useCallback(fn, deps)` or
   * `React.useCallback(fn, deps)` call.
   *
   * @param {object} path NodePath of an expression.
   * @returns {object|null} NodePath of the function, or `null`.
   */
  const functionOf = (path) => {
    const target = unwrapPath(path);
    const node = target.node;

    if (isFunctionNode(node)) {
      return target;
    }

    return (node.type === 'CallExpression' || node.type === 'OptionalCallExpression')
      && calleeName(node.callee) === 'useCallback' && node.arguments[0] && isFunctionNode(node.arguments[0])
      ? target.get('arguments', 0) : null;
  };

  /**
   * Whether a name is assigned to or updated anywhere in the file, which makes it stand for more than its
   * declaration.
   *
   * @param {object} binding Binding of the name.
   * @returns {boolean} `true` when the name is written.
   */
  const isRewritten = binding => findReferences(j, root, binding).some((reference) => {
    const parent = reference.parent?.node;

    if (parent?.type === 'AssignmentExpression' || parent?.type === 'ForInStatement'
      || parent?.type === 'ForOfStatement') {
      return parent.left === reference.node;
    }

    return parent?.type === 'UpdateExpression';
  });

  /**
   * Resolve an expression to the function it stands for: the function itself, a `useCallback` callback, or one
   * identifier hop to a same-file initializer or declaration. A `const` initializer and a function declaration that
   * nothing assigns to are certain (`certain: true`). A `let`, a `var`, and a declaration that is assigned to
   * somewhere may hold another function at run time, so the function is returned with `certain: false` and the
   * caller treats its objects as a guess. An import, a parameter, and a destructured name are not resolved.
   *
   * @param {object} path NodePath of an expression.
   * @returns {{functionPath: object, viaIdentifier: boolean, certain: boolean}|null} The function, or `null`.
   */
  const resolveFunction = (path) => {
    const direct = functionOf(path);

    if (direct) {
      return { functionPath: direct, viaIdentifier: false, certain: true };
    }

    const target = unwrapPath(path);

    if (target.node.type !== 'Identifier') {
      return null;
    }

    const binding = lookup(target, target.node.name, 'value');
    let functionPath = null;
    let certain = false;

    if (binding?.kind === 'function' && declarations.has(binding.node)) {
      functionPath = declarations.get(binding.node);
      certain = !isRewritten(binding);
    } else if (['const', 'let', 'var'].includes(binding?.kind) && binding.init && declarators.has(binding.node)) {
      functionPath = functionOf(declarators.get(binding.node).get('init'));
      certain = binding.kind === 'const';
    }

    return functionPath ? { functionPath, viaIdentifier: true, certain } : null;
  };

  /**
   * The array literal an expression is, or the one a `useMemo(() => [...])` call returns when the callback has a
   * single return.
   *
   * @param {object} path NodePath of an expression.
   * @returns {object|null} NodePath of the `ArrayExpression`, or `null`.
   */
  const arrayOf = (path) => {
    const target = unwrapPath(path);
    const node = target.node;

    if (node.type === 'ArrayExpression') {
      return target;
    }

    if ((node.type === 'CallExpression' || node.type === 'OptionalCallExpression')
      && calleeName(node.callee) === 'useMemo' && node.arguments[0] && isFunctionNode(node.arguments[0])) {
      const items = returned(target.get('arguments', 0));
      const only = items.length === 1 ? unwrapPath(items[0]) : null;

      return only?.node.type === 'ArrayExpression' ? only : null;
    }

    return null;
  };

  /**
   * Resolve an expression to the array literal it stands for: written there, behind one identifier hop, or
   * returned by a `useMemo` callback.
   *
   * @param {object} path NodePath of an expression.
   * @returns {object|null} NodePath of the `ArrayExpression`, or `null`.
   */
  const resolveArray = (path) => {
    const target = unwrapPath(path);
    const direct = arrayOf(target);

    if (direct) {
      return direct;
    }

    const initializer = target.node.type === 'Identifier' || target.node.type === 'MemberExpression'
      ? hop(target) : null;

    return initializer ? arrayOf(initializer) : null;
  };

  return { returned, resolveObjects, resolveArray, resolveFunction };
}

/**
 * Build the reader of the values a name of a component's script holds, for a template that binds the name
 * (`:columns="columns"`), each with whether the name holds it for its whole life. The part is walked once, when the
 * reader is built, whatever the number of bindings.
 *
 * - An Angular component (`owner` is its class): every value the class gives the member (`memberValues()`): the
 *   field initializer and each `this.<name> = ...`. They are certain when the whole history of the name in the file
 *   is that one value (another class, or an object key of the same name, makes them uncertain), and the member is no
 *   `@Input()`, which the parent component can set.
 * - A Vue component (`owner` is `null`): a `const`, `let`, `var`, or function declaration at the top of the script,
 *   only when the file has a `<script setup>` (`scriptSetup`); and the key of what `data()` or `setup()` of the exported
 *   component returns (`export default { ... }`, `export default defineComponent({ ... })`, or a name of the script that
 *   holds one of them). A name is certain with one value and no other write (`valuesOf()`), and the array of a
 *   `ref([...])` (and the other holders of `vue`) also needs no `<name>.value = ...` in the part. A key that `data()` or
 *   `setup()` returns is a member of the instance, so it is certain only when nothing in the part writes a member of
 *   that name, and no `$set()`, `$data`, or `Object.assign(this, ...)` can write any.
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The parsed Collection.
 * @param {import('./hot-bindings.mjs').HotBindings} bindings Result of `collectHotBindings`.
 * @param {(functionPath: object) => object[]} returned What a function returns (`createResolver()`).
 * @param {(path: object) => Array<{objectPath: object}>} resolveObjects The object literals of an expression.
 * @returns {(name: string, owner: object|null, scriptSetup: boolean) => Array<{path: object, certain: boolean}>} The
 * values of a name, as NodePaths.
 */
function createComponentReader(j, root, bindings, returned, resolveObjects) {
  const certainOf = history => !history.opaque && history.values.length === 1;
  const holders = new Set();
  const memberWrites = new Set();
  const valueWrites = new Set();
  const topLevel = new Map();
  const states = [];
  let stateOpaque = false;

  root.find(j.ImportDeclaration, { source: { value: 'vue' } }).forEach((path) => {
    path.node.specifiers.forEach((specifier) => {
      if (specifier.type === 'ImportSpecifier' && VUE_HOLDERS.has(specifier.imported.name)) {
        holders.add(specifier.local.name);
      }
    });
  });

  const isData = node => MEMBER_NODE_TYPES.has(node?.type) && memberName(node) === '$data';
  const noteWrite = (node) => {
    const target = unwrapNode(node);

    if (['ObjectPattern', 'ArrayPattern', 'AssignmentPattern', 'RestElement', 'Property', 'ObjectProperty']
      .includes(target.type)) {
      // A destructuring writes every member it names.
      (target.properties ?? target.elements ?? [target.left ?? target.argument ?? target.value])
        .filter(Boolean).forEach(noteWrite);

      return;
    }

    const object = MEMBER_NODE_TYPES.has(target.type) ? unwrapNode(target.object) : null;
    const written = object ? memberName(target) : null;

    if (written !== null) {
      memberWrites.add(written);
    }

    if (object?.type === 'Identifier' && written === 'value') {
      valueWrites.add(object.name);
    }

    // `this[key] = ...`, `this.$data = ...`, and `vm.$data.x = ...` write a key of the state the tool cannot name.
    if ((object?.type === 'ThisExpression' && written === null) || written === '$data' || isData(object)) {
      stateOpaque = true;
    }
  };

  root.find(j.AssignmentExpression).forEach(path => noteWrite(path.node.left));
  root.find(j.UpdateExpression).forEach(path => noteWrite(path.node.argument));
  root.find(j.Node).filter(path => ['ForOfStatement', 'ForInStatement'].includes(path.node.type))
    .forEach(path => noteWrite(path.node.left));

  // `this.$set(this, 'columns', ...)`, `Vue.set(this, ...)`, `Object.assign(this, { ... })`, and
  // `Object.defineProperty(this, ...)` write a key of the state the tool cannot name.
  root.find(j.CallExpression).forEach((path) => {
    const name = calleeName(path.node.callee);
    const first = path.node.arguments[0] ? unwrapNode(path.node.arguments[0]) : null;
    const onState = first?.type === 'ThisExpression' || isData(first);

    if (name === '$set' || (['set', 'assign', 'defineProperty', 'defineProperties'].includes(name) && onState)) {
      stateOpaque = true;
    }
  });

  root.find(j.Program).forEach((program) => {
    program.get('body').each((statementPath) => {
      const declaration = statementPath.node.type === 'ExportNamedDeclaration' && statementPath.node.declaration
        ? statementPath.get('declaration') : statementPath;
      const add = (name, idPath) => topLevel.set(name, [...(topLevel.get(name) ?? []), idPath]);

      if (declaration.node.type === 'VariableDeclaration') {
        declaration.get('declarations').each((declarator) => {
          if (declarator.node.id.type === 'Identifier') {
            add(declarator.node.id.name, declarator.get('id'));
          }
        });
      } else if (declaration.node.type === 'FunctionDeclaration' && declaration.node.id) {
        add(declaration.node.id.name, declaration);
      }
    });
  });

  componentObjects(j, root).forEach((objectPath) => {
    getProperties(objectPath).forEach(({ name: key, path: propertyPath }) => {
      const value = getPropertyValue(propertyPath);

      if ((key === 'data' || key === 'setup') && isFunctionNode(value.node)) {
        returned(value).forEach((item) => {
          resolveObjects(item).forEach(({ objectPath: state }) => states.push({ key, state }));
        });
      }
    });
  });

  /**
   * The array a value holds: the argument of a holder of `vue` (`ref([...])`), or the value itself.
   *
   * @param {object} valuePath NodePath of the value.
   * @returns {{path: object, held: boolean}} The path, and whether it was inside a holder.
   */
  const unwrapHolder = (valuePath) => {
    const value = unwrapPath(valuePath);
    const held = value.node.type === 'CallExpression' && value.node.callee.type === 'Identifier'
      && holders.has(value.node.callee.name) && value.node.arguments.length > 0;

    return held ? { path: value.get('arguments', 0), held } : { path: value, held };
  };

  /**
   * The values of a name of the script.
   *
   * @param {object} idPath NodePath of the `Identifier`, or of a function declaration.
   * @returns {Array<{path: object, certain: boolean}>} The values.
   */
  const valuesOfName = (idPath) => {
    if (idPath.node.type === 'FunctionDeclaration') {
      const history = bindings.valuesOf(idPath.get('id'));

      return [{ path: idPath, certain: !history || history.values.length === 0 }];
    }

    const history = bindings.valuesOf(idPath);

    if (!history?.variable) {
      return [];
    }

    return history.values.map((valuePath) => {
      const { path, held } = unwrapHolder(valuePath);

      return { path, certain: certainOf(history) && !(held && valueWrites.has(idPath.node.name)) };
    });
  };

  /**
   * Whether a member of the class is an `@Input()`, which the parent can set.
   *
   * @param {object} owner The class node.
   * @param {string} name The member.
   * @returns {boolean} `true` for an input.
   */
  const isInput = (owner, name) => {
    const decorated = owner.body.body.some(member => propertyName(member) === name
      && (member.decorators ?? []).some(decorator => calleeName(decorator.expression.callee ?? decorator.expression)
        === 'Input'));
    // `@Component({ inputs: ['columns', 'settings: gridSettings'] })` declares inputs too.
    const listed = (owner.decorators ?? []).some((decorator) => {
      const call = unwrapNode(decorator.expression);
      const config = call.type === 'CallExpression' && call.arguments[0] ? unwrapNode(call.arguments[0]) : null;
      const inputs = config?.type === 'ObjectExpression'
        ? config.properties.find(property => propertyName(property) === 'inputs') : null;
      const list = inputs?.value ? unwrapNode(inputs.value) : null;

      return list?.type === 'ArrayExpression' && list.elements.some(element => element
        && stringValue(element) !== null && stringValue(element).split(':')[0].trim() === name);
    });

    return decorated || listed;
  };

  return (name, owner, scriptSetup) => {
    if (owner) {
      const history = bindings.memberValues(owner, name);
      const certain = Boolean(history) && certainOf(history) && !isInput(owner, name);

      // The values of the class itself. A write of the name anywhere else (another class, an object key) only makes
      // them uncertain, as it does for any member (`valuesOf()`).
      return history ? history.own.map(path => ({ path, certain })) : [];
    }

    const values = scriptSetup ? (topLevel.get(name) ?? []).flatMap(valuesOfName) : [];

    states.forEach(({ key, state }) => {
      const property = getProperty(state, name);

      if (!property || property.node.type === 'ObjectMethod') {
        return;
      }

      const held = unwrapPath(property.get('value'));
      // Any key the component returns is a member of the instance: `this.<name> = ...` in a method replaces it.
      const unwritten = !memberWrites.has(name) && !stateOpaque;

      if (key === 'setup' && held.node.type === 'Identifier') {
        values.push(...valuesOfName(held).map(value => ({ ...value, certain: value.certain && unwritten })));
      } else {
        const { path, held: inHolder } = unwrapHolder(held);

        values.push({ path, certain: unwritten && !(inHolder && valueWrites.has(name)) });
      }
    });

    return values;
  };
}

/**
 * The object of the exported Vue options component: what `export default` gives, the first argument of an exported
 * `defineComponent()` call, or the same held by a name of the script (`const Comp = defineComponent({ ... }); export
 * default Comp;`). Another component that the part defines (an inline child) is not the one the template belongs to.
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The parsed Collection.
 * @returns {object[]} NodePaths of the `ObjectExpression`s.
 */
function componentObjects(j, root) {
  const objects = [];
  const add = (path, hops = 0) => {
    const target = path ? unwrapPath(path) : null;

    if (target?.node.type === 'ObjectExpression') {
      objects.push(target);
    } else if (target?.node.type === 'CallExpression' && calleeName(target.node.callee) === 'defineComponent'
      && target.node.arguments.length > 0) {
      add(target.get('arguments', 0), hops);
    } else if (target?.node.type === 'Identifier' && hops === 0) {
      root.find(j.VariableDeclarator, { id: { type: 'Identifier', name: target.node.name } })
        .filter(declarator => declarator.parent.parent.node.type === 'Program' && declarator.node.init)
        .forEach(declarator => add(declarator.get('init'), 1));
    }
  };

  root.find(j.ExportDefaultDeclaration).forEach(path => add(path.get('declaration')));

  return objects;
}

/**
 * Collect every option object in a file, and the object literals that the file hands to the `updateSettings()` or
 * `setCellMetaObject()` of another object.
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The parsed Collection.
 * @param {import('./hot-bindings.mjs').HotBindings} bindings Result of `collectHotBindings`.
 * @param {object} [options] What the file shows around the part.
 * @param {import('../types.mjs').ComponentTemplate[]} [options.componentTemplates] The templates of the component
 * (`ctx.componentTemplates`): a `settings`, `columns`, `cell`, or `cells` binding of a `<hot-table>` to a name of the
 * script makes what the name holds the objects of that level (`createComponentReader()`).
 * @returns {{objects: OptionObject[], claimed: Set<object>}} The option objects in source order of discovery, each
 * once, at its highest confidence, and the nodes of the objects that a receiver other than the grid takes (a local
 * object, an imported library, a plugin) and that no grid takes too. A claimed object is not Handsontable options, so
 * no rule reports on it, and neither on anything nested in it (see `isClaimed()`).
 */
export function analyzeOptionObjects(j, root, bindings, { componentTemplates = [] } = {}) {
  const { returned, resolveObjects, resolveArray, resolveFunction } = createResolver(j, root, bindings);
  const found = new Map();
  let boundBy = null;

  /**
   * Role named by a type node: `GridSettings` is `grid`, `ColumnSettings` is `column`, `CellProperties` and
   * `CellMeta` are `cell`. `Partial<...>` and its relatives, and unions with `null` or `undefined`, are seen
   * through.
   *
   * @param {object|null|undefined} typeNode A type node.
   * @returns {string|null} The role, or `null`.
   */
  const roleOfType = (typeNode) => {
    if (!typeNode) {
      return null;
    }

    if (typeNode.type === 'TSTypeAnnotation' || typeNode.type === 'TSParenthesizedType') {
      return roleOfType(typeNode.typeAnnotation);
    }

    if (typeNode.type === 'TSUnionType') {
      const roles = typeNode.types
        .filter(item => item.type !== 'TSNullKeyword' && item.type !== 'TSUndefinedKeyword')
        .map(roleOfType);

      return roles.length > 0 && roles.every(role => role && role === roles[0]) ? roles[0] : null;
    }

    if (typeNode.type !== 'TSTypeReference') {
      return null;
    }

    const resolved = bindings.resolveTypeName(typeNode.typeName);

    if (resolved) {
      return HOT_TYPE_ROLES.get(resolved) ?? null;
    }

    return typeNode.typeName.type === 'Identifier' && TYPE_WRAPPERS.has(typeNode.typeName.name)
      ? roleOfType(typeArguments(typeNode)[0]) : null;
  };

  /**
   * Role of the elements of an array type: `ColumnSettings[]`, `readonly ColumnSettings[]`, `Array<ColumnSettings>`,
   * and `ReadonlyArray<ColumnSettings>`.
   *
   * @param {object|null|undefined} typeNode A type node.
   * @returns {string|null} The role of the elements, or `null`.
   */
  const elementRoleOfType = (typeNode) => {
    if (!typeNode) {
      return null;
    }

    switch (typeNode.type) {
      case 'TSTypeAnnotation':
      case 'TSParenthesizedType':
        return elementRoleOfType(typeNode.typeAnnotation);
      case 'TSTypeOperator':
        return typeNode.operator === 'readonly' ? elementRoleOfType(typeNode.typeAnnotation) : null;
      case 'TSArrayType':
        return roleOfType(typeNode.elementType);
      case 'TSTypeReference':
        return typeNode.typeName.type === 'Identifier' && ['Array', 'ReadonlyArray'].includes(typeNode.typeName.name)
          ? roleOfType(typeArguments(typeNode)[0]) : null;
      default:
        return null;
    }
  };

  let addObject;

  /**
   * Add the elements of an array expression as option objects.
   *
   * @param {object|null} arrayPath NodePath of an `ArrayExpression`.
   * @param {string} role Role of the elements.
   * @param {string} origin Origin label.
   * @param {'high'|'medium'} confidence Confidence.
   */
  const addElements = (arrayPath, role, origin, confidence) => {
    arrayPath?.node.elements.forEach((element, index) => {
      if (element && element.type !== 'SpreadElement') {
        resolveObjects(arrayPath.get('elements', index)).forEach(({ objectPath, viaIdentifier }) => {
          addObject(objectPath, role, viaIdentifier ? `${origin}:identifier` : origin, confidence);
        });
      }
    });
  };

  /**
   * Add what one `columns`, `cell`, or `cells` option holds: the elements of an array, or what a function
   * returns. A `cells` function may also be named, one hop, for a same-file arrow or function expression, a
   * function declaration, or a `useCallback` callback (`resolveFunction()`); its objects are `medium` when the name
   * may hold another function. Any other option name is left alone. The option is a property of an option object or a JSX
   * attribute of a wrapper component, and both nest the same way.
   *
   * @param {string|null} name Option name.
   * @param {object} value NodePath of the option value (the function itself for an object method).
   * @param {'high'|'medium'} confidence Confidence of the object or element that holds the option.
   */
  const expandOption = (name, value, confidence) => {
    if (name !== 'columns' && name !== 'cell' && name !== 'cells') {
      return;
    }

    const isFunction = isFunctionNode(value.node);

    if (name === 'cell') {
      addElements(isFunction ? null : resolveArray(value), 'cell', 'cell', confidence);

      return;
    }

    let resolved = null;

    if (isFunction) {
      resolved = { functionPath: value, viaIdentifier: false, certain: true };
    } else if (name === 'cells') {
      resolved = resolveFunction(value);
    }

    if (resolved) {
      const label = `${name === 'cells' ? 'cells()' : 'columns()'}${resolved.viaIdentifier ? ':identifier' : ''}`;

      returned(resolved.functionPath).forEach((item) => {
        resolveObjects(item).forEach(({ objectPath: child, viaIdentifier }) => {
          addObject(child, name === 'cells' ? 'cell' : 'column', viaIdentifier && !resolved.viaIdentifier
            ? `${label}:identifier` : label, resolved.certain ? confidence : 'medium');
        });
      });
    } else if (name === 'columns') {
      addElements(resolveArray(value), 'column', 'columns', confidence);
    }
  };

  /**
   * Add what hangs below an option object: `columns`, `cell`, `cells`, and spreads.
   *
   * @param {object} objectPath NodePath of an option object.
   * @param {string} role Role of the parent.
   * @param {'high'|'medium'} confidence Confidence of the parent.
   */
  const expand = (objectPath, role, confidence) => {
    objectPath.node.properties.forEach((node, index) => {
      const propertyPath = objectPath.get('properties', index);

      if (node.type === 'SpreadElement') {
        resolveObjects(propertyPath.get('argument')).forEach(({ objectPath: spread, viaIdentifier }) => {
          addObject(spread, role, viaIdentifier ? 'spread:identifier' : 'spread', confidence);
        });

        return;
      }

      expandOption(PROPERTY_TYPES.has(node.type) ? propertyName(node) : null, getPropertyValue(propertyPath),
        confidence);
    });
  };

  addObject = (objectPath, role, origin, confidence) => {
    const known = found.get(objectPath.node);

    if (known && boundBy && !known.boundBy?.includes(boundBy)) {
      known.boundBy = [...(known.boundBy ?? []), boundBy];
    }

    // A type annotation names the object as Handsontable's, whichever pass found it first.
    if (origin === 'annotation' && known) {
      known.annotated = true;
    }

    if (known) {
      // The passes run in a fixed order, not in order of strength, so a later pass may know more. A higher
      // confidence takes over the role and the origin that came with it, and what hangs below follows. A tie
      // keeps the first discovery: the role only names the level for the spreads below the object.
      if (CONFIDENCE_RANK[confidence] > CONFIDENCE_RANK[known.confidence]) {
        Object.assign(known, { confidence, role, origin });
        expand(objectPath, role, confidence);
      }

      return;
    }

    found.set(objectPath.node, {
      path: objectPath,
      confidence,
      role,
      origin,
      annotated: origin === 'annotation',
      ...(boundBy ? { boundBy: [boundBy] } : {}),
    });
    expand(objectPath, role, confidence);
  };

  /**
   * Add every object an expression stands for as an option object.
   *
   * @param {object|undefined} path NodePath of the expression.
   * @param {string} role Role of the object.
   * @param {string} origin Origin label.
   * @param {'high'|'medium'} [confidence] Confidence of the object, `high` by default.
   */
  const addFrom = (path, role, origin, confidence = 'high') => {
    if (!path || !role) {
      return;
    }

    resolveObjects(path).forEach(({ objectPath, viaIdentifier }) => {
      addObject(objectPath, role, viaIdentifier ? `${origin}:identifier` : origin, confidence);
    });
  };

  /**
   * Add what a type annotation says about an expression: an object of a known role, or an array whose elements
   * are objects of one.
   *
   * @param {object|undefined} path NodePath of the annotated expression.
   * @param {object|null|undefined} typeNode The annotation, an `as` or `satisfies` type, or a return type.
   */
  const addAnnotated = (path, typeNode) => {
    if (!path) {
      return;
    }

    const role = roleOfType(typeNode);

    if (role) {
      addFrom(path, role, 'annotation');

      return;
    }

    const elementRole = elementRoleOfType(typeNode);

    if (elementRole) {
      addElements(resolveArray(path), elementRole, 'annotation', 'high');
    }
  };

  root.find(j.NewExpression).forEach((path) => {
    if (bindings.isInstance(path) && path.node.arguments.length > 1) {
      addFrom(path.get('arguments', 1), 'grid', 'new');
    }
  });

  const claimed = new Set();
  const calls = new Set();

  // `updateSettings()` is answered by the grid, and so is a form library, a store, or a chart. The receiver decides:
  // a confirmed instance gives a high object, a receiver the file does not show gives a medium one (reported, and
  // rewritten only under `--aggressive`), and a receiver the file shows to be something else gives none, and the
  // key heuristic must not pick the object up either.
  root.find(j.CallExpression).forEach((path) => {
    if (memberName(path.node.callee) !== 'updateSettings' || path.node.arguments.length === 0) {
      return;
    }

    const callee = unwrapPath(path.get('callee'));
    const kind = MEMBER_NODE_TYPES.has(callee.node.type) ? receiverOfGrid(callee.get('object'), bindings) : 'other';

    if (kind === 'instance') {
      addFrom(path.get('arguments', 0), 'grid', 'updateSettings');
    } else if (kind === 'unknown' && bindings.isHotFile) {
      addFrom(path.get('arguments', 0), 'grid', 'updateSettings', 'medium');
    } else {
      resolveObjects(path.get('arguments', 0)).forEach(({ objectPath }) => claimed.add(objectPath.node));
    }
  });

  [...root.find(j.CallExpression).paths(), ...root.find(j.OptionalCallExpression).paths()].forEach((path) => {
    const callee = path.node.callee;

    if (calls.has(path.node) || !calls.add(path.node) || memberName(callee) !== 'setCellMetaObject'
      || path.node.arguments.length < 3) {
      return;
    }

    const objectPath = unwrapPath(path.get('arguments', 2));

    if (objectPath.node.type !== 'ObjectExpression') {
      return;
    }

    if (bindings.isInstance(unwrapPath(path.get('callee')).get('object'))) {
      addObject(objectPath, 'cell', 'setCellMetaObject', 'high');
    } else {
      // The site is reported as a dynamic option set, so the key heuristic must not report the object again.
      claimed.add(objectPath.node);
    }
  });

  root.find(j.JSXElement).forEach((path) => {
    const component = bindings.getComponent(path);

    if (!component) {
      return;
    }

    path.node.openingElement.attributes.forEach((attribute, index) => {
      if (attribute.type !== 'JSXAttribute' || attribute.value?.type !== 'JSXExpressionContainer') {
        return;
      }

      const expression = path.get('openingElement', 'attributes', index, 'value', 'expression');

      if (attribute.name.name === 'settings') {
        addFrom(expression, component === 'HotTable' ? 'grid' : 'column', 'jsx-settings');
      } else {
        // An attribute of a wrapper component is an option position, like a key of a settings object.
        expandOption(attribute.name.name ?? null, expression, 'high');
      }
    });
  });

  const sites = componentTemplates.flatMap(({ source, owner, scriptSetup = false }) => {
    const text = blankHtmlComments(source);
    const declared = templateDeclaredNames(text);
    const written = templateWrittenNames(text);

    // A name the template declares (`v-for`, a slot, `let-`) hides the one of the script below it.
    return boundOptionSites(text, BOUND_OPTIONS).filter(site => !declared.has(site.name))
      .map(site => ({ ...site, owner, scriptSetup, written: written.has(site.name) }));
  });
  const valuesOfBinding = sites.length > 0 ? createComponentReader(j, root, bindings, returned, resolveObjects) : null;
  const tags = new Map();

  sites.forEach((site) => {
    if (!tags.has(site.attributes)) {
      tags.set(site.attributes, { attributes: site.attributes, settings: [] });
    }

    const tag = tags.get(site.attributes);

    // A bare `v-bind="object"` on the tag may give the option another value after the binding.
    const spread = site.attributes.some(({ attribute }) => attribute === 'v-bind');

    valuesOfBinding(site.name, site.owner, site.scriptSetup).forEach(({ path, certain }) => {
      // The tag is a wrapper the template names, so the binding is as sure as the value the name holds.
      const confidence = certain && !site.written && !spread ? 'high' : 'medium';

      if (site.option === 'settings') {
        resolveObjects(path).forEach(({ objectPath }) => {
          tag.settings.push(objectPath);
          addObject(objectPath, 'grid', 'settings-binding', confidence);
        });

        return;
      }

      boundBy = tag;
      expandOption(site.option, path, confidence);
      boundBy = null;
    });
  });

  root.find(j.VariableDeclarator).forEach((path) => {
    if (path.node.init && path.node.id.typeAnnotation) {
      addAnnotated(path.get('init'), path.node.id.typeAnnotation);
    }
  });

  root.find(j.ClassProperty).forEach((path) => {
    if (path.node.value && path.node.typeAnnotation) {
      addAnnotated(path.get('value'), path.node.typeAnnotation);
    }
  });

  root.find(j.Node).filter(path => ['TSAsExpression', 'TSSatisfiesExpression', 'TSTypeAssertion']
    .includes(path.node.type)).forEach((path) => {
    addAnnotated(path.get('expression'), path.node.typeAnnotation);
  });

  root.find(j.Node).filter(path => isFunctionNode(path.node) && path.node.returnType).forEach((path) => {
    returned(path).forEach(item => addAnnotated(item, path.node.returnType));
  });

  root.find(j.CallExpression).forEach((path) => {
    const [typeArgument] = typeArguments(path.node);

    if (typeArgument && path.node.arguments.length > 0) {
      addAnnotated(path.get('arguments', 0), typeArgument);
    }
  });

  if (bindings.isHotFile) {
    const isFound = node => found.has(node) || claimed.has(node);

    root.find(j.ObjectExpression).forEach((path) => {
      if (isFound(path.node)) {
        return;
      }

      for (let ancestor = path.parent; ancestor; ancestor = ancestor.parent) {
        if (ancestor.node.type === 'ObjectExpression' && isFound(ancestor.node)) {
          return;
        }
      }

      const names = new Set(getProperties(path).map(property => property.name).filter(name => KNOWN_OPTIONS.has(name)));

      if (names.size >= 2 && [...names].some(name => !GENERIC_OPTIONS.has(name))) {
        addObject(path, 'grid', 'heuristic', 'medium');
        found.get(path.node).keys = [...names];
      }
    });
  }

  return { objects: [...found.values()], claimed: new Set([...claimed].filter(node => !found.has(node))) };
}

/**
 * Collect every option object in a file.
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The parsed Collection.
 * @param {import('./hot-bindings.mjs').HotBindings} bindings Result of `collectHotBindings`.
 * @returns {OptionObject[]} The objects in source order of discovery, each once, at its highest confidence.
 */
export function findOptionObjects(j, root, bindings) {
  return analyzeOptionObjects(j, root, bindings).objects;
}

/**
 * Whether a node sits in an object that another receiver than the grid takes (see `analyzeOptionObjects()`): the
 * object itself, or an object that encloses it.
 *
 * @param {object} path NodePath of any node.
 * @param {Set<object>} claimed The `claimed` set of `analyzeOptionObjects()`.
 * @returns {boolean} `true` when the node is part of a claimed object.
 */
export function isClaimed(path, claimed) {
  if (claimed.size === 0) {
    return false;
  }

  for (let current = path; current; current = current.parent) {
    if (claimed.has(current.node)) {
      return true;
    }
  }

  return false;
}

/**
 * List the JSX attributes of `<HotTable>` and `<HotColumn>` elements as options. The `settings`, `ref`, and
 * `key` attributes are not options and are left out; `settings={{...}}` is covered by `findOptionObjects`. A
 * spread attribute `{...settings}` is resolved one hop to an object literal in the same file and its
 * properties are listed with `viaSpread: true`.
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The parsed Collection.
 * @param {import('./hot-bindings.mjs').HotBindings} bindings Result of `collectHotBindings`.
 * @returns {JsxOptionAttribute[]} The attributes in source order.
 */
export function findJsxOptionAttributes(j, root, bindings) {
  const { resolveObjects } = createResolver(j, root, bindings);
  const entries = [];

  root.find(j.JSXElement).forEach((path) => {
    const component = bindings.getComponent(path);

    if (!component) {
      return;
    }

    const elementRole = component === 'HotTable' ? 'grid' : 'column';

    path.node.openingElement.attributes.forEach((attribute, index) => {
      const attributePath = path.get('openingElement', 'attributes', index);

      if (attribute.type === 'JSXSpreadAttribute') {
        resolveObjects(attributePath.get('argument')).forEach(({ objectPath }) => {
          getProperties(objectPath).forEach(({ name, path: propertyPath }) => {
            entries.push({
              name,
              attributePath: propertyPath,
              valuePath: getPropertyValue(propertyPath),
              elementRole,
              viaSpread: true,
            });
          });
        });

        return;
      }

      if (attribute.type !== 'JSXAttribute' || attribute.name.type !== 'JSXIdentifier'
        || IGNORED_ATTRIBUTES.has(attribute.name.name)) {
        return;
      }

      let valuePath = null;

      if (attribute.value?.type === 'JSXExpressionContainer') {
        valuePath = attributePath.get('value', 'expression');
      } else if (attribute.value) {
        valuePath = attributePath.get('value');
      }

      entries.push({ name: attribute.name.name, attributePath, valuePath, elementRole, viaSpread: false });
    });
  });

  return entries;
}
