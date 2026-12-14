import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

/**
 * The fill handle starts a gesture for the primary button only: a middle press must not mark the corner as
 * pressed, so its release fills nothing.
 */
describe('Autofill corner press buttons', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      data: Handsontable.helper.createSpreadsheetData(5, 5),
      fillHandle: true,
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.selectCell(0, 0);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  it('should start no gesture and fill nothing on a middle press of the fill handle', () => {
    const plugin = hot.getPlugin('autofill');
    const fillIn = jest.spyOn(plugin, 'fillIn');

    hot.runHooks('afterOnCellCornerMouseDown', new MouseEvent('mousedown', {
      bubbles: true, cancelable: true, button: 1,
    }));

    expect(plugin.mouseDownOnCellCorner).toBe(false);
    expect(hot._getDragController().isPressed(plugin)).toBe(false);

    document.documentElement.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 1 }));

    expect(fillIn).not.toHaveBeenCalled();
  });

  it('should start the gesture on a primary press of the fill handle', () => {
    const plugin = hot.getPlugin('autofill');

    hot.runHooks('afterOnCellCornerMouseDown', new MouseEvent('mousedown', {
      bubbles: true, cancelable: true, button: 0,
    }));

    expect(plugin.mouseDownOnCellCorner).toBe(true);
    expect(hot._getDragController().isPressed(plugin)).toBe(true);
  });
});
