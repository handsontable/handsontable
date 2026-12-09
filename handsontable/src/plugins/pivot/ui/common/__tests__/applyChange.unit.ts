import type { PivotConfig } from '../../../engine';
import { applyChange, resetLayout, type ChangeTarget } from '../applyChange';

function target(on: boolean, initial: Partial<PivotConfig> = {}): ChangeTarget & { log: string[] } {
  let config: PivotConfig = { rows: [], columns: [], values: [], sort: null, ...initial };
  let pivotOn = on;
  const log: string[] = [];

  return {
    log,
    getConfig: () => config,
    setConfig: (partial) => {
      log.push('setConfig');
      config = { ...config, ...partial };
    },
    isPivotOn: () => pivotOn,
    enablePivot: () => {
      log.push('enablePivot');
      pivotOn = true;
    },
  };
}

describe('applyChange', () => {
  it('sets the config, then turns the pivot on when it is off', () => {
    const t = target(false);

    applyChange(t, { rows: ['region'] });
    expect(t.log).toEqual(['setConfig', 'enablePivot']);
    expect(t.getConfig().rows).toEqual(['region']);
  });

  it('only sets the config when the pivot is on', () => {
    const t = target(true);

    applyChange(t, { rows: ['region'] });
    expect(t.log).toEqual(['setConfig']);
  });

  it('keeps the pivot off when the change empties the config, so no defaults are seeded over it', () => {
    const t = target(false, { rows: ['region'] });

    applyChange(t, { rows: [] });
    expect(t.log).toEqual(['setConfig']);
  });
});

describe('resetLayout', () => {
  it('empties the layout first, then clears every filter', () => {
    const log: string[] = [];

    resetLayout({ reset: () => log.push('reset'), clearAllFilters: () => log.push('clearAllFilters') });
    expect(log).toEqual(['reset', 'clearAllFilters']);
  });
});
