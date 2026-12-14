import Handsontable from 'handsontable/base';
import { ManualRowMove, registerPlugin } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(ManualRowMove);

/**
 * A plugin destroyed while it holds a header drag ends that drag, so the next move and release reach no
 * callback of the destroyed plugin.
 */
describe('ManualRowMove – destroyed mid-drag', () => {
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
      data: [['a1'], ['a2'], ['a3'], ['a4']],
      rowHeaders: true,
      manualRowMove: true,
    });
  });

  afterEach(() => {
    window.removeEventListener('error', onError);
    hot?.destroy();
    hot = null;
    container.remove();
  });

  it('should end the drag and leave the next move and release without an error', () => {
    const plugin = hot.getPlugin('manualRowMove');
    const event = new MouseEvent('mousedown', { button: 0, bubbles: true, clientX: 10, clientY: 40 });
    const { documentElement } = hot.rootDocument;

    document.createElement('span').dispatchEvent(event);
    hot.selectRows(1);
    hot.runHooks('beforeOnCellMouseDown', event, hot._createCellCoords(1, -1), document.createElement('th'), {
      row: false, column: false, cell: false,
    });
    documentElement.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 10, clientY: 70 }));

    expect(hot._getDragController().isDragging(plugin)).toBe(true);

    plugin.destroy();

    expect(hot._getDragController().isPressed()).toBe(false);

    documentElement.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 10, clientY: 100 }));
    documentElement.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 10, clientY: 100 }));

    expect(errors).toEqual([]);
  });

  it('should end the drag when the plugin is disabled through updateSettings, and leave the next move and release without an error', () => {
    const plugin = hot.getPlugin('manualRowMove');
    const event = new MouseEvent('mousedown', { button: 0, bubbles: true, clientX: 10, clientY: 40 });
    const { documentElement } = hot.rootDocument;
    const afterRowMove = jest.fn();

    hot.addHook('afterRowMove', afterRowMove);
    document.createElement('span').dispatchEvent(event);
    hot.selectRows(1);
    hot.runHooks('beforeOnCellMouseDown', event, hot._createCellCoords(1, -1), document.createElement('th'), {
      row: false, column: false, cell: false,
    });
    documentElement.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 10, clientY: 70 }));

    expect(hot._getDragController().isDragging(plugin)).toBe(true);

    hot.updateSettings({ manualRowMove: false });

    expect(plugin.enabled).toBe(false);
    expect(hot._getDragController().isPressed()).toBe(false);

    documentElement.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 10, clientY: 100 }));
    documentElement.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 10, clientY: 100 }));

    expect(errors).toEqual([]);
    expect(afterRowMove).not.toHaveBeenCalled();
    expect(hot.getDataAtCol(0)).toEqual(['a1', 'a2', 'a3', 'a4']);
  });
});
