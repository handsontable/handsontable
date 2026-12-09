import { computeDropSlot } from '../dropSlot';
import type { SlotZone } from '../dropSlot';

type Rect = SlotZone<string>['rect'];

const rect = (left: number, top: number, right: number, bottom: number): Rect => ({ left, top, right, bottom });

/**
 * Chips 100 px wide, 20 px high, starting at `left` on the line at `top`.
 */
const line = (count: number, top: number, left = 0): Rect[] => Array.from(
  { length: count }, (_, i) => rect(left + (i * 100), top, left + (i * 100) + 100, top + 20),
);

describe('computeDropSlot', () => {
  const rows: SlotZone<string> = { zone: 'rows', rect: rect(0, 0, 400, 50), chips: line(3, 0) };

  it('picks the slot by the midpoint rule on a single line', () => {
    expect(computeDropSlot([rows], 40, 10, null)).toEqual({ zone: 'rows', index: 0 });
    expect(computeDropSlot([rows], 60, 10, null)).toEqual({ zone: 'rows', index: 1 });
    expect(computeDropSlot([rows], 160, 10, null)).toEqual({ zone: 'rows', index: 2 });
  });

  it('returns 0 before the first chip and the end after the last', () => {
    expect(computeDropSlot([rows], 1, 10, null)).toEqual({ zone: 'rows', index: 0 });
    expect(computeDropSlot([rows], 390, 10, null)).toEqual({ zone: 'rows', index: 3 });
    // Below the only line, still inside the zone: that line decides.
    expect(computeDropSlot([rows], 390, 45, null)).toEqual({ zone: 'rows', index: 3 });
  });

  it('picks the wrapped line under the pointer', () => {
    const wrapped: SlotZone<string> = {
      zone: 'rows', rect: rect(0, 0, 300, 60), chips: [...line(3, 0), ...line(2, 30)],
    };

    // Line 2 holds chips 3 and 4; the pointer is left of chip 3's midpoint.
    expect(computeDropSlot([wrapped], 20, 40, null)).toEqual({ zone: 'rows', index: 3 });
    expect(computeDropSlot([wrapped], 120, 40, null)).toEqual({ zone: 'rows', index: 4 });
    expect(computeDropSlot([wrapped], 290, 40, null)).toEqual({ zone: 'rows', index: 5 });
    // On line 1 at the same x, the first line decides.
    expect(computeDropSlot([wrapped], 290, 10, null)).toEqual({ zone: 'rows', index: 3 });
    // Between the lines: the nearer one.
    expect(computeDropSlot([wrapped], 20, 22, null)).toEqual({ zone: 'rows', index: 0 });
    expect(computeDropSlot([wrapped], 20, 28, null)).toEqual({ zone: 'rows', index: 3 });
  });

  it('returns index 0 for an empty zone', () => {
    const empty: SlotZone<string> = { zone: 'columns', rect: rect(0, 0, 200, 30), chips: [] };

    expect(computeDropSlot([empty], 150, 10, null)).toEqual({ zone: 'columns', index: 0 });
  });

  it('returns null outside every zone', () => {
    expect(computeDropSlot([rows], 500, 10, null)).toBeNull();
    expect(computeDropSlot([rows], 10, 80, { zone: 'rows', index: 1 })).toBeNull();
    expect(computeDropSlot([], 10, 10, null)).toBeNull();
  });

  it('keeps the previous slot with the pointer on the exact midpoint', () => {
    expect(computeDropSlot([rows], 150, 10, { zone: 'rows', index: 1 })).toEqual({ zone: 'rows', index: 1 });
    expect(computeDropSlot([rows], 150, 10, { zone: 'rows', index: 2 })).toEqual({ zone: 'rows', index: 2 });
    // A previous slot elsewhere does not stick.
    expect(computeDropSlot([rows], 150, 10, { zone: 'columns', index: 1 })).toEqual({ zone: 'rows', index: 2 });
    expect(computeDropSlot([rows], 150, 10, { zone: 'rows', index: 0 })).toEqual({ zone: 'rows', index: 2 });
  });

  it('picks between zones side by side', () => {
    const left: SlotZone<string> = { zone: 'rows', rect: rect(0, 0, 200, 30), chips: line(2, 0) };
    const right: SlotZone<string> = { zone: 'columns', rect: rect(210, 0, 410, 30), chips: line(1, 0, 210) };

    expect(computeDropSlot([left, right], 190, 10, null)).toEqual({ zone: 'rows', index: 2 });
    expect(computeDropSlot([left, right], 220, 10, null)).toEqual({ zone: 'columns', index: 0 });
    expect(computeDropSlot([left, right], 300, 10, null)).toEqual({ zone: 'columns', index: 1 });
    // The gap between them belongs to neither.
    expect(computeDropSlot([left, right], 205, 10, null)).toBeNull();
  });
  describe('a column zone (direction: column)', () => {
    /**
     * Chips 200 px wide, 20 px high, stacked from `top` with a 4 px gap.
     */
    const stack = (count: number, top: number): Rect[] => Array.from(
      { length: count }, (_, i) => rect(0, top + (i * 24), 200, top + (i * 24) + 20),
    );
    const column: SlotZone<string> = {
      zone: 'rows', direction: 'column', rect: rect(0, 0, 200, 120), chips: stack(3, 24),
    };

    it('picks the slot by the Y midpoint of the chips, whatever the X', () => {
      // Chip 0 spans 24–44 (middle 34), chip 1 48–68 (58), chip 2 72–92 (82).
      expect(computeDropSlot([column], 190, 30, null)).toEqual({ zone: 'rows', index: 0 });
      expect(computeDropSlot([column], 10, 40, null)).toEqual({ zone: 'rows', index: 1 });
      expect(computeDropSlot([column], 190, 60, null)).toEqual({ zone: 'rows', index: 2 });
      expect(computeDropSlot([column], 10, 90, null)).toEqual({ zone: 'rows', index: 3 });
    });

    it('returns 0 above the first chip (the header) and the end below the last', () => {
      expect(computeDropSlot([column], 100, 5, null)).toEqual({ zone: 'rows', index: 0 });
      expect(computeDropSlot([column], 100, 115, null)).toEqual({ zone: 'rows', index: 3 });
    });

    it('keeps the previous slot with the pointer on the exact Y midpoint', () => {
      expect(computeDropSlot([column], 100, 58, { zone: 'rows', index: 1 })).toEqual({ zone: 'rows', index: 1 });
      expect(computeDropSlot([column], 100, 58, { zone: 'rows', index: 2 })).toEqual({ zone: 'rows', index: 2 });
      expect(computeDropSlot([column], 100, 58, { zone: 'rows', index: 0 })).toEqual({ zone: 'rows', index: 2 });
    });

    it('returns index 0 for an empty column zone', () => {
      expect(computeDropSlot([{ ...column, chips: [] }], 100, 100, null)).toEqual({ zone: 'rows', index: 0 });
    });

    it('a row zone (the default) still reads stacked chips as wrapped lines', () => {
      // Each stacked chip is its own line; at y 60 the line of chip 1 decides by X.
      expect(computeDropSlot([{ ...column, direction: undefined }], 10, 60, null)).toEqual({ zone: 'rows', index: 1 });
      expect(computeDropSlot([{ ...column, direction: 'row' }], 190, 60, null)).toEqual({ zone: 'rows', index: 2 });
    });
  });
  describe('a row zone in an RTL layout (rtl: true)', () => {
    /**
     * Chips 100 px wide, 20 px high, running right to left from `right` on the line at `top`.
     */
    const rtlLine = (count: number, top: number, right = 400): Rect[] => Array.from(
      { length: count }, (_, i) => rect(right - (i * 100) - 100, top, right - (i * 100), top + 20),
    );
    // Chip 0 spans 300-400 (middle 350), chip 1 200-300 (250), chip 2 100-200 (150).
    const rows: SlotZone<string> = { zone: 'rows', rtl: true, rect: rect(0, 0, 400, 50), chips: rtlLine(3, 0) };

    it('picks the slot by the mirrored midpoint rule on a single line', () => {
      expect(computeDropSlot([rows], 360, 10, null)).toEqual({ zone: 'rows', index: 0 });
      expect(computeDropSlot([rows], 340, 10, null)).toEqual({ zone: 'rows', index: 1 });
      expect(computeDropSlot([rows], 240, 10, null)).toEqual({ zone: 'rows', index: 2 });
      expect(computeDropSlot([rows], 140, 10, null)).toEqual({ zone: 'rows', index: 3 });
    });

    it('returns 0 right of the first chip and the end left of the last', () => {
      expect(computeDropSlot([rows], 399, 10, null)).toEqual({ zone: 'rows', index: 0 });
      expect(computeDropSlot([rows], 10, 10, null)).toEqual({ zone: 'rows', index: 3 });
    });

    it('picks the wrapped line under the pointer', () => {
      const wrapped: SlotZone<string> = {
        zone: 'rows', rtl: true, rect: rect(100, 0, 400, 60), chips: [...rtlLine(3, 0), ...rtlLine(2, 30)],
      };

      // Line 2 holds chips 3 (300-400) and 4 (200-300).
      expect(computeDropSlot([wrapped], 380, 40, null)).toEqual({ zone: 'rows', index: 3 });
      expect(computeDropSlot([wrapped], 280, 40, null)).toEqual({ zone: 'rows', index: 4 });
      expect(computeDropSlot([wrapped], 110, 40, null)).toEqual({ zone: 'rows', index: 5 });
      // On line 1 at the same x, the first line decides.
      expect(computeDropSlot([wrapped], 110, 10, null)).toEqual({ zone: 'rows', index: 3 });
    });

    it('keeps the previous slot with the pointer on the exact midpoint', () => {
      expect(computeDropSlot([rows], 250, 10, { zone: 'rows', index: 1 })).toEqual({ zone: 'rows', index: 1 });
      expect(computeDropSlot([rows], 250, 10, { zone: 'rows', index: 2 })).toEqual({ zone: 'rows', index: 2 });
      expect(computeDropSlot([rows], 250, 10, { zone: 'rows', index: 0 })).toEqual({ zone: 'rows', index: 2 });
    });

    it('returns index 0 for an empty zone', () => {
      expect(computeDropSlot([{ ...rows, chips: [] }], 50, 10, null)).toEqual({ zone: 'rows', index: 0 });
    });

    it('reads a column zone by the Y midpoint alone, as in LTR', () => {
      const column: SlotZone<string> = {
        zone: 'rows',
        direction: 'column',
        rtl: true,
        rect: rect(0, 0, 200, 120),
        chips: [rect(0, 24, 200, 44), rect(0, 48, 200, 68)],
      };

      expect(computeDropSlot([column], 190, 30, null)).toEqual({ zone: 'rows', index: 0 });
      expect(computeDropSlot([column], 10, 40, null)).toEqual({ zone: 'rows', index: 1 });
      expect(computeDropSlot([column], 190, 60, null)).toEqual({ zone: 'rows', index: 2 });
    });
  });
});
