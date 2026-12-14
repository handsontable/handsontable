import Handsontable from 'handsontable/base';
import { ManualColumnMove, registerPlugin } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(ManualColumnMove);

/**
 * A plugin destroyed while it holds a header drag ends that drag, so the next move and release reach no
 * callback of the destroyed plugin.
 */
describe('ManualColumnMove – destroyed mid-drag', () => {
  let container;
  let hot;
  let errors;

  /**
   * Records an error a listener threw.
   *
   * @param {ErrorEvent} event The error event.
   */
  function onError(event) {
    errors.push(event.error);
    event.preventDefault();
  }

  beforeEach(() => {
    errors = [];
    window.addEventListener('error', onError);
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      licenseKey: TEST_LICENSE_KEY,
      data: [['a1', 'b1', 'c1', 'd1']],
      colHeaders: true,
      manualColumnMove: true,
    });
  });

  afterEach(() => {
    window.removeEventListener('error', onError);
    hot?.destroy();
    hot = null;
    container.remove();
  });

  it('should end the drag and leave the next move and release without an error', () => {
    const plugin = hot.getPlugin('manualColumnMove');
    const event = new MouseEvent('mousedown', { button: 0, bubbles: true, clientX: 100, clientY: 10 });
    const { documentElement } = hot.rootDocument;

    document.createElement('span').dispatchEvent(event);
    hot.selectColumns(1);
    hot.runHooks('beforeOnCellMouseDown', event, hot._createCellCoords(-1, 1), document.createElement('th'), {
      row: false, column: false, cell: false,
    });
    documentElement.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 130, clientY: 10 }));

    expect(hot._getDragController().isDragging(plugin)).toBe(true);

    plugin.destroy();

    expect(hot._getDragController().isPressed()).toBe(false);

    documentElement.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 160, clientY: 10 }));
    documentElement.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 160, clientY: 10 }));

    expect(errors).toEqual([]);
  });
});
