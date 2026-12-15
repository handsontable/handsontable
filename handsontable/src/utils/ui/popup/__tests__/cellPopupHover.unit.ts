import {
  CELL_POPUP_HOVER_DELAY,
  cancelCellPopupHover,
  isCellPopupHoverPending,
  scheduleCellPopupHover,
} from '../cellPopupHover';
import { CELL_POPUP_RANK } from '../cellPopupController';

const ERROR = CELL_POPUP_RANK.validationError;
const COMMENT = CELL_POPUP_RANK.comment;
const CELL = { row: 1, col: 2 };

describe('cellPopupHover', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('opens a popup alone after the default delay', () => {
    const owner = {};
    const open = jest.fn();

    scheduleCellPopupHover(owner, 'open', ERROR, CELL, open);
    jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY - 1);

    expect(open).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);

    expect(open).toHaveBeenCalledTimes(1);
    expect(CELL_POPUP_HOVER_DELAY).toBe(250);
  });

  it('opens a popup alone after the pace it sets', () => {
    const owner = {};
    const open = jest.fn();

    scheduleCellPopupHover(owner, 'open', COMMENT, CELL, open, 600);
    jest.advanceTimersByTime(599);

    expect(open).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);

    expect(open).toHaveBeenCalledTimes(1);
  });

  it('opens the popups of one cell together, at the pace a member sets, in rank order and in one timer', () => {
    const owner = {};
    const order: string[] = [];

    scheduleCellPopupHover(owner, 'open', COMMENT, CELL, () => order.push('comment'), 600);
    scheduleCellPopupHover(owner, 'open', ERROR, CELL, () => order.push('error'));

    expect(jest.getTimerCount()).toBe(1);

    jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);

    expect(order).toEqual([]);

    jest.advanceTimersByTime(600 - CELL_POPUP_HOVER_DELAY);

    expect(order).toEqual(['error', 'comment']);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('follows a pace shorter than the default, so an error popup opens with a quicker comment', () => {
    const owner = {};
    const error = jest.fn();
    const comment = jest.fn();

    scheduleCellPopupHover(owner, 'open', ERROR, CELL, error);
    scheduleCellPopupHover(owner, 'open', COMMENT, CELL, comment, 100);
    jest.advanceTimersByTime(100);

    expect(error).toHaveBeenCalledTimes(1);
    expect(comment).toHaveBeenCalledTimes(1);
  });

  it('does not start the timer again when a member asks again for the same cell', () => {
    const owner = {};
    const open = jest.fn();

    scheduleCellPopupHover(owner, 'open', ERROR, CELL, open);
    jest.advanceTimersByTime(200);
    scheduleCellPopupHover(owner, 'open', ERROR, { ...CELL }, open);
    jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY - 200);

    expect(open).toHaveBeenCalledTimes(1);
  });

  it('drops the pending open of every member when an open for another cell arrives', () => {
    const owner = {};
    const first = jest.fn();
    const second = jest.fn();

    scheduleCellPopupHover(owner, 'open', COMMENT, CELL, first, 300);
    scheduleCellPopupHover(owner, 'open', ERROR, { row: 4, col: 4 }, second);
    jest.advanceTimersByTime(1000);

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('closes the members of the stack together, whichever asked first, after the default delay', () => {
    const owner = {};
    const order: string[] = [];

    scheduleCellPopupHover(owner, 'close', ERROR, null, () => order.push('error'));
    jest.advanceTimersByTime(10);
    scheduleCellPopupHover(owner, 'close', COMMENT, null, () => order.push('comment'));

    expect(jest.getTimerCount()).toBe(1);

    jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY - 10);

    expect(order).toEqual(['error', 'comment']);
  });

  it('keeps the other member when one member cancels, and drops the timer with the last one', () => {
    const owner = {};
    const error = jest.fn();
    const comment = jest.fn();

    scheduleCellPopupHover(owner, 'open', ERROR, CELL, error);
    scheduleCellPopupHover(owner, 'open', COMMENT, CELL, comment, 600);
    cancelCellPopupHover(owner, 'open', COMMENT);

    expect(isCellPopupHoverPending(owner, 'open', COMMENT)).toBe(false);
    expect(isCellPopupHoverPending(owner, 'open', ERROR)).toBe(true);

    jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);

    expect(error).toHaveBeenCalledTimes(1);
    expect(comment).not.toHaveBeenCalled();

    scheduleCellPopupHover(owner, 'close', ERROR, null, error);
    cancelCellPopupHover(owner, 'close', ERROR);

    expect(jest.getTimerCount()).toBe(0);
  });

  it('waits the new pace when a member changes it', () => {
    const owner = {};
    const open = jest.fn();

    scheduleCellPopupHover(owner, 'open', COMMENT, CELL, open, 600);
    scheduleCellPopupHover(owner, 'open', COMMENT, CELL, open, 300);
    jest.advanceTimersByTime(300);

    expect(open).toHaveBeenCalledTimes(1);
  });

  it('keeps the steps of two grids apart', () => {
    const first = jest.fn();
    const second = jest.fn();

    scheduleCellPopupHover({}, 'open', ERROR, CELL, first);
    scheduleCellPopupHover({}, 'open', ERROR, { row: 9, col: 9 }, second);
    jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);

    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('starts the timer through the grid\'s `_registerTimeout()`, so a destroyed grid clears it', () => {
    const registerTimeout = jest.fn((callback: () => void, delay?: number) => setTimeout(callback, delay));
    const owner = { _registerTimeout: registerTimeout };
    const open = jest.fn();

    scheduleCellPopupHover(owner, 'open', ERROR, CELL, open);

    expect(registerTimeout).toHaveBeenCalledWith(expect.any(Function), CELL_POPUP_HOVER_DELAY);

    jest.advanceTimersByTime(CELL_POPUP_HOVER_DELAY);

    expect(open).toHaveBeenCalledTimes(1);
  });
});
