/**
 * Finds the functions that Handsontable calls with the grid as `this`: hook callbacks and the functions of a menu item.
 * It starts at the places that hand a function to a grid and goes down to the functions, so a function that no such
 * place reaches is never the grid's.
 *
 * @module lib/grid-this
 */

import { readFileSync } from 'node:fs';
import { edgeKey, isFunctionNode, memberName, propertyName, unwrapPath } from './ast.mjs';
import { findReferences, identifierIndex, lookup } from './scope.mjs';

const HOOK_NAMES = new Set(JSON.parse(readFileSync(new URL('./hook-names.json', import.meta.url), 'utf8')));
const HOOK_PREFIX = /^(?:before|after|modify)[A-Z]/;
const MENU_OPTIONS = new Set(['contextMenu', 'dropdownMenu']);

/**
 * The functions of a menu item that every covered release calls with the grid as `this`.
 */
const MENU_ITEM_FUNCTIONS = new Set(['callback', 'disabled', 'hidden', 'name']);

/**
 * The parts of a Vue options object whose functions get the component as `this`.
 */
const COMPONENT_PARTS = new Set(['methods', 'computed', 'watch']);
const MEMBER_TYPES = new Set(['MemberExpression', 'OptionalMemberExpression']);
const PROPERTY_TYPES = new Set(['ObjectProperty', 'Property']);
const SPREAD_TYPES = new Set(['SpreadElement', 'SpreadProperty', 'ExperimentalSpreadProperty']);
const CLASS_MEMBERS = new Set([
  'ClassMethod', 'ClassPrivateMethod', 'ClassProperty', 'ClassPrivateProperty', 'ClassAccessorProperty',
]);
const SETTINGS_TYPES = new Set(['GridSettings', 'Events']);
const ADDS_HOOK = new Set(['addHook', 'addHookOnce']);

/**
 * Whether a function is the `function() {}` of `function() {}.bind(this)`.
 *
 * @param {object} path NodePath of the function.
 * @returns {boolean} `true` when the function gets the `this` of the code around it.
 */
function isBoundToThis(path) {
  const member = path.parent;
  const call = member?.parent?.node;

  return MEMBER_TYPES.has(member?.node.type) && member.node.object === path.node && memberName(member.node) === 'bind'
    && call?.callee === member.node && call.arguments[0]?.type === 'ThisExpression';
}

/**
 * The function whose `this` a `this` expression reads. An arrow function has none of its own, and
 * `function() {}.bind(this)` has the one around it. The key of a computed member is read outside of the member.
 *
 * @param {object} thisPath NodePath of a `ThisExpression`.
 * @returns {object|null} The function node, or `null` for the `this` of a class member or of the module.
 */
export function functionOfThis(thisPath) {
  let child = thisPath;

  for (let current = thisPath.parent; current; child = current, current = current.parent) {
    const { type } = current.node;
    const inKey = edgeKey(child) === 'key';

    if (CLASS_MEMBERS.has(type) || type === 'StaticBlock') {
      if (!inKey) {
        return null;
      }
    } else if (type !== 'ArrowFunctionExpression' && isFunctionNode(current.node) && !inKey
      && !isBoundToThis(current)) {
      return current.node;
    }
  }

  return null;
}

/**
 * The type annotation of a TypeScript `this` parameter.
 *
 * @param {object} functionNode The function node.
 * @returns {object|null} The annotation, or `null`.
 */
export function thisParameterType(functionNode) {
  const first = functionNode.params[0];

  return first?.type === 'Identifier' && first.name === 'this' ? first.typeAnnotation ?? null : null;
}

/**
 * One place that hands options or a hook callback to something that may be a grid.
 *
 * @typedef {object} Sink
 * @property {object} path NodePath of the value it hands over.
 * @property {'settings'|'hook'|'menu'} kind What the value is.
 * @property {object|null} receiver NodePath of the object it is handed to, `null` when the place itself is the
 * evidence (a wrapper component, a type annotation, `Handsontable.hooks`).
 */

/**
 * Collect the places that hand options or hook callbacks to a grid.
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The parsed Collection.
 * @param {object} queries What the bindings of the file answer.
 * @param {(path: object) => (string|null)} queries.getComponent The wrapper component of a JSX element.
 * @param {(path: object) => (string|null)} queries.resolveNamespaceMember The path below the namespace.
 * @param {(typeNode: object) => (string|null)} queries.typeNameOf The Handsontable type an annotation names.
 * @returns {Sink[]} The places.
 */
function collectSinks(j, root, { getComponent, resolveNamespaceMember, typeNameOf }) {
  const sinks = [];
  const add = (path, kind, receiver = null) => sinks.push({ path, kind, receiver });

  root.find(j.NewExpression).forEach((path) => {
    if (path.node.arguments.length > 1) {
      add(path.get('arguments', 1), 'settings', path);
    }
  });

  root.find(j.CallExpression).forEach((path) => {
    const callee = unwrapPath(path.get('callee'));
    const count = path.node.arguments.length;

    if (!MEMBER_TYPES.has(callee.node.type) || count === 0) {
      return;
    }

    const name = memberName(callee.node);

    if (name === 'updateSettings') {
      add(path.get('arguments', 0), 'settings', callee.get('object'));
    } else if (ADDS_HOOK.has(name) && count > 1) {
      add(path.get('arguments', 1), 'hook', callee.get('object'));
    } else if ((name === 'add' || name === 'once') && count > 1
      && resolveNamespaceMember(callee) === `hooks.${name}`) {
      add(path.get('arguments', 1), 'hook');
    }
  });

  root.find(j.JSXElement).forEach((path) => {
    if (getComponent(path) !== 'HotTable') {
      return;
    }

    path.node.openingElement.attributes.forEach((attribute, index) => {
      const at = path.get('openingElement', 'attributes', index);

      if (attribute.type === 'JSXSpreadAttribute') {
        add(at.get('argument'), 'settings');
      } else if (attribute.value?.type === 'JSXExpressionContainer') {
        const { name } = attribute.name;
        const kind = kindOfOption(name) ?? (name === 'settings' ? 'settings' : null);

        if (kind) {
          add(at.get('value', 'expression'), kind);
        }
      }
    });
  });

  const addTyped = (path, typeNode) => {
    if (path.node && typeNode && SETTINGS_TYPES.has(typeNameOf(typeNode))) {
      add(path, 'settings');
    }
  };

  root.find(j.VariableDeclarator).forEach(path => addTyped(path.get('init'), path.node.id.typeAnnotation));
  root.find(j.ClassProperty).forEach(path => addTyped(path.get('value'), path.node.typeAnnotation));
  [j.TSAsExpression, j.TSSatisfiesExpression].forEach(type => root.find(type)
    .forEach(path => addTyped(path.get('expression'), path.node.typeAnnotation)));

  return sinks;
}

/**
 * What the value of a grid option holds for this module.
 *
 * @param {string|null} name The option name.
 * @returns {'hook'|'menu'|null} The kind, or `null` for an option that holds no function called with the grid.
 */
function kindOfOption(name) {
  if (MENU_OPTIONS.has(name)) {
    return 'menu';
  }

  return HOOK_NAMES.has(name) || HOOK_PREFIX.test(name ?? '') ? 'hook' : null;
}

/**
 * Whether a path stands inside one of some nodes.
 *
 * @param {object} path A NodePath.
 * @param {Set<object>} nodes The nodes.
 * @returns {boolean} `true` when one of them is an ancestor of the path.
 */
function isInside(path, nodes) {
  let current = path.parent;

  while (current && !nodes.has(current.node)) {
    current = current.parent;
  }

  return Boolean(current);
}

/**
 * Whether an exported declaration declares a name.
 *
 * @param {object} binding The binding of the name.
 * @returns {boolean} `true` for `export const name = ...` in the module or in a TypeScript namespace.
 */
function isExported(binding) {
  const body = binding.scope?.body;

  return Array.isArray(body) && body.some(node => node.type === 'ExportNamedDeclaration'
    && node.declaration?.type === 'VariableDeclaration' && node.declaration.declarations.includes(binding.node));
}

/**
 * The finder for one file.
 *
 * @typedef {object} GridThis
 * @property {(isInstance: (path: object) => boolean) => boolean} settle Mark the functions of every place whose
 * receiver is a grid by now. Returns whether it learned something new, so the caller repeats it until it does not.
 * @property {() => void} reset Forget every mark of `settle()`.
 * @property {(functionNode: object) => boolean} isGrid Whether `settle()` marked a function.
 * @property {(possible: Set<object>, receiverOf: (path: object) => string) => void} collectPossible Add
 * the functions that may get the grid, without a proof in the file, to a set that starts empty. `receiverOf()` answers
 * `instance`, `unknown`, or `other`, and may read the set while it is filled: the set only grows, and the pass repeats
 * until it does not.
 */

/**
 * Build the finder for one file.
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The parsed Collection.
 * @param {object} queries What the bindings of the file answer: see `collectSinks()`, and `valuesOf`, everything the
 * file sets a name or a `this` member from.
 * @returns {GridThis} The finder.
 */
export function createGridThis(j, root, queries) {
  // A file with no `this` has nothing to find, so it does not pay for the walks below.
  const sinks = root.find(j.ThisExpression).length > 0 ? collectSinks(j, root, queries) : [];
  const confirmed = new Set();
  // The identifiers that hand an options object to a grid.
  const handed = new Set();
  let identifiers = null;

  /**
   * The object a name hands to a grid, when nothing but a grid gets it: the name holds one value for its whole life,
   * and every other use of it hands it to a grid too, sets a member of it, or reads one that leads to no function of the
   * grid (`settings.data`). `settings.afterChange` hands the function to other code.
   *
   * @param {object} target NodePath of the `Identifier`.
   * @param {string} kind The kind of the object.
   * @returns {object|null} NodePath of the value, or `null`.
   */
  const ownValueOf = (target, kind) => {
    const binding = lookup(target, target.node.name, 'value');
    const history = binding ? queries.valuesOf(target) : null;

    if (!history?.variable || history.opaque || history.values.length !== 1 || isExported(binding)) {
      return null;
    }

    identifiers ??= identifierIndex(j, root);

    const isOwn = findReferences(j, root, binding, identifiers).every(({ node, parent }) => {
      if (handed.has(node) || parent.node.type === 'TSTypeQuery') {
        return true;
      }

      if (!MEMBER_TYPES.has(parent.node.type) || parent.node.object !== node) {
        return false;
      }

      const user = parent.parent.node;
      const name = memberName(parent.node);

      return (user.type === 'AssignmentExpression' && user.operator === '=' && user.left === parent.node)
        || (name !== null && kindBelow(kind, name) === null);
    });

    return isOwn ? history.values[0] : null;
  };

  /**
   * Walk from a handed-over value down to the functions that get the grid as `this`.
   *
   * @param {object} start NodePath of the value.
   * @param {string} startKind `settings`, `hook`, `menu` (the option), `submenu`, `items`, or `item`.
   * @param {object} actions What to do on the way.
   * @param {(functionNode: object) => void} actions.visit Called per function.
   * @param {(target: object, kind: string) => object[]} actions.follow The values to go on with for a name or a member.
   * @param {(objectNode: object) => void} [actions.enter] Called per object literal.
   * @param {boolean} [actions.wrapped] Whether to go into the arguments of a call that makes a hook (`debounce(fn)`).
   */
  const walk = (start, startKind, { visit, follow, enter = () => {}, wrapped = false }) => {
    const seen = new Set();
    const step = (path, kind) => {
      if (!path?.node) {
        return;
      }

      const target = unwrapPath(path);
      const { node } = target;

      if (seen.has(node)) {
        return;
      }

      seen.add(node);

      if (node.type === 'ConditionalExpression') {
        step(target.get('consequent'), kind);
        step(target.get('alternate'), kind);
      } else if (node.type === 'LogicalExpression') {
        step(target.get('left'), kind);
        step(target.get('right'), kind);
      } else if (node.type === 'Identifier' || MEMBER_TYPES.has(node.type)) {
        follow(target, kind).forEach(value => step(value, kind));
      } else if (kind === 'hook') {
        if (node.type === 'ArrayExpression') {
          node.elements.forEach((element, index) => element && step(target.get('elements', index), 'hook'));
        } else if (isFunctionNode(node) && node.type !== 'ArrowFunctionExpression') {
          visit(node);
        } else if (wrapped && node.type === 'CallExpression') {
          node.arguments.forEach((argument, index) => step(target.get('arguments', index), 'hook'));
        }
      } else if (node.type === 'ArrayExpression' && (kind === 'items' || kind === 'menu')) {
        node.elements.forEach((element, index) => element && step(target.get('elements', index), 'item'));
      } else if (node.type === 'ObjectExpression') {
        enter(node);
        node.properties.forEach((property, index) => {
          const at = target.get('properties', index);

          if (SPREAD_TYPES.has(property.type)) {
            step(at.get('argument'), kind);

            return;
          }

          const below = kindBelow(kind, propertyName(property));

          if (below && PROPERTY_TYPES.has(property.type)) {
            step(at.get('value'), below);
          } else if (below === 'hook' && property.type === 'ObjectMethod' && property.kind === 'method') {
            visit(property);
          }
        });
      }
    };

    step(start, startKind);
  };

  /**
   * The values of a member of an object that a name holds, for `handlers.onChange`.
   *
   * @param {object} target NodePath of the expression.
   * @returns {object[]} NodePaths of the values, or of the methods.
   */
  const membersOf = (target) => {
    if (!MEMBER_TYPES.has(target.node.type) || target.node.object.type !== 'Identifier') {
      return [];
    }

    const name = memberName(target.node);
    const objects = (queries.valuesOf(target.get('object'))?.values ?? []).map(unwrapPath)
      .filter(({ node }) => name !== null && node.type === 'ObjectExpression');

    return objects.flatMap(object => object.node.properties
      .map((property, index) => object.get('properties', index))
      .filter(({ node }) => propertyName(node) === name)
      .map(property => (PROPERTY_TYPES.has(property.node.type) ? property.get('value') : property)));
  };

  const confirming = {
    visit: node => confirmed.add(node),
    follow: (target, kind) => {
      // Other code may call a function that has a name, with another `this`.
      if (kind === 'hook' || target.node.type !== 'Identifier') {
        return [];
      }

      handed.add(target.node);

      const value = ownValueOf(target, kind);

      return value ? [value] : [];
    },
  };

  return {
    settle(isInstance) {
      const before = confirmed.size + handed.size;

      sinks.forEach(({ path, kind, receiver }) => {
        if (receiver === null || isInstance(receiver)) {
          walk(path, kind, confirming);
        }
      });

      return confirmed.size + handed.size > before;
    },
    reset() {
      confirmed.clear();
      handed.clear();
    },
    isGrid: node => confirmed.has(node),
    collectPossible(possible, receiverOf) {
      const objects = root.find(j.ObjectExpression).paths()
        .filter(path => !COMPONENT_PARTS.has(propertyName(path.parent.node)));
      const visit = node => possible.add(node);
      const follow = (target, kind) => {
        const binding = target.node.type === 'Identifier' ? lookup(target, target.node.name, 'value') : null;

        if (kind === 'hook' && binding?.kind === 'function') {
          visit(binding.node);
        }

        const values = queries.valuesOf(target)?.values;

        return values ?? (kind === 'hook' ? membersOf(target) : []);
      };
      let before;

      do {
        before = possible.size;

        const foreign = new Set();

        sinks.forEach(({ path, kind, receiver }) => {
          // Another class than the grid may still wrap one, so its options are judged by their names below.
          if (receiver?.node.type === 'NewExpression' && receiverOf(receiver) !== 'instance') {
            return;
          }

          if (receiver !== null && receiverOf(receiver) === 'other') {
            // A call from a hook of the object itself (`this.updateSettings(settings)`) says nothing about the object.
            const enter = node => !isInside(receiver, new Set([node])) && foreign.add(node);

            walk(path, kind, { visit: () => {}, follow, enter });
          } else {
            walk(path, kind, { visit, follow, wrapped: true });
          }
        });

        // An options object that the file hands to nothing it shows: exported, returned, or bound in a template.
        objects.filter(path => !foreign.has(path.node) && !isInside(path, foreign)).forEach((path) => {
          path.node.properties.forEach((property, index) => {
            const name = propertyName(property);

            // The name is the only evidence here, so it must be a registered hook with a telling name (not `init`).
            if (!MENU_OPTIONS.has(name) && !(HOOK_NAMES.has(name) && HOOK_PREFIX.test(name))) {
              return;
            }

            if (PROPERTY_TYPES.has(property.type)) {
              walk(path.get('properties', index, 'value'), kindOfOption(name), { visit, follow, wrapped: true });
            } else if (property.type === 'ObjectMethod' && property.kind === 'method') {
              visit(property);
            }
          });
        });
      } while (possible.size > before);
    },
  };
}

/**
 * What a key holds in an object of a kind.
 *
 * @param {string} kind The kind of the object.
 * @param {string|null} name The key.
 * @returns {string|null} The kind of the value, or `null` when nothing below it gets the grid.
 */
function kindBelow(kind, name) {
  switch (kind) {
    case 'settings':
      return kindOfOption(name);
    case 'menu':
      if (name === 'callback') {
        return 'hook';
      }

      return name === 'items' ? 'items' : null;
    case 'submenu':
      return name === 'items' ? 'items' : null;
    case 'items':
      return 'item';
    case 'item':
      if (name === 'submenu') {
        return 'submenu';
      }

      return MENU_ITEM_FUNCTIONS.has(name) ? 'hook' : null;
    default:
      return null;
  }
}
