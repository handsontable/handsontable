import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

/**
 * Builds a touch event whose touches are one point.
 *
 * @param {string} type The event type.
 * @param {number} identifier The touch identifier.
 * @param {boolean} isDown Whether the finger is still on the screen.
 * @returns {Event}
 */
function touch(type, identifier, isDown) {
  const event = new Event(type, { bubbles: true, cancelable: true });
  const point = { identifier, clientX: 5, clientY: 5 };

  Object.defineProperty(event, 'changedTouches', { value: [point] });
  Object.defineProperty(event, 'touches', { value: isDown ? [point] : [] });

  return event;
}

describe('Autofill on a touch tap of the fill handle', () => {
  let hot;

  beforeEach(() => {
    window.ontouchstart = null;
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    delete window.ontouchstart;
  });

  it('should end the session of the deferred corner press with the touchend that runs it', () => {
    const container = document.createElement('div');

    document.body.appendChild(container);
    hot = new Handsontable(container, {
      data: Handsontable.helper.createSpreadsheetData(3, 3),
      fillHandle: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.selectCell(0, 0);

    const corner = hot.rootElement.querySelector('.ht_master .wtBorder.corner');
    const pressedDuringCornerPress = [];

    hot.addHook('afterOnCellCornerMouseDown', () => {
      pressedDuringCornerPress.push(hot._getDragController().isPressed());
    });
    corner.dispatchEvent(touch('touchstart', 4, true));
    corner.dispatchEvent(touch('touchend', 4, false));

    expect(pressedDuringCornerPress).toEqual([true]);
    expect(hot._getDragController().isPressed()).toBe(false);
    expect(hot.getPlugin('autofill').mouseDownOnCellCorner).toBe(false);

    container.remove();
  });
});
