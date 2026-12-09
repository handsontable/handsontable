import { getLeadCellPopup, onLeadCellPopupChange, setLeadCellPopup } from '../leadCellPopup';

/**
 * Makes an element that reports a box.
 *
 * @param {object} box The box.
 * @returns {HTMLElement}
 */
function createElement(box: { left: number; top: number; width: number; height: number }): HTMLElement {
  const element = document.createElement('div');

  element.getBoundingClientRect = () => ({
    ...box,
    right: box.left + box.width,
    bottom: box.top + box.height,
    x: box.left,
    y: box.top,
    toJSON() {},
  });

  return element;
}

describe('leadCellPopup', () => {
  it('reports the lead popup per grid, and only for its cell when a cell is asked for', () => {
    const owner = {};
    const other = {};
    const element = createElement({ left: 10, top: 20, width: 100, height: 40 });

    setLeadCellPopup(owner, { element, cell: { row: 1, col: 2 } });

    expect(getLeadCellPopup(owner)?.element).toBe(element);
    expect(getLeadCellPopup(owner, { row: 1, col: 2 })?.element).toBe(element);
    expect(getLeadCellPopup(owner, { row: 0, col: 2 })).toBeNull();
    expect(getLeadCellPopup(other)).toBeNull();

    setLeadCellPopup(owner, null);

    expect(getLeadCellPopup(owner)).toBeNull();
  });

  it('tells the listeners when the popup opens, moves or closes, and not when nothing changed', () => {
    const owner = {};
    const box = { left: 10, top: 20, width: 100, height: 40 };
    const element = createElement(box);
    const listener = jest.fn();
    const remove = onLeadCellPopupChange(owner, listener);

    setLeadCellPopup(owner, { element, cell: { row: 0, col: 0 } });
    setLeadCellPopup(owner, { element, cell: { row: 0, col: 0 } });

    expect(listener).toHaveBeenCalledTimes(1);

    box.top = 30;
    setLeadCellPopup(owner, { element, cell: { row: 0, col: 0 } });

    expect(listener).toHaveBeenCalledTimes(2);

    setLeadCellPopup(owner, null);
    setLeadCellPopup(owner, null);

    expect(listener).toHaveBeenCalledTimes(3);

    remove();
    setLeadCellPopup(owner, { element, cell: { row: 0, col: 0 } });

    expect(listener).toHaveBeenCalledTimes(3);
  });
});
