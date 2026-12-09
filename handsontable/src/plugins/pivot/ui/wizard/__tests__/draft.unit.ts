import { deserialize, serialize } from 'v8';
import { BLANK, cloneConfig, type PivotConfig, type ValueSpec } from '../../../engine';
import { DraftSession, type DraftPort } from '../draft';

const nativeStructuredClone = globalThis.structuredClone;

beforeAll(() => {
  // jsdom does not expose `structuredClone`, which `DraftSession` calls; Node's serializer clones the same values.
  globalThis.structuredClone = (<T>(value: T): T => deserialize(serialize(value))) as typeof structuredClone;
});

afterAll(() => {
  globalThis.structuredClone = nativeStructuredClone;
});

function config(partial: Partial<PivotConfig> = {}): PivotConfig {
  return { rows: [], columns: [], values: [], sort: null, ...partial };
}

function fakePort(initial: PivotConfig, on = true) {
  const state = {
    config: cloneConfig(initial),
    on,
    filters: [{ column: 0, operation: 'conjunction', conditions: [{ name: 'eq', args: ['Europe'] }] }] as unknown[],
    imports: 0,
  };
  const port: DraftPort = {
    getConfig: () => cloneConfig(state.config),
    setConfig: (next) => {
      state.config = cloneConfig(next);
    },
    isPivotOn: () => state.on,
    enablePivot: () => {
      state.on = true;
    },
    exportFilters: () => structuredClone(state.filters),
    importFilters: (conditions) => {
      state.imports += 1;
      state.filters = structuredClone(conditions);
    },
  };

  return { port, state };
}

const applied = config({ rows: ['region'], values: [{ field: 'revenue', aggregation: 'sum' }] });

describe('DraftSession', () => {
  it('copies the current config into the draft on open', () => {
    const { port } = fakePort(applied);
    const session = new DraftSession(port);

    expect(session.draft).toEqual(applied);
    expect(session.draft).not.toBe(port.getConfig());
  });

  it('cannot apply an unchanged draft', () => {
    const session = new DraftSession(fakePort(applied).port);

    expect(session.canApply()).toBe(false);
  });

  it('edits change the draft, not the applied config', () => {
    const { port, state } = fakePort(applied);
    const session = new DraftSession(port);

    session.edit(config({ rows: ['country'] }));

    expect(session.draft.rows).toEqual(['country']);
    expect(state.config).toEqual(applied);
    expect(session.canApply()).toBe(true);
  });

  it('an edit back to the applied config disables Apply again', () => {
    const session = new DraftSession(fakePort(applied).port);

    session.edit(config({ rows: ['country'] }));
    session.edit(structuredClone(applied));

    expect(session.canApply()).toBe(false);
  });

  it('Apply sets the draft and turns the pivot on when it is off', () => {
    const { port, state } = fakePort(applied, false);
    const session = new DraftSession(port);
    const next = config({ rows: ['country'], values: [{ field: 'units', aggregation: 'sum' }] });

    session.edit(next);
    session.apply();

    expect(state.config).toEqual(next);
    expect(state.on).toBe(true);
  });

  it('Apply is enabled for an unchanged non-empty draft while the pivot is off, to turn it on', () => {
    const { port, state } = fakePort(applied, false);
    const session = new DraftSession(port);

    expect(session.canApply()).toBe(true);
    session.apply();
    expect(state.on).toBe(true);
  });

  it('Apply is disabled for an empty unchanged draft while the pivot is off', () => {
    expect(new DraftSession(fakePort(config(), false).port).canApply()).toBe(false);
  });

  it('Cancel discards the draft and leaves the config alone', () => {
    const { port, state } = fakePort(applied);
    const session = new DraftSession(port);

    session.edit(config({ rows: ['country'] }));
    session.cancel();

    expect(state.config).toEqual(applied);
    expect(state.imports).toBe(0);
  });

  it('a filter change enables Apply; Apply keeps it', () => {
    const { port, state } = fakePort(applied);
    const session = new DraftSession(port);

    state.filters = [];
    expect(session.canApply()).toBe(true);
    session.apply();
    expect(state.filters).toEqual([]);
    expect(state.imports).toBe(0);
  });

  it('Cancel restores the filter snapshot taken on open', () => {
    const { port, state } = fakePort(applied);
    const before = structuredClone(state.filters);
    const session = new DraftSession(port);

    state.filters = [];
    session.cancel();

    expect(state.filters).toEqual(before);
    expect(state.imports).toBe(1);
  });

  it('the snapshot is a deep copy', () => {
    const { port, state } = fakePort(applied);
    const before = structuredClone(state.filters);
    const session = new DraftSession(port);

    const first = state.filters[0] as { conditions: { args: unknown[] }[] };

    (first.conditions[0] as { args: unknown[] }).args.push('Asia');
    session.cancel();

    expect(state.filters).toEqual(before);
  });

  it('Apply of an emptied layout applies it and keeps the pivot on', () => {
    const { port, state } = fakePort(applied);
    const session = new DraftSession(port);

    session.edit(config());
    session.apply();

    expect(state.config).toEqual(config());
    expect(state.on).toBe(true);
  });

  it('Apply of an empty layout does not turn the pivot on', () => {
    const { port, state } = fakePort(applied, false);
    const session = new DraftSession(port);

    session.edit(config());
    expect(session.canApply()).toBe(true);
    session.apply();

    expect(state.config).toEqual(config());
    expect(state.on).toBe(false);
  });

  it('does nothing after it is closed', () => {
    const { port, state } = fakePort(applied);
    const session = new DraftSession(port);

    session.edit(config({ rows: ['country'] }));
    session.cancel();
    session.apply();

    expect(state.config).toEqual(applied);
    expect(session.closed).toBe(true);
  });

  it('copies and compares a draft with a BLANK base item (structuredClone and JSON cannot)', () => {
    const diff = (key: number | typeof BLANK): ValueSpec => ({
      field: 'revenue',
      aggregation: 'sum',
      showAs: { type: 'differenceFrom', field: 'region', item: { kind: 'value', key } },
    });
    const withBlank = config({ rows: ['region'], values: [diff(BLANK)] });
    const { port, state } = fakePort(withBlank);
    const session = new DraftSession(port);

    expect(session.canApply()).toBe(false);
    session.edit(config({ rows: ['region'], values: [diff(Number.NaN)] }));
    session.edit(config({ rows: ['region'], values: [diff(Infinity)] }));
    expect(session.canApply()).toBe(true);
    session.edit(withBlank);
    expect(session.draft).not.toBe(withBlank);
    expect(session.draft).toEqual(withBlank);
    expect(session.canApply()).toBe(false);
    session.edit(config({ rows: ['region'], values: [diff(Infinity)] }));
    session.apply();
    expect(state.config.values).toEqual([diff(Infinity)]);

    const next = new DraftSession(port);

    next.edit(config({ rows: ['region'], values: [diff(Number.NaN)] }));
    expect(next.canApply()).toBe(true);
  });
});
