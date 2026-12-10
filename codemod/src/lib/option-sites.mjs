import { memberName, propertyName, stringValue, unwrapNode, unwrapPath } from './ast.mjs';
import { createLineCounter } from './inline-script.mjs';

/**
 * Wrapper tags whose attributes are grid or column options: Vue and Angular `<hot-table>` and `<hot-column>`, and
 * the PascalCase forms of Vue and React.
 */
const HOT_TAG = '(?:hot-table|hot-column|HotTable|HotColumn)';

/**
 * Attributes of a tag: a name, and an optional quoted or bare value.
 */
const ATTRIBUTE = '[^\\s"\'<>/=]+(?:\\s*=\\s*(?:"[^"]*"|\'[^\']*\'|[^\\s"\'<>]+))?';

/**
 * One opening tag of a wrapper element with its attribute text, which can hold `>` inside a quoted value.
 */
const OPENING_TAG = new RegExp(`<(${HOT_TAG})((?:\\s+${ATTRIBUTE})*)\\s*/?>`, 'g');

/**
 * Binding names that carry a whole settings object instead of one option.
 */
const SETTINGS_ATTRIBUTES = new Set(['settings', 'v-bind', 'bind']);

/**
 * One place in a template where a wrapper element sets an option.
 *
 * @typedef {object} TemplateSite
 * @property {string} name The option, in camel case (`numericFormat`).
 * @property {number} line One-based line of the attribute.
 * @property {string} tag The tag name as written (`hot-column`).
 * @property {string} attribute The attribute name as written (`:numeric-format`).
 * @property {string|null} value The attribute value without its quotes, or `null` for a bare attribute.
 */

/**
 * Turn an attribute name into the option it binds: `:numeric-format`, `v-bind:numeric-format`,
 * `[numericFormat]`, `bind-numeric-format`, and `numericFormat` all give `numericFormat`.
 *
 * @param {string} attribute The attribute as written in the template.
 * @returns {string} The camel-case name.
 */
export function optionOfAttribute(attribute) {
  const bare = attribute
    .replace(/^(?:v-bind:|bind-|:|\[\(|\[)/, '')
    .replace(/(?:\)\]|\])$/, '');

  return bare.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
}

/**
 * Find the attributes of `<hot-table>`, `<hot-column>`, `<HotTable>`, and `<HotColumn>` tags in template text that
 * set one of the options. An attribute counts when its name binds the option (see `optionOfAttribute`), or when it
 * is a `settings` or `v-bind` binding whose value names the option as a word. The text is never parsed: the match
 * is by regular expression, on wrapper tags only.
 *
 * @param {string} source Template text.
 * @param {Iterable<string>} names Option names in camel case.
 * @returns {TemplateSite[]} The sites in source order.
 */
export function templateOptionSites(source, names) {
  const wanted = new Set(names);
  const sites = [];
  const lineAt = createLineCounter(source);

  for (const tag of source.matchAll(OPENING_TAG)) {
    const attributesStart = tag.index + 1 + tag[1].length;

    for (const attribute of tag[2].matchAll(new RegExp(`(${ATTRIBUTE})`, 'g'))) {
      const [text] = attribute;
      const split = /^([^\s=]+)(?:\s*=\s*(.*))?$/s.exec(text);
      const written = split[1];
      const value = split[2] === undefined ? null : split[2].replace(/^(["'])([\s\S]*)\1$/, '$2');
      const name = optionOfAttribute(written);
      const line = lineAt(attributesStart + attribute.index);

      if (wanted.has(name)) {
        sites.push({ name, line, tag: tag[1], attribute: written, value });
      } else if ((SETTINGS_ATTRIBUTES.has(name) || SETTINGS_ATTRIBUTES.has(written)) && value) {
        [...wanted].filter(option => new RegExp(`(?<![\\w$])${option}(?![\\w$])`).test(value))
          .forEach(option => sites.push({ name: option, line, tag: tag[1], attribute: written, value }));
      }
    }
  }

  return sites;
}

/**
 * An attribute name that binds an expression: Vue `:name` and `v-bind:name`, Angular `[name]`, `[(name)]`, and
 * `bind-name`.
 */
const BINDING_ATTRIBUTE = /^(?::|v-bind:|bind-|\[)/;

/**
 * A binding value that is one plain name of the component (`columns`), not a member, a call, or a literal.
 */
const BOUND_NAME = /^\s*([A-Za-z_$][\w$]*)\s*$/;

/**
 * One attribute of a wrapper tag, as `boundOptionSites()` gives it.
 *
 * @typedef {object} TagAttribute
 * @property {string} attribute The attribute name as written (`:type`, `[settings]`, `type`).
 * @property {string} option The option it sets, in camel case (`optionOfAttribute()`).
 * @property {boolean} bound Whether the value is an expression (a binding) and not a plain string.
 * @property {string|null} value The attribute value without its quotes, or `null` for a bare attribute.
 */

/**
 * One option of a `<hot-table>` that the template binds to a name of the component's script.
 *
 * @typedef {object} BoundSite
 * @property {string} option The option (`columns`).
 * @property {string} name The name of the script the binding reads (`columns`, `gridColumns`).
 * @property {TagAttribute[]} attributes Every attribute of the tag, for what the tag sets above the bound objects.
 */

/**
 * Find the options of `<hot-table>` and `<HotTable>` tags in template text that a binding (`:columns`,
 * `v-bind:columns`, `[columns]`, `bind-columns`, and the Vue shorthand `:columns` with no value) reads from one plain
 * name of the component. Pass the text through `blankHtmlComments()` first, so a tag in a comment is not read. A plain
 * attribute, a
 * member (`state.columns`), any other expression, `v-bind="object"`, and every other tag give nothing. The text is
 * never parsed: the match is by regular expression, on wrapper tags only, in one pass.
 *
 * @param {string} source Template text.
 * @param {Iterable<string>} options Option names in camel case.
 * @returns {BoundSite[]} The sites in source order.
 */
export function boundOptionSites(source, options) {
  const wanted = new Set(options);
  const sites = [];

  for (const tag of source.matchAll(OPENING_TAG)) {
    if (tag[1] !== 'hot-table' && tag[1] !== 'HotTable') {
      continue;
    }

    const attributes = [...tag[2].matchAll(new RegExp(`(${ATTRIBUTE})`, 'g'))].map(([text]) => {
      const split = /^([^\s=]+)(?:\s*=\s*(.*))?$/s.exec(text);

      return {
        attribute: split[1],
        option: optionOfAttribute(split[1]),
        bound: BINDING_ATTRIBUTE.test(split[1]),
        value: split[2] === undefined ? null : split[2].replace(/^(["'])([\s\S]*)\1$/, '$2'),
      };
    });

    attributes.forEach(({ attribute, option, bound, value }) => {
      // Vue 3.4 reads `:columns` with no value as `:columns="columns"`.
      const shorthand = value === null && /^(?::|v-bind:)/.test(attribute) ? option : undefined;
      const name = bound && wanted.has(option) ? shorthand ?? BOUND_NAME.exec(value ?? '')?.[1] : undefined;

      if (name) {
        sites.push({ option, name, attributes });
      }
    });
  }

  return sites;
}

/**
 * A name of an identifier, in a template expression.
 */
const NAME = '[A-Za-z_$][\\w$]*';

/**
 * The names a template declares for its own use, which hide a name of the script below them: the left side of a Vue
 * `v-for`, the names in a `v-slot`, `#slot`, or `slot-scope` value, an Angular `let-name` attribute, `let name` (in
 * `*ngFor`, `@let`), `as name`, the item of an `@for`, and an Angular template reference (`#name`, `ref-name`; a Vue
 * slot name with no value is taken too). The scan is by regular expression and takes every name it
 * finds in those places, so it may take too many, which only makes the caller read less.
 *
 * @param {string} source Template text.
 * @returns {Set<string>} The names.
 */
export function templateDeclaredNames(source) {
  const names = new Set();
  const addAll = text => (text.match(new RegExp(NAME, 'g')) ?? []).forEach(name => names.add(name));
  // A quoted value is read up to its own closing quote, so a value never runs into the next attribute, and no
  // pattern backtracks over the text.
  const quoted = '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')';
  const vFor = new RegExp(`v-for${quoted}`, 'g');
  const slot = new RegExp(`(?:v-slot(?::[\\w-]+)?|#[\\w-]+|slot-scope)${quoted}`, 'g');
  const single = [
    new RegExp(`\\blet-(${NAME})`, 'g'),
    new RegExp(`\\blet\\s+(${NAME})`, 'g'),
    new RegExp(`\\bas\\s+(${NAME})`, 'g'),
    new RegExp(`@for\\s*\\(\\s*(${NAME})`, 'g'),
    // An Angular template reference (`#grid`, `ref-grid`) wins over a member of the same name.
    new RegExp(`(?:^|\\s)(?:#|ref-)(${NAME})(?=[\\s/>=]|$)`, 'g'),
  ];

  for (const match of source.matchAll(vFor)) {
    // `(item, index) in list`: the names stand before the first ` in ` or ` of `.
    addAll((match[1] ?? match[2]).split(/\s(?:in|of)\s/)[0]);
  }

  for (const match of source.matchAll(slot)) {
    addAll(match[1] ?? match[2]);
  }

  single.forEach((pattern) => {
    for (const match of source.matchAll(pattern)) {
      names.add(match[1]);
    }
  });

  return names;
}

/**
 * The names a template writes: an assignment, an update, or a compound assignment in the value of an event binding
 * (Vue `@click`, `v-on:click`, a bare `v-on="{ ... }"`, Angular `(click)`, `on-click`), the names a destructuring
 * assignment there writes (`[a, b] = list`, `({ a } = o)`, one level deep), the name of a Vue `v-model` (with an
 * argument or modifiers) or an Angular `[(x)]` binding, and the name of a Vue 2 `.sync` binding. A name the template
 * writes may hold another value than the one the script gives it.
 *
 * @param {string} source Template text.
 * @returns {Set<string>} The names.
 */
export function templateWrittenNames(source) {
  const names = new Set();
  const quoted = '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')';
  const event = new RegExp(`\\s(?:@[\\w.:-]+|v-on(?::[\\w.:-]+)?|\\([\\w.:-]+\\)|on-[\\w.:-]+)${quoted}`, 'g');
  const operator = '=(?![=>])|\\+\\+|--|(?:\\*\\*|\\?\\?|&&|\\|\\||[-+*/%&|^]|<<|>>>?)=';
  const write = new RegExp(`(?<![\\w$.])(${NAME})\\s*(?:${operator})`, 'g');
  // The class leaves out every bracket and `=`, so a scan from one bracket stops at the next one.
  const destructuring = /[[{]([^=[\]{}]*)[\]}]\s*=(?![=>])/g;
  const twoWay = '(?:v-model(?::[\\w-]+)?(?:\\.[\\w-]+)*|\\[\\([\\w.-]+\\)\\]|:[\\w-]+\\.sync)';
  const model = new RegExp(`${twoWay}${quoted}`, 'g');

  for (const match of source.matchAll(event)) {
    const value = match[1] ?? match[2];

    for (const assignment of value.matchAll(write)) {
      names.add(assignment[1]);
    }

    for (const pattern of value.matchAll(destructuring)) {
      // `{ a: b }` writes `b`, so every name of the pattern counts: too many only makes the caller read less.
      (pattern[1].match(new RegExp(NAME, 'g')) ?? []).forEach(name => names.add(name));
    }
  }

  for (const match of source.matchAll(model)) {
    const name = new RegExp(`^\\s*(${NAME})\\s*$`).exec(match[1] ?? match[2]);

    if (name) {
      names.add(name[1]);
    }
  }

  return names;
}

/**
 * One place where code sets an option without writing an options object.
 *
 * @typedef {object} DynamicSite
 * @property {string} name The option or key that is set.
 * @property {string|null} parent For `a.numericFormat.pattern = x`, the name before the last one (`numericFormat`).
 * @property {number|undefined} line One-based line.
 * @property {object|null} value The value node, or `null` when it is not known.
 * @property {'assignment'|'setCellMeta'|'setCellMetaObject'} form How the option is set. For `setCellMetaObject`,
 * it is the name of the method that makes the call.
 * @property {object} [path] For an `assignment`, the NodePath of the `AssignmentExpression`.
 * @property {object} [receiver] For `setCellMeta` and `setCellMetaObject`, the NodePath of the receiver of the call,
 * so the caller can tell a confirmed grid instance, whose object is an option object, a receiver the file shows to be
 * another object, and one it does not show.
 */

/**
 * Find the places that set an option dynamically: an assignment to a member (`column.numericFormat = {...}`,
 * `settings['correctFormat'] = true`), `setCellMeta(row, col, 'name', value)`, and the keys of an object literal
 * passed to `setCellMetaObject(row, col, {...})`. The caller decides which names matter and whether the file
 * belongs to Handsontable.
 *
 * @param {object} j The jscodeshift API.
 * @param {object} root The parsed Collection.
 * @returns {DynamicSite[]} The sites in source order of discovery.
 */
export function dynamicOptionSites(j, root) {
  const sites = [];

  root.find(j.AssignmentExpression).forEach((path) => {
    const { left, right, operator } = path.node;

    if (operator !== '=' || !['MemberExpression', 'OptionalMemberExpression'].includes(left.type)) {
      return;
    }

    const name = memberName(left);
    const holder = unwrapNode(left.object);
    const parent = ['MemberExpression', 'OptionalMemberExpression'].includes(holder.type) ? memberName(holder) : null;

    if (name !== null) {
      sites.push({ name, parent, line: path.node.loc?.start.line, value: right, form: 'assignment', path });
    }
  });

  root.find(j.CallExpression).forEach((path) => {
    const callee = unwrapNode(path.node.callee);

    if (!['MemberExpression', 'OptionalMemberExpression'].includes(callee.type)) {
      return;
    }

    const method = memberName(callee);
    const [, , third, fourth] = path.node.arguments;
    const line = path.node.loc?.start.line;

    if (method === 'setCellMeta' && third) {
      const name = stringValue(third);

      if (name !== null) {
        sites.push({
          name,
          parent: null,
          line,
          value: fourth ?? null,
          form: 'setCellMeta',
          receiver: unwrapPath(path.get('callee')).get('object'),
        });
      }
    }

    if (method === 'setCellMetaObject' && third && unwrapNode(third).type === 'ObjectExpression') {
      unwrapNode(third).properties.forEach((property) => {
        const name = propertyName(property);

        if (name !== null) {
          sites.push({
            name,
            parent: null,
            line,
            value: property.value ?? null,
            form: 'setCellMetaObject',
            receiver: unwrapPath(path.get('callee')).get('object'),
          });
        }
      });
    }
  });

  return sites;
}
