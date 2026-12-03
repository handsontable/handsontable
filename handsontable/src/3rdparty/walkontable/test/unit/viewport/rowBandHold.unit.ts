import {
  ROW_BAND_HOLD_MARGIN,
  ROW_BAND_HOLD_MAX_HUSK_ROWS,
  RowBandHold,
  type RowBandHoldDrawInput,
} from '../../../src/viewport/rowBandHold';

describe('RowBandHold', () => {
  const draw = (hold: RowBandHold, overrides: Partial<RowBandHoldDrawInput> & { attributed?: boolean } = {}) => {
    const { attributed = false, ...input } = overrides;

    return hold.beginDraw({
      allowed: true,
      scrollPosition: 0,
      renderEpoch: 1,
      totalRows: 1000,
      consumeScroll: () => attributed,
      ...input,
    });
  };

  const startHold = () => {
    const hold = new RowBandHold();

    draw(hold);
    draw(hold, { scrollPosition: 30 });

    return hold;
  };

  it('should not hold on the first draw or on a draw that did not scroll', () => {
    const hold = new RowBandHold();

    expect(draw(hold, { scrollPosition: 50 })).toEqual({ active: false, ended: false });
    expect(draw(hold, { scrollPosition: 50 })).toEqual({ active: false, ended: false });
  });

  it('should hold when the grid scrolled and the scroll is not attributed', () => {
    const hold = new RowBandHold();

    draw(hold);

    expect(draw(hold, { scrollPosition: 30 })).toEqual({ active: true, ended: false });
    expect(hold.active).toBe(true);
  });

  it('should not hold when the scroll is attributed', () => {
    const hold = new RowBandHold();

    draw(hold);

    expect(draw(hold, { scrollPosition: 30, attributed: true })).toEqual({ active: false, ended: false });
  });

  it('should keep holding on a draw that did not scroll, without asking for the attribution', () => {
    const hold = startHold();
    const consumeScroll = jest.fn(() => true);

    expect(draw(hold, { scrollPosition: 30, consumeScroll })).toEqual({ active: true, ended: false });
    expect(consumeScroll).not.toHaveBeenCalled();
  });

  it('should fill the computed band and the held rows next to it, on both sides', () => {
    const hold = startHold();

    expect(hold.resolveBand({ startRow: 0, endRow: 60 }, { startRow: 20, endRow: 30 }, 1000))
      .toEqual({ startRow: 20 - ROW_BAND_HOLD_MARGIN, endRow: 30 + ROW_BAND_HOLD_MARGIN });
  });

  it('should not fill a row the TBODY does not hold, beyond the computed band', () => {
    const hold = startHold();

    expect(hold.resolveBand({ startRow: 0, endRow: 9 }, { startRow: 4, endRow: 12 }, 1000))
      .toEqual({ startRow: 0, endRow: 12 });
    expect(hold.resolveBand({ startRow: 18, endRow: 40 }, { startRow: 15, endRow: 24 }, 1000))
      .toEqual({ startRow: 15, endRow: 24 + ROW_BAND_HOLD_MARGIN });
    expect(hold.resolveBand({ startRow: 3, endRow: 14 }, { startRow: 5, endRow: 12 }, 1000))
      .toEqual({ startRow: 3, endRow: 14 });
  });

  it('should clamp the filled rows to the dataset', () => {
    const hold = startHold();

    expect(hold.resolveBand({ startRow: 0, endRow: 20 }, { startRow: 1, endRow: 19 }, 21))
      .toEqual({ startRow: 0, endRow: 20 });
  });

  it('should end, and ask for a render, when an attributed scroll follows a draw that resolved a band', () => {
    const hold = startHold();

    hold.resolveBand({ startRow: 0, endRow: 9 }, { startRow: 4, endRow: 12 }, 1000);

    expect(draw(hold, { scrollPosition: 90, attributed: true })).toEqual({ active: false, ended: true });
    expect(draw(hold, { scrollPosition: 90 })).toEqual({ active: false, ended: false });
  });

  it('should end without asking for a render when no draw of the hold resolved a band', () => {
    const hold = startHold();

    expect(draw(hold, { scrollPosition: 90, attributed: true })).toEqual({ active: false, ended: false });
  });

  it('should end when the render epoch or the row count changes, and not restart on that draw', () => {
    const byEpoch = startHold();

    byEpoch.resolveBand({ startRow: 0, endRow: 9 }, { startRow: 4, endRow: 12 }, 1000);

    expect(draw(byEpoch, { scrollPosition: 60, renderEpoch: 2 })).toEqual({ active: false, ended: true });

    const byRows = startHold();

    byRows.resolveBand({ startRow: 0, endRow: 9 }, { startRow: 4, endRow: 12 }, 1000);

    expect(draw(byRows, { scrollPosition: 30, totalRows: 999 })).toEqual({ active: false, ended: true });
  });

  it('should end on a band that does not touch the held one', () => {
    const hold = startHold();

    expect(hold.resolveBand({ startRow: 0, endRow: 9 }, { startRow: 11, endRow: 20 }, 1000)).toBe(null);
    expect(hold.active).toBe(false);
  });

  it('should keep holding on a band that touches the held one', () => {
    const hold = startHold();

    expect(hold.resolveBand({ startRow: 0, endRow: 9 }, { startRow: 10, endRow: 20 }, 1000))
      .toEqual({ startRow: 10 - ROW_BAND_HOLD_MARGIN, endRow: 20 });
    expect(hold.active).toBe(true);
  });

  it('should not hold a grid that may not, and release a band it grew before', () => {
    const hold = startHold();

    hold.resolveBand({ startRow: 0, endRow: 9 }, { startRow: 4, endRow: 12 }, 1000);

    expect(draw(hold, { scrollPosition: 60, allowed: false })).toEqual({ active: false, ended: true });
  });

  it('should keep the husk cap on the instance', () => {
    const hold = new RowBandHold();

    expect(hold.maxHuskRows).toBe(ROW_BAND_HOLD_MAX_HUSK_ROWS);

    hold.maxHuskRows = 12;

    expect(hold.maxHuskRows).toBe(12);
    expect(new RowBandHold().maxHuskRows).toBe(ROW_BAND_HOLD_MAX_HUSK_ROWS);
  });

  it('should resolve no band when no hold is in progress', () => {
    expect(new RowBandHold().resolveBand({ startRow: 0, endRow: 9 }, { startRow: 4, endRow: 12 }, 1000)).toBe(null);
  });
});
