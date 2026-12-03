import Handsontable from '../../index';
import { TEST_LICENSE_KEY } from '../../../test/helpers/licenseKey';
import { createDragController, type DragController, type DragControllerHost, type DragOptions } from '../index';

type ListenerKey = string;

/**
 * Builds a mouse event of the given type.
 *
 * @param {string} type The event type.
 * @param {object} init The event init.
 * @returns {MouseEvent}
 */
function mouse(type: string, init: MouseEventInit = {}): MouseEvent {
  return new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, ...init });
}

/**
 * Builds a pointer event of the given type. jsdom may lack `PointerEvent`, so the pointer fields are
 * defined on a mouse event then.
 *
 * @param {string} type The event type.
 * @param {object} init The event init.
 * @returns {PointerEvent}
 */
function pointer(type: string, init: PointerEventInit = {}): PointerEvent {
  const full = {
    bubbles: true, cancelable: true, button: 0, pointerId: 1, isPrimary: true, pointerType: 'mouse', ...init,
  };

  if (typeof window.PointerEvent === 'function') {
    return new window.PointerEvent(type, full);
  }

  const event = new MouseEvent(type, full);

  Object.defineProperty(event, 'pointerId', { value: full.pointerId });
  Object.defineProperty(event, 'isPrimary', { value: full.isPrimary });
  Object.defineProperty(event, 'pointerType', { value: full.pointerType });

  return event as PointerEvent;
}

/**
 * Builds a touch event whose changed touches are the given points.
 *
 * @param {string} type The event type.
 * @param {Array} touches The changed touches.
 * @returns {TouchEvent}
 */
function touch(type: string, touches: Array<{ identifier: number; clientX: number; clientY: number }>): TouchEvent {
  const event = new Event(type, { bubbles: true, cancelable: true });

  Object.defineProperty(event, 'changedTouches', { value: touches });

  return event as TouchEvent;
}

describe('DragController', () => {
  let target: HTMLElement;
  let portal: HTMLElement;
  let outside: HTMLElement;
  let controller: DragController;
  let dragToScroll: { enabled: boolean; isListening: jest.Mock; unlisten: jest.Mock };
  let active: Map<ListenerKey, number>;
  let addSpy: jest.SpyInstance;
  let removeSpy: jest.SpyInstance;
  const listenerIds = new WeakMap<object, number>();
  let nextListenerId = 0;

  /**
   * Gives an object a stable id for the listener bookkeeping.
   *
   * @param {object} value The object.
   * @returns {number}
   */
  function idOf(value: object): number {
    if (!listenerIds.has(value)) {
      nextListenerId += 1;
      listenerIds.set(value, nextListenerId);
    }

    return listenerIds.get(value)!;
  }

  /**
   * Builds the key of one registered listener.
   *
   * @param {EventTarget} eventTarget The target.
   * @param {string} type The event type.
   * @param {Function} listener The listener.
   * @param {boolean|object} options The options.
   * @returns {string}
   */
  function keyOf(eventTarget: EventTarget, type: string, listener: unknown, options: unknown): ListenerKey {
    const capture = typeof options === 'boolean' ? options : !!(options as AddEventListenerOptions)?.capture;

    return `${idOf(eventTarget)}|${type}|${idOf(listener as object)}|${capture}`;
  }

  /**
   * Counts the listeners added and not removed since the spies were installed.
   *
   * @returns {number}
   */
  function countActiveListeners(): number {
    return Array.from(active.values()).reduce((sum, count) => sum + count, 0);
  }

  /**
   * Builds the controller options with spies for every callback.
   *
   * @param {object} overrides Options to set.
   * @returns {object}
   */
  function makeOptions(overrides: Partial<DragOptions> = {}) {
    return {
      owner: {},
      onStart: jest.fn(),
      onMove: jest.fn(),
      onRelease: jest.fn(),
      onClick: jest.fn(),
      onCancel: jest.fn(),
      ...overrides,
    };
  }

  /**
   * Presses the target with the primary mouse button and moves past a zero threshold.
   *
   * @param {object} options The drag options.
   */
  function startMouseDrag(options: DragOptions) {
    const pressEvent = mouse('mousedown', { clientX: 10, clientY: 10 });

    target.dispatchEvent(pressEvent);
    controller.press(pressEvent, options);
    target.dispatchEvent(mouse('mousemove', { clientX: 20, clientY: 10 }));
  }

  beforeEach(() => {
    target = document.createElement('div');
    portal = document.createElement('div');
    outside = document.createElement('div');
    document.body.append(target, portal, outside);
    dragToScroll = {
      enabled: true,
      isListening: jest.fn(() => true),
      unlisten: jest.fn(),
    };

    const host: DragControllerHost = {
      rootDocument: document,
      rootWindow: window,
      rootElement: target,
      rootWrapperElement: target,
      rootPortalElement: portal,
      getPlugin: jest.fn(() => dragToScroll) as unknown as DragControllerHost['getPlugin'],
    };

    active = new Map();

    const originalAdd = EventTarget.prototype.addEventListener;
    const originalRemove = EventTarget.prototype.removeEventListener;

    addSpy = jest.spyOn(EventTarget.prototype, 'addEventListener').mockImplementation(
      function(this: EventTarget, type, listener, options) {
        const key = keyOf(this, type, listener, options);

        active.set(key, 1);

        return originalAdd.call(this, type, listener, options);
      });
    removeSpy = jest.spyOn(EventTarget.prototype, 'removeEventListener').mockImplementation(
      function(this: EventTarget, type, listener, options) {
        active.delete(keyOf(this, type, listener, options));

        return originalRemove.call(this, type, listener, options);
      });

    controller = createDragController(host);
  });

  afterEach(() => {
    controller.destroy();
    addSpy.mockRestore();
    removeSpy.mockRestore();
    target.remove();
    portal.remove();
    outside.remove();
  });

  describe('press', () => {
    it('should start no session for a secondary mouse button', () => {
      const options = makeOptions();

      expect(controller.press(mouse('mousedown', { button: 2 }), options)).toBeNull();
      expect(controller.isPressed()).toBe(false);
    });

    it('should start no session for a pointer that is not the primary one', () => {
      expect(controller.press(pointer('pointerdown', { isPrimary: false }), makeOptions())).toBeNull();
      expect(controller.press(pointer('pointerdown', { button: 1 }), makeOptions())).toBeNull();
      expect(controller.isPressed()).toBe(false);
    });

    it('should leave a running session alone on a secondary press', () => {
      const options = makeOptions();

      startMouseDrag(options);
      controller.press(mouse('mousedown', { button: 2 }), makeOptions());

      expect(controller.isDragging(options.owner)).toBe(true);
      expect(options.onCancel).not.toHaveBeenCalled();
    });
  });

  describe('threshold', () => {
    it('should report a click for a release before the threshold', () => {
      const options = makeOptions({ threshold: 5 });

      controller.press(mouse('mousedown', { clientX: 10, clientY: 10 }), options);
      target.dispatchEvent(mouse('mousemove', { clientX: 13, clientY: 13 }));
      target.dispatchEvent(mouse('mouseup', { clientX: 13, clientY: 13 }));

      expect(options.onStart).not.toHaveBeenCalled();
      expect(options.onMove).not.toHaveBeenCalled();
      expect(options.onRelease).not.toHaveBeenCalled();
      expect(options.onClick).toHaveBeenCalledTimes(1);
    });

    it('should start, move and release once the pointer passed the threshold', () => {
      const calls: string[] = [];
      const options = makeOptions({
        threshold: 5,
        onStart: () => calls.push('start'),
        onMove: () => calls.push('move'),
        onRelease: () => calls.push('release'),
      });

      controller.press(mouse('mousedown', { clientX: 10, clientY: 10 }), options);
      target.dispatchEvent(mouse('mousemove', { clientX: 14, clientY: 14 }));
      target.dispatchEvent(mouse('mousemove', { clientX: 30, clientY: 14 }));
      target.dispatchEvent(mouse('mouseup', { clientX: 30, clientY: 14 }));

      expect(calls).toEqual(['start', 'move', 'move', 'release']);
      expect(options.onClick).not.toHaveBeenCalled();
    });

    it('should report every move before the threshold to onPressMove, and none after it', () => {
      const calls: string[] = [];
      const options = makeOptions({
        threshold: 5,
        onPressMove: event => calls.push(`press ${(event as MouseEvent).clientX}`),
        onStart: () => calls.push('start'),
        onMove: () => calls.push('move'),
      });

      controller.press(mouse('mousedown', { clientX: 10, clientY: 10 }), options);
      target.dispatchEvent(mouse('mousemove', { clientX: 11, clientY: 10 }));
      target.dispatchEvent(mouse('mousemove', { clientX: 13, clientY: 10 }));
      target.dispatchEvent(mouse('mousemove', { clientX: 20, clientY: 10 }));
      target.dispatchEvent(mouse('mousemove', { clientX: 12, clientY: 10 }));
      target.dispatchEvent(mouse('mouseup', { clientX: 12, clientY: 10 }));

      expect(calls).toEqual(['press 11', 'press 13', 'start', 'move', 'move']);
    });

    it('should not report a move to onPressMove after a cancel of the press', () => {
      const options = makeOptions({ threshold: 5, onPressMove: jest.fn() });

      controller.press(mouse('mousedown', { clientX: 10, clientY: 10 }), options);
      target.dispatchEvent(mouse('mousemove', { clientX: 11, clientY: 10 }));
      controller.cancel();
      target.dispatchEvent(mouse('mousemove', { clientX: 12, clientY: 10 }));

      expect(options.onPressMove).toHaveBeenCalledTimes(1);
      expect(controller.isPressCancelled()).toBe(true);
    });

    it('should not report a move to onPressMove when the threshold function cancelled the session', () => {
      const options = makeOptions({
        threshold: () => {
          controller.cancel();

          return false;
        },
        onPressMove: jest.fn(),
      });

      controller.press(mouse('mousedown', { clientX: 10, clientY: 10 }), options);
      target.dispatchEvent(mouse('mousemove', { clientX: 11, clientY: 10 }));

      expect(options.onPressMove).not.toHaveBeenCalled();
    });

    it('should start the drag on the first move with a zero threshold', () => {
      const options = makeOptions();

      controller.press(mouse('mousedown', { clientX: 10, clientY: 10 }), options);

      expect(controller.isDragging()).toBe(false);

      target.dispatchEvent(mouse('mousemove', { clientX: 10, clientY: 10 }));

      expect(options.onStart).toHaveBeenCalledTimes(1);
      expect(controller.isDragging()).toBe(true);
    });

    it('should ask a threshold function with the distance from the press point on each axis', () => {
      const threshold = jest.fn((dx: number) => dx >= 4);
      const options = makeOptions({ threshold });

      controller.press(mouse('mousedown', { clientX: 10, clientY: 10 }), options);
      target.dispatchEvent(mouse('mousemove', { clientX: 13, clientY: 40 }));

      expect(threshold).toHaveBeenLastCalledWith(3, 30);
      expect(options.onStart).not.toHaveBeenCalled();

      target.dispatchEvent(mouse('mousemove', { clientX: 14, clientY: 10 }));

      expect(threshold).toHaveBeenLastCalledWith(4, 0);
      expect(options.onStart).toHaveBeenCalledTimes(1);
      expect(controller.isDragging()).toBe(true);

      target.dispatchEvent(mouse('mousemove', { clientX: 0, clientY: 10 }));

      expect(threshold).toHaveBeenCalledTimes(2);
      expect(options.onMove).toHaveBeenCalledTimes(2);
    });

    it('should start nothing when a threshold function cancelled the session', () => {
      const options = makeOptions({
        threshold: () => {
          controller.cancel();

          return true;
        },
      });

      controller.press(mouse('mousedown'), options);
      target.dispatchEvent(mouse('mousemove'));

      expect(options.onCancel).toHaveBeenCalledWith('api');
      expect(options.onStart).not.toHaveBeenCalled();
      expect(options.onMove).not.toHaveBeenCalled();
    });

    it('should not report a move when onStart cancelled the drag', () => {
      const options = makeOptions({ onStart: () => controller.cancel() });

      startMouseDrag(options);

      expect(options.onCancel).toHaveBeenCalledWith('api');
      expect(options.onMove).not.toHaveBeenCalled();
    });

    it('should ignore the release of another mouse button', () => {
      const options = makeOptions();

      startMouseDrag(options);
      target.dispatchEvent(mouse('mouseup', { button: 2 }));

      expect(options.onRelease).not.toHaveBeenCalled();
      expect(controller.isDragging()).toBe(true);
    });
  });

  describe('pointer and touch input', () => {
    it('should follow only the pointer that pressed', () => {
      const options = makeOptions();

      controller.press(pointer('pointerdown', { pointerId: 1 }), options);
      target.dispatchEvent(pointer('pointermove', { pointerId: 2 }));
      target.dispatchEvent(pointer('pointerup', { pointerId: 2 }));

      expect(options.onStart).not.toHaveBeenCalled();
      expect(controller.isPressed()).toBe(true);

      target.dispatchEvent(pointer('pointermove', { pointerId: 1 }));
      target.dispatchEvent(pointer('pointerup', { pointerId: 1 }));

      expect(options.onStart).toHaveBeenCalledTimes(1);
      expect(options.onRelease).toHaveBeenCalledTimes(1);
    });

    it('should not react to mouse events in a pointer session', () => {
      const options = makeOptions();

      controller.press(pointer('pointerdown'), options);
      target.dispatchEvent(mouse('mousemove'));
      target.dispatchEvent(mouse('mouseup'));

      expect(options.onStart).not.toHaveBeenCalled();
      expect(controller.isPressed()).toBe(true);
    });

    it('should follow only the touch that pressed', () => {
      const options = makeOptions({ threshold: 5 });

      controller.press(touch('touchstart', [{ identifier: 7, clientX: 0, clientY: 0 }]), options);
      target.dispatchEvent(touch('touchmove', [{ identifier: 8, clientX: 50, clientY: 0 }]));

      expect(options.onStart).not.toHaveBeenCalled();

      target.dispatchEvent(touch('touchmove', [{ identifier: 7, clientX: 50, clientY: 0 }]));
      target.dispatchEvent(touch('touchend', [{ identifier: 7, clientX: 50, clientY: 0 }]));

      expect(options.onStart).toHaveBeenCalledTimes(1);
      expect(options.onRelease).toHaveBeenCalledTimes(1);
    });

    it('should cancel a touch session on touchcancel', () => {
      const options = makeOptions();

      controller.press(touch('touchstart', [{ identifier: 3, clientX: 0, clientY: 0 }]), options);
      target.dispatchEvent(touch('touchcancel', [{ identifier: 3, clientX: 0, clientY: 0 }]));

      expect(options.onCancel).toHaveBeenCalledWith('pointercancel');
    });
  });

  describe('one session at a time', () => {
    it('should cancel the running session with "replaced" when another press starts one', () => {
      const first = makeOptions();
      const second = makeOptions();

      startMouseDrag(first);
      controller.press(mouse('mousedown'), second);

      expect(first.onCancel).toHaveBeenCalledWith('replaced');
      expect(controller.isPressed(first.owner)).toBe(false);
      expect(controller.isPressed(second.owner)).toBe(true);
    });

    it('should keep the session a "replaced" callback pressed, and start no second one', () => {
      const inner = makeOptions();
      const outer = makeOptions();
      const first = makeOptions({
        onCancel: jest.fn(() => {
          controller.press(mouse('mousedown'), inner);
        }),
      });

      startMouseDrag(first);

      expect(controller.press(mouse('mousedown'), outer)).toBeNull();
      expect(controller.isPressed(inner.owner)).toBe(true);
      expect(controller.isPressed(outer.owner)).toBe(false);

      target.dispatchEvent(mouse('mousemove', { clientX: 40, clientY: 10 }));
      target.dispatchEvent(mouse('mouseup'));

      expect(inner.onRelease).toHaveBeenCalledTimes(1);

      window.dispatchEvent(new FocusEvent('blur'));

      expect(inner.onCancel).not.toHaveBeenCalled();
      expect(controller.isPressCancelled()).toBe(false);
    });

    it('should start the session a release callback presses', () => {
      const next = makeOptions();
      const first = makeOptions({
        onRelease: jest.fn(() => {
          controller.press(mouse('mousedown'), next);
        }),
      });

      startMouseDrag(first);
      target.dispatchEvent(mouse('mouseup'));

      expect(first.onRelease).toHaveBeenCalledTimes(1);
      expect(controller.isPressed(next.owner)).toBe(true);

      target.dispatchEvent(mouse('mousemove', { clientX: 40, clientY: 10 }));
      target.dispatchEvent(mouse('mouseup'));

      expect(next.onRelease).toHaveBeenCalledTimes(1);
      expect(controller.isPressed()).toBe(false);
    });
  });

  describe('cancel triggers', () => {
    it('should cancel on Escape after the threshold, prevent the key and let it propagate', () => {
      const options = makeOptions();
      const preventedWhenSeen: boolean[] = [];
      const onDocumentEscape = (event: KeyboardEvent) => preventedWhenSeen.push(event.defaultPrevented);

      document.addEventListener('keydown', onDocumentEscape);
      startMouseDrag(options);

      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

      target.dispatchEvent(escape);
      document.removeEventListener('keydown', onDocumentEscape);

      expect(options.onCancel).toHaveBeenCalledWith('escape');
      expect(escape.defaultPrevented).toBe(true);
      expect(preventedWhenSeen).toEqual([true]);
    });

    it('should leave Escape alone before the threshold', () => {
      const options = makeOptions({ threshold: 5 });

      controller.press(mouse('mousedown'), options);

      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

      target.dispatchEvent(escape);

      expect(options.onCancel).not.toHaveBeenCalled();
      expect(escape.defaultPrevented).toBe(false);
      expect(controller.isPressed()).toBe(true);
    });

    it('should cancel a pressed session on Escape when the owner asks for it', () => {
      const options = makeOptions({ threshold: 5, escapeCancelsPress: true });

      controller.press(mouse('mousedown'), options);

      const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

      target.dispatchEvent(escape);

      expect(options.onCancel).toHaveBeenCalledWith('escape');
      expect(escape.defaultPrevented).toBe(true);
      expect(controller.isPressed()).toBe(false);
    });

    it('should stop the Escape that cancels the session when the owner asks for it', () => {
      const options = makeOptions({ stopEscapePropagation: true });
      const onDocumentEscape = jest.fn();
      const onTargetEscape = jest.fn();

      document.addEventListener('keydown', onDocumentEscape);
      target.addEventListener('keydown', onTargetEscape);
      startMouseDrag(options);
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      document.removeEventListener('keydown', onDocumentEscape);

      expect(options.onCancel).toHaveBeenCalledWith('escape');
      expect(onTargetEscape).not.toHaveBeenCalled();
      expect(onDocumentEscape).not.toHaveBeenCalled();
    });

    it('should not stop an Escape that cancels nothing', () => {
      const onTargetEscape = jest.fn();

      target.addEventListener('keydown', onTargetEscape);
      controller.press(mouse('mousedown'), makeOptions({ threshold: 5, stopEscapePropagation: true }));
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

      expect(onTargetEscape).toHaveBeenCalledTimes(1);
    });

    it('should cancel on pointercancel of the pressing pointer only', () => {
      const options = makeOptions();

      controller.press(pointer('pointerdown', { pointerId: 4 }), options);
      target.dispatchEvent(pointer('pointercancel', { pointerId: 5 }));

      expect(options.onCancel).not.toHaveBeenCalled();

      target.dispatchEvent(pointer('pointercancel', { pointerId: 4 }));

      expect(options.onCancel).toHaveBeenCalledWith('pointercancel');
    });

    it('should cancel a mouse session on the pointercancel of a mouse pointer only', () => {
      const options = makeOptions();

      controller.press(mouse('mousedown'), options);
      target.dispatchEvent(pointer('pointercancel', { pointerId: 9, pointerType: 'touch' }));
      target.dispatchEvent(pointer('pointercancel', { pointerId: 10, pointerType: 'pen' }));

      expect(options.onCancel).not.toHaveBeenCalled();

      target.dispatchEvent(pointer('pointercancel', { pointerId: 11, pointerType: 'mouse' }));

      expect(options.onCancel).toHaveBeenCalledWith('pointercancel');
    });

    it('should not cancel a touch session on any pointercancel', () => {
      const options = makeOptions();

      controller.press(touch('touchstart', [{ identifier: 3, clientX: 0, clientY: 0 }]), options);
      target.dispatchEvent(pointer('pointercancel', { pointerId: 3, pointerType: 'touch' }));
      target.dispatchEvent(pointer('pointercancel', { pointerType: 'mouse' }));

      expect(options.onCancel).not.toHaveBeenCalled();

      target.dispatchEvent(touch('touchcancel', [{ identifier: 4, clientX: 0, clientY: 0 }]));

      expect(options.onCancel).not.toHaveBeenCalled();

      target.dispatchEvent(touch('touchcancel', [{ identifier: 3, clientX: 0, clientY: 0 }]));

      expect(options.onCancel).toHaveBeenCalledWith('pointercancel');
    });

    it('should capture the pointer after the threshold and cancel when the capture is lost', () => {
      const options = makeOptions({ capture: true });
      const setPointerCapture = jest.fn();

      Object.assign(target, { setPointerCapture, hasPointerCapture: () => false, releasePointerCapture: jest.fn() });

      const pressEvent = pointer('pointerdown', { pointerId: 2 });

      target.dispatchEvent(pressEvent);
      controller.press(pressEvent, options);

      expect(setPointerCapture).not.toHaveBeenCalled();

      target.dispatchEvent(pointer('pointermove', { pointerId: 2 }));

      expect(setPointerCapture).toHaveBeenCalledWith(2);

      target.dispatchEvent(pointer('lostpointercapture', { pointerId: 2 }));

      expect(options.onCancel).toHaveBeenCalledWith('lostcapture');
    });

    it('should not cancel when a child of the captured element loses a capture of the same pointer', () => {
      const options = makeOptions({ capture: true });
      const child = document.createElement('span');

      target.appendChild(child);
      Object.assign(target, { setPointerCapture: jest.fn(), hasPointerCapture: () => false });

      const pressEvent = pointer('pointerdown', { pointerId: 2 });

      target.dispatchEvent(pressEvent);
      controller.press(pressEvent, options);
      target.dispatchEvent(pointer('pointermove', { pointerId: 2 }));
      child.dispatchEvent(pointer('lostpointercapture', { pointerId: 2 }));

      expect(options.onCancel).not.toHaveBeenCalled();
      expect(controller.isDragging()).toBe(true);
    });

    it('should cancel on Escape when a document capture listener stops its immediate propagation', () => {
      const options = makeOptions();
      const stopEscape = (event: KeyboardEvent) => event.stopImmediatePropagation();

      document.addEventListener('keydown', stopEscape, true);
      startMouseDrag(options);

      try {
        target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      } finally {
        document.removeEventListener('keydown', stopEscape, true);
      }

      expect(options.onCancel).toHaveBeenCalledWith('escape');
      expect(controller.isPressed()).toBe(false);
    });

    it('should give the pointer capture back on a cancel', () => {
      const options = makeOptions({ capture: true });
      const releasePointerCapture = jest.fn();

      Object.assign(target, { setPointerCapture: jest.fn(), hasPointerCapture: () => true, releasePointerCapture });

      const pressEvent = pointer('pointerdown', { pointerId: 2 });

      target.dispatchEvent(pressEvent);
      controller.press(pressEvent, options);
      target.dispatchEvent(pointer('pointermove', { pointerId: 2 }));
      controller.cancel();

      expect(releasePointerCapture).toHaveBeenCalledWith(2);
      expect(options.onCancel).toHaveBeenCalledTimes(1);
      expect(options.onCancel).toHaveBeenCalledWith('api');
    });

    it('should cancel when the window loses the focus', () => {
      const options = makeOptions();

      controller.press(mouse('mousedown'), options);
      window.dispatchEvent(new FocusEvent('blur'));

      expect(options.onCancel).toHaveBeenCalledWith('blur');
    });

    it('should cancel a drag when the context menu opens, and let the menu open', () => {
      const options = makeOptions();

      startMouseDrag(options);

      const menu = mouse('contextmenu', { button: 2 });

      target.dispatchEvent(menu);

      expect(options.onCancel).toHaveBeenCalledTimes(1);
      expect(options.onCancel).toHaveBeenCalledWith('contextmenu');
      expect(menu.defaultPrevented).toBe(false);
      expect(controller.isDragging()).toBe(false);
      expect(dragToScroll.unlisten).toHaveBeenCalledTimes(1);
    });

    it('should cancel a press when the context menu opens before the threshold', () => {
      const options = makeOptions({ threshold: 5 });

      controller.press(pointer('pointerdown', { pointerId: 3 }), options);
      target.dispatchEvent(mouse('contextmenu', { button: 2 }));

      expect(options.onCancel).toHaveBeenCalledWith('contextmenu');
      expect(controller.isPressed()).toBe(false);
    });

    it('should leave a finger or a pen press alone when a long press opens the context menu', () => {
      const touchOptions = makeOptions();

      controller.press(touch('touchstart', [{ identifier: 1, clientX: 0, clientY: 0 }]), touchOptions);
      target.dispatchEvent(mouse('contextmenu'));

      expect(touchOptions.onCancel).not.toHaveBeenCalled();

      controller.cancel();

      const penOptions = makeOptions();

      controller.press(pointer('pointerdown', { pointerId: 2, pointerType: 'pen' }), penOptions);
      target.dispatchEvent(mouse('contextmenu'));

      expect(penOptions.onCancel).not.toHaveBeenCalled();
      expect(controller.isPressed()).toBe(true);
    });

    it('should do nothing when the context menu opens while no session runs', () => {
      const options = makeOptions();

      startMouseDrag(options);
      target.dispatchEvent(mouse('mouseup'));
      target.dispatchEvent(mouse('contextmenu', { button: 2 }));

      expect(options.onRelease).toHaveBeenCalledTimes(1);
      expect(options.onCancel).not.toHaveBeenCalled();
      expect(dragToScroll.unlisten).not.toHaveBeenCalled();
    });

    it('should not cancel when an element loses the focus', () => {
      const options = makeOptions();
      const input = document.createElement('input');

      document.body.appendChild(input);
      input.focus();
      controller.press(mouse('mousedown'), options);
      input.blur();
      input.remove();

      expect(options.onCancel).not.toHaveBeenCalled();
    });

    it('should cancel with "api" by default, and report whether a session was cancelled', () => {
      const options = makeOptions();

      expect(controller.cancel()).toBe(false);

      controller.press(mouse('mousedown'), options);

      expect(controller.cancel()).toBe(true);
      expect(options.onCancel).toHaveBeenCalledWith('api');
      expect(controller.cancel()).toBe(false);
    });

    it('should cancel with "destroy" when the controller is destroyed', () => {
      const options = makeOptions();

      controller.press(mouse('mousedown'), options);
      controller.destroy();

      expect(options.onCancel).toHaveBeenCalledWith('destroy');
      expect(controller.press(mouse('mousedown'), makeOptions())).toBeNull();
    });

    it('should settle once when two triggers fire', () => {
      const options = makeOptions();

      startMouseDrag(options);
      window.dispatchEvent(new FocusEvent('blur'));
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      controller.cancel();
      target.dispatchEvent(mouse('mouseup'));

      expect(options.onCancel).toHaveBeenCalledTimes(1);
      expect(options.onCancel).toHaveBeenCalledWith('blur');
      expect(options.onRelease).not.toHaveBeenCalled();
    });

    it('should stop the DragToScroll auto-scroll on a cancel', () => {
      startMouseDrag(makeOptions());
      controller.cancel();

      expect(dragToScroll.unlisten).toHaveBeenCalledTimes(1);
    });

    it('should leave DragToScroll alone when a new press replaces the session', () => {
      startMouseDrag(makeOptions());
      controller.press(mouse('mousedown'), makeOptions());

      expect(dragToScroll.unlisten).not.toHaveBeenCalled();
    });

    it('should leave DragToScroll alone on a release', () => {
      startMouseDrag(makeOptions());
      target.dispatchEvent(mouse('mouseup'));

      expect(dragToScroll.unlisten).not.toHaveBeenCalled();
    });
  });

  describe('owners', () => {
    it('should cancel only a session of the given owner', () => {
      const options = makeOptions();

      startMouseDrag(options);
      controller.cancelOwner({});

      expect(options.onCancel).not.toHaveBeenCalled();

      controller.cancelOwner(options.owner, 'dataReplace');

      expect(options.onCancel).toHaveBeenCalledWith('dataReplace');
    });

    it('should answer isPressed and isDragging per owner', () => {
      const options = makeOptions({ threshold: 5 });
      const other = {};

      expect(controller.isPressed()).toBe(false);
      expect(controller.isDragging()).toBe(false);

      controller.press(mouse('mousedown', { clientX: 0, clientY: 0 }), options);

      expect(controller.isPressed()).toBe(true);
      expect(controller.isPressed(options.owner)).toBe(true);
      expect(controller.isPressed(other)).toBe(false);
      expect(controller.isDragging()).toBe(false);
      expect(controller.isDragging(options.owner)).toBe(false);

      target.dispatchEvent(mouse('mousemove', { clientX: 10, clientY: 0 }));

      expect(controller.isDragging()).toBe(true);
      expect(controller.isDragging(options.owner)).toBe(true);
      expect(controller.isDragging(other)).toBe(false);

      target.dispatchEvent(mouse('mouseup'));

      expect(controller.isPressed()).toBe(false);
      expect(controller.isDragging()).toBe(false);
    });
  });

  describe('trackMove: false', () => {
    it('should add no move or release listener and follow what the owner feeds', () => {
      const options = makeOptions({ trackMove: false });
      const before = new Set(active.keys());
      const session = controller.press(mouse('mousedown'), options)!;
      const types = Array.from(active.keys()).filter(key => !before.has(key)).map(key => key.split('|')[1]);

      expect(types).not.toContain('mousemove');
      expect(types).not.toContain('mouseup');

      target.dispatchEvent(mouse('mousemove'));
      target.dispatchEvent(mouse('mouseup'));

      expect(options.onStart).not.toHaveBeenCalled();
      expect(session.started).toBe(false);

      session.move(mouse('mousemove'));

      expect(session.started).toBe(true);
      expect(options.onStart).toHaveBeenCalledTimes(1);

      session.release(mouse('mouseup'));

      expect(options.onRelease).toHaveBeenCalledTimes(1);
      expect(controller.isPressed()).toBe(false);
    });
  });

  describe('listeners', () => {
    it('should leave no per-session listener after a release', () => {
      const before = countActiveListeners();

      startMouseDrag(makeOptions());

      expect(countActiveListeners()).toBeGreaterThan(before);

      target.dispatchEvent(mouse('mouseup'));

      expect(countActiveListeners()).toBe(before);
    });

    it('should leave no per-session listener after a click', () => {
      const before = countActiveListeners();

      controller.press(pointer('pointerdown'), makeOptions({ threshold: 5 }));
      target.dispatchEvent(pointer('pointerup'));

      expect(countActiveListeners()).toBe(before);
    });

    it('should leave no per-session listener after a cancel and the click it swallows', () => {
      const before = countActiveListeners();

      startMouseDrag(makeOptions());
      controller.cancel();
      target.click();

      expect(countActiveListeners()).toBe(before);
    });

    it('should remove every listener on destroy, the permanent ones included', () => {
      expect(countActiveListeners()).toBeGreaterThan(0);

      startMouseDrag(makeOptions());
      controller.cancel();
      controller.destroy();

      expect(countActiveListeners()).toBe(0);
    });

    it('should listen for the moves and the releases on the documentElement once, when it is created', () => {
      const root = document.documentElement;
      const rootTypes = () => Array.from(active.keys())
        .filter(key => key.startsWith(`${idOf(root)}|`))
        .map(key => key.split('|')[1])
        .sort();
      const permanent = ['mousemove', 'mouseup', 'pointermove', 'pointerup', 'touchend', 'touchmove'];

      expect(rootTypes()).toEqual(permanent);

      controller.press(mouse('mousedown'), makeOptions());

      expect(rootTypes()).toEqual(permanent);
    });

    it('should do nothing with a move or a release while no session runs', () => {
      const options = makeOptions();

      startMouseDrag(options);
      target.dispatchEvent(mouse('mouseup'));
      target.dispatchEvent(mouse('mousemove'));
      target.dispatchEvent(mouse('mouseup'));

      expect(options.onRelease).toHaveBeenCalledTimes(1);
      expect(options.onMove).toHaveBeenCalledTimes(1);
      expect(controller.isPressed()).toBe(false);
    });

    it('should not pass the moves of another input kind to a session', () => {
      const options = makeOptions();

      controller.press(mouse('mousedown'), options);
      target.dispatchEvent(pointer('pointermove'));
      target.dispatchEvent(touch('touchmove', [{ identifier: 0, clientX: 9, clientY: 9 }]));
      target.dispatchEvent(pointer('pointerup'));

      expect(options.onStart).not.toHaveBeenCalled();
      expect(controller.isPressed()).toBe(true);
    });
  });

  describe('the click after a cancelled drag', () => {
    it('should swallow the click after a drag cancelled with Escape', () => {
      const onClick = jest.fn();

      target.addEventListener('click', onClick);
      startMouseDrag(makeOptions());
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      target.dispatchEvent(mouse('mouseup'));

      const click = mouse('click');

      target.dispatchEvent(click);

      expect(onClick).not.toHaveBeenCalled();
      expect(click.defaultPrevented).toBe(true);

      target.click();

      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('should not swallow the click after a normal release', () => {
      const onClick = jest.fn();

      target.addEventListener('click', onClick);
      startMouseDrag(makeOptions());
      target.dispatchEvent(mouse('mouseup'));
      target.click();

      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('should not swallow the click of a cancel before the threshold', () => {
      const onClick = jest.fn();

      target.addEventListener('click', onClick);
      controller.press(mouse('mousedown'), makeOptions({ threshold: 5 }));
      controller.cancel();
      target.click();

      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('should not swallow a click that follows a new press', () => {
      const onClick = jest.fn();

      target.addEventListener('click', onClick);
      startMouseDrag(makeOptions());
      controller.cancel();
      target.dispatchEvent(mouse('mousedown'));
      target.click();

      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('should not swallow a click the keyboard makes after the cancel', () => {
      const onClick = jest.fn();

      target.addEventListener('click', onClick);
      startMouseDrag(makeOptions());
      controller.cancel();
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      target.click();

      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('should keep the wait through a move with the button still down', () => {
      const onClick = jest.fn();

      target.addEventListener('click', onClick);
      startMouseDrag(makeOptions());
      controller.cancel();
      target.dispatchEvent(mouse('mousemove', { clientX: 40, clientY: 40, buttons: 1 }));
      target.dispatchEvent(pointer('pointermove', { buttons: 1 }));
      target.dispatchEvent(mouse('mouseup', { buttons: 0 }));
      target.click();

      expect(onClick).not.toHaveBeenCalled();
    });

    it.each([
      ['a repeated Escape', { key: 'Escape', repeat: true }],
      ['a Shift press', { key: 'Shift' }],
      ['a Control press', { key: 'Control' }],
      ['an Alt press', { key: 'Alt' }],
      ['a Meta press', { key: 'Meta' }],
    ])('should keep the wait through %s before the release', (_name, init) => {
      const onClick = jest.fn();

      target.addEventListener('click', onClick);
      startMouseDrag(makeOptions());
      controller.cancel();
      target.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true }));
      target.dispatchEvent(mouse('mouseup', { buttons: 0 }));
      target.click();

      expect(onClick).not.toHaveBeenCalled();
    });

    it.each([
      ['a mousemove with no button down', () => target.dispatchEvent(mouse('mousemove', { buttons: 0 }))],
      ['a pointermove with no button down', () => target.dispatchEvent(pointer('pointermove', { buttons: 0 }))],
      ['a focusin outside the grid', () => outside.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))],
    ])('should end the wait on %s, so a later click is left alone', (_name, endWait) => {
      const onClick = jest.fn();

      target.addEventListener('click', onClick);
      startMouseDrag(makeOptions());
      controller.cancel();
      endWait();
      target.click();

      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['the grid', () => target],
      ['the portal', () => portal],
    ])('should keep the wait through a focusin inside %s', (_name, focusTarget) => {
      const onClick = jest.fn();

      target.addEventListener('click', onClick);
      startMouseDrag(makeOptions());
      controller.cancel('dataReplace');
      focusTarget().dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      target.dispatchEvent(mouse('mouseup'));
      target.click();

      expect(onClick).not.toHaveBeenCalled();
    });

    it('should keep the wait of a "blur" cancel through any focusin, also outside the grid', () => {
      const onClick = jest.fn();

      target.addEventListener('click', onClick);
      startMouseDrag(makeOptions());
      window.dispatchEvent(new FocusEvent('blur'));
      target.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      outside.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      target.dispatchEvent(mouse('mouseup'));
      target.click();

      expect(onClick).not.toHaveBeenCalled();
    });

    it('should not swallow the click of a newer press that cancelled a leftover session from its own dispatch', () => {
      const onClick = jest.fn();
      const cancelLeftover = () => controller.cancel();

      target.addEventListener('click', onClick);
      startMouseDrag(makeOptions());
      target.addEventListener('mousedown', cancelLeftover);
      target.dispatchEvent(mouse('mousedown'));
      target.removeEventListener('mousedown', cancelLeftover);
      target.dispatchEvent(mouse('mouseup'));
      target.click();

      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('should not swallow the click after a drag cancelled by the context menu', () => {
      const onClick = jest.fn();

      target.addEventListener('click', onClick);
      startMouseDrag(makeOptions());
      target.dispatchEvent(mouse('contextmenu', { button: 2 }));
      target.click();

      expect(onClick).toHaveBeenCalledTimes(1);
    });

    it('should not swallow a click after a pointercancel', () => {
      const onClick = jest.fn();

      target.addEventListener('click', onClick);
      controller.press(pointer('pointerdown'), makeOptions());
      target.dispatchEvent(pointer('pointermove'));
      target.dispatchEvent(pointer('pointercancel'));
      target.click();

      expect(onClick).toHaveBeenCalledTimes(1);
    });
  });

  describe('the rest of a cancelled press', () => {
    it.each([
      ['escape', () => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))],
      ['blur', () => window.dispatchEvent(new Event('blur'))],
      ['api', () => controller.cancel()],
      ['contextmenu', () => target.dispatchEvent(mouse('contextmenu', { button: 2 }))],
      ['dataReplace', () => controller.cancel('dataReplace')],
    ])('should hold the press as cancelled after a "%s" cancel until its release', (_reason, cancel) => {
      startMouseDrag(makeOptions());

      expect(controller.isPressCancelled()).toBe(false);

      cancel();

      expect(controller.isPressCancelled()).toBe(true);

      target.dispatchEvent(mouse('mousemove', { clientX: 40, clientY: 40, buttons: 1 }));

      expect(controller.isPressCancelled()).toBe(true);

      target.dispatchEvent(mouse('mouseup', { buttons: 0 }));

      expect(controller.isPressCancelled()).toBe(false);
    });

    it('should hold the press as cancelled after a cancel before the threshold', () => {
      controller.press(mouse('mousedown'), makeOptions({ threshold: 5 }));
      controller.cancel();

      expect(controller.isPressCancelled()).toBe(true);
    });

    it.each(['replaced', 'destroy', 'pointercancel', 'lostcapture'] as const)(
      'should not hold the press as cancelled after a "%s" cancel', (reason) => {
        startMouseDrag(makeOptions());
        controller.cancel(reason);

        expect(controller.isPressCancelled()).toBe(false);
      });

    it('should not hold the press as cancelled after a normal release', () => {
      startMouseDrag(makeOptions());
      target.dispatchEvent(mouse('mouseup'));

      expect(controller.isPressCancelled()).toBe(false);
    });

    it('should keep the hold through the release of another mouse button while the primary one is down', () => {
      startMouseDrag(makeOptions());
      target.dispatchEvent(mouse('mousedown', { button: 2, buttons: 3 }));
      target.dispatchEvent(mouse('contextmenu', { button: 2, buttons: 3 }));
      target.dispatchEvent(mouse('mouseup', { button: 2, buttons: 1 }));

      expect(controller.isPressCancelled()).toBe(true);

      target.dispatchEvent(mouse('mouseup', { button: 0, buttons: 0 }));

      expect(controller.isPressCancelled()).toBe(false);
    });

    it('should end the hold on the next primary press, and not on a secondary one', () => {
      startMouseDrag(makeOptions());
      controller.cancel();

      expect(controller.press(mouse('mousedown', { button: 2 }), makeOptions())).toBeNull();
      expect(controller.isPressCancelled()).toBe(true);

      controller.press(mouse('mousedown'), makeOptions());

      expect(controller.isPressCancelled()).toBe(false);
    });

    it('should end the hold of a pointer press on the pointerup of its own pointer only', () => {
      controller.press(pointer('pointerdown', { pointerId: 7 }), makeOptions());
      target.dispatchEvent(pointer('pointermove', { pointerId: 7, clientX: 30 }));
      controller.cancel();
      target.dispatchEvent(pointer('pointerup', { pointerId: 8 }));

      expect(controller.isPressCancelled()).toBe(true);

      target.dispatchEvent(pointer('pointerup', { pointerId: 7 }));

      expect(controller.isPressCancelled()).toBe(false);
    });

    it('should end the hold of a touch press on the touchend of its own touch only', () => {
      controller.press(touch('touchstart', [{ identifier: 3, clientX: 10, clientY: 10 }]), makeOptions());
      target.dispatchEvent(touch('touchmove', [{ identifier: 3, clientX: 30, clientY: 10 }]));
      controller.cancel();
      target.dispatchEvent(touch('touchend', [{ identifier: 4, clientX: 30, clientY: 10 }]));

      expect(controller.isPressCancelled()).toBe(true);

      target.dispatchEvent(touch('touchend', [{ identifier: 3, clientX: 30, clientY: 10 }]));

      expect(controller.isPressCancelled()).toBe(false);
    });

    it('should hold nothing when a newer primary press cancels a leftover session from its own dispatch', () => {
      const cancelLeftover = () => controller.cancel();

      startMouseDrag(makeOptions());
      target.addEventListener('mousedown', cancelLeftover);
      target.dispatchEvent(mouse('mousedown'));
      target.removeEventListener('mousedown', cancelLeftover);

      expect(controller.isPressed()).toBe(false);
      expect(controller.isPressCancelled()).toBe(false);
    });

    it('should hold a pointer press cancelled after the mousedown of the same press', () => {
      const pressEvent = pointer('pointerdown');

      target.dispatchEvent(pressEvent);
      controller.press(pressEvent, makeOptions());
      target.dispatchEvent(mouse('mousedown'));
      controller.cancel();

      expect(controller.isPressCancelled()).toBe(true);
    });

    it('should end the hold when the controller is destroyed', () => {
      startMouseDrag(makeOptions());
      controller.cancel();
      controller.destroy();

      expect(controller.isPressCancelled()).toBe(false);
    });

    it('should not end the hold on a release of another input kind', () => {
      startMouseDrag(makeOptions());
      controller.cancel();
      target.dispatchEvent(touch('touchend', [{ identifier: 1, clientX: 0, clientY: 0 }]));

      expect(controller.isPressCancelled()).toBe(true);
    });
  });

  describe('parent frames', () => {
    it('should end the drag on a release in the parent document', () => {
      const iframe = document.createElement('iframe');

      document.body.appendChild(iframe);

      const frameWindow = iframe.contentWindow!;
      const frameController = createDragController({
        rootDocument: frameWindow.document,
        rootWindow: frameWindow as DragControllerHost['rootWindow'],
        rootElement: frameWindow.document.body,
        rootWrapperElement: frameWindow.document.body,
        rootPortalElement: frameWindow.document.body,
        getPlugin: jest.fn() as unknown as DragControllerHost['getPlugin'],
      });
      const options = makeOptions();

      frameController.press(mouse('mousedown'), options);
      frameWindow.document.documentElement.dispatchEvent(mouse('mousemove'));
      document.body.dispatchEvent(mouse('mouseup'));

      expect(options.onRelease).toHaveBeenCalledTimes(1);
      expect(frameController.isPressed()).toBe(false);

      frameController.destroy();
      iframe.remove();
    });
  });

  describe('in a grid', () => {
    let hot: Handsontable | null = null;

    afterEach(() => {
      hot?.destroy();
      hot = null;
    });

    it('should cancel the drag when the grid loads new data', () => {
      hot = new Handsontable(document.createElement('div'), {
        licenseKey: TEST_LICENSE_KEY,
        data: [[1, 2], [3, 4]],
      });

      const options = makeOptions();

      hot._getDragController().press(mouse('mousedown'), options);
      hot.loadData([[5, 6]]);

      expect(options.onCancel).toHaveBeenCalledWith('dataReplace');
    });

    it('should finish the range selection after the data load that cancelled its drag', () => {
      const container = document.createElement('div');

      document.body.appendChild(container);
      hot = new Handsontable(container, {
        licenseKey: TEST_LICENSE_KEY,
        data: [[1, 2], [3, 4]],
      });

      const rowCountsAtSelectionEnd: number[] = [];

      hot.addHook('afterSelectionEnd', () => rowCountsAtSelectionEnd.push(hot!.countRows()));

      const cell = hot.getCell(0, 0)!;

      cell.dispatchEvent(mouse('mousedown'));

      expect(hot._getDragController().isPressed()).toBe(true);
      expect(hot.selection.isInProgress()).toBe(true);

      expect(() => hot!.loadData([[5, 6], [7, 8], [9, 10]])).not.toThrow();
      expect(hot._getDragController().isPressed()).toBe(false);

      cell.dispatchEvent(mouse('mouseup'));

      expect(rowCountsAtSelectionEnd.length).toBeGreaterThan(0);
      expect(rowCountsAtSelectionEnd.every(count => count === 3)).toBe(true);
      expect(hot.selection.isInProgress()).toBe(false);

      hot.destroy();
      hot = null;
      container.remove();
    });

    it('should release the drag before the TableView release listener runs', () => {
      const container = document.createElement('div');

      document.body.appendChild(container);
      hot = new Handsontable(container, {
        licenseKey: TEST_LICENSE_KEY,
        data: [[1, 2], [3, 4]],
      });
      hot.listen();

      const listeningAtRelease: boolean[] = [];
      const options = makeOptions({
        onRelease: () => listeningAtRelease.push(hot!.isListening()),
      });

      hot._getDragController().press(mouse('mousedown'), options);
      target.dispatchEvent(mouse('mousemove'));

      expect(hot.isListening()).toBe(true);

      target.dispatchEvent(mouse('mouseup'));

      expect(listeningAtRelease).toEqual([true]);
      expect(hot.isListening()).toBe(false);

      hot.destroy();
      hot = null;
      container.remove();
    });

    it('should cancel the drag when the grid is destroyed', () => {
      hot = new Handsontable(document.createElement('div'), {
        licenseKey: TEST_LICENSE_KEY,
        data: [[1, 2], [3, 4]],
      });

      const options = makeOptions();

      hot._getDragController().press(mouse('mousedown'), options);
      hot.destroy();
      hot = null;

      expect(options.onCancel).toHaveBeenCalledWith('destroy');
    });
  });
});
