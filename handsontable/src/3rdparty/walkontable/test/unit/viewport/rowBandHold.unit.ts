import {
  ROW_BAND_HOLD_GROW_AHEAD,
  ROW_BAND_HOLD_MAX_ROWS,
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

  it('should unite the held band with the computed one, and grow ahead on the growing side only', () => {
    const hold = startHold();

    expect(hold.resolveBand({ startRow: 0, endRow: 9 }, { startRow: 4, endRow: 12 }, 1000))
      .toEqual({ startRow: 0, endRow: 12 + ROW_BAND_HOLD_GROW_AHEAD });
    expect(hold.resolveBand({ startRow: 20, endRow: 40 }, { startRow: 15, endRow: 24 }, 1000))
      .toEqual({ startRow: 15 - ROW_BAND_HOLD_GROW_AHEAD, endRow: 40 });
    expect(hold.resolveBand({ startRow: 0, endRow: 40 }, { startRow: 10, endRow: 20 }, 1000))
      .toEqual({ startRow: 0, endRow: 40 });
  });

  it('should clamp the growth to the dataset', () => {
    const hold = startHold();

    expect(hold.resolveBand({ startRow: 2, endRow: 9 }, { startRow: 1, endRow: 19 }, 21))
      .toEqual({ startRow: 0, endRow: 20 });
  });

  it('should end, and ask for a fresh band, when an attributed scroll follows a band that grew', () => {
    const hold = startHold();

    hold.resolveBand({ startRow: 0, endRow: 9 }, { startRow: 4, endRow: 12 }, 1000);

    expect(draw(hold, { scrollPosition: 90, attributed: true })).toEqual({ active: false, ended: true });
    expect(draw(hold, { scrollPosition: 90 })).toEqual({ active: false, ended: false });
  });

  it('should end without asking for a fresh band when the held band never differed from the computed one', () => {
    const hold = startHold();

    hold.resolveBand({ startRow: 0, endRow: 9 }, { startRow: 0, endRow: 9 }, 1000);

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
      .toEqual({ startRow: 0, endRow: 20 + ROW_BAND_HOLD_GROW_AHEAD });
  });

  it('should end when the union would pass the cap', () => {
    const hold = startHold();
    const lastHeldRow = ROW_BAND_HOLD_MAX_ROWS - ROW_BAND_HOLD_GROW_AHEAD - 2;

    expect(hold.resolveBand({ startRow: 0, endRow: lastHeldRow }, { startRow: 280, endRow: lastHeldRow + 1 }, 1000))
      .toEqual({ startRow: 0, endRow: ROW_BAND_HOLD_MAX_ROWS - 1 });
    expect(hold.resolveBand(
      { startRow: 0, endRow: ROW_BAND_HOLD_MAX_ROWS - 1 }, { startRow: 290, endRow: ROW_BAND_HOLD_MAX_ROWS }, 1000
    )).toBe(null);
    expect(hold.active).toBe(false);
  });

  it('should not hold a grid that may not, and release a band it grew before', () => {
    const hold = startHold();

    hold.resolveBand({ startRow: 0, endRow: 9 }, { startRow: 4, endRow: 12 }, 1000);

    expect(draw(hold, { scrollPosition: 60, allowed: false })).toEqual({ active: false, ended: true });
  });

  it('should read the cap from the instance', () => {
    const hold = startHold();

    hold.maxRows = 40;

    expect(hold.resolveBand({ startRow: 0, endRow: 30 }, { startRow: 20, endRow: 34 }, 1000))
      .toEqual({ startRow: 0, endRow: 34 + ROW_BAND_HOLD_GROW_AHEAD });
    expect(hold.resolveBand({ startRow: 0, endRow: 38 }, { startRow: 30, endRow: 39 }, 1000)).toBe(null);
  });
});
