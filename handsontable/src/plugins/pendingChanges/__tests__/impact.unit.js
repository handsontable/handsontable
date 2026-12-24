import {
  DependsOnIndex,
  ImpactBaselines,
  WalkedSources,
  isSameImpactValue,
  toImpactDelta,
} from '../impact';

describe('ImpactBaselines', () => {
  const createBaselines = (limit = 10) => new ImpactBaselines({ limit, used: 0 });

  it('keeps the first value captured for a cell, with its owner', () => {
    const baselines = createBaselines();

    expect(baselines.capture(2, 3, 100, 7)).toBe(true);
    expect(baselines.capture(2, 3, 250, 8)).toBe(true);
    expect(baselines.has(2, 3)).toBe(true);
    expect(baselines.get(2, 3)).toEqual({ committed: 100, owner: 7, raw: false });
    expect(baselines.size).toBe(1);
  });

  it('tells a captured `undefined` from a cell never captured', () => {
    const baselines = createBaselines();

    baselines.capture(0, 0, undefined, 1);

    expect(baselines.has(0, 0)).toBe(true);
    expect(baselines.get(0, 0).committed).toBeUndefined();
    expect(baselines.has(0, 1)).toBe(false);
    expect(baselines.get(0, 1)).toBeUndefined();
  });

  it('stops at the limit of a budget shared by several instances', () => {
    const budget = { limit: 3, used: 0 };
    const shown = new ImpactBaselines(budget);
    const hidden = new ImpactBaselines(budget);

    expect(shown.capture(0, 0, 1, 1)).toBe(true);
    expect(hidden.capture(0, 0, 1, 1)).toBe(true);
    expect(shown.isFull).toBe(false);
    expect(shown.capture(0, 1, 2, 1)).toBe(true);
    expect(hidden.isFull).toBe(true);
    expect(hidden.capture(5, 5, 3, 1)).toBe(false);
    expect(hidden.has(5, 5)).toBe(false);
    // A cell captured before the limit is still answered.
    expect(shown.capture(0, 0, 9, 1)).toBe(true);

    hidden.clear();

    expect(budget.used).toBe(2);
    expect(hidden.capture(5, 5, 3, 1)).toBe(true);
  });

  it('marks a value the formula engine holds as raw', () => {
    const baselines = createBaselines();

    baselines.capture(0, 0, 44197, 1, true);

    expect(baselines.get(0, 0)).toEqual({ committed: 44197, owner: 1, raw: true });
  });

  it('moves with inserted and removed rows and columns', () => {
    const budget = { limit: 10, used: 0 };
    const baselines = new ImpactBaselines(budget);

    baselines.capture(1, 1, 'a', 1);
    baselines.capture(3, 2, 'b', 1);
    baselines.capture(3, 4, 'c', 1);
    // One row inserted at 2, and row 1 removed.
    baselines.remapRows(row => (row === 1 ? null : row + (row >= 2 ? 1 : 0)));

    expect(baselines.has(1, 1)).toBe(false);
    expect(baselines.get(4, 2).committed).toBe('b');
    expect(budget.used).toBe(2);

    baselines.remapColumns(column => (column === 4 ? null : column + 1));

    expect(baselines.get(4, 3).committed).toBe('b');
    expect(baselines.has(4, 4)).toBe(false);
    expect(baselines.has(4, 5)).toBe(false);
    expect(baselines.size).toBe(1);
    expect(budget.used).toBe(1);
  });

  it('drops one cell', () => {
    const budget = { limit: 10, used: 0 };
    const baselines = new ImpactBaselines(budget);

    baselines.capture(0, 0, 1, 1);
    baselines.capture(0, 1, 2, 1);

    expect(baselines.delete(0, 0)).toBe(true);
    expect(baselines.delete(0, 0)).toBe(false);
    expect(baselines.delete(5, 5)).toBe(false);
    expect(baselines.entries()).toEqual([{ row: 0, column: 1, committed: 2, owner: 1, raw: false }]);
    expect(budget.used).toBe(1);
  });

  it('drops the cells of one owner', () => {
    const budget = { limit: 10, used: 0 };
    const baselines = new ImpactBaselines(budget);

    baselines.capture(0, 0, 1, 1);
    baselines.capture(0, 1, 2, 2);
    baselines.capture(1, 0, 3, 1);
    baselines.dropOwner(1);

    expect(baselines.entries()).toEqual([{ row: 0, column: 1, committed: 2, owner: 2, raw: false }]);
    expect(budget.used).toBe(1);
  });

  it('lists every cell and clears', () => {
    const budget = { limit: 10, used: 0 };
    const baselines = new ImpactBaselines(budget);

    baselines.capture(0, 1, 5, 3);

    expect(baselines.entries()).toEqual([{ row: 0, column: 1, committed: 5, owner: 3, raw: false }]);

    baselines.clear();

    expect(baselines.size).toBe(0);
    expect(budget.used).toBe(0);
    expect(baselines.entries()).toEqual([]);
  });
});

describe('WalkedSources', () => {
  it('walks a source once', () => {
    const walked = new WalkedSources();

    expect(walked.markWalked(1, 'qty')).toBe(true);
    expect(walked.markWalked(1, 'qty')).toBe(false);
    expect(walked.markWalked(1, 0)).toBe(true);
    expect(walked.markWalked(2, 'qty')).toBe(true);

    walked.clear();

    expect(walked.markWalked(1, 'qty')).toBe(true);
  });
});

describe('DependsOnIndex', () => {
  const columns = [
    { prop: 'qty', dependsOn: undefined },
    { prop: 'price', dependsOn: undefined },
    { prop: 'total', dependsOn: ['qty', 'price'] },
    { prop: 'tax', dependsOn: ['total'] },
  ];

  it('answers which columns a column follows, transitively', () => {
    const { index } = DependsOnIndex.build(columns);

    expect(index.getPrecedents(2)).toEqual(['qty', 'price']);
    expect(index.getPrecedents(3).sort()).toEqual(['price', 'qty', 'total']);
    expect(index.getPrecedents(0)).toEqual([]);
  });

  it('answers which columns follow a property, transitively', () => {
    const { index } = DependsOnIndex.build(columns);

    expect(index.getDependents('qty')).toEqual([2, 3]);
    expect(index.getDependents('total')).toEqual([3]);
    expect(index.getDependents('tax')).toEqual([]);
    expect(index.isEmpty).toBe(false);
    expect(DependsOnIndex.build([{ prop: 'a', dependsOn: undefined }]).index.isEmpty).toBe(true);
  });

  it('takes a physical column index for a property', () => {
    const { index } = DependsOnIndex.build([
      { prop: 0, dependsOn: undefined },
      { prop: 1, dependsOn: [0] },
    ]);

    expect(index.getDependents(0)).toEqual([1]);
    expect(index.getPrecedents(1)).toEqual([0]);
  });

  it('reads a number as a column property first, as the AsyncValues dependsOn does', () => {
    const { index, problems } = DependsOnIndex.build([
      { prop: 2, dependsOn: undefined },
      { prop: 0, dependsOn: undefined },
      { prop: 1, dependsOn: [2] },
    ]);

    // `2` names the column bound to property 2 (the first one), not the third physical column.
    expect(problems).toEqual([]);
    expect(index.getPrecedents(2)).toEqual([2]);
    expect(index.getDependents(2)).toEqual([2]);
  });

  it('ignores a number that is no column property', () => {
    const { index, problems } = DependsOnIndex.build([
      { prop: 'qty', dependsOn: undefined },
      { prop: 'total', dependsOn: [0] },
    ]);

    expect(problems).toEqual([{ column: 1, reason: 'unknown-column', entry: 0 }]);
    expect(index.isEmpty).toBe(true);
  });

  it('reports and ignores what it cannot use', () => {
    const { index, problems } = DependsOnIndex.build([
      { prop: 'qty', dependsOn: 'price' },
      { prop: 'price', dependsOn: ['missing', 'price', {}, 'qty', 7, -1, 1.5] },
    ]);

    expect(problems).toEqual([
      { column: 0, reason: 'not-an-array' },
      { column: 1, reason: 'unknown-column', entry: 'missing' },
      { column: 1, reason: 'self', entry: 'price' },
      { column: 1, reason: 'invalid-entry', entry: {} },
      { column: 1, reason: 'unknown-column', entry: 7 },
      { column: 1, reason: 'unknown-column', entry: -1 },
      { column: 1, reason: 'unknown-column', entry: 1.5 },
    ]);
    expect(index.getPrecedents(1)).toEqual(['qty']);
    expect(index.getPrecedents(0)).toEqual([]);
  });

  it('takes `null` as no declaration', () => {
    const { index, problems } = DependsOnIndex.build([{ prop: 'a', dependsOn: null }]);

    expect(problems).toEqual([]);
    expect(index.isEmpty).toBe(true);
  });

  it('ends on a cycle', () => {
    const { index } = DependsOnIndex.build([
      { prop: 'a', dependsOn: ['b'] },
      { prop: 'b', dependsOn: ['a'] },
    ]);

    expect(index.getPrecedents(0)).toEqual(['b']);
    expect(index.getDependents('a')).toEqual([1]);
    expect(index.getDependents('b')).toEqual([0]);
  });
});

describe('toImpactDelta()', () => {
  it('returns the direction and the size of a numeric change', () => {
    expect(toImpactDelta(1200000, 1240122)).toEqual({ direction: 'up', amount: 40122 });
    expect(toImpactDelta(10, 4)).toEqual({ direction: 'down', amount: 6 });
  });

  it('hides floating-point noise', () => {
    expect(toImpactDelta(0.3, 0.1 + 0.2)).toBeNull();
    expect(toImpactDelta(0.1, 0.3)).toEqual({ direction: 'up', amount: 0.2 });
  });

  it('returns `null` unless both values are finite numbers that differ', () => {
    expect(toImpactDelta(1, 1)).toBeNull();
    expect(toImpactDelta('1', 2)).toBeNull();
    expect(toImpactDelta(1, null)).toBeNull();
    expect(toImpactDelta(1, Infinity)).toBeNull();
    expect(toImpactDelta(NaN, 1)).toBeNull();
  });
});

describe('isSameImpactValue()', () => {
  it('compares numbers as toImpactDelta() does', () => {
    expect(isSameImpactValue(0.3, 0.1 + 0.2)).toBe(true);
    expect(isSameImpactValue(1, 2)).toBe(false);
  });

  it('compares anything else by identity', () => {
    expect(isSameImpactValue('a', 'a')).toBe(true);
    expect(isSameImpactValue('1', 1)).toBe(false);
    expect(isSameImpactValue(null, undefined)).toBe(false);
    expect(isSameImpactValue(NaN, NaN)).toBe(true);
    expect(isSameImpactValue({}, {})).toBe(false);
  });
});
