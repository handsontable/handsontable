import type { DateUnit, FieldDescriptor, PivotConfig } from '../../../engine';
import { axisLevels, pickAxis, removeLevel, setDateUnits, startWizard, type WizardContext } from '../model';
import { suggestColumns } from '../suggest';

const YQM: DateUnit[] = ['years', 'quarters', 'months'];
const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'orderDate', label: 'Order date', kind: 'date' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];
const ctx: WizardContext = { fields, autoDateUnits: () => YQM };
const empty: PivotConfig = { rows: [], columns: [], values: [], sort: null };

describe('wizard model – dates', () => {
  it('picking Order date groups it by the automatic units, as one level', () => {
    const state = pickAxis(startWizard({ ...empty, rows: ['region'] }, []), ctx, 'columns', 0, 'orderDate');

    expect(state.draft).toMatchObject({
      columns: ['orderDate#years', 'orderDate#quarters', 'orderDate'], dateGroups: { orderDate: YQM },
    });
    expect(axisLevels(state.draft, 'columns')).toEqual([
      { key: 'orderDate', start: 0, keys: ['orderDate#years', 'orderDate#quarters', 'orderDate'] },
    ]);
  });

  it('a level after a grouped date keeps its own index; removing the date level removes every unit', () => {
    const draft = {
      ...empty,
      rows: ['orderDate#years', 'orderDate', 'region'],
      dateGroups: { orderDate: ['years' as const, 'months' as const] },
    };

    expect(axisLevels(draft, 'rows').map(level => level.key)).toEqual(['orderDate', 'region']);
    expect(removeLevel(startWizard(draft, []), 'rows', 0).draft.rows).toEqual(['region']);
    expect(pickAxis(startWizard(draft, []), ctx, 'rows', 0, 'orderDate').draft.rows).toEqual(['region']);
  });

  it('re-picking a grouped date brings back every unit at that level', () => {
    const draft = { ...empty, rows: ['region'], dateGroups: { orderDate: ['years' as const, 'months' as const] } };

    expect(pickAxis(startWizard(draft, []), ctx, 'rows', 0, 'orderDate').draft.rows)
      .toEqual(['orderDate#years', 'orderDate']);
  });

  it('"Show dates by" changes the units in place; none shows each date', () => {
    const draft = {
      ...empty,
      rows: ['orderDate#years', 'orderDate#quarters', 'orderDate', 'region'],
      dateGroups: { orderDate: YQM },
    };
    const quarters = setDateUnits(startWizard(draft, []), 'rows', 0, ['years', 'quarters']);

    expect(quarters.draft.rows).toEqual(['orderDate#years', 'orderDate', 'region']);
    expect(setDateUnits(quarters, 'rows', 0, ['years', 'quarters', 'days']).draft.rows)
      .toEqual(['orderDate#years', 'orderDate#quarters', 'orderDate', 'region']);
    expect(setDateUnits(quarters, 'rows', 0, []).draft)
      .toMatchObject({ rows: ['orderDate', 'region'], dateGroups: {} });
  });

  it('suggests Order date across the top', () => {
    expect(suggestColumns(fields, () => 3, ['region']).suggested).toBe('orderDate');
  });
});
