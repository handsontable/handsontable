import {
  CELL_POPUP_RANK,
  getCellPopupStackBase,
  getCellPopupStackReserve,
  isInOtherCellPopup,
  onCellPopupStackChange,
  reportCellPopup,
} from '../cellPopupStack';

/**
 * Builds a popup element with a box, since jsdom lays nothing out. The box is read on every call, so a test can
 * move the element by changing it.
 *
 * @param {object} box The box in viewport coordinates.
 * @param {number} box.left The left edge.
 * @param {number} box.top The top edge.
 * @param {number} box.width The width.
 * @param {number} box.height The height.
 * @returns {{ element: HTMLElement, box: object }}
 */
function createPopupElement(box: { left: number, top: number, width: number, height: number }) {
  const element = document.createElement('div');
  const state = { ...box };

  element.getBoundingClientRect = () => ({
    left: state.left,
    top: state.top,
    width: state.width,
    height: state.height,
    right: state.left + state.width,
    bottom: state.top + state.height,
    x: state.left,
    y: state.top,
    toJSON: () => ({}),
  });
  document.body.appendChild(element);

  return { element, box: state };
}

describe('cellPopupStack', () => {
  let owner: object;

  beforeEach(() => {
    owner = {};
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  describe('reportCellPopup', () => {
    it('tells the listeners when a popup opens, and when it closes', () => {
      const listener = jest.fn();
      const { element } = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });

      onCellPopupStackChange(owner, listener);
      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element, cell: { row: 1, col: 1 } });

      expect(listener).toHaveBeenCalledTimes(1);

      reportCellPopup(owner, CELL_POPUP_RANK.validationError, null);

      expect(listener).toHaveBeenCalledTimes(2);
    });

    it('tells no one when a popup is reported again with the same cell and box', () => {
      const listener = jest.fn();
      const { element } = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });
      const popup = { element, cell: { row: 1, col: 1 } };

      onCellPopupStackChange(owner, listener);
      reportCellPopup(owner, CELL_POPUP_RANK.validationError, popup);
      reportCellPopup(owner, CELL_POPUP_RANK.validationError, popup);
      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element, cell: { row: 1, col: 1 } });

      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('tells no one when a popup that was never reported closes', () => {
      const listener = jest.fn();

      onCellPopupStackChange(owner, listener);
      reportCellPopup(owner, CELL_POPUP_RANK.comment, null);

      expect(listener).not.toHaveBeenCalled();
    });

    it('tells the listeners when the popup moves, is resized, or is shown for another cell', () => {
      const listener = jest.fn();
      const { element, box } = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });

      onCellPopupStackChange(owner, listener);
      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element, cell: { row: 1, col: 1 } });

      box.top = 50;
      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element, cell: { row: 1, col: 1 } });

      box.height = 60;
      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element, cell: { row: 1, col: 1 } });

      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element, cell: { row: 2, col: 1 } });

      expect(listener).toHaveBeenCalledTimes(4);
    });

    it('keeps the popups of two grids apart', () => {
      const otherOwner = {};
      const listener = jest.fn();
      const { element } = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });

      onCellPopupStackChange(otherOwner, listener);
      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element, cell: { row: 1, col: 1 } });

      expect(listener).not.toHaveBeenCalled();
      expect(getCellPopupStackBase(otherOwner, CELL_POPUP_RANK.comment, { row: 1, col: 1 })).toBeNull();
    });
  });

  describe('onCellPopupStackChange', () => {
    it('returns a function that removes the listener', () => {
      const listener = jest.fn();
      const { element } = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });
      const unsubscribe = onCellPopupStackChange(owner, listener);

      unsubscribe();
      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element, cell: { row: 1, col: 1 } });

      expect(listener).not.toHaveBeenCalled();
    });
  });

  describe('getCellPopupStackBase', () => {
    it('returns null when no popup is shown', () => {
      expect(getCellPopupStackBase(owner, CELL_POPUP_RANK.comment, { row: 1, col: 1 })).toBeNull();
    });

    it('returns the box of a lower-ranked popup of the same cell', () => {
      const { element } = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });

      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element, cell: { row: 1, col: 1 } });

      expect(getCellPopupStackBase(owner, CELL_POPUP_RANK.comment, { row: 1, col: 1 }))
        .toEqual({ left: 10, top: 20, right: 110, bottom: 50 });
    });

    it('returns the lowest box among the lower-ranked popups of the same cell', () => {
      const formula = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });
      const validation = createPopupElement({ left: 10, top: 54, width: 120, height: 40 });

      const cell = { row: 1, col: 1 };

      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element: validation.element, cell });
      reportCellPopup(owner, CELL_POPUP_RANK.formulaError, { element: formula.element, cell });

      expect(getCellPopupStackBase(owner, CELL_POPUP_RANK.comment, { row: 1, col: 1 }))
        .toEqual({ left: 10, top: 54, right: 130, bottom: 94 });
    });

    it('ignores a hidden popup, a popup of another cell, and a popup of the same or a higher rank', () => {
      const hidden = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });
      const otherCell = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });
      const sameRank = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });
      const higherRank = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });

      hidden.element.hidden = true;
      reportCellPopup(owner, CELL_POPUP_RANK.formulaError, { element: hidden.element, cell: { row: 1, col: 1 } });
      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element: otherCell.element, cell: { row: 2, col: 1 } });

      expect(getCellPopupStackBase(owner, CELL_POPUP_RANK.comment, { row: 1, col: 1 })).toBeNull();

      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element: sameRank.element, cell: { row: 3, col: 3 } });
      reportCellPopup(owner, CELL_POPUP_RANK.comment, { element: higherRank.element, cell: { row: 3, col: 3 } });

      expect(getCellPopupStackBase(owner, CELL_POPUP_RANK.validationError, { row: 3, col: 3 })).toBeNull();
    });

    it('forgets a popup once it is reported closed', () => {
      const { element } = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });

      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element, cell: { row: 1, col: 1 } });
      reportCellPopup(owner, CELL_POPUP_RANK.validationError, null);

      expect(getCellPopupStackBase(owner, CELL_POPUP_RANK.comment, { row: 1, col: 1 })).toBeNull();
    });
  });

  describe('getCellPopupStackReserve', () => {
    it('is 0 when no popup stacks under the asking one', () => {
      expect(getCellPopupStackReserve(owner, CELL_POPUP_RANK.validationError, { row: 1, col: 1 }, 4)).toBe(0);
    });

    it('keeps the minimum height of a higher-ranked popup of the same cell, plus the gap', () => {
      const comment = createPopupElement({ left: 10, top: 60, width: 240, height: 88 });

      reportCellPopup(owner, CELL_POPUP_RANK.comment, {
        element: comment.element, cell: { row: 1, col: 1 }, minHeight: 50,
      });

      expect(getCellPopupStackReserve(owner, CELL_POPUP_RANK.validationError, { row: 1, col: 1 }, 4)).toBe(54);
    });

    it('takes the height of a popup that reports no minimum height', () => {
      const comment = createPopupElement({ left: 10, top: 60, width: 240, height: 88 });

      reportCellPopup(owner, CELL_POPUP_RANK.comment, { element: comment.element, cell: { row: 1, col: 1 } });

      expect(getCellPopupStackReserve(owner, CELL_POPUP_RANK.validationError, { row: 1, col: 1 }, 4)).toBe(92);
    });

    it('adds up every higher-ranked popup of the cell', () => {
      const validation = createPopupElement({ left: 10, top: 40, width: 120, height: 40 });
      const comment = createPopupElement({ left: 10, top: 90, width: 240, height: 88 });
      const cell = { row: 1, col: 1 };

      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element: validation.element, cell, minHeight: 30 });
      reportCellPopup(owner, CELL_POPUP_RANK.comment, { element: comment.element, cell, minHeight: 50 });

      expect(getCellPopupStackReserve(owner, CELL_POPUP_RANK.formulaError, cell, 4)).toBe(88);
    });

    it('ignores a hidden popup, a popup of another cell, and a popup of the same or a lower rank', () => {
      const hidden = createPopupElement({ left: 10, top: 60, width: 240, height: 88 });
      const otherCell = createPopupElement({ left: 10, top: 60, width: 240, height: 88 });
      const lower = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });

      hidden.element.hidden = true;
      reportCellPopup(owner, CELL_POPUP_RANK.comment, {
        element: hidden.element, cell: { row: 1, col: 1 }, minHeight: 50,
      });
      reportCellPopup(owner, CELL_POPUP_RANK.formulaError, { element: lower.element, cell: { row: 1, col: 1 } });

      expect(getCellPopupStackReserve(owner, CELL_POPUP_RANK.validationError, { row: 1, col: 1 }, 4)).toBe(0);

      reportCellPopup(owner, CELL_POPUP_RANK.comment, {
        element: otherCell.element, cell: { row: 2, col: 1 }, minHeight: 50,
      });

      expect(getCellPopupStackReserve(owner, CELL_POPUP_RANK.validationError, { row: 1, col: 1 }, 4)).toBe(0);
    });

    it('tells the listeners when only the minimum height of a popup changes', () => {
      const comment = createPopupElement({ left: 10, top: 60, width: 240, height: 88 });
      const listener = jest.fn();

      reportCellPopup(owner, CELL_POPUP_RANK.comment, {
        element: comment.element, cell: { row: 1, col: 1 }, minHeight: 50,
      });
      onCellPopupStackChange(owner, listener);
      reportCellPopup(owner, CELL_POPUP_RANK.comment, {
        element: comment.element, cell: { row: 1, col: 1 }, minHeight: 40,
      });

      expect(listener).toHaveBeenCalledTimes(1);
    });
  });

  describe('isInOtherCellPopup', () => {
    it('finds an element inside another shown popup of the same cell', () => {
      const { element } = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });
      const child = document.createElement('span');

      element.appendChild(child);
      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element, cell: { row: 1, col: 1 } });

      expect(isInOtherCellPopup(owner, CELL_POPUP_RANK.comment, { row: 1, col: 1 }, child)).toBe(true);
      expect(isInOtherCellPopup(owner, CELL_POPUP_RANK.comment, { row: 1, col: 1 }, element)).toBe(true);
    });

    it('does not count the asking popup itself, a popup of another cell, or an element outside every popup', () => {
      const { element } = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });
      const child = document.createElement('span');
      const elsewhere = document.createElement('div');

      element.appendChild(child);
      document.body.appendChild(elsewhere);
      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element, cell: { row: 1, col: 1 } });

      expect(isInOtherCellPopup(owner, CELL_POPUP_RANK.validationError, { row: 1, col: 1 }, child)).toBe(false);
      expect(isInOtherCellPopup(owner, CELL_POPUP_RANK.comment, { row: 2, col: 1 }, child)).toBe(false);
      expect(isInOtherCellPopup(owner, CELL_POPUP_RANK.comment, { row: 1, col: 1 }, elsewhere)).toBe(false);
    });

    it('does not count a popup that is reported but hidden', () => {
      const { element } = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });
      const child = document.createElement('span');

      element.appendChild(child);
      element.hidden = true;
      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element, cell: { row: 1, col: 1 } });

      expect(isInOtherCellPopup(owner, CELL_POPUP_RANK.comment, { row: 1, col: 1 }, child)).toBe(false);
    });

    it('answers false for no cell, no target, a target that is not a node, or a grid with no popups', () => {
      const { element } = createPopupElement({ left: 10, top: 20, width: 100, height: 30 });

      reportCellPopup(owner, CELL_POPUP_RANK.validationError, { element, cell: { row: 1, col: 1 } });

      expect(isInOtherCellPopup(owner, CELL_POPUP_RANK.comment, null, element)).toBe(false);
      expect(isInOtherCellPopup(owner, CELL_POPUP_RANK.comment, { row: 1, col: 1 }, null)).toBe(false);
      expect(isInOtherCellPopup(owner, CELL_POPUP_RANK.comment, { row: 1, col: 1 }, window)).toBe(false);
      expect(isInOtherCellPopup({}, CELL_POPUP_RANK.comment, { row: 1, col: 1 }, element)).toBe(false);
    });
  });
});
