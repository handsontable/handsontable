import { BLANK } from '../../../engine';
import type { CellSource } from '../../../types';
import { DirtyTracker, PHYSICAL_ROW, createDraft, diff, isDirty, prefill } from '../draft';
import type { DraftRow } from '../draft';

const leaf: CellSource = {
  title: 'Sum of Revenue · Europe › Germany · 2023',
  rowPath: [{ field: 'region', key: 'Europe' }, { field: 'country', key: 'Germany' }],
  columnPath: [{ field: 'year', key: 2023 }],
  fields: ['region', 'country', 'year', 'revenue'],
  physicalRows: [4, 9],
};

const sourceRows = [
  { region: 'Europe', country: 'Germany', category: 'Bikes', year: 2023, revenue: 10 },
  { region: 'Europe', country: 'Germany', category: 'Parts', year: 2023, revenue: 20 },
];

/**
 * Returns a copy of every draft row.
 *
 * @param {DraftRow[]} rows The draft rows.
 * @returns {DraftRow[]}
 */
function copy(rows: DraftRow[]): DraftRow[] {
  return rows.map(row => ({ ...row }));
}

describe('createDraft', () => {
  it('copies only the shown fields and keeps the physical row', () => {
    expect(createDraft(leaf, sourceRows)).toEqual([
      { region: 'Europe', country: 'Germany', year: 2023, revenue: 10, [PHYSICAL_ROW]: 4 },
      { region: 'Europe', country: 'Germany', year: 2023, revenue: 20, [PHYSICAL_ROW]: 9 },
    ]);
  });

  it('copies the values, so editing the draft leaves the source rows alone', () => {
    const draft = createDraft(leaf, sourceRows);

    (draft[0] as DraftRow).revenue = 99;
    expect(sourceRows[0]?.revenue).toBe(10);
  });

  it('turns a missing field into null', () => {
    expect(createDraft({ ...leaf, physicalRows: [1] }, [{ region: 'Europe' }])).toEqual([
      { region: 'Europe', country: null, year: null, revenue: null, [PHYSICAL_ROW]: 1 },
    ]);
  });
});

describe('prefill', () => {
  it('fills a leaf cell with its row and column path, other fields empty', () => {
    expect(prefill(leaf)).toEqual({ region: 'Europe', country: 'Germany', year: 2023, revenue: null });
  });

  it('fills a group row × group total with the prefixes only', () => {
    expect(prefill({
      ...leaf,
      rowPath: [{ field: 'region', key: 'Asia' }],
      columnPath: [{ field: 'year', key: 2024 }],
      fields: ['region', 'country', 'year', 'quarter', 'revenue'],
    })).toEqual({ region: 'Asia', country: null, year: 2024, quarter: null, revenue: null });
  });

  it('leaves every field empty for the Grand total corner', () => {
    expect(prefill({ ...leaf, rowPath: [], columnPath: [] }))
      .toEqual({ region: null, country: null, year: null, revenue: null });
  });

  it('fills the Row labels column with the row path only', () => {
    expect(prefill({ ...leaf, columnPath: [], fields: ['region', 'country', 'year', 'revenue', 'units'] }))
      .toEqual({ region: 'Europe', country: 'Germany', year: null, revenue: null, units: null });
  });

  it('turns a (blank) key into null', () => {
    expect(prefill({ ...leaf, rowPath: [{ field: 'region', key: BLANK }], columnPath: [] }).region).toBeNull();
  });

  it('has no physical row', () => {
    expect(PHYSICAL_ROW in prefill(leaf)).toBe(false);
  });
});

describe('diff', () => {
  const opened = createDraft(leaf, sourceRows);

  it('is empty and clean for an untouched draft', () => {
    expect(diff(copy(opened), opened)).toEqual({ edits: [], removed: [], added: [] });
    expect(isDirty(copy(opened), opened)).toBe(false);
  });

  it('reports an edited cell by physical row and prop', () => {
    const draft = copy(opened);

    (draft[1] as DraftRow).revenue = 25;
    expect(diff(draft, opened)).toEqual({
      edits: [{ physicalRow: 9, prop: 'revenue', value: 25 }], removed: [], added: [],
    });
    expect(isDirty(draft, opened)).toBe(true);
  });

  it('an edit back to the original value is no change', () => {
    const draft = copy(opened);

    (draft[0] as DraftRow).revenue = 11;
    (draft[0] as DraftRow).revenue = 10;
    expect(isDirty(draft, opened)).toBe(false);
  });

  it('treats null, undefined, and an empty string as the same empty value', () => {
    const withNull = createDraft(
      { ...leaf, physicalRows: [1] }, [{ region: 'Europe', country: null, year: 2023, revenue: 1 }]
    );
    const draft = copy(withNull);

    (draft[0] as DraftRow).country = '';
    expect(isDirty(draft, withNull)).toBe(false);
  });

  it('reports removed rows by physical row', () => {
    expect(diff([{ ...opened[1] } as DraftRow], opened)).toEqual({ edits: [], removed: [4], added: [] });
  });

  it('reports added rows without the physical row', () => {
    const draft = [...copy(opened), { ...prefill(leaf), revenue: 5 }];

    expect(diff(draft, opened)).toEqual({
      edits: [],
      removed: [],
      added: [{ region: 'Europe', country: 'Germany', year: 2023, revenue: 5 }],
    });
  });

  it('an added row counts even when left as pre-filled', () => {
    expect(isDirty([...copy(opened), prefill(leaf)], opened)).toBe(true);
  });

  it('combines edits, removals, and additions; row order does not matter', () => {
    const draft = [{ ...opened[1], region: 'Asia' } as DraftRow, prefill(leaf)];

    expect(diff(draft, opened)).toEqual({
      edits: [{ physicalRow: 9, prop: 'region', value: 'Asia' }],
      removed: [4],
      added: [{ region: 'Europe', country: 'Germany', year: 2023, revenue: null }],
    });
  });

  it('works from an empty cell (no opened rows)', () => {
    expect(diff([prefill(leaf)], [])).toEqual({ edits: [], removed: [], added: [prefill(leaf)] });
    expect(isDirty([], [])).toBe(false);
  });
});

describe('DirtyTracker', () => {
  /**
   * Opens a draft of the leaf cell with its tracker.
   *
   * @returns {{ rows: DraftRow[], tracker: DirtyTracker }}
   */
  function open(): { rows: DraftRow[]; tracker: DirtyTracker } {
    const rows = createDraft(leaf, sourceRows);

    return { rows, tracker: new DirtyTracker(rows.length) };
  }

  it('is clean until a cell changes', () => {
    const { rows, tracker } = open();

    expect(tracker.isDirty()).toBe(false);
    (rows[1] as DraftRow).revenue = 25;
    tracker.edit(rows[1] as DraftRow, 'revenue', 20);
    expect(tracker.isDirty()).toBe(true);
  });

  it('an edit back to the opened value (or another empty value) is clean again', () => {
    const withNull = createDraft(
      { ...leaf, physicalRows: [1] }, [{ region: 'Europe', country: null, year: 2023, revenue: 1 }]
    );
    const tracker = new DirtyTracker(1);
    const row = withNull[0] as DraftRow;

    row.revenue = 11;
    tracker.edit(row, 'revenue', 1);
    row.revenue = 1;
    tracker.edit(row, 'revenue', 11);
    row.country = '';
    tracker.edit(row, 'country', null);
    expect(tracker.isDirty()).toBe(false);
  });

  it('a removed opened row is dirty; an added row is dirty until it is removed again', () => {
    const { rows, tracker } = open();
    const added = prefill(leaf);

    tracker.insert([added]);
    expect(tracker.isDirty()).toBe(true);
    tracker.remove([added]);
    expect(tracker.isDirty()).toBe(false);
    tracker.remove([rows[0] as DraftRow]);
    expect(tracker.isDirty()).toBe(true);
  });

  it('ignores edits of added rows (they are dirty anyway)', () => {
    const tracker = new DirtyTracker(0);
    const added = prefill(leaf);

    tracker.insert([added]);
    added.revenue = 3;
    tracker.edit(added, 'revenue', null);
    tracker.remove([added]);
    expect(tracker.isDirty()).toBe(false);
  });

  it('agrees with isDirty on the same changes', () => {
    const { rows, tracker } = open();
    const opened = createDraft(leaf, sourceRows);

    (rows[0] as DraftRow).region = 'Asia';
    tracker.edit(rows[0] as DraftRow, 'region', 'Europe');
    expect(tracker.isDirty()).toBe(isDirty(rows, opened));
    (rows[0] as DraftRow).region = 'Europe';
    tracker.edit(rows[0] as DraftRow, 'region', 'Asia');
    expect(tracker.isDirty()).toBe(isDirty(rows, opened));
  });
});
