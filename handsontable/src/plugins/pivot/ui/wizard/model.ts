import {
  cloneConfig, defaultTotals, groupedKey, regroupDate, totalsOf,
  type Aggregation, type DateUnit, type FieldDescriptor, type PivotConfig, type PivotTotals, type ValueSpec,
} from '../../engine';
import {
  addToZone, defaultAggregation, dropInto, hasValue, removeChip, setAggregation, setShowAs,
  swapAxes, swapAxesBlock,
  type AutoDateUnits, type AxisZone, type SwapBlock,
} from '../common/actions';
import { SHARE_TYPES as SHARES, canShare, howChoices, type ShowItType } from './words';

const SHARE_TYPES: readonly string[] = SHARES;

/**
 * A wizard screen: Welcome, then the four steps.
 */
export type Screen = 'welcome' | StepScreen;
/**
 * A step screen: down the side, across the top, numbers, narrow down.
 */
export type StepScreen = 'rows' | 'columns' | 'values' | 'filters';

/**
 * The steps in order. The last one is optional.
 */
export const STEPS: StepScreen[] = ['rows', 'columns', 'values', 'filters'];

/**
 * What the transitions need from outside: the fields (without the ones date grouping adds: a grouped
 * date is one card) and the automatic date units (`controller.autoDateUnits`).
 */
export interface WizardContext {
  fields: FieldDescriptor[];
  autoDateUnits?: AutoDateUnits;
}

/**
 * One level down the side or across the top: a field, or a grouped date with every unit field it has
 * there (`Years, Quarters, Order date` is one Order date level). `start` is its first index in the list.
 */
export interface AxisLevel {
  key: string;
  start: number;
  keys: string[];
}

/**
 * Returns the date key a config key belongs to (`orderDate#years` → `orderDate`), or the key itself.
 */
function levelKey(config: PivotConfig, key: string): string {
  const hash = key.indexOf('#');
  const date = hash > 0 ? key.slice(0, hash) : key;

  return config.dateGroups?.[date] ? date : key;
}

/**
 * Returns the levels of one axis: runs of keys of the same grouped date make one level.
 */
export function axisLevels(config: PivotConfig, zone: AxisZone): AxisLevel[] {
  const levels: AxisLevel[] = [];

  config[zone].forEach((key, index) => {
    const owner = levelKey(config, key);
    const last = levels[levels.length - 1];

    if (last && last.key === owner && config.dateGroups?.[owner]) {
      last.keys.push(key);
    } else {
      levels.push({ key: owner, start: index, keys: [key] });
    }
  });

  return levels;
}

/**
 * Returns the keys a grouped date shows, coarse to fine (the date key last), or `[key]`.
 */
function dateKeys(config: PivotConfig, key: string): string[] {
  const units = config.dateGroups?.[key];

  return units?.length ? units.map((unit, i) => (i === units.length - 1 ? key : groupedKey(key, unit))) : [key];
}

/**
 * Removes field keys from every zone of a config.
 *
 * @param {PivotConfig} config The config.
 * @param {string[]} keys The field keys to remove.
 * @returns {PivotConfig}
 */
function withoutKeys(config: PivotConfig, keys: readonly string[]): PivotConfig {
  return {
    ...config,
    rows: config.rows.filter(k => !keys.includes(k)),
    columns: config.columns.filter(k => !keys.includes(k)),
  };
}

/**
 * The wizard state. `draft` is the config being built; nothing is applied until finish. `adding` is the
 * list that shows an extra, still empty level (Split it further, Add another number, Narrow down by
 * another field). `filterFields` are the fields with a checklist on Narrow down (their filters apply
 * live to the raw grid, so the keep lists are not part of the state). `startTotals` are the totals the
 * wizard opened with: a Totals box turned back on returns to their position.
 */
export interface WizardState {
  screen: Screen;
  draft: PivotConfig;
  firstRun: boolean;
  adding: StepScreen | null;
  filterFields: string[];
  startTotals: PivotTotals;
}

/**
 * The steps the step dots show as done. On a first run: the steps before the current one. When editing
 * an existing summary: every main step (they all have an answer), and Narrow down only while a filter
 * is in use (`hasFilters`), the current step included (its dot shows the check inside the ring).
 */
export function doneSteps(state: WizardState, hasFilters: boolean): StepScreen[] {
  if (state.firstRun) {
    const index = STEPS.indexOf(state.screen as StepScreen);

    return index < 0 ? [] : STEPS.slice(0, index);
  }

  return STEPS.filter(step => step !== 'filters' || hasFilters);
}

const isEmpty = ({ rows, columns, values }: PivotConfig): boolean => rows.length + columns.length + values.length === 0;

/**
 * Starts a wizard on `config`. An empty layout is a first run (Welcome first); otherwise the wizard
 * opens on step 1, filled with the current answers. `filterFields` are the fields with a by-value filter.
 */
export function startWizard(config: PivotConfig, filterFields: string[]): WizardState {
  const firstRun = isEmpty(config);

  return {
    screen: firstRun ? 'welcome' : 'rows',
    draft: cloneConfig(config),
    firstRun,
    adding: null,
    filterFields: [...filterFields],
    startTotals: totalsOf(config),
  };
}

/**
 * Returns the state on another screen.
 *
 * @param {WizardState} state The state.
 * @param {string} screen The screen to show.
 * @returns {WizardState}
 */
function go(state: WizardState, screen: Screen): WizardState {
  return screen === state.screen ? state : { ...state, screen, adding: null };
}

/**
 * Welcome → step 1.
 */
export function start(state: WizardState): WizardState {
  return state.screen === 'welcome' ? go(state, 'rows') : state;
}

/**
 * The next step (Narrow down is the last one).
 */
export function next(state: WizardState): WizardState {
  if (state.screen === 'welcome') {
    return start(state);
  }

  return go(state, STEPS[Math.min(STEPS.indexOf(state.screen) + 1, STEPS.length - 1)] as Screen);
}

/**
 * The previous step. Step 1 goes back to Welcome on a first run only.
 */
export function back(state: WizardState): WizardState {
  if (state.screen === 'welcome') {
    return state;
  }

  const index = STEPS.indexOf(state.screen);

  if (index === 0) {
    return state.firstRun ? go(state, 'welcome') : state;
  }

  return go(state, STEPS[index - 1] as Screen);
}

/**
 * Jumps to a step (the step dots). Only when editing an existing summary.
 */
export function jump(state: WizardState, screen: Screen): WizardState {
  return state.firstRun || screen === 'welcome' ? state : go(state, screen);
}

/**
 * Tells whether the draft has something across the top, nothing down the side, and no number. The
 * engine counts records only with something down the side, so such a summary would be empty: it
 * needs a number (or a field down the side) before "Finish".
 */
export function needsNumber(state: WizardState): boolean {
  const { rows, columns, values } = state.draft;

  return rows.length === 0 && columns.length > 0 && values.length === 0;
}

/**
 * "Finish" needs something down the side, or something across the top with a number.
 */
export function canFinish(state: WizardState): boolean {
  const { rows, columns } = state.draft;

  return rows.length + columns.length > 0 && !needsNumber(state);
}

/**
 * Returns the state with another draft, and no open "add a level" request.
 *
 * @param {WizardState} state The state.
 * @param {PivotConfig} draft The next draft.
 * @returns {WizardState}
 */
function withDraft(state: WizardState, draft: PivotConfig): WizardState {
  return draft === state.draft ? state : { ...state, draft, adding: null };
}

/**
 * Puts a field at a level of an axis, in place of the field that was there.
 *
 * @param {WizardState} state The state.
 * @param {WizardContext} ctx The fields and the automatic date units.
 * @param {string} zone The axis.
 * @param {number} level The level.
 * @param {string} key The field's key.
 * @returns {PivotConfig}
 */
function placeAxis(
  state: WizardState, ctx: WizardContext, zone: AxisZone, level: number, key: string,
): PivotConfig {
  const levels = axisLevels(state.draft, zone);
  const current = levels[level];

  if (current?.key === key) {
    return state.draft;
  }

  const without = current === undefined ? state.draft : withoutKeys(state.draft, current.keys);
  const start = current?.start ?? without[zone].length;
  const keys = dateKeys(without, key);

  if (keys.length > 1) {
    // A grouped date comes back with every unit, as its card shows it.
    const cleared = withoutKeys(without, keys);
    const list = cleared[zone].slice();

    list.splice(Math.min(start, list.length), 0, ...keys);

    return { ...cleared, [zone]: list };
  }

  // A date with no grouping is grouped by the automatic units (`dropInto`).
  return dropInto(without, { zone: 'list', field: key }, zone, start, ctx.fields, ctx.autoDateUnits);
}

/**
 * Picks the field of one level down the side or across the top (a new level when `level` is past the
 * end). A field moves off the other axis. A date is grouped by the automatic units (one level).
 */
export function pickAxis(
  state: WizardState, ctx: WizardContext, zone: AxisZone, level: number, key: string,
): WizardState {
  // A click on the picked card deselects it.
  if (axisLevels(state.draft, zone)[level]?.key === key) {
    return { ...removeLevel(state, zone, level), adding: null };
  }

  const draft = placeAxis(state, ctx, zone, level, key);

  return draft === state.draft ? { ...state, adding: null } : withDraft(state, draft);
}

/**
 * Removes one level.
 */
export function removeLevel(state: WizardState, zone: AxisZone, level: number): WizardState {
  const current = axisLevels(state.draft, zone)[level];

  return current === undefined ? state : withDraft(state, withoutKeys(state.draft, current.keys));
}

/**
 * "Show dates by": groups the date of one level by `units` (none: each date), keeping its place.
 */
export function setDateUnits(state: WizardState, zone: AxisZone, level: number, units: DateUnit[]): WizardState {
  const current = axisLevels(state.draft, zone)[level];

  return current === undefined ? state : withDraft(state, regroupDate(state.draft, current.key, units, zone));
}

/**
 * Why the side and the top cannot be swapped (the shared `swapAxesBlock`), or `null`.
 */
export function swapBlock(state: WizardState): SwapBlock {
  return swapAxesBlock(state.draft);
}

/**
 * "Swap the side and the top": the draft's rows and columns trade places (the shared `swapAxes`); the
 * numbers stay, the step stays, an empty extra level closes. Blocked swaps return `state`.
 */
export function swapSides(state: WizardState): WizardState {
  return swapBlock(state) === null ? withDraft(state, swapAxes(state.draft)) : state;
}

/**
 * "Split it further": shows an empty next level. Only once the side (or the top) has a field.
 */
export function addLevel(state: WizardState, zone: AxisZone): WizardState {
  return state.draft[zone].length > 0 ? { ...state, adding: zone } : state;
}

/**
 * The How a newly picked number starts with: `preferred`, or the first choice not shown yet, so a second
 * Revenue starts as something new. When every choice is shown, `preferred` again: numbers may repeat.
 */
function freeAggregation(
  config: PivotConfig, field: FieldDescriptor | undefined, key: string, preferred: Aggregation,
): Aggregation {
  const options = [preferred, ...howChoices(field).map(c => c.aggregation).filter(a => a !== preferred)];

  return options.find(a => !hasValue(config, key, a)) ?? preferred;
}

/**
 * Picks the field of one number (a new number when `slot` is past the end), with its default How, or
 * the first one not shown yet when that value is already shown (the same value again once all are).
 */
export function pickNumber(state: WizardState, ctx: WizardContext, slot: number, key: string): WizardState {
  const field = ctx.fields.find(f => f.key === key);
  const current = state.draft.values[slot];

  // A click on the picked number deselects it.
  if (current?.field === key) {
    return { ...removeNumber(state, slot), adding: null };
  }

  const without = current ? removeChip(state.draft, { zone: 'values', index: slot }) : state.draft;
  const aggregation = freeAggregation(without, field, key, defaultAggregation(field));
  const added = addToZone(without, key, 'values', ctx.fields, aggregation);
  const index = Math.min(slot, without.values.length);
  const values = added.values.slice();

  // `addToZone` appends; put a replaced number back in its slot.
  values.splice(index, 0, values.pop() as PivotConfig['values'][number]);

  return withDraft(state, { ...added, values });
}

/**
 * "Number of orders": no numbers, so the pivot counts the rows.
 */
export function pickOrders(state: WizardState): WizardState {
  return { ...state, draft: { ...state.draft, values: [] }, adding: null };
}

/**
 * Tells whether a number keeps its "Show it as" when its How changes to `aggregation`: a share the
 * wizard offers is dropped on Latest or Earliest of a date (`canShare`); anything else stays.
 */
function keepsShowAs(ctx: WizardContext, value: ValueSpec, aggregation: Aggregation): boolean {
  const share = value.showAs !== undefined && SHARE_TYPES.includes(value.showAs.type);

  return !share || canShare(ctx.fields.find(f => f.key === value.field), aggregation);
}

/**
 * The value `value` becomes with How `aggregation` (its share dropped where `keepsShowAs` says so).
 */
export function withHow(ctx: WizardContext, value: ValueSpec, aggregation: Aggregation): ValueSpec {
  if (keepsShowAs(ctx, value, aggregation)) {
    return { ...value, aggregation };
  }

  const { showAs: _share, ...rest } = value;

  return { ...rest, aggregation };
}

/**
 * Changes how one number is added up. Latest or Earliest of a date drops a share. The same value
 * as another number is allowed (numbers may repeat).
 */
export function setHow(state: WizardState, ctx: WizardContext, slot: number, aggregation: Aggregation): WizardState {
  const value = state.draft.values[slot];

  if (!value || value.aggregation === aggregation) {
    return state;
  }

  if (keepsShowAs(ctx, value, aggregation)) {
    return withDraft(state, setAggregation(state.draft, slot, aggregation));
  }

  const next = withHow(ctx, value, aggregation);

  return withDraft(state, { ...state.draft, values: state.draft.values.map((v, i) => (i === slot ? next : v)) });
}

/**
 * Changes how one number is shown: as the number itself (`null`) or as a share. The number keeps its
 * How. The same value as another number is allowed.
 */
export function setShowIt(state: WizardState, slot: number, type: ShowItType | null): WizardState {
  return withDraft(state, setShowAs(state.draft, slot, type === null ? null : { type }));
}

/**
 * Removes one number.
 */
export function removeNumber(state: WizardState, slot: number): WizardState {
  return slot < state.draft.values.length
    ? withDraft(state, removeChip(state.draft, { zone: 'values', index: slot }))
    : state;
}

/**
 * "Add another number": shows an empty next number. Only once there is a number.
 */
export function addNumber(state: WizardState): WizardState {
  return state.draft.values.length > 0 ? { ...state, adding: 'values' } : state;
}

/**
 * Adds a checklist for a field on Narrow down.
 */
export function pickFilterField(state: WizardState, key: string): WizardState {
  const filterFields = state.filterFields.includes(key) ? state.filterFields : [...state.filterFields, key];

  return { ...state, filterFields, adding: null };
}

/**
 * Removes a field's checklist (the caller clears its filter).
 */
export function removeFilterField(state: WizardState, key: string): WizardState {
  return { ...state, filterFields: state.filterFields.filter(f => f !== key), adding: null };
}

/**
 * "Narrow down by another field": shows the field cards again.
 */
export function addFilter(state: WizardState): WizardState {
  return { ...state, adding: 'filters' };
}

/**
 * A Totals box on Customize your summary: the total row (Grand total row), the total column (Grand
 * total column), or the totals for each group (subtotals).
 */
export type TotalBox = 'row' | 'column' | 'groups';

const TOTAL_KEYS = {
  row: 'grandRow', column: 'grandColumn', groups: 'subtotals',
} as const satisfies Record<TotalBox, keyof PivotTotals>;

/**
 * Tells which Totals boxes are checked: a total is shown unless it is `'off'`.
 */
export function totalsShown(state: WizardState): Record<TotalBox, boolean> {
  const totals = totalsOf(state.draft);

  return { row: totals.grandRow !== 'off', column: totals.grandColumn !== 'off', groups: totals.subtotals !== 'off' };
}

/**
 * Checks or unchecks a Totals box. Off sets `'off'`; on returns to the position the wizard opened with,
 * or the default (`'bottom'`, `'end'`, `'top'`) when that was off. The draft gets a whole `totals`
 * object, so `fieldSubtotals` and `includeFiltered` stay as they were.
 */
export function setTotal(state: WizardState, box: TotalBox, on: boolean): WizardState {
  if (totalsShown(state)[box] === on) {
    return state;
  }

  const key = TOTAL_KEYS[box];
  const current = totalsOf(state.draft);
  const before = state.startTotals[key];
  const shown = before === 'off' ? defaultTotals()[key] : before;
  const position = on ? shown : 'off';
  const totals = { ...current, fieldSubtotals: { ...current.fieldSubtotals }, [key]: position } as PivotTotals;

  return { ...state, draft: { ...state.draft, totals } };
}
