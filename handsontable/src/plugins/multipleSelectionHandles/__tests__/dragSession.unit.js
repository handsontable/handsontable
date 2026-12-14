import Handsontable from '../../../base';
import { registerPlugin } from '../../registry';
import { MultipleSelectionHandles } from '../multipleSelectionHandles';
import { setBrowserMeta, setPlatformMeta } from '../../../helpers/browser';
import { patchConsoleErrors } from '../../../../test/__mocks__/cssPolyfill';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

const ANDROID_UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36';

/**
 * The touch handle drag runs as one drag controller session per gesture. These cases dispatch real touch events
 * on the handle hit areas and read the session through the controller.
 */
describe('MultipleSelectionHandles drag session', () => {
  let container;
  let hot;
  let topHitArea;
  let bottomHitArea;

  beforeAll(() => {
    patchConsoleErrors();
    registerPlugin(MultipleSelectionHandles);
  });

  beforeEach(() => {
    setBrowserMeta({ userAgent: ANDROID_UA, vendor: '' });
    setPlatformMeta({ platform: 'Linux armv8l' });
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      data: Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => 'x')),
      licenseKey: TEST_LICENSE_KEY,
    });
    hot.selectCell(1, 1, 2, 2);

    topHitArea = document.createElement('div');
    topHitArea.className = 'topSelectionHandle-HitArea';
    bottomHitArea = document.createElement('div');
    bottomHitArea.className = 'bottomSelectionHandle-HitArea';
    hot.rootElement.append(topHitArea, bottomHitArea);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
    setBrowserMeta();
    setPlatformMeta();
  });

  /**
   * Builds a touch point.
   *
   * @param {number} identifier The `Touch.identifier`.
   * @param {number} clientY The vertical position.
   * @returns {object}
   */
  function point(identifier, clientY = 0) {
    return { identifier, clientX: 0, clientY };
  }

  /**
   * Dispatches a touch event on an element.
   *
   * @param {Element} target The element.
   * @param {string} type The event type.
   * @param {Array} changedTouches The fingers the event is about.
   * @param {Array} touches The fingers still on the screen.
   */
  function dispatchTouch(target, type, changedTouches, touches) {
    const event = new Event(type, { bubbles: true, cancelable: true });

    Object.defineProperty(event, 'changedTouches', { value: changedTouches });
    Object.defineProperty(event, 'touches', { value: touches });
    target.dispatchEvent(event);
  }

  /**
   * @returns {object} The plugin.
   */
  function plugin() {
    return hot.getPlugin('multipleSelectionHandles');
  }

  /**
   * @returns {object} The grid's drag controller.
   */
  function controller() {
    return hot._getDragController();
  }

  /**
   * @returns {Array} The selected ranges as `[fromRow, fromCol, toRow, toCol]`.
   */
  function selection() {
    return hot.getSelected();
  }

  /**
   * Presses the bottom handle with finger 1 and drags it past the tap range.
   */
  function dragBottomHandle() {
    dispatchTouch(bottomHitArea, 'touchstart', [point(1)], [point(1)]);
    dispatchTouch(bottomHitArea, 'touchmove', [point(1, 40)], [point(1, 40)]);
  }

  it('should press one session for the first finger on a handle', () => {
    expect(plugin().enabled).toBe(true);

    dispatchTouch(bottomHitArea, 'touchstart', [point(1)], [point(1)]);

    expect(controller().isPressed(plugin())).toBe(true);
    expect(plugin().isDraggedBy(1)).toBe(true);
  });

  it('should end the gesture and keep the range when Escape cancels it mid-drag', () => {
    dragBottomHandle();

    const selected = selection();

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(controller().isPressed(plugin())).toBe(false);
    expect(plugin().isDragged()).toBe(false);

    dispatchTouch(bottomHitArea, 'touchmove', [point(1, 200)], [point(1, 200)]);

    expect(selection()).toEqual(selected);
  });

  it('should end the gesture when the window loses the focus mid-drag', () => {
    dragBottomHandle();
    hot.rootWindow.dispatchEvent(new FocusEvent('blur'));

    expect(controller().isPressed(plugin())).toBe(false);
    expect(plugin().isDragged()).toBe(false);
  });

  it('should end the gesture when the data is loaded mid-drag', () => {
    dragBottomHandle();
    hot.loadData(Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => 'y')));

    expect(controller().isPressed(plugin())).toBe(false);
    expect(plugin().isDragged()).toBe(false);
  });

  it('should let a second finger join the running session and release it when the last finger lifts', () => {
    dragBottomHandle();
    dispatchTouch(topHitArea, 'touchstart', [point(2)], [point(1, 40), point(2)]);

    expect(controller().isPressed(plugin())).toBe(true);
    expect(plugin().isDraggedBy(1)).toBe(true);
    expect(plugin().isDraggedBy(2)).toBe(true);

    dispatchTouch(bottomHitArea, 'touchend', [point(1, 40)], [point(2)]);

    expect(controller().isPressed(plugin())).toBe(true);
    expect(plugin().isDraggedBy(2)).toBe(true);

    dispatchTouch(topHitArea, 'touchend', [point(2)], []);

    expect(controller().isPressed(plugin())).toBe(false);
    expect(plugin().isDragged()).toBe(false);

    dispatchTouch(bottomHitArea, 'touchstart', [point(1)], [point(1)]);

    expect(controller().isPressed(plugin())).toBe(true);
  });

  it('should end the session with a cancel when the last finger is a later one and the browser cancels it', () => {
    dragBottomHandle();
    dispatchTouch(topHitArea, 'touchstart', [point(2)], [point(1, 40), point(2)]);
    dispatchTouch(bottomHitArea, 'touchend', [point(1, 40)], [point(2)]);
    dispatchTouch(topHitArea, 'touchcancel', [point(2)], []);

    expect(controller().isPressed(plugin())).toBe(false);
    expect(plugin().isDragged()).toBe(false);
  });

  it('should keep the second finger dragging when the browser cancels the first finger only', () => {
    dragBottomHandle();
    dispatchTouch(topHitArea, 'touchstart', [point(2)], [point(1, 40), point(2)]);
    dispatchTouch(bottomHitArea, 'touchcancel', [point(1, 40)], [point(2)]);

    expect(plugin().isDraggedBy(1)).toBe(false);
    expect(plugin().isDraggedBy(2)).toBe(true);
    expect(controller().isPressed(plugin())).toBe(true);

    dispatchTouch(topHitArea, 'touchmove', [point(2, 40)], [point(2, 40)]);

    expect(controller().isDragging(plugin())).toBe(true);

    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(controller().isPressed(plugin())).toBe(false);
    expect(plugin().isDragged()).toBe(false);
  });

  it('should not let a later touchcancel of the lifted first finger end the second finger\'s drag', () => {
    dragBottomHandle();
    dispatchTouch(topHitArea, 'touchstart', [point(2)], [point(1, 40), point(2)]);
    dispatchTouch(bottomHitArea, 'touchend', [point(1, 40)], [point(2)]);
    dispatchTouch(container, 'touchcancel', [point(1)], [point(2)]);

    expect(plugin().isDraggedBy(2)).toBe(true);
    expect(controller().isPressed(plugin())).toBe(true);
  });

  it('should cancel the session when the plugin is disabled mid-drag', () => {
    dragBottomHandle();
    plugin().disablePlugin();

    expect(controller().isPressed()).toBe(false);
    expect(plugin().isDragged()).toBe(false);
  });

  it('should cancel the session when the plugin is destroyed mid-drag', () => {
    const multipleSelectionHandles = plugin();

    dragBottomHandle();
    multipleSelectionHandles.destroy();

    expect(controller().isPressed()).toBe(false);
  });
});
