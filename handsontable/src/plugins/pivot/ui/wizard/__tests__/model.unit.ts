import { BLANK, type FieldDescriptor, type PivotConfig } from '../../../engine';
import {
  addLevel, addNumber, back, canFinish, doneSteps, jump, next, pickAxis, pickFilterField, pickNumber,
  needsNumber, pickOrders, removeFilterField, removeLevel, removeNumber, setHow, setShowIt, setTotal, start,
  startWizard, swapBlock,
  swapSides, totalsShown, type WizardContext,
} from '../model';

describe('wizard model – swap the side and the top', () => {
  const base = (): PivotConfig => ({
    rows: ['region', 'year'], columns: ['quarter'], values: [{ field: 'revenue', aggregation: 'sum' }], sort: null,
  });

  it('swaps the draft rows and columns, keeps the step and the numbers, and drops an empty extra level', () => {
    const state = { ...startWizard(base(), []), screen: 'columns' as const, adding: 'rows' as const };
    const swapped = swapSides(state);

    expect(swapped.draft).toEqual({ ...base(), rows: ['quarter'], columns: ['region', 'year'] });
    expect(swapped.screen).toBe('columns');
    expect(swapped.adding).toBeNull();
    expect(swapSides(swapped).draft).toEqual(base());
  });

  it('is blocked only with nothing to swap', () => {
    const emptyState = startWizard(empty(), []);

    expect(swapBlock(emptyState)).toBe('empty');
    expect(swapSides(emptyState)).toBe(emptyState);

    const wide = startWizard({ ...empty(), rows: ['country'] }, []);

    expect(swapBlock(wide)).toBeNull();
    expect(swapSides(wide).draft).toMatchObject({ rows: [], columns: ['country'] });
    expect(swapBlock(startWizard(base(), []))).toBeNull();
  });
});

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'country', label: 'Country', kind: 'string' },
  { key: 'year', label: 'Year', kind: 'number' },
  { key: 'quarter', label: 'Quarter', kind: 'number' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
  { key: 'units', label: 'Units', kind: 'number' },
  { key: 'orderDate', label: 'Order date', kind: 'date' },
];
const empty = (): PivotConfig => ({ rows: [], columns: [], values: [], sort: null });
const ctx: WizardContext = { fields };

describe('wizard model – flow', () => {
  it('copies a config with a BLANK base item into the draft', () => {
    const config: PivotConfig = {
      rows: ['region'],
      columns: [],
      sort: null,
      values: [{
        field: 'revenue',
        aggregation: 'sum',
        showAs: { type: 'percentOf', field: 'region', item: { kind: 'value', key: BLANK } },
      }],
    };
    const state = startWizard(config, []);

    expect(state.draft).toEqual(config);
    expect(state.draft.values[0]).not.toBe(config.values[0]);
  });

  it('an empty layout is a first run that starts on Welcome; Start goes to step 1', () => {
    const state = startWizard(empty(), []);

    expect(state.firstRun).toBe(true);
    expect(state.screen).toBe('welcome');
    expect(start(state).screen).toBe('rows');
  });

  it('a layout to edit starts on step 1, filled, without Welcome', () => {
    const config = { ...empty(), rows: ['region'] };
    const state = startWizard(config, ['country']);

    expect(state.firstRun).toBe(false);
    expect(state.screen).toBe('rows');
    expect(state.draft).toEqual(config);
    expect(state.filterFields).toEqual(['country']);
    expect(back(state).screen).toBe('rows');
  });

  it('next and back walk the steps; back from step 1 returns to Welcome on a first run', () => {
    let state = start(startWizard(empty(), []));

    state = next(state);
    expect(state.screen).toBe('columns');
    state = next(next(state));
    expect(state.screen).toBe('filters');
    expect(next(state).screen).toBe('filters');
    state = back(back(back(state)));
    expect(state.screen).toBe('rows');
    expect(back(state).screen).toBe('welcome');
  });

  it('jumps between steps only when editing', () => {
    const first = start(startWizard(empty(), []));
    const editing = startWizard({ ...empty(), rows: ['region'] }, []);

    expect(jump(first, 'values').screen).toBe('rows');
    expect(jump(editing, 'values').screen).toBe('values');
    expect(jump(editing, 'welcome').screen).toBe('rows');
  });

  it('finish needs something down the side, or across the top with a number', () => {
    const state = start(startWizard(empty(), []));

    expect(canFinish(state)).toBe(false);
    expect(canFinish(pickNumber(state, ctx, 0, 'revenue'))).toBe(false);
    expect(canFinish(pickAxis(state, ctx, 'rows', 0, 'region'))).toBe(true);
    expect(canFinish(pickAxis(state, ctx, 'columns', 0, 'year'))).toBe(false);
    expect(canFinish(pickNumber(pickAxis(state, ctx, 'columns', 0, 'year'), ctx, 0, 'revenue'))).toBe(true);
  });

  it('a screen change closes an open extra level', () => {
    let state = pickAxis(start(startWizard(empty(), [])), ctx, 'rows', 0, 'region');

    state = addLevel(state, 'rows');
    expect(state.adding).toBe('rows');
    expect(next(state).adding).toBeNull();
  });
});

describe('wizard model – down the side and across the top', () => {
  const base = () => start(startWizard(empty(), []));

  it('a pick sets a level, a second pick replaces it', () => {
    let state = pickAxis(base(), ctx, 'rows', 0, 'region');

    expect(state.draft.rows).toEqual(['region']);
    state = pickAxis(state, ctx, 'rows', 0, 'country');
    expect(state.draft.rows).toEqual(['country']);
  });

  it('Split it further adds a level only after a pick, and the next pick fills it', () => {
    expect(addLevel(base(), 'rows').adding).toBeNull();

    let state = addLevel(pickAxis(base(), ctx, 'rows', 0, 'region'), 'rows');

    expect(state.adding).toBe('rows');
    state = pickAxis(state, ctx, 'rows', 1, 'country');
    expect(state.draft.rows).toEqual(['region', 'country']);
    expect(state.adding).toBeNull();
    state = addLevel(state, 'rows');
    state = pickAxis(state, ctx, 'rows', 2, 'year');
    expect(state.draft.rows).toEqual(['region', 'country', 'year']);
  });

  it('removes a level', () => {
    const state = pickAxis(addLevel(pickAxis(base(), ctx, 'rows', 0, 'region'), 'rows'), ctx, 'rows', 1, 'country');

    expect(removeLevel(state, 'rows', 0).draft.rows).toEqual(['country']);
  });

  it('a click on the picked card deselects it', () => {
    let state = pickAxis(addLevel(pickAxis(base(), ctx, 'rows', 0, 'region'), 'rows'), ctx, 'rows', 1, 'country');

    state = pickAxis(state, ctx, 'rows', 1, 'country');
    expect(state.draft.rows).toEqual(['region']);
    state = pickAxis(state, ctx, 'rows', 0, 'region');
    expect(state.draft.rows).toEqual([]);
    expect(state.adding).toBeNull();
  });

  it('a click on the picked number deselects it', () => {
    let state = pickNumber(base(), ctx, 0, 'revenue');

    expect(state.draft.values).toHaveLength(1);
    state = pickNumber(state, ctx, 0, 'revenue');
    expect(state.draft.values).toEqual([]);
  });

  it('a field picked across the top leaves the side', () => {
    let state = pickAxis(base(), ctx, 'rows', 0, 'year');

    state = pickAxis(state, ctx, 'columns', 0, 'year');
    expect(state.draft.rows).toEqual([]);
    expect(state.draft.columns).toEqual(['year']);
  });

  it('accepts any column pick, however many values it has', () => {
    expect(pickAxis(base(), ctx, 'columns', 0, 'country').draft.columns).toEqual(['country']);
  });
});

describe('wizard model – numbers', () => {
  const base = () => pickAxis(start(startWizard(empty(), [])), ctx, 'rows', 0, 'region');

  it('a number gets its default How; a text field is counted', () => {
    expect(pickNumber(base(), ctx, 0, 'revenue').draft.values).toEqual([{ field: 'revenue', aggregation: 'sum' }]);
    expect(pickNumber(base(), ctx, 0, 'country').draft.values).toEqual([{ field: 'country', aggregation: 'count' }]);
  });

  it('How changes the aggregation, also to one another number shows', () => {
    let state = pickNumber(base(), ctx, 0, 'revenue');

    state = setHow(state, ctx, 0, 'avg');
    expect(state.draft.values).toEqual([{ field: 'revenue', aggregation: 'avg' }]);
    state = pickNumber(addNumber(state), ctx, 1, 'revenue');
    expect(state.draft.values)
      .toEqual([{ field: 'revenue', aggregation: 'avg' }, { field: 'revenue', aggregation: 'sum' }]);
    expect(setHow(state, ctx, 1, 'avg').draft.values)
      .toEqual([{ field: 'revenue', aggregation: 'avg' }, { field: 'revenue', aggregation: 'avg' }]);
  });

  it('Add another number keeps adding; Remove drops one', () => {
    let state = pickNumber(base(), ctx, 0, 'revenue');

    state = pickNumber(addNumber(state), ctx, 1, 'units');
    state = pickNumber(addNumber(state), ctx, 2, 'country');
    expect(state.draft.values.map(v => v.field)).toEqual(['revenue', 'units', 'country']);
    expect(removeNumber(state, 1).draft.values.map(v => v.field)).toEqual(['revenue', 'country']);
  });

  it('Add another number needs a number first', () => {
    expect(addNumber(base()).adding).toBeNull();
  });

  it('replacing a number with a field already shown takes a free How', () => {
    let state = pickNumber(base(), ctx, 0, 'revenue');

    state = pickNumber(addNumber(state), ctx, 1, 'units');
    state = pickNumber(state, ctx, 1, 'revenue');
    expect(state.draft.values)
      .toEqual([{ field: 'revenue', aggregation: 'sum' }, { field: 'revenue', aggregation: 'avg' }]);
  });

  it('a date number starts at Latest and takes a free How from its own choices (Latest, Earliest, Number of days)', () => {
    let state = pickNumber(base(), ctx, 0, 'orderDate');

    state = pickNumber(addNumber(state), ctx, 1, 'orderDate');
    expect(state.draft.values)
      .toEqual([{ field: 'orderDate', aggregation: 'max' }, { field: 'orderDate', aggregation: 'min' }]);
  });

  it('once every How of a field is shown, picking it again repeats its default How', () => {
    let state = pickNumber(base(), ctx, 0, 'orderDate');

    state = pickNumber(addNumber(state), ctx, 1, 'orderDate');
    state = pickNumber(addNumber(state), ctx, 2, 'orderDate');
    state = pickNumber(addNumber(state), ctx, 3, 'orderDate');
    expect(state.draft.values.map(v => v.aggregation)).toEqual(['max', 'min', 'distinctCount', 'max']);
  });

  it('Show it as sets a share, back to the number, and may repeat another number', () => {
    let state = pickNumber(base(), ctx, 0, 'revenue');

    state = setShowIt(state, 0, 'percentOfGrandTotal');
    expect(state.draft.values)
      .toEqual([{ field: 'revenue', aggregation: 'sum', showAs: { type: 'percentOfGrandTotal' } }]);
    state = setShowIt(state, 0, 'percentOfColumnTotal');
    expect(state.draft.values[0]?.showAs).toEqual({ type: 'percentOfColumnTotal' });
    state = setShowIt(state, 0, 'percentOfRowTotal');
    expect(state.draft.values[0]?.showAs).toEqual({ type: 'percentOfRowTotal' });
    state = setShowIt(state, 0, null);
    expect(state.draft.values).toEqual([{ field: 'revenue', aggregation: 'sum' }]);

    state = pickNumber(addNumber(state), ctx, 1, 'revenue');
    state = setShowIt(state, 0, 'percentOfGrandTotal');
    state = setHow(state, ctx, 1, 'sum');
    expect(state.draft.values[1]).toEqual({ field: 'revenue', aggregation: 'sum' });
    expect(setShowIt(state, 1, 'percentOfGrandTotal').draft.values[1]).toEqual(state.draft.values[0]);
  });

  it('How keeps the Show it as of the number', () => {
    let state = setShowIt(pickNumber(base(), ctx, 0, 'revenue'), 0, 'percentOfGrandTotal');

    state = setHow(state, ctx, 0, 'distinctCount');
    expect(state.draft.values)
      .toEqual([{ field: 'revenue', aggregation: 'distinctCount', showAs: { type: 'percentOfGrandTotal' } }]);
  });

  it('Latest or Earliest of a date drops a share; Number of days keeps it', () => {
    let state = pickNumber(base(), ctx, 0, 'orderDate');

    state = setHow(state, ctx, 0, 'distinctCount');
    state = setShowIt(state, 0, 'percentOfGrandTotal');
    expect(state.draft.values)
      .toEqual([{ field: 'orderDate', aggregation: 'distinctCount', showAs: { type: 'percentOfGrandTotal' } }]);
    state = setHow(state, ctx, 0, 'min');
    expect(state.draft.values).toEqual([{ field: 'orderDate', aggregation: 'min' }]);

    // Smallest and Largest of a number keep their share.
    let number = setShowIt(pickNumber(base(), ctx, 0, 'revenue'), 0, 'percentOfRowTotal');

    number = setHow(number, ctx, 0, 'max');
    expect(number.draft.values)
      .toEqual([{ field: 'revenue', aggregation: 'max', showAs: { type: 'percentOfRowTotal' } }]);
  });

  it('dropping the share may repeat another number', () => {
    let state = pickNumber(base(), ctx, 0, 'orderDate');

    state = pickNumber(addNumber(state), ctx, 1, 'orderDate');
    state = setHow(state, ctx, 1, 'distinctCount');
    state = setShowIt(state, 1, 'percentOfGrandTotal');
    // Latest without the share is the first number again: numbers may repeat.
    expect(setHow(state, ctx, 1, 'max').draft.values)
      .toEqual([{ field: 'orderDate', aggregation: 'max' }, { field: 'orderDate', aggregation: 'max' }]);
  });

  it('Number of orders clears the numbers (the pivot counts rows)', () => {
    expect(pickOrders(pickNumber(base(), ctx, 0, 'revenue')).draft.values).toEqual([]);
  });
});

describe('wizard model – finish', () => {
  const first = () => start(startWizard(empty(), []));

  it('rows alone are enough', () => {
    const state = pickAxis(first(), ctx, 'rows', 0, 'region');

    expect(canFinish(state)).toBe(true);
    expect(needsNumber(state)).toBe(false);
  });

  it('columns alone need a number: the pivot cannot count rows without something down the side', () => {
    const state = pickAxis(first(), ctx, 'columns', 0, 'year');

    expect(canFinish(state)).toBe(false);
    expect(needsNumber(state)).toBe(true);

    const withNumber = pickNumber(state, ctx, 0, 'revenue');

    expect(canFinish(withNumber)).toBe(true);
    expect(needsNumber(withNumber)).toBe(false);
  });

  it('nothing at all cannot finish, and is not the "needs a number" case', () => {
    expect(canFinish(first())).toBe(false);
    expect(needsNumber(first())).toBe(false);
  });
});

describe('wizard model – narrow down', () => {
  it('adds and removes filter fields without duplicates', () => {
    let state = startWizard(empty(), []);

    state = pickFilterField(state, 'region');
    state = pickFilterField(state, 'region');
    expect(state.filterFields).toEqual(['region']);
    expect(removeFilterField(state, 'region').filterFields).toEqual([]);
  });
});

describe('doneSteps', () => {
  const layout: PivotConfig = {
    rows: ['region'], columns: ['year'], values: [{ field: 'revenue', aggregation: 'sum' }], sort: null,
  };
  const empty: PivotConfig = { rows: [], columns: [], values: [], sort: null };

  it('on a first run, marks the steps before the current one', () => {
    let state = start(startWizard(empty, []));

    expect(doneSteps(state, false)).toEqual([]);
    state = next(state);
    expect(doneSteps(state, false)).toEqual(['rows']);
    state = next(next(state));
    expect(doneSteps(state, true)).toEqual(['rows', 'columns', 'values']);
  });

  it('when editing, marks every main step, and Narrow down only while a filter is used', () => {
    const state = startWizard(layout, []);

    expect(doneSteps(state, false)).toEqual(['rows', 'columns', 'values']);
    expect(doneSteps(state, true)).toEqual(['rows', 'columns', 'values', 'filters']);
    expect(doneSteps(jump(state, 'values'), false)).toEqual(['rows', 'columns', 'values']);
  });
});

describe('wizard model – totals', () => {
  const layout: PivotConfig = {
    rows: ['region', 'year'], columns: ['quarter'], values: [{ field: 'revenue', aggregation: 'sum' }], sort: null,
  };

  it('a layout without totals shows all three; off sets \'off\', on brings back the default position', () => {
    let state = startWizard(layout, []);

    expect(totalsShown(state)).toEqual({ row: true, column: true, groups: true });
    state = setTotal(state, 'row', false);
    expect(state.draft.totals).toEqual({
      grandRow: 'off', grandColumn: 'end', subtotals: 'top', includeFiltered: false, fieldSubtotals: {},
    });
    state = setTotal(setTotal(state, 'column', false), 'groups', false);
    expect(totalsShown(state)).toEqual({ row: false, column: false, groups: false });
    expect(state.draft.totals).toMatchObject({ grandRow: 'off', grandColumn: 'off', subtotals: 'off' });
    state = setTotal(setTotal(setTotal(state, 'row', true), 'column', true), 'groups', true);
    expect(state.draft.totals).toMatchObject({ grandRow: 'bottom', grandColumn: 'end', subtotals: 'top' });
  });

  it('on brings back the position the layout had, and keeps field subtotals and includeFiltered', () => {
    const totals = {
      grandRow: 'top',
      grandColumn: 'start',
      subtotals: 'bottom',
      includeFiltered: true,
      fieldSubtotals: { year: 'none' },
    } as const;
    let state = startWizard({ ...layout, totals: { ...totals, fieldSubtotals: { ...totals.fieldSubtotals } } }, []);

    state = setTotal(setTotal(setTotal(state, 'row', false), 'column', false), 'groups', false);
    expect(state.draft.totals).toEqual({ ...totals, grandRow: 'off', grandColumn: 'off', subtotals: 'off' });
    state = setTotal(setTotal(setTotal(state, 'row', true), 'column', true), 'groups', true);
    expect(state.draft.totals).toEqual(totals);
  });

  it('a box already in that state changes nothing', () => {
    const state = startWizard(layout, []);

    expect(setTotal(state, 'row', true)).toBe(state);
  });
});
