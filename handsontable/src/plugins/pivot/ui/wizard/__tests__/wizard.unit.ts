import { deserialize, serialize } from 'v8';
import Handsontable from '../../../../../base';
import { registerAllModules } from '../../../../../registry';
import { TEST_LICENSE_KEY } from '../../../../../../test/helpers/licenseKey';
import { announce } from '../../../../../utils/a11yAnnouncer';
import type { HotInstance } from '../../../../../core/types';
import type { PivotController } from '../../../controller/controller';
import { totalsOf } from '../../../engine';
import type { PivotConfig } from '../../../engine';
import { generateSales } from '../../../engine/__tests__/fixtures';
import type { Pivot } from '../../../pivot';
import { DONE_MESSAGE_MS } from '../wizard';

jest.mock('../../../../../utils/a11yAnnouncer', () => {
  const actual = jest.requireActual('../../../../../utils/a11yAnnouncer');

  return { ...actual, announce: jest.fn(actual.announce) };
});

registerAllModules();
// Handsontable focuses the window on a cell mousedown; jsdom does not implement it.
window.focus = () => {};

const EMPTY: PivotConfig = { rows: [], columns: [], values: [], sort: null };

interface Mounted {
  raw: HotInstance;
  plugin: Pivot;
  controller: PivotController;
  container: HTMLElement;
}

interface DialogPlugin {
  isVisible(): boolean;
  hide(): void;
}

interface NotificationPlugin {
  showMessage(options: object): string;
  isVisible(id?: string): boolean;
  hideAll(): void;
}

interface FiltersPlugin {
  addCondition(column: number, name: string, args: unknown[]): void;
  clearConditions(): void;
  exportConditions(): unknown[];
  filter(): void;
}

const fresh: HotInstance[] = [];
/**
 * One grid per setup (an empty or a seeded layout), shared by the tests that mount it with no other
 * settings. Only one grid is in the document at a time, since the tests query the wizard document-wide.
 */
let shared: { seed: boolean; mounted: Mounted; layout: PivotConfig } | null = null;

/**
 * Builds a source grid with the pivot, the Dialog, and the Notification plugins.
 *
 * @param {object} extra Grid settings merged over the defaults.
 * @param {boolean} seed Whether the default layout is seeded.
 * @param {object} [pivot] Pivot settings merged over the defaults.
 * @returns {Mounted}
 */
function build(extra: Record<string, unknown>, seed: boolean, pivot: Record<string, unknown> = {}): Mounted {
  const container = document.createElement('div');

  document.body.appendChild(container);

  const { data, columns, fields } = generateSales({ rows: 100, seed: 1 });
  const raw = new Handsontable(container, {
    data,
    columns,
    colHeaders: true,
    filters: true,
    dropdownMenu: true,
    dialog: true,
    notification: true,
    licenseKey: TEST_LICENSE_KEY,
    injectCoreCss: false,
    pivot: { fields, ...(seed ? {} : { defaults: false }), ...pivot },
    ...extra,
  } as never) as unknown as HotInstance;
  const plugin = raw.getPlugin('pivot') as unknown as Pivot;

  return { raw, plugin, controller: plugin.getController(), container };
}

/**
 * Returns the Dialog plugin of a grid.
 *
 * @param {HotInstance} raw The grid.
 * @returns {DialogPlugin}
 */
function dialogOf(raw: HotInstance): DialogPlugin {
  return raw.getPlugin('dialog') as unknown as DialogPlugin;
}

/**
 * Returns the Notification plugin of a grid.
 *
 * @param {HotInstance} raw The grid.
 * @returns {NotificationPlugin}
 */
function notificationOf(raw: HotInstance): NotificationPlugin {
  return raw.getPlugin('notification') as unknown as NotificationPlugin;
}

/**
 * Returns the Filters plugin of a grid.
 *
 * @param {HotInstance} raw The grid.
 * @returns {FiltersPlugin}
 */
function filtersOf(raw: HotInstance): FiltersPlugin {
  return raw.getPlugin('filters') as unknown as FiltersPlugin;
}

/**
 * Destroys the shared grid.
 */
function dropShared(): void {
  if (shared) {
    shared.mounted.raw.destroy();
    shared.mounted.container.remove();
    shared = null;
  }
}

/**
 * Restores what a test can change on a shared grid.
 *
 * @param {Mounted} mounted The grid.
 * @param {PivotConfig} layout The layout to restore.
 */
function reset({ raw, controller }: Mounted, layout: PivotConfig): void {
  const filters = filtersOf(raw);

  // Hiding the dialog from outside cancels an open wizard.
  if (dialogOf(raw).isVisible()) {
    dialogOf(raw).hide();
  }

  if (controller.isPivotOn()) {
    controller.disablePivot();
  }

  if (filters.exportConditions().length > 0) {
    filters.clearConditions();
    filters.filter();
  }

  controller.setConfig(layout);
  notificationOf(raw).hideAll();
  raw.deselectCell();
  (document.activeElement as HTMLElement | null)?.blur();
}

/**
 * Mounts a source grid. Without extra settings it returns the shared grid of that setup.
 *
 * @param {object} [extra] Grid settings; any makes a grid of its own.
 * @param {object} [options] `seed`: the default layout; `fresh`: a grid of its own; `pivot`: Pivot settings.
 * @returns {Mounted}
 */
function mount(
  extra: Record<string, unknown> = {},
  { seed = false, isFresh = false, pivot = {} }: {
    seed?: boolean; isFresh?: boolean; pivot?: Record<string, unknown>;
  } = {},
): Mounted {
  if (isFresh || Object.keys(extra).length > 0 || Object.keys(pivot).length > 0) {
    dropShared();

    const mounted = build(extra, seed, pivot);

    fresh.push(mounted.raw);

    return mounted;
  }

  if (shared?.seed !== seed) {
    dropShared();

    const mounted = build({}, seed);
    const layout = mounted.controller.getConfig();

    // An explicit `totals`, so `setConfig(layout)` also undoes a totals change of a test.
    shared = { seed, mounted, layout: { ...layout, totals: totalsOf(layout) } };
  }

  return shared.mounted;
}

const wizard = () => document.querySelector<HTMLElement>('.ht-pivot-wizard') as HTMLElement;
const part = (name: string) => `.ht-pivot-wizard__${name}`;
const q = <T extends HTMLElement = HTMLButtonElement>(selector: string) => wizard().querySelector<T>(selector) as T;
const all = <T extends HTMLElement = HTMLElement>(selector: string) => Array.from(
  wizard().querySelectorAll<T>(selector)
);

/**
 * Clicks an element of the wizard.
 *
 * @param {string} selector The selector.
 */
function click(selector: string): void {
  const node = q(selector);

  if (!node) {
    throw new Error(`No ${selector} in the wizard`);
  }

  node.click();
}

const card = (field: string, scope = '[data-level="0"]') => q(`${scope} ${part('card')}[data-field="${field}"]`);
const allCards = (scope = '[data-level="0"]') => all(`${scope} ${part('card')}`).map(node => node.dataset.field);
const visibleCards = (scope = '[data-level="0"]') => all(`${scope} ${part('card')}`)
  .filter(node => !node.closest('[hidden]'))
  .map(node => node.dataset.field);
const footer = () => all(`${part('footer')} button`).map(button => button.textContent);
const sketchRows = () => all(`${part('sketch')} tbody th`).map(cell => cell.textContent);
const sketchHeader = () => all(`${part('sketch')} thead th`).map(cell => cell.textContent);
const radios = (kind: 'how' | 'show', slot = 0) => all<HTMLInputElement>(`[data-slot="${slot}"] ${part(kind)} input`);
const radioText = (input: HTMLInputElement) => input.closest('label')?.textContent;
const checkedRadio = (kind: 'how' | 'show', slot = 0) => radios(kind, slot).find(input => input.checked);
const guide = () => document.querySelector<HTMLButtonElement>('.ht-pivot-start__guide');

/**
 * Waits for the small preview: it is computed in a later task.
 *
 * @returns {Promise<void>}
 */
function previewSettled(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Opens the wizard: from "Guide me" while the start prompt shows it, else through the plugin.
 *
 * @param {Mounted} mounted The grid.
 */
function open({ plugin }: Mounted): void {
  const button = guide();

  if (button && !button.hidden && button.isConnected) {
    button.focus();
    button.click();
  } else {
    plugin._startWizard();
  }
}

/**
 * Adds a condition filter on Region.
 *
 * @param {HotInstance} raw The grid.
 * @param {string} region The region to keep.
 */
function filterRegion(raw: HotInstance, region: string): void {
  filtersOf(raw).addCondition(raw.propToCol('region') as number, 'eq', [region]);
  filtersOf(raw).filter();
}

/**
 * Walks a first run to step 3 with Region down the side and Category across the top.
 *
 * @param {Mounted} mounted The grid.
 */
function toNumbers(mounted: Mounted): void {
  open(mounted);
  click(part('start'));
  card('region').click();
  click(part('next'));
  card('category').click();
  click(part('next'));
}

/**
 * Walks a first run to step 4 with Revenue as the number.
 *
 * @param {Mounted} mounted The grid.
 */
function toNarrowDown(mounted: Mounted): void {
  toNumbers(mounted);
  card('revenue', '[data-slot="0"]').click();
  click(part('next'));
}

/**
 * Presses Escape on the focused element.
 */
function escape(): void {
  (document.activeElement ?? document.body)
    .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
}

const nativeStructuredClone = globalThis.structuredClone;

// Most tests use the empty-layout grid; build it before the first one.
beforeAll(() => {
  // jsdom does not expose `structuredClone`, which the draft session calls.
  globalThis.structuredClone = (<T>(value: T): T => deserialize(serialize(value))) as typeof structuredClone;
  mount();
});

beforeEach(() => {
  if (shared) {
    reset(shared.mounted, shared.layout);
  }

  (announce as jest.Mock).mockClear();
});

afterEach(() => {
  jest.restoreAllMocks();

  if (fresh.length > 0) {
    fresh.splice(0).forEach((grid) => {
      if (!grid.isDestroyed) {
        grid.destroy();
      }
    });
    document.body.replaceChildren();
  }
});

afterAll(() => {
  globalThis.structuredClone = nativeStructuredClone;
  dropShared();
  document.body.replaceChildren();
});

describe('Pivot wizard – the start prompt', () => {
  it('"Guide me" opens the wizard on Welcome; Cancel keeps the pivot off and the start prompt', () => {
    const mounted = mount();
    const { raw, controller } = mounted;

    expect(guide()?.hidden).toBe(false);
    expect(guide()?.textContent).toBe('Guide me');
    open(mounted);
    expect(dialogOf(raw).isVisible()).toBe(true);
    expect(wizard().dataset.screen).toBe('welcome');
    click(part('cancel'));
    expect(dialogOf(raw).isVisible()).toBe(false);
    expect(document.querySelector('.ht-pivot-wizard')).toBeNull();
    expect(controller.isPivotOn()).toBe(false);
    expect(guide()?.isConnected).toBe(true);
  });

  it('the toolbar\'s "Guide me" opens the wizard too', () => {
    const mounted = mount({}, { pivot: { fieldsUi: 'toolbar' } });

    expect(guide()?.closest('.ht-pivot-toolbar')).not.toBeNull();
    open(mounted);
    expect(wizard().dataset.screen).toBe('welcome');
    click(part('cancel'));
    expect(document.activeElement).toBe(guide());
  });

  it('after Finish the focus goes to the fields UI\'s switch; after Cancel back to "Guide me"', () => {
    const mounted = mount();
    const { controller } = mounted;

    open(mounted);
    click(part('cancel'));
    expect(document.activeElement).toBe(guide());

    open(mounted);
    click(part('start'));
    card('region').click();
    click(part('next'));
    click(part('next'));
    card('revenue', '[data-slot="0"]').click();
    click(part('finish'));
    expect(controller.isPivotOn()).toBe(true);
    expect(document.activeElement).toBe(document.querySelector('.ht-pivot-field-pane__switch'));
  });

  it('`wizard: false` offers no start prompt, and starting the wizard does nothing', () => {
    const { raw, plugin } = mount({}, { pivot: { wizard: false } });

    expect(document.querySelector('.ht-pivot-start')).toBeNull();
    plugin._startWizard();
    expect(dialogOf(raw).isVisible()).toBe(false);
    expect(document.querySelector('.ht-pivot-wizard')).toBeNull();
  });

  it('turning `wizard` off and on with `updateSettings()` removes and brings back "Guide me"', () => {
    const { raw, plugin } = mount({}, { isFresh: true });
    const { fields } = generateSales({ rows: 100, seed: 1 });

    raw.updateSettings({ pivot: { fields, defaults: false, wizard: false } } as never);
    expect(guide()).toBeNull();
    plugin._startWizard();
    expect(dialogOf(raw).isVisible()).toBe(false);

    raw.updateSettings({ pivot: { fields, defaults: false, wizard: true } } as never);
    expect(guide()?.hidden).toBe(false);
  });

  it('without the Dialog plugin it warns once, hides "Guide me", and keeps "Start from scratch"', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { raw, plugin } = mount({ dialog: false });
    const { fields } = generateSales({ rows: 100, seed: 1 });

    expect(guide()?.hidden).toBe(true);
    expect(document.querySelector<HTMLElement>('.ht-pivot-start__scratch')?.hidden).toBe(false);
    expect(() => plugin._startWizard()).not.toThrow();
    expect(document.querySelector('.ht-pivot-wizard')).toBeNull();
    // A second mount of the UI does not warn again.
    raw.updateSettings({ pivot: { fields, defaults: false, fieldsUi: 'toolbar' } } as never);

    const warnings = warn.mock.calls.filter(call => String(call[0]).includes('`wizard`'));

    expect(warnings).toHaveLength(1);
    expect(warnings[0][0]).toContain('needs the Dialog plugin');
  });

  it('does nothing while another dialog is shown on the grid', () => {
    const mounted = mount({}, { isFresh: true });
    const dialog = mounted.raw.getPlugin('dialog') as unknown as { show(options: object): void };

    dialog.show({ content: 'Busy' });
    mounted.plugin._startWizard();
    expect(document.querySelector('.ht-pivot-wizard')).toBeNull();
    expect(dialogOf(mounted.raw).isVisible()).toBe(true);
  });
});

describe('Pivot wizard – first run', () => {
  it('marks the steps before the current one as done', () => {
    const mounted = mount();
    const done = () => all(part('dot--done')).map(dot => dot.dataset.step);

    open(mounted);
    click(part('start'));
    expect(done()).toEqual([]);
    card('region').click();
    click(part('next'));
    expect(done()).toEqual(['rows']);
    click(part('next'));
    expect(done()).toEqual(['rows', 'columns']);
    click(part('back'));
    expect(done()).toEqual(['rows']);
  });

  it('shows Welcome; Start goes to step 1', () => {
    const mounted = mount();

    open(mounted);
    expect(q(part('title')).textContent).toBe('Create a pivot table');
    expect(wizard().textContent).toContain('It takes 3 short steps. Nothing changes until you finish.');
    expect(footer()).toEqual(['Cancel', 'Start →']);
    expect(document.activeElement).toBe(q(part('start')));
    click(part('start'));
    expect(wizard().dataset.screen).toBe('rows');
    expect(q(part('question')).textContent).toBe('What do you want to list down the side?');
    expect(q(part('term')).textContent).toBe('Rows');
    expect(q(`${part('term')} .ht-icon`).classList.contains('ht-icon-pivot-rows')).toBe(true);
    expect(q(part('step')).textContent).toBe('Step 1 of 3 · Down the side');
    expect(footer()).toEqual(['Cancel', '← Back', 'Next →']);
    click(part('back'));
    expect(wizard().dataset.screen).toBe('welcome');
  });

  it('names the dialog by its title, and the first-run dots are decoration', () => {
    const mounted = mount();

    open(mounted);

    const dialog = wizard().closest('[role="dialog"]');

    expect(dialog?.getAttribute('aria-labelledby')).toBe(q(part('title')).id);
    click(part('start'));
    expect(all(part('dot')).map(dot => [dot.tagName, dot.getAttribute('aria-hidden')]))
      .toEqual([['SPAN', 'true'], ['SPAN', 'true'], ['SPAN', 'true'], ['SPAN', 'true']]);
    expect(q(`${part('dot')}[data-step="rows"]`).getAttribute('aria-current')).toBe('step');
  });

  it('announces the progress line on each step change', () => {
    const mounted = mount();

    open(mounted);
    click(part('start'));
    expect(announce).toHaveBeenLastCalledWith('Step 1 of 3 · Down the side', 'polite');
    card('region').click();
    expect(announce).toHaveBeenCalledTimes(1);
    click(part('next'));
    expect(announce).toHaveBeenLastCalledWith('Step 2 of 3 · Across the top', 'polite');
  });

  it('step 1 shows the suggested field first and folds the rest under More fields; every field is reachable', () => {
    const mounted = mount();
    const { controller } = mounted;

    open(mounted);
    click(part('start'));
    expect(visibleCards()[0]).toBe('region');
    expect(card('region').querySelector(part('badge'))?.textContent).toBe('Suggested');
    expect(card('region').querySelector(part('card-detail'))?.textContent).toBe('Americas, Asia, Europe');
    expect(visibleCards()).toHaveLength(3);
    expect(q(part('more')).getAttribute('aria-expanded')).toBe('false');
    expect(allCards().sort()).toEqual(controller.getFields().map(f => f.key).sort());

    click(part('more'));
    expect(q(part('more')).getAttribute('aria-expanded')).toBe('true');
    expect(visibleCards()).toHaveLength(controller.getFields().length);
  });

  it('a pick presses the card and draws the sketch; nothing changes in the grid', () => {
    const mounted = mount();
    const { controller } = mounted;

    open(mounted);
    click(part('start'));
    expect(wizard().textContent).toContain('Pick a field to see how your pivot table will look.');
    card('region').click();
    expect(card('region').getAttribute('aria-pressed')).toBe('true');
    expect(sketchRows()).toEqual(['Americas', 'Asia', 'Europe']);
    expect(controller.getConfig().rows).toEqual([]);
  });

  it('the aside swaps the side and the top in the draft only, on the same step', async() => {
    const mounted = mount();
    const { controller } = mounted;

    open(mounted);
    click(part('start'));
    expect(q(part('swap')).disabled).toBe(true);
    expect(q(part('swap')).getAttribute('aria-label')).toBe('Swap the side and the top');
    card('region').click();
    click(part('next'));
    card('category').click();
    expect(q(part('swap')).closest(part('aside'))).not.toBeNull();
    q(part('swap')).focus();
    click(part('swap'));
    expect(sketchRows()).toEqual(['Accessories', 'Bikes', 'Parts']);
    expect(sketchHeader()).toEqual(['Region', 'Americas', 'Asia', 'Europe']);
    expect(wizard().dataset.screen).toBe('columns');
    expect(document.activeElement).toBe(q(part('swap')));
    expect(controller.getConfig().rows).toEqual([]);

    click(part('next'));
    await previewSettled();
    // The small preview keeps the swap; a second swap restores the draft.
    click(part('swap'));
    click(part('finish'));
    expect(controller.getConfig()).toMatchObject({ rows: ['region'], columns: ['category'] });
  });

  it('Split it further adds a level (repeatable), and the sketch indents it', () => {
    const mounted = mount();

    open(mounted);
    click(part('start'));
    expect(q(part('split'))).toBeNull();
    card('region').click();
    click(part('split'));
    expect(allCards('[data-level="1"]')).not.toContain('region');
    card('country', '[data-level="1"]').click();
    expect(sketchRows().slice(0, 2)).toEqual(['Americas', 'Brazil']);
    expect(all(`${part('sketch')} tbody th`)[1]?.style.getPropertyValue('--ht-pivot-wizard-level')).toBe('1');
    click(part('split'));
    card('category', '[data-level="2"]').click();
    expect(all('[data-level]')).toHaveLength(3);
    click(`[data-level="1"] ${part('remove')}`);
    expect(all('[data-level]')).toHaveLength(2);
  });

  it('step 2 hides the step 1 fields, suggests Order date, and offers every other field', () => {
    const mounted = mount();

    open(mounted);
    click(part('start'));
    card('region').click();
    click(part('next'));
    expect(q(part('question')).textContent).toBe('What do you want to compare side by side?');
    expect(allCards()).not.toContain('region');
    expect(visibleCards()[0]).toBe('orderDate');
    click(part('more'));
    expect(card('product').disabled).toBe(false);
    card('category').click();
    expect(sketchHeader()).toEqual(['Category', 'Accessories', 'Bikes', 'Parts']);
    expect(sketchRows()[0]).toBe('Americas');
  });

  it('a picked date shows "Show dates by" with the automatic units pressed; a toggle regroups the sketch', () => {
    const mounted = mount();
    const pressed = () => all(part('date-unit'))
      .map(toggle => `${toggle.textContent}:${toggle.getAttribute('aria-pressed')}`);

    open(mounted);
    click(part('start'));
    card('region').click();
    click(part('next'));
    card('orderDate').click();

    expect(q(part('date-units-label')).textContent).toBe('Show dates by:');
    expect(pressed()).toEqual(['Year:true', 'Quarter:true', 'Month:true', 'Day:false']);
    // The sketch shows at most two levels across the top.
    expect(sketchHeader()[0]).toBe('Years (Order date) › Quarters (Order date)');

    click(`${part('date-unit')}[data-unit="quarters"]`);
    click(`${part('date-unit')}[data-unit="months"]`);

    expect(pressed()).toEqual(['Year:true', 'Quarter:false', 'Month:false', 'Day:false']);
    expect(sketchHeader()).toEqual(['Years (Order date)', '2022', '2023', '2024']);
  });

  it('step 3 offers every field, numbers first; How maps to sum / avg / count / distinctCount / median / min / max',
    async() => {
      const mounted = mount();
      const { controller } = mounted;

      toNumbers(mounted);
      expect(q(part('question')).textContent).toBe('Which number do you want to see?');
      expect(visibleCards('[data-slot="0"]').slice(0, 3)).toEqual(['*', 'revenue', 'units']);
      expect(card('revenue', '[data-slot="0"]').querySelector(part('badge'))).not.toBeNull();
      expect(allCards('[data-slot="0"]').filter(key => key !== '*').sort())
        .toEqual(controller.getFields().map(f => f.key).sort());
      expect(card('*', '[data-slot="0"]').getAttribute('aria-pressed')).toBe('true');
      expect(footer()).toEqual(['Cancel', '← Back', 'Next →', 'Finish']);

      card('revenue', '[data-slot="0"]').click();

      expect(radios('how').map(input => [radioText(input), input.dataset.aggregation])).toEqual([
        ['Total', 'sum'], ['Average', 'avg'], ['Count', 'count'], ['Unique count', 'distinctCount'],
        ['Middle value', 'median'], ['Smallest', 'min'], ['Largest', 'max'],
      ]);
      expect(checkedRadio('how')?.dataset.aggregation).toBe('sum');
      radios('how')[1]?.click();
      expect(checkedRadio('how')?.dataset.aggregation).toBe('avg');

      await previewSettled();
      expect(wizard().querySelector(part('small-preview'))).not.toBeNull();
    });

  it('a text field offers Count and Unique count, a repeated value is allowed, and Add another number keeps adding',
    () => {
      const mounted = mount();

      toNumbers(mounted);
      card('revenue', '[data-slot="0"]').click();
      click(part('add-number'));
      card('revenue', '[data-slot="1"]').click();

      expect(radios('how', 1).find(input => input.dataset.aggregation === 'sum')?.disabled).toBe(false);
      expect(checkedRadio('how', 1)?.dataset.aggregation).toBe('avg');
      click(part('add-number'));
      click(`[data-slot="2"] ${part('more')}`);
      card('category', '[data-slot="2"]').click();
      expect(radios('how', 2).map(radioText)).toEqual(['Count', 'Unique count']);
      expect(all('[data-slot]')).toHaveLength(3);
    });

  it('a date offers Latest, Earliest, and Number of days, Latest first', () => {
    const mounted = mount();
    const { controller } = mounted;

    toNumbers(mounted);
    click(`[data-slot="0"] ${part('more')}`);
    card('orderDate', '[data-slot="0"]').click();

    expect(radios('how').map(input => [radioText(input), input.dataset.aggregation])).toEqual([
      ['Latest', 'max'], ['Earliest', 'min'], ['Number of days', 'distinctCount'],
    ]);
    expect(checkedRadio('how')?.dataset.aggregation).toBe('max');
    radios('how')[1]?.click();
    click(part('finish'));
    expect(controller.getConfig().values).toEqual([{ field: 'orderDate', aggregation: 'min' }]);
  });

  it('Latest and Earliest of a date offer no share; Number of days does, and Latest drops a share', () => {
    const mounted = mount();
    const { controller } = mounted;

    toNumbers(mounted);
    click(`[data-slot="0"] ${part('more')}`);
    card('orderDate', '[data-slot="0"]').click();

    const how = (aggregation: string) => radios('how').find(input => input.dataset.aggregation === aggregation);
    const shows = () => radios('show').map(input => input.dataset.showAs);

    // Latest: only The number would remain, so the group is gone.
    expect(wizard().querySelector(`[data-slot="0"] ${part('show')}`)).toBeNull();
    how('min')?.click();
    expect(wizard().querySelector(`[data-slot="0"] ${part('show')}`)).toBeNull();
    how('distinctCount')?.click();
    expect(shows()).toEqual(['none', 'percentOfGrandTotal', 'percentOfColumnTotal', 'percentOfRowTotal']);
    radios('show').find(input => input.dataset.showAs === 'percentOfRowTotal')?.click();
    how('max')?.click();
    expect(wizard().querySelector(`[data-slot="0"] ${part('show')}`)).toBeNull();
    click(part('finish'));
    expect(controller.getConfig().values).toEqual([{ field: 'orderDate', aggregation: 'max' }]);
  });

  it('across the top alone needs a number: Finish and Next are off, with a hint, until one is picked', () => {
    const mounted = mount();
    const { controller } = mounted;
    const hint = () => wizard().querySelector<HTMLElement>(part('footer-hint'));
    const text = 'Pick a number to show, or put something down the side.';

    open(mounted);
    click(part('start'));
    click(part('next'));
    card('category').click();
    click(part('next'));
    expect(wizard().dataset.screen).toBe('values');
    expect(q(part('finish')).disabled).toBe(true);
    expect(q(part('next')).disabled).toBe(true);
    expect(hint()?.textContent).toBe(text);
    expect(q(part('finish')).getAttribute('aria-describedby')).toBe(hint()?.id);
    expect(q(part('next')).getAttribute('aria-describedby')).toBe(hint()?.id);
    // One message with the progress line: a second polite message would replace the first.
    expect(announce).toHaveBeenLastCalledWith(`Step 3 of 3 · Numbers. ${text}`, 'polite');

    card('revenue', '[data-slot="0"]').click();
    expect(hint()).toBeNull();
    expect(q(part('finish')).disabled).toBe(false);
    expect(q(part('next')).disabled).toBe(false);
    expect(q(part('finish')).hasAttribute('aria-describedby')).toBe(false);
    // Without a step change the hint is a message of its own, when Finish becomes blocked.
    card('revenue', '[data-slot="0"]').click();
    expect(announce).toHaveBeenLastCalledWith(text, 'polite');
    card('revenue', '[data-slot="0"]').click();
    click(part('finish'));
    expect(controller.getConfig())
      .toMatchObject({ rows: [], columns: ['category'], values: [{ field: 'revenue', aggregation: 'sum' }] });
  });

  it('down the side alone is enough: no hint, Finish on', () => {
    const mounted = mount();

    open(mounted);
    click(part('start'));
    card('region').click();
    click(part('next'));
    click(part('next'));
    expect(q(part('finish')).disabled).toBe(false);
    expect(wizard().querySelector(part('footer-hint'))).toBeNull();
  });

  it('Show it as offers the number and three shares, and the preview shows the share', async() => {
    const mounted = mount();
    const { controller, plugin } = mounted;

    toNumbers(mounted);
    card('revenue', '[data-slot="0"]').click();

    const group = q<HTMLFieldSetElement>(`[data-slot="0"] ${part('show')}`);

    expect(group.tagName).toBe('FIELDSET');
    expect(group.querySelector('legend')?.textContent).toBe('Show it as');
    expect(radios('show').map(input => [radioText(input), input.dataset.showAs, input.type])).toEqual([
      ['The number', 'none', 'radio'],
      ['Share of the total', 'percentOfGrandTotal', 'radio'],
      ['Share of each column', 'percentOfColumnTotal', 'radio'],
      ['Share of each row', 'percentOfRowTotal', 'radio'],
    ]);
    expect(checkedRadio('show')?.dataset.showAs).toBe('none');

    ['percentOfColumnTotal', 'percentOfRowTotal', 'percentOfGrandTotal'].forEach((type) => {
      radios('show').find(input => input.dataset.showAs === type)?.click();
      expect(checkedRadio('show')?.dataset.showAs).toBe(type);
    });

    await previewSettled();

    const cells = all(`${part('small-preview')} tbody td`).map(cell => cell.textContent);

    expect(cells.length).toBeGreaterThan(0);
    expect(cells.filter(text => text !== '…').every(text => text?.endsWith('%'))).toBe(true);

    click(part('finish'));
    expect(controller.getConfig().values)
      .toEqual([{ field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } }]);

    plugin._startWizard();
    click(`${part('dot')}[data-step="values"]`);
    radios('show')[0]?.click();
    click(part('finish'));
    expect(controller.getConfig().values).toEqual([{ field: 'revenue', aggregation: 'sum' }]);
  });

  it('the preview header names the share in everyday words', async() => {
    const mounted = mount();

    toNumbers(mounted);
    card('revenue', '[data-slot="0"]').click();
    click(part('add-number'));
    card('units', '[data-slot="1"]').click();
    radios('show').find(input => input.dataset.showAs === 'percentOfGrandTotal')?.click();
    await previewSettled();

    const headers = all(`${part('small-preview')} thead th`).map(cell => cell.textContent);

    expect(headers.slice(0, 3)).toEqual(['Category', 'Accessories', 'Bikes']);
    expect(headers.slice(3))
      .toEqual(['Total Revenue (share of the total)', 'Total Units', 'Total Revenue (share of the total)']);
  });

  it('step 3 keeps the sketch\'s table: the same rows and headers, the empty cells filled with numbers', async() => {
    const mounted = mount();
    const tableClass = 'ht-pivot-wizard__table';
    const shape = () => {
      const table = wizard().querySelector(part('table'));

      return {
        classes: Array.from(table?.classList ?? []).filter(name => name === tableClass),
        wrapper: table?.parentElement?.classList.contains('ht-pivot-wizard__table-scroll'),
        rows: Array.from(table?.querySelectorAll('tbody th') ?? []).map(cell => cell.textContent),
        header: Array.from(table?.querySelectorAll('thead th') ?? []).map(cell => cell.textContent),
        corner: table?.querySelector('thead tr > :first-child')?.tagName,
      };
    };

    open(mounted);
    click(part('start'));
    card('region').click();
    click(part('next'));
    card('category').click();

    const sketch = shape();

    expect(wizard().querySelector(`${part('table')}${part('sketch')}`)).not.toBeNull();
    expect(all(`${part('sketch')} tbody td`).every(cell => cell.textContent === '')).toBe(true);

    click(part('next'));
    card('revenue', '[data-slot="0"]').click();
    await previewSettled();

    const preview = shape();

    expect(wizard().querySelector(`${part('table')}${part('small-preview')}`)).not.toBeNull();
    expect(preview.classes).toEqual(sketch.classes);
    expect(preview.wrapper).toBe(true);
    expect(sketch.wrapper).toBe(true);
    expect(preview.corner).toBe('TD');
    expect(sketch.corner).toBe('TD');
    expect(preview.rows.slice(0, 2)).toEqual(sketch.rows.slice(0, 2));
    expect(sketch.header).toEqual(['Category', 'Accessories', 'Bikes', 'Parts']);
    expect(preview.header).toEqual(sketch.header);
    expect(all(`${part('small-preview')} tbody td`).some(cell => cell.textContent !== '')).toBe(true);
  });

  it('the small preview is cut to 5 rows and 3 data columns, with short numbers', async() => {
    const mounted = mount();

    open(mounted);
    click(part('start'));
    card('country').click();
    click(part('next'));
    card('product').click();
    click(part('next'));
    card('revenue', '[data-slot="0"]').click();
    await previewSettled();

    const body = all(`${part('small-preview')} tbody tr:not(${part('table-more')})`);

    expect(body).toHaveLength(5);
    // No "…" column: the columns past the third are left out.
    expect(body[0]?.children).toHaveLength(4);
    expect(body[0]?.lastElementChild?.textContent).not.toBe('…');
    expect(body[0]?.children[1]?.textContent).not.toContain(',');
    expect(q(part('table-more'))).not.toBeNull();
  });

  it('Finish applies the config, turns the pivot on, and shows a success notification at the bottom end', () => {
    const mounted = mount();
    const { raw, controller } = mounted;
    const show = jest.spyOn(notificationOf(raw), 'showMessage');

    toNumbers(mounted);
    card('revenue', '[data-slot="0"]').click();
    click(part('finish'));

    expect(dialogOf(raw).isVisible()).toBe(false);
    expect(document.querySelector('.ht-pivot-wizard')).toBeNull();
    expect(controller.isPivotOn()).toBe(true);
    expect(controller.getConfig()).toMatchObject({
      rows: ['region'], columns: ['category'], values: [{ field: 'revenue', aggregation: 'sum' }],
    });

    expect(DONE_MESSAGE_MS).toBe(6000);
    expect(show).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledWith({
      message: 'Your pivot table is ready', variant: 'success', position: 'bottom-end', duration: 6000,
    });
    expect(notificationOf(raw).isVisible(show.mock.results[0]?.value as string)).toBe(true);
    expect(raw.rootOverlaysElement.querySelector('.ht-notification__message')?.textContent)
      .toBe('Your pivot table is ready');
  });

  it('Finish of a wizard that edits a layout shows no notification: only creating a pivot table announces it', () => {
    const mounted = mount();
    const { raw, plugin } = mounted;

    toNumbers(mounted);
    card('revenue', '[data-slot="0"]').click();
    click(part('finish'));

    const show = jest.spyOn(notificationOf(raw), 'showMessage');

    plugin._startWizard();
    click(part('finish'));

    expect(dialogOf(raw).isVisible()).toBe(false);
    expect(show).not.toHaveBeenCalled();
  });

  it('opening the wizard hides the success notification, which would cover the wizard\'s footer', () => {
    const mounted = mount();
    const { raw, plugin } = mounted;
    const show = jest.spyOn(notificationOf(raw), 'showMessage');

    toNumbers(mounted);
    card('revenue', '[data-slot="0"]').click();
    click(part('finish'));

    const id = show.mock.results[0]?.value as string;

    expect(notificationOf(raw).isVisible(id)).toBe(true);
    plugin._startWizard();
    expect(notificationOf(raw).isVisible(id)).toBe(false);
  });

  it('Finish shows no notification, and does not throw, when the Notification plugin is off', () => {
    const mounted = mount({ notification: false });
    const { controller } = mounted;

    toNumbers(mounted);
    card('revenue', '[data-slot="0"]').click();
    expect(() => click(part('finish'))).not.toThrow();
    expect(controller.isPivotOn()).toBe(true);
    expect(document.querySelector('.ht-notification__toast')).toBeNull();
  });

  it('Finish needs something down the side or across the top', () => {
    const mounted = mount();

    open(mounted);
    click(part('start'));
    click(part('next'));
    click(part('next'));
    expect(q(part('finish')).disabled).toBe(true);
  });
});

describe('Pivot wizard – narrow down', () => {
  const box = (field: string, value: string) => q<HTMLInputElement>(
    `[data-filter="${field}"] input[data-value="${value}"]`
  );
  const filtersSection = `${part('section')}[data-section="filters"]`;

  it('the checklist filters live, a second field adds a filter, and Remove clears each', async() => {
    const mounted = mount();
    const { controller } = mounted;

    toNarrowDown(mounted);
    expect(q(part('question')).textContent).toBe('Customize your pivot table');
    expect(q(part('step')).textContent).toBe('Optional · Customize your pivot table');
    expect(all(part('section-title')).map(node => node.textContent)).toEqual(['Narrow down', 'Totals']);
    expect(q(`${filtersSection} ${part('term')}`).textContent).toBe('Filter');
    expect(q(`${filtersSection} ${part('term')} .ht-icon`).classList.contains('ht-icon-pivot-filters')).toBe(true);

    q(`${part('card')}[data-field="category"]`).click();

    expect(box('category', 'Bikes').checked).toBe(true);
    expect(controller.getFieldFilter('category')).toBeNull();
    box('category', 'Bikes').click();
    expect(controller.getFieldFilter('category'))
      .toEqual({ kind: 'values', keep: expect.not.arrayContaining(['Bikes']) });
    expect(box('category', 'Bikes').checked).toBe(false);
    box('category', 'Bikes').click();
    expect(controller.getFieldFilter('category')).toBeNull();
    box('category', 'Bikes').click();

    click(part('add-filter'));
    q(`${part('card')}[data-field="region"]`).click();
    box('region', 'Asia').click();
    expect(controller.getFilteredFields().map(f => f.field).sort()).toEqual(['category', 'region']);
    await previewSettled();
    expect(all(`${part('small-preview')} tbody th`).map(cell => cell.textContent)).not.toContain('Asia');

    click(`[data-filter="category"] ${part('remove')}`);
    click(`[data-filter="region"] ${part('remove')}`);
    expect(controller.getFilteredFields()).toEqual([]);
    expect(wizard().querySelector('[data-filter]')).toBeNull();
  });

  it('the Totals boxes turn the totals off and on in the draft and the preview, and Finish keeps them', async() => {
    const mounted = mount();
    const { controller } = mounted;
    const total = (which: string) => q<HTMLInputElement>(
      `${part('section')}[data-section="totals"] input[data-total="${which}"]`
    );
    const previewRows = () => all(`${part('small-preview')} tbody th`).map(cell => cell.textContent);

    toNarrowDown(mounted);
    expect(all(`[data-section="totals"] ${part('check')}`).map(label => label.textContent))
      .toEqual(['Show a total row', 'Show a total column', 'Show totals for each group']);
    expect(['row', 'column', 'groups'].map(which => total(which).checked)).toEqual([true, true, true]);
    await previewSettled();
    expect(previewRows()).toContain('Grand total');

    total('row').focus();
    total('row').click();
    expect(total('row').checked).toBe(false);
    expect(document.activeElement).toBe(total('row'));
    await previewSettled();
    expect(previewRows()).not.toContain('Grand total');

    total('column').click();
    click(part('finish'));
    expect(controller.getConfig().totals).toEqual({
      grandRow: 'off', grandColumn: 'off', subtotals: 'top', includeFiltered: false, fieldSubtotals: {},
    });
  });

  it('a long checklist gets a search box that hides the values that do not match', () => {
    const mounted = mount();

    toNarrowDown(mounted);
    q(`${part('card')}[data-field="country"]`).click();

    const search = q<HTMLInputElement>(`[data-filter="country"] ${part('search')}`);

    search.value = 'bra';
    search.dispatchEvent(new Event('input', { bubbles: true }));

    const shown = all(`[data-filter="country"] ${part('check')}`).filter(label => !label.hidden);

    expect(shown.map(label => label.textContent)).toEqual(['Brazil']);
  });

  it('Escape in the search box first clears the search and keeps the focus there; Escape on an empty search closes',
    () => {
      const mounted = mount();
      const { raw, controller } = mounted;
      const before = controller.getConfig();

      toNarrowDown(mounted);
      q(`${part('card')}[data-field="country"]`).click();

      const search = q<HTMLInputElement>(`[data-filter="country"] ${part('search')}`);
      const hidden = () => all(`[data-filter="country"] ${part('check')}`).filter(label => label.hidden);

      search.focus();
      search.value = 'bra';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      expect(hidden().length).toBeGreaterThan(0);

      escape();
      expect(dialogOf(raw).isVisible()).toBe(true);
      expect(search.value).toBe('');
      expect(hidden()).toEqual([]);
      expect(document.activeElement).toBe(search);

      escape();
      expect(dialogOf(raw).isVisible()).toBe(false);
      expect(controller.getConfig()).toEqual(before);
    });

  it('a filter on Years made elsewhere shows as a Years checklist of the years', () => {
    const mounted = mount({}, { seed: true });
    const { controller } = mounted;

    controller.setConfig({
      rows: ['region'], columns: ['orderDate#years'], dateGroups: { orderDate: ['years', 'quarters', 'months'] },
    });
    controller.setFieldFilter('orderDate#years', ['2023']);
    open(mounted);
    click(`${part('dot')}[data-step="filters"]`);

    const section = q('[data-filter="orderDate#years"]');
    const boxes = Array.from(section.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));

    expect(section.textContent).toContain('Years');
    expect(section.textContent).not.toContain('orderDate#years');
    expect(boxes.map(input => input.dataset.value)).toEqual(['2022', '2023', '2024']);
    expect(boxes.map(input => input.checked)).toEqual([false, true, false]);
    click(part('cancel'));
  });

  it('a date grouped in the draft shows its unit labels as card examples on Narrow down, as its checklist does', () => {
    const mounted = mount();

    open(mounted);
    click(part('start'));
    card('region').click();
    click(part('next'));
    card('orderDate').click();
    click(part('next'));
    card('revenue', '[data-slot="0"]').click();
    click(part('next'));

    const date = () => wizard().querySelector<HTMLElement>(`${filtersSection} ${part('card')}[data-field="orderDate"]`);

    if (date()?.closest('[hidden]')) {
      wizard().querySelector<HTMLElement>(`${filtersSection} ${part('more')}`)?.click();
    }

    expect(date()?.querySelector(part('card-detail'))?.textContent).toMatch(/^Jan, Feb, Mar/);
    click(part('cancel'));
  });

  it('a condition filter made elsewhere shows as a sentence and is kept unless removed', () => {
    const mounted = mount({}, { seed: true });
    const { raw, controller } = mounted;

    filterRegion(raw, 'Europe');
    open(mounted);
    click(`${part('dot')}[data-step="filters"]`);
    expect(q(`[data-filter="region"]${part('condition')}`)?.textContent).toContain('Region:');
    click(`[data-filter="region"] ${part('remove')}`);
    expect(controller.getFilteredFields()).toEqual([]);
    click(part('cancel'));
    expect(controller.getFilteredFields().map(f => f.field)).toEqual(['region']);
  });

  it('a condition filter made elsewhere reads in everyday words ("greater than 1,000"), not symbols', () => {
    const mounted = mount({}, { seed: true });
    const { raw } = mounted;

    filtersOf(raw).addCondition(raw.propToCol('revenue') as number, 'gt', [1000]);
    filtersOf(raw).filter();
    open(mounted);
    click(`${part('dot')}[data-step="filters"]`);

    expect(q(`[data-filter="revenue"]${part('condition')} ${part('condition-text')}`)?.textContent)
      .toBe('Revenue: greater than 1,000');
  });
});

describe('Pivot wizard – editing and cancel', () => {
  it('a wizard on an existing layout opens filled at step 1 without Welcome, and the dots jump between steps', () => {
    const mounted = mount({}, { seed: true });
    const config = mounted.controller.getConfig();

    open(mounted);
    expect(wizard().dataset.screen).toBe('rows');
    expect(card(config.rows[0] as string).getAttribute('aria-pressed')).toBe('true');
    expect(q(part('back'))).toBeNull();
    expect(footer()).toEqual(['Cancel', 'Next →', 'Finish']);
    expect(all(part('dot')).map(dot => dot.tagName)).toEqual(['BUTTON', 'BUTTON', 'BUTTON', 'BUTTON']);
    expect(q(`${part('dot')}[data-step="values"]`).getAttribute('aria-label')).toBe('Numbers, done');
    click(`${part('dot')}[data-step="values"]`);
    expect(wizard().dataset.screen).toBe('values');
    expect(q(`${part('dot')}[data-step="values"]`).getAttribute('aria-current')).toBe('step');
    click(`${part('dot')}[data-step="columns"]`);
    expect(wizard().dataset.screen).toBe('columns');
  });

  it('keeps a StdDev it cannot say, shown by its label, until the user changes it', () => {
    const mounted = mount();
    const { controller, plugin } = mounted;
    const value = { field: 'revenue', aggregation: 'stdDev' } as const;

    controller.setConfig({ rows: ['region'], columns: ['category'], values: [value] });
    plugin._startWizard();
    click(`${part('dot')}[data-step="values"]`);

    const kept = checkedRadio('how');

    expect(kept && radioText(kept)).toBe('StdDev of Revenue');
    expect(kept?.dataset.aggregation).toBe('stdDev');
    expect(radios('how').filter(input => input.checked)).toHaveLength(1);
    expect(checkedRadio('show')?.dataset.showAs).toBe('none');
    click(part('finish'));
    expect(controller.getConfig().values).toEqual([value]);

    plugin._startWizard();
    click(`${part('dot')}[data-step="values"]`);
    radios('how').find(input => input.dataset.aggregation === 'avg')?.click();
    expect(radios('how').map(input => input.dataset.aggregation)).not.toContain('stdDev');
    click(part('finish'));
    expect(controller.getConfig().values).toEqual([{ field: 'revenue', aggregation: 'avg' }]);
  });

  it('keeps a Difference From it cannot say, shown by its label, until the user changes it', () => {
    const mounted = mount();
    const { controller, plugin } = mounted;
    const value = {
      field: 'revenue',
      aggregation: 'sum',
      showAs: { type: 'differenceFrom', field: 'category', item: { kind: 'previous' } },
    } as const;

    controller.setConfig({ rows: ['region'], columns: ['category'], values: [value] });
    plugin._startWizard();
    click(`${part('dot')}[data-step="values"]`);

    const kept = checkedRadio('show');

    expect(kept && radioText(kept)).toBe('Sum of Revenue (Difference From)');
    expect(kept?.dataset.showAs).toBe('differenceFrom');
    expect(radios('show').filter(input => input.checked)).toHaveLength(1);
    // How still works on its own and keeps the Show it as.
    radios('how').find(input => input.dataset.aggregation === 'avg')?.click();
    radios('how').find(input => input.dataset.aggregation === 'sum')?.click();
    click(part('finish'));
    expect(controller.getConfig().values).toEqual([value]);

    plugin._startWizard();
    click(`${part('dot')}[data-step="values"]`);
    radios('show').find(input => input.dataset.showAs === 'percentOfGrandTotal')?.click();
    expect(radios('show').map(input => input.dataset.showAs)).not.toContain('differenceFrom');
    click(part('finish'));
    expect(controller.getConfig().values)
      .toEqual([{ field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } }]);
  });

  it('moves a field from across the top to down the side', () => {
    const mounted = mount({}, { seed: true });
    const { controller } = mounted;

    controller.setConfig({ rows: ['region'], columns: ['category'] });
    open(mounted);
    click(part('split'));
    click(`[data-level="1"] ${part('more')}`);
    card('category', '[data-level="1"]').click();
    click(part('finish'));
    expect(controller.getConfig()).toMatchObject({ rows: ['region', 'category'], columns: [] });
    expect(controller.isPivotOn()).toBe(true);
  });

  it('Cancel on any step leaves config and filters unchanged', () => {
    const screens = ['welcome', 'rows', 'columns', 'values', 'filters'];
    const mounted = mount();
    const { raw, controller } = mounted;

    screens.forEach((screen, index) => {
      reset(mounted, EMPTY);
      filterRegion(raw, 'Asia');

      const filtersBefore = filtersOf(raw).exportConditions();

      open(mounted);

      if (index >= 1) {
        click(part('start'));
        card('region').click();
      }

      if (index >= 2) {
        click(part('next'));
        card('category').click();
      }

      if (index >= 3) {
        click(part('next'));
        card('revenue', '[data-slot="0"]').click();
      }

      if (index >= 4) {
        click(part('next'));
        q(`${part('card')}[data-field="category"]`).click();
        q<HTMLInputElement>('[data-filter="category"] input[data-value="Bikes"]').click();
      }

      expect(wizard().dataset.screen).toBe(screen);
      click(part('cancel'));
      expect(controller.getConfig()).toMatchObject({ rows: [], columns: [], values: [], sort: null });
      expect(filtersOf(raw).exportConditions()).toEqual(filtersBefore);
      expect(controller.isPivotOn()).toBe(false);
    });
  });

  it('Escape and the close button discard the draft', () => {
    const mounted = mount();
    const { raw, controller } = mounted;
    const before: PivotConfig = controller.getConfig();

    open(mounted);
    click(part('start'));
    card('region').focus();
    card('region').click();
    escape();
    expect(dialogOf(raw).isVisible()).toBe(false);
    expect(document.querySelector('.ht-pivot-wizard')).toBeNull();
    expect(controller.getConfig()).toEqual(before);

    open(mounted);
    click(part('start'));
    card('region').click();
    expect(q(part('close')).getAttribute('aria-label')).toBe('Close');
    click(part('close'));
    expect(dialogOf(raw).isVisible()).toBe(false);
    expect(controller.getConfig()).toEqual(before);
  });

  it('a dialog hidden from outside cancels the wizard and restores the filters', () => {
    const mounted = mount();
    const { raw, controller } = mounted;

    toNarrowDown(mounted);
    q(`${part('card')}[data-field="category"]`).click();
    q<HTMLInputElement>('[data-filter="category"] input[data-value="Bikes"]').click();
    expect(controller.getFilteredFields()).toHaveLength(1);

    dialogOf(raw).hide();
    expect(document.querySelector('.ht-pivot-wizard')).toBeNull();
    expect(controller.getFilteredFields()).toEqual([]);
    expect(controller.getConfig()).toMatchObject(EMPTY);
  });

  it('keeps the focus on a card after a pick', () => {
    const mounted = mount();

    open(mounted);
    click(part('start'));
    expect(document.activeElement).toBe(q(part('question')));
    card('region').focus();
    card('region').click();
    expect(document.activeElement).toBe(card('region'));
  });

  it('opens over the source rows and over the pivot view, in the one grid', () => {
    const mounted = mount({}, { seed: true });
    const { raw, controller } = mounted;

    open(mounted);
    expect(dialogOf(raw).isVisible()).toBe(true);
    expect(raw.rootOverlaysElement.contains(wizard())).toBe(true);
    click(part('cancel'));

    controller.enablePivot();
    open(mounted);
    expect(dialogOf(raw).isVisible()).toBe(true);
    expect(raw.rootOverlaysElement.contains(wizard())).toBe(true);
  });

  it('computes the small preview in a later task, once for a burst of changes, and never after close', async() => {
    const mounted = mount();
    const { controller } = mounted;

    toNumbers(mounted);

    const preview = jest.spyOn(controller, 'preview');

    card('revenue', '[data-slot="0"]').click();
    radios('how').find(input => input.dataset.aggregation === 'avg')?.click();
    expect(preview).not.toHaveBeenCalled();
    await previewSettled();
    expect(preview).toHaveBeenCalledTimes(1);

    radios('how').find(input => input.dataset.aggregation === 'max')?.click();
    click(part('cancel'));
    await previewSettled();
    expect(preview).toHaveBeenCalledTimes(1);
  });

  it('closes an open wizard when the pivot settings are replaced', () => {
    const mounted = mount({}, { isFresh: true });
    const { raw } = mounted;

    open(mounted);
    raw.updateSettings({ pivot: { fields: generateSales({ rows: 1, seed: 1 }).fields, defaults: false } } as never);

    expect(dialogOf(raw).isVisible()).toBe(false);
    expect(document.querySelector('.ht-pivot-wizard')).toBeNull();
  });

  it('destroying the grid with the wizard open does not throw', () => {
    const mounted = mount({}, { isFresh: true });

    toNarrowDown(mounted);
    q(`${part('card')}[data-field="category"]`).click();
    q<HTMLInputElement>('[data-filter="category"] input[data-value="Bikes"]').click();
    expect(() => mounted.raw.destroy()).not.toThrow();
  });

  it('a second wizard run leaves no listener of the first on the dialog content', () => {
    const mounted = mount();
    const { controller } = mounted;
    const subscribe = jest.spyOn(controller, 'on');
    const unsubscribe = jest.spyOn(controller, 'off');

    open(mounted);
    click(part('cancel'));
    open(mounted);
    click(part('cancel'));

    const count = (spy: jest.SpyInstance) => spy.mock.calls.filter(call => call[0] === 'filterChange').length;

    expect(count(subscribe)).toBe(2);
    expect(count(unsubscribe)).toBe(2);
    expect(document.querySelectorAll('.ht-pivot-wizard')).toHaveLength(0);
  });
});

describe('Pivot wizard – keyboard', () => {
  const inWizard = () => wizard().contains(document.activeElement);

  /**
   * Activates a control the way a keyboard user does: focus, then activate.
   *
   * @param {HTMLElement} node The control.
   */
  function press(node: HTMLElement): void {
    node.focus();
    node.click();
  }

  it('keeps the focus in the wizard when the focused control goes away, so Escape still closes it', () => {
    const mounted = mount();
    const { raw } = mounted;

    open(mounted);
    click(part('start'));
    card('region').click();

    press(q(part('split')));
    expect(inWizard()).toBe(true);
    expect(document.activeElement).toBe(wizard().querySelector(`[data-level="1"] ${part('card')}`));

    card('country', '[data-level="1"]').click();
    press(q(`[data-level="1"] ${part('remove')}`));
    expect(inWizard()).toBe(true);

    escape();
    expect(dialogOf(raw).isVisible()).toBe(false);
  });

  it('moves the focus to the checklist when a field is picked on Narrow down, and stays in after Remove', () => {
    const mounted = mount();

    toNarrowDown(mounted);
    press(q(`${part('card')}[data-field="category"]`));
    expect(document.activeElement).toBe(q('[data-filter="category"] input[type="checkbox"]'));

    press(q(part('add-filter')));
    expect(document.activeElement).toBe(q(`${part('cards')} ${part('card')}`));

    press(q(`[data-filter="category"] ${part('remove')}`));
    expect(inWizard()).toBe(true);
  });

  it('Add another number focuses the new number\'s first card', () => {
    const mounted = mount();

    toNumbers(mounted);
    card('revenue', '[data-slot="0"]').click();
    press(q(part('add-number')));
    expect(document.activeElement).toBe(q(`[data-slot="1"] ${part('card')}`));
  });

  it('How and Show it as are native radio groups: one name per group, and a pick keeps the focus on the choice', () => {
    const mounted = mount();
    const { raw } = mounted;

    toNumbers(mounted);
    card('revenue', '[data-slot="0"]').click();

    expect(new Set(radios('how').map(input => input.name)).size).toBe(1);
    expect(new Set(radios('show').map(input => input.name)).size).toBe(1);
    expect(radios('how')[0]?.name).not.toBe(radios('show')[0]?.name);

    press(radios('how')[1] as HTMLInputElement);
    expect(checkedRadio('how')?.dataset.aggregation).toBe('avg');
    expect(document.activeElement).toBe(checkedRadio('how'));

    press(radios('show')[1] as HTMLInputElement);
    expect(checkedRadio('show')?.dataset.showAs).toBe('percentOfGrandTotal');
    expect(document.activeElement).toBe(checkedRadio('show'));
    expect(dialogOf(raw).isVisible()).toBe(true);
  });

  it('a How choice that another number shows can be picked (numbers may repeat)', () => {
    const mounted = mount();

    toNumbers(mounted);
    card('revenue', '[data-slot="0"]').click();
    click(part('add-number'));
    card('revenue', '[data-slot="1"]').click();

    const slot1 = (aggregation: string) => radios('how', 1).find(input => input.dataset.aggregation === aggregation);

    expect(slot1('avg')?.checked).toBe(true);
    slot1('sum')?.click();
    expect(slot1('sum')?.checked).toBe(true);
    expect(radios('how', 0).find(input => input.checked)?.dataset.aggregation).toBe('sum');
  });
});
