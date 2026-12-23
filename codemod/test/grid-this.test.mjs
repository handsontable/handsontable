import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildPlan, loadManifests } from '../src/manifest.mjs';
import { transformFile } from '../src/runner.mjs';

const manifests = await loadManifests();
const HEAD = 'import Handsontable from \'handsontable\';\nconst hot = new Handsontable(el, {});\n';
const REACT_HEAD = 'import { HotTable } from \'@handsontable/react-wrapper\';\n';

/**
 * The calls every position is tested with: a method that moves, a method of a plugin that goes away, and two calls
 * that a rule only reports.
 *
 * @type {Array<{name: string, version: string, rule: string, call: string, rewritten: string|null}>}
 */
const CALLS = [
  {
    name: 'a moved method',
    version: '17.0.0',
    rule: '17.0.0/core-undo-methods',
    call: '.undo();',
    rewritten: '.getPlugin(\'undoRedo\').undo();',
  },
  {
    name: 'a removed plugin method',
    version: '18.0.0',
    rule: '18.0.0/resize-state-methods',
    call: '.getPlugin(\'manualColumnResize\').saveManualColumnWidths();',
    rewritten: '',
  },
  {
    name: 'spliceCol()',
    version: '19.0.0',
    rule: '19.0.0/splice-methods',
    call: '.spliceCol(0, 1, 1);',
    rewritten: null,
  },
  {
    name: 'getCopyableData()',
    version: '19.0.0',
    rule: '19.0.0/get-copyable-data',
    call: '.getCopyableData(0, 0);',
    rewritten: null,
  },
];

/**
 * A file that creates a grid with the options.
 *
 * @param {string} options The options, without their braces.
 * @returns {string} The source.
 */
const grid = options => `${HEAD}new Handsontable(el, { ${options} });`;

/**
 * A file that adds a hook to a grid.
 *
 * @param {string} body The body of the hook.
 * @returns {string} The source.
 */
const hook = body => `${HEAD}hot.addHook('afterInit', function() { ${body} });`;

/**
 * Positions as `[label, source, file]`. `CALL` in a source is the call under test on `this`, `CALL(self)` the same call
 * on a name. The file is `a.ts` when it is left out.
 */
const CONFIRMED = [
  ['a hook method of a new grid', grid('afterChange() { CALL }')],
  ['a hook function of a new grid', grid('afterChange: function() { CALL }')],
  ['a hook in a js file', grid('afterChange() { CALL }'), 'a.js'],
  ['a list of hook functions', grid('afterChange: [function() { CALL }]')],
  ['a hook with no telling name', grid('init() { CALL }')],
  ['an arrow function inside a hook', grid('afterChange() { [1].forEach(() => { CALL }); }')],
  ['a name set from this', grid('afterChange() { const self = this; CALL(self) }')],
  ['a name set from this, in a nested function',
    grid('afterChange() { const self = this; run(function() { CALL(self) }); }')],
  ['updateSettings() on a grid', `${HEAD}hot.updateSettings({ afterChange() { CALL } });`],
  ['a hook that a hook adds', hook('this.addHook(\'afterChange\', function() { CALL });')],
  ['updateSettings() on this', hook('this.updateSettings({ afterChange() { CALL } });')],
  ['addHook()', `${HEAD}hot.addHook('afterChange', function() { CALL });`],
  ['an optional addHook()', `${HEAD}hot?.addHook('afterChange', function() { CALL });`],
  ['addHookOnce()', `${HEAD}hot.addHookOnce('afterChange', function() { CALL });`],
  ['hooks.add()', `${HEAD}Handsontable.hooks.add('afterChange', function() { CALL });`],
  ['hooks.once()', `${HEAD}Handsontable.hooks.once('afterChange', function() { CALL });`],
  ['a menu item callback', grid('contextMenu: { items: { own: { callback() { CALL } } } }')],
  ['a menu item in a list', grid('dropdownMenu: { items: [{ callback: function() { CALL } }] }')],
  ['a submenu item', grid('contextMenu: { items: { own: { submenu: { items: [{ callback() { CALL } }] } } } }')],
  ['the callback of a menu', grid('contextMenu: { callback() { CALL }, items: {} }')],
  ['the disabled() of a menu item', grid('contextMenu: { items: { own: { disabled() { CALL } } } }')],
  ['the hidden() of a menu item', grid('contextMenu: { items: { own: { hidden() { CALL } } } }')],
  ['the name() of a menu item', grid('contextMenu: { items: { own: { name() { CALL } } } }')],
  ['an item of a menu that is a list', grid('contextMenu: [\'undo\', { callback() { CALL } }]')],
  ['a function bound to the this of a hook', grid('afterChange() { run(function() { CALL }.bind(this)); }')],
  ['a hook that a condition picks', grid('afterChange: flag ? function() { CALL } : undefined')],
  ['a hook with a fallback', grid('afterChange: flag && function() { CALL }')],
  ['a const settings object', `${HEAD}const settings = { afterChange() { CALL } };\nnew Handsontable(el, settings);`],
  ['a var settings object', `${HEAD}var settings = { afterChange() { CALL } };\nnew Handsontable(el, settings);`],
  ['a settings object of two grids',
    `${HEAD}const settings = { afterChange() { CALL } };\n`
    + 'new Handsontable(a, settings);\nnew Handsontable(b, settings);'],
  ['a settings object the file reads a member of',
    `${HEAD}const settings = { data: [], afterChange() { CALL } };\n`
    + 'new Handsontable(el, settings);\nlog(settings.data);'],
  ['a settings object the file sets a hook of later',
    `${HEAD}const settings = { afterChange() { CALL } };\n`
    + 'settings.afterInit = onInit;\nnew Handsontable(el, settings);'],
  ['a settings object that names its type', `${HEAD}const settings = { afterChange() { CALL } };\n`
    + 'type Settings = typeof settings;\nnew Handsontable(el, settings);'],
  ['a spread settings object',
    `${HEAD}const base = { afterChange() { CALL } };\nnew Handsontable(el, { ...base, rowHeaders: true });`],
  ['a menu in a variable',
    `${HEAD}const menu = { items: { own: { callback() { CALL } } } };\nnew Handsontable(el, { contextMenu: menu });`],
  ['a typed settings object',
    `${HEAD}export const settings: Handsontable.GridSettings = { afterChange() { CALL } };`],
  ['a typed class field, as Angular uses it',
    'import { GridSettings } from \'@handsontable/angular-wrapper\';\nclass Grid { settings: '
      + 'GridSettings = { afterChange() { CALL } }; }'],
  ['a satisfies type',
    `${HEAD}export const settings = { afterChange() { CALL } } satisfies Handsontable.GridSettings;`],
  ['an as type', `${HEAD}export const settings = { afterChange() { CALL } } as Handsontable.GridSettings;`],
  ['an object typed as hooks', 'import type { Events } from \'handsontable/settings\';\n'
    + 'export const hooks: Events = { afterChange() { CALL } };'],
  ['a typed this parameter', `${HEAD}export function onChange(this: Handsontable) { CALL }`],
  ['a typed this parameter in a Vue component',
    '<script setup lang="ts">\nimport Handsontable from \'handsontable\';\n'
    + 'const settings = {\n  afterChange(this: Handsontable) { CALL },\n};\n</script>\n', 'a.vue'],
  ['a hook prop of <HotTable>',
    `${REACT_HEAD}export const A = () => <HotTable afterChange={function() { CALL }} />;`, 'a.jsx'],
  ['a settings prop of <HotTable>',
    `${REACT_HEAD}export const A = () => <HotTable settings={{ afterChange() { CALL } }} />;`, 'a.jsx'],
  ['a menu prop of <HotTable>',
    `${REACT_HEAD}export const A = () => <HotTable contextMenu={{ items: { own: { callback() { CALL } } } }} />;`,
    'a.jsx'],
  ['a spread on <HotTable>',
    `${REACT_HEAD}const settings = { afterChange() { CALL } };\n`
    + 'export const A = () => <HotTable {...settings} />;', 'a.jsx'],
];

const POSSIBLE = [
  ['an exported settings object', `${HEAD}export const settings = { afterChange() { CALL } };`],
  ['an exported settings object that a grid gets too',
    `${HEAD}export const settings = { afterChange() { CALL } };\nnew Handsontable(el, settings);`],
  ['a settings object that other code gets too',
    `${HEAD}const settings = { afterChange() { CALL } };\nnew Handsontable(el, settings);\nother.register(settings);`],
  ['a settings object whose hook the file calls',
    `${HEAD}const settings = { afterChange() { CALL } };\n`
    + 'new Handsontable(el, settings);\nsettings.afterChange.call(store);'],
  ['a settings object whose hook other code gets',
    `${HEAD}const settings = { afterChange() { CALL } };\n`
    + 'new Handsontable(el, settings);\nstore.on(\'change\', settings.afterChange);'],
  ['a settings object read by a computed key',
    `${HEAD}const settings = { afterChange() { CALL } };\nnew Handsontable(el, settings);\nrun(settings[key]);`],
  ['a menu whose items other code gets',
    `${HEAD}const menu = { items: { own: { callback() { CALL } } } };\n`
    + 'new Handsontable(el, { contextMenu: menu });\nother.open(menu.items);'],
  ['a settings object exported from a namespace',
    `${HEAD}namespace A { export const settings = { afterChange() { CALL } }; new Handsontable(el, settings); }`],
  ['a menu that is a list in an exported settings object',
    `${HEAD}export const settings = { contextMenu: [{ callback() { CALL } }] };`],
  ['a function that a call wraps', grid('afterChange: debounce(function() { CALL }, 10)')],
  ['a function of another object', `${HEAD}const handlers = { onChange() { CALL } };\n`
    + 'new Handsontable(el, { afterChange: handlers.onChange });'],
  ['a function under a key of another object', `${HEAD}const handlers = { onChange: function() { CALL } };\n`
    + 'hot.addHook(\'afterChange\', handlers.onChange);'],
  ['the options of another class', `${HEAD}new Wrapper(el, { afterChange() { CALL } });`],
  ['a reassigned settings object',
    `${HEAD}let settings = { afterChange() { CALL } };\nsettings = load();\nnew Handsontable(el, settings);`],
  ['a settings object in a class field',
    `${HEAD}class A { settings = { afterChange() { CALL } }; run() { new Handsontable(el, this.settings); } }`],
  ['the menu of an exported settings object',
    `${HEAD}export const settings = { contextMenu: { items: { own: { callback() { CALL } } } } };`],
  ['the data() of a Vue component',
    '<script>\nimport { HotTable } from \'@handsontable/vue3\';\nexport default {\n  components: { HotTable },\n'
    + '  data() { return { settings: { afterChange() { CALL } } }; },\n};\n</script>\n', 'a.vue'],
  ['addHook() on a parameter', `${HEAD}export function run(x) { x.addHook('afterChange', function() { CALL }); }`],
  ['updateSettings() on a parameter', `${HEAD}export function run(x) { x.updateSettings({ init() { CALL } }); }`],
  ['a function declaration passed as a hook',
    `${HEAD}function onChange() { CALL }\nhot.addHook('afterChange', onChange);`],
  ['a function in a variable passed as a hook',
    `${HEAD}const onChange = function() { CALL };\nnew Handsontable(el, { afterChange: onChange });`],
  ['a name set from this', `${HEAD}export const settings = { afterChange() { const self = this; CALL(self) } };`],
  ['addHook() on such a this',
    `${HEAD}export const settings = { afterInit() { this.addHook('afterChange', function() { CALL }); } };`],
  ['updateSettings() on such a this',
    `${HEAD}export const settings = { afterInit() { this.updateSettings({ init() { CALL } }); } };`],
];

const IGNORED = [
  ['a function no grid gets', `${HEAD}export function run() { CALL }`],
  ['the module', `${HEAD}CALL`],
  ['an arrow function as a hook', grid('afterChange: () => { CALL }')],
  ['a nested function in a hook', grid('afterChange() { [1].forEach(function() { CALL }); }')],
  ['a method of an object in a hook', grid('afterChange() { return { undoAll() { CALL } }; }')],
  ['cells()', grid('cells() { CALL }')],
  ['a renderer', grid('renderer() { CALL }, columns: [{ renderer: function() { CALL } }]')],
  ['a validator', grid('columns: [{ validator(value, callback) { CALL } }]')],
  ['a class method named like a hook', `${HEAD}class A { afterChange() { CALL } }`],
  ['a getter named like a hook', `${HEAD}export const o = { get afterChange() { CALL return null; } };`],
  ['a bound function', grid('afterChange: function() { CALL }.bind(store)')],
  ['a this parameter of the project', grid('afterChange(this: Store) { CALL }')],
  ['a function bound to something else in a hook',
    grid('afterChange() { run(function() { CALL }.bind(store)); }')],
  ['a function bound to this outside of a hook',
    `${HEAD}export function run() { on(function() { CALL }.bind(this)); }`],
  ['a callback of a submenu, which no release calls',
    grid('contextMenu: { items: { own: { submenu: { callback() { CALL }, items: [] } } } }')],
  ['init() in the options of another class', `${HEAD}const options = { init() { CALL } };\nnew Swiper(el, options);`],
  ['init() in a prop of another component',
    `${REACT_HEAD}export const A = () => <><HotTable /><Slider settings={{ init() { CALL } }} /></>;`, 'a.jsx'],
  ['a class member and a static block',
    `${HEAD}class A { x = () => { CALL }; static { CALL } }`],
  ['a computed key of a hook', `${HEAD}class A { run() { return { [this.x]() {}, y: function() { CALL } }; } }`],
  ['addHook() of a local object',
    `${HEAD}const bus = { addHook() {} };\nbus.addHook('afterChange', function() { CALL });`],
  ['updateSettings() of a local object',
    `${HEAD}const form = { updateSettings() {} };\nform.updateSettings({ afterChange() { CALL } });`],
  ['an object below the settings of a local object',
    `${HEAD}const form = { updateSettings() {} };\nform.updateSettings({ a: { afterChange() { CALL } } });`],
  ['a computed property and a watcher of Vue named like a hook',
    '<script>\nimport { HotTable } from \'@handsontable/vue3\';\nexport default {\n  components: { HotTable },\n'
    + '  computed: { afterChange() { CALL } },\n  watch: { beforeChange() { CALL } },\n};\n</script>\n', 'a.vue'],
  ['a Vue method named like a hook',
    '<script>\nimport { HotTable } from \'@handsontable/vue3\';\nexport default {\n  components: { HotTable },\n'
    + '  methods: { afterChange() { CALL } },\n};\n</script>\n', 'a.vue'],
  ['an exported object with a name no hook has', `${HEAD}export const o = { init() { CALL }, onChange() { CALL } };`],
];

/**
 * Put a call into a source.
 *
 * @param {string} source A source of the tables above.
 * @param {string} call The call, from its dot on.
 * @returns {string} The source.
 */
const withCall = (source, call) => source.replace(/CALL(?:\((\w+)\))?/g, (_, name) => `${name ?? 'this'}${call}`);

/**
 * Run rules on a source, twice, and hold the second run to no change.
 *
 * @param {string} source The source.
 * @param {string} filePath The file.
 * @param {string} version The manifest.
 * @param {string[]} only The rules.
 * @returns {Promise<{output: string, severities: string[]}>} The text after the run and the severity of each entry.
 */
async function run(source, filePath, version, only) {
  const plan = buildPlan(manifests.filter(manifest => manifest.version === version), only);
  const options = { aggressive: false, dryRun: true, todo: false };
  const first = await transformFile({ filePath, source, plan, options });
  const second = await transformFile({ filePath, source: first.output, plan, options });

  assert.deepEqual(first.entries.filter(entry => entry.severity === 'warning'), []);
  assert.equal(second.output, first.output, 'run 2 changed the file');

  return { output: first.output, severities: first.entries.map(entry => entry.severity) };
}

describe('the grid as this', () => {
  for (const { name, version, rule, call, rewritten } of CALLS) {
    describe(name, () => {
      for (const [label, source, file = 'a.ts'] of CONFIRMED) {
        it(`${rewritten === null ? 'reports' : 'rewrites'} it in ${label}`, async() => {
          const input = withCall(source, call);
          const { output, severities } = await run(input, file, version, [rule]);

          assert.equal(severities.length, 1, `${severities}`);

          if (rewritten === null) {
            assert.equal(output, input);
            assert.ok(['manual', 'review'].includes(severities[0]));
          } else {
            assert.equal(severities[0], 'changed');
            assert.ok(!output.includes(`this${call}`) && !output.includes(`self${call}`), output);
            assert.ok(rewritten === '' || output.includes(rewritten), output);
          }
        });
      }

      for (const [label, source, file = 'a.ts'] of POSSIBLE) {
        it(`reports it in ${label}`, async() => {
          const input = withCall(source, call);
          const { output, severities } = await run(input, file, version, [rule]);

          assert.equal(output, input);
          assert.equal(severities.length, 1, `${severities}`);
          assert.ok(['manual', 'review'].includes(severities[0]));
        });
      }

      for (const [label, source, file = 'a.ts'] of IGNORED) {
        it(`ignores it in ${label}`, async() => {
          const input = withCall(source, call);

          assert.deepEqual(await run(input, file, version, [rule]), { output: input, severities: [] });
        });
      }
    });
  }

  it('reads the options that a hook passes to this.updateSettings()', async() => {
    const call = 'this.updateSettings({ columns: [{ type: \'date\', correctFormat: true }] });';
    const rule = ['18.0.0/correct-format-removed'];
    const confirmed = await run(hook(call), 'a.ts', '18.0.0', rule);

    assert.ok(!confirmed.output.includes('correctFormat'), confirmed.output);

    const possible = await run(`${HEAD}export const s = { afterInit() { ${call} } };`, 'a.ts', '18.0.0', rule);

    assert.ok(possible.output.includes('correctFormat'), possible.output);
    assert.equal(possible.severities.length, 1);
  });

  it('survives a this that is the receiver of its own settings', async() => {
    const only = ['17.0.0/core-undo-methods'];
    const bodies = [
      'export const s = { afterInit() { this.updateSettings(s); this.undo(); } };',
      'const s = { afterInit() { this.updateSettings(s); this.undo(); } };\nnew Handsontable(el, s);',
      'export const s = { afterInit() { this.addHook(\'afterInit\', s.afterInit); this.undo(); } };',
    ];

    for (const body of bodies) {
      assert.equal((await run(`${HEAD}${body}`, 'a.ts', '17.0.0', only)).severities.length, 1, body);
    }

    const plain = `${HEAD}export function run() { this.updateSettings({ init() { this.undo(); } }); }`;

    assert.deepEqual((await run(plain, 'a.ts', '17.0.0', only)).severities, []);
  });

  it('trusts a member that a hook sets to this, and not one that is also set to something else', async() => {
    const source = extra => `${HEAD}class A {\n  constructor() { this.grid = new Handsontable(el, {}); }\n`
      + '  go() { this.grid.undo(); }\n}\nconst a = new A();\n'
      + `hot.addHook('afterInit', function() { a.grid = this; });\n${extra}`;
    const only = ['17.0.0/core-undo-methods'];

    assert.deepEqual((await run(source(''), 'a.ts', '17.0.0', only)).severities, ['changed']);
    assert.deepEqual((await run(source('a.grid = mock;'), 'a.ts', '17.0.0', only)).severities, ['manual']);
  });
});
