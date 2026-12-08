import { computePivot } from '../computePivot';
import { describeColumnKey } from '../columnKeys';
import { groupFields } from '../dateGroups';
import { fieldItems, fieldValueLabels, labelsOfValues, valuesForLabels } from '../fieldValues';
import { BLANK } from '../labels';
import { buildPreview } from '../preview';
import { matchSourceRows, resolveColumnPath } from '../sourceMatch';
import { emptyConfig, type FieldDescriptor, type PivotConfig, type PivotRow, type SourceRow } from '../types';

const fields: FieldDescriptor[] = [
  { key: 'region', label: 'Region', kind: 'string' },
  { key: 'orderDate', label: 'Order date', kind: 'date' },
  { key: 'revenue', label: 'Revenue', kind: 'number' },
];

const rows: SourceRow[] = [
  { region: 'North', orderDate: '2024-02-10', revenue: 1 },
  { region: 'North', orderDate: '2023-11-05', revenue: 2 },
  { region: 'South', orderDate: '2023-01-20', revenue: 4 },
  { region: 'South', orderDate: '2023-02-01', revenue: 8 },
  { region: 'North', orderDate: '2024-01-15', revenue: 16 },
  { region: 'South', orderDate: 'n/a', revenue: 32 },
];

const YQM = { orderDate: ['years' as const, 'quarters' as const, 'months' as const] };
const sum = [{ field: 'revenue', aggregation: 'sum' as const }];

function config(partial: Partial<PivotConfig>): PivotConfig {
  return { ...emptyConfig(), values: sum, dateGroups: YQM, ...partial };
}

function outline(tree: PivotRow[], depth = 0): string[] {
  return tree.flatMap(row => [
    `${'  '.repeat(depth)}${row.label} ${String(row.c1)}`, ...outline(row.__children ?? [], depth + 1)
  ]);
}

describe('computePivot with date groups', () => {
  it('nests Years › Quarters › Months in rows, chronological, labeled, blank dates first as "<earliest date"', () => {
    const { tree } = computePivot(
      rows, config({ rows: ['orderDate#years', 'orderDate#quarters', 'orderDate'] }), fields
    );

    expect(outline(tree)).toEqual([
      '<1/20/2023 32', '  <1/20/2023 32', '    <1/20/2023 32',
      '2023 14', '  Qtr1 12', '    Jan 4', '    Feb 8', '  Qtr4 2', '    Nov 2',
      '2024 17', '  Qtr1 17', '    Jan 16', '    Feb 1',
      'Grand total 63',
    ]);
    expect(tree[1]?.__path).toEqual([2023]);
  });

  it('sorts unit keys, not labels, Z–A too', () => {
    const { tree } = computePivot(rows, config({ rows: ['orderDate'], sort: { by: 'label', order: 'desc' } }), fields);

    expect(tree.map(row => row.label)).toEqual(['Nov', 'Feb', 'Jan', '<1/20/2023', 'Grand total']);
  });

  it('merges every year\'s month into one item without Years', () => {
    const { tree } = computePivot(rows, config({ rows: ['orderDate'] }), fields);

    expect(outline(tree)).toEqual(['<1/20/2023 32', 'Jan 20', 'Feb 9', 'Nov 2', 'Grand total 63']);
  });

  it('builds column groups from units, labeled and keyed by label', () => {
    const result = computePivot(
      rows, config({ rows: ['region'], columns: ['orderDate#years', 'orderDate#quarters'] }), fields
    );

    expect(result.nestedHeaders[1]?.map(cell => (typeof cell === 'string' ? cell : cell.label))).toEqual(
      ['', '<1/20/2023', '2023', '2024', 'Grand total']
    );
    expect(result.nestedHeaders[2]?.map(cell => (typeof cell === 'string' ? cell : cell.label))).toEqual(
      ['Row labels', '<1/20/2023', '<1/20/2023 Total', 'Qtr1', 'Qtr4', '2023 Total', 'Qtr1', '2024 Total']
    );
    expect(result.columnKeys).toContain('sum:revenue@"2023" › "Qtr1"');

    const north = result.tree.find(row => row.label === 'North') as PivotRow;
    const slot = result.columnKeys.indexOf('sum:revenue@"2024" › "Qtr1"');

    expect(north[`c${slot}`]).toBe(17);
  });

  it('reads raw dates for the date field in Values and units for an added field', () => {
    const { tree } = computePivot(rows, config({
      rows: ['region'],
      values: [{ field: 'orderDate', aggregation: 'max' }, { field: 'orderDate#years', aggregation: 'distinctCount' }],
    }), fields);

    expect(tree.map(row => [row.label, row.c1, row.c2])).toEqual([
      ['North', '2024-02-10', 2], ['South', '2023-02-01', 1], ['Grand total', '2024-02-10', 2],
    ]);
  });

  it('shows the labels in the preview', () => {
    const preview = buildPreview(computePivot(rows, config({ rows: ['orderDate#quarters'] }), fields), 3);

    expect(preview.rows.map(row => row.cells[0])).toEqual(['<1/20/2023', 'Qtr1', 'Qtr4']);
  });

  it('labels blank dates by the earliest date of every row, not only the filtered ones', () => {
    const filtered = rows.filter(row => row.orderDate !== '2023-01-20');
    const { tree } = computePivot(filtered, config({ rows: ['orderDate'] }), fields, rows);

    expect(tree[0]?.label).toBe('<1/20/2023');
  });
});

describe('source matching with date groups', () => {
  const grouped = groupFields(fields, YQM, undefined, rows);

  it('matches row and column steps through the units', () => {
    const rowPath = [{ field: 'orderDate#years', key: 2023 }, { field: 'orderDate#quarters', key: 1 }];

    expect(matchSourceRows(rows, rowPath, [], grouped)).toEqual([2, 3]);
    expect(
      matchSourceRows(rows, [{ field: 'region', key: 'South' }], [{ field: 'orderDate', key: BLANK }], grouped)
    ).toEqual([5]);
  });

  it('turns column labels back into unit keys', () => {
    const description = describeColumnKey('sum:revenue@"2024" › "Jan"', grouped);

    expect(resolveColumnPath(rows, ['orderDate#years', 'orderDate'], description?.path ?? [], grouped)).toEqual([
      { field: 'orderDate#years', key: 2024 }, { field: 'orderDate', key: 1 },
    ]);
    expect(resolveColumnPath(rows, ['orderDate#years'], ['<1/20/2023'], grouped)).toEqual(
      [{ field: 'orderDate#years', key: BLANK }]
    );
    expect(matchSourceRows(rows, [], [{ field: 'orderDate#years', key: BLANK }], grouped)).toEqual([5]);
  });
});

describe('field values with date groups', () => {
  const grouped = groupFields(fields, YQM, undefined, rows);
  const quarters = grouped.find(f => f.key === 'orderDate#quarters') as FieldDescriptor;
  const years = grouped.find(f => f.key === 'orderDate#years') as FieldDescriptor;

  it('lists unit labels in key order, blank dates first', () => {
    expect(fieldValueLabels(rows, quarters)).toEqual(['<1/20/2023', 'Qtr1', 'Qtr4']);
    expect(fieldItems(rows, years)).toEqual(
      [{ key: BLANK, label: '<1/20/2023' }, { key: 2023, label: '2023' }, { key: 2024, label: '2024' }]
    );
  });

  it('maps unit labels to the raw dates and back', () => {
    const raw = rows.map(row => row.orderDate);

    expect(valuesForLabels(raw, ['2023'], years)).toEqual(['2023-11-05', '2023-01-20', '2023-02-01']);
    expect(valuesForLabels([...raw, null], ['<1/20/2023'], years)).toEqual(['n/a', '']);
    expect(labelsOfValues(['', '2024-01-15'], quarters)).toEqual(['<1/20/2023', 'Qtr1']);
    expect(labelsOfValues(['2023-11-05', '2024-01-15'], quarters)).toEqual(['Qtr1', 'Qtr4']);
  });
});
