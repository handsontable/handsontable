import { createPointerDrag } from '../gesture';
import type { PointerDrag, PointerDragHandlers } from '../gesture';
import { mountDragEnv } from './helpers/dragEnv';
import type { MountedDragEnv } from './helpers/dragEnv';

/**
 * Dispatches a `MouseEvent` named `pointer*` with a `pointerId`, as the drag controller's own tests do.
 *
 * @param {EventTarget} target The element the event is dispatched on.
 * @param {string} type The event name.
 * @param {number} [x] The client X.
 * @param {number} [y] The client Y.
 * @param {object} [init] The button and the pointer id.
 * @returns {MouseEvent}
 */
function pointer(
  target: EventTarget, type: string, x = 0, y = 0, init: { button?: number; pointerId?: number } = {},
): MouseEvent {
  const event = new MouseEvent(type, {
    bubbles: true, cancelable: true, clientX: x, clientY: y, button: init.button ?? 0,
  });

  Object.defineProperty(event, 'pointerId', { value: init.pointerId ?? 1 });
  target.dispatchEvent(event);

  return event;
}

let env: MountedDragEnv;
let frames: FrameRequestCallback[] = [];
const cleanups: (() => void)[] = [];

/**
 * Runs the pending animation frames.
 */
function frame(): void {
  const run = frames;

  frames = [];
  run.forEach(callback => callback(0));
}

/**
 * Builds a root with a draggable handle and another element, and a gesture on it that records its calls.
 *
 * @param {object} [options] The gesture options.
 * @returns {object}
 */
function setup(options?: { threshold?: number }) {
  const root = document.createElement('div');
  const handle = document.createElement('button');
  const other = document.createElement('span');

  root.append(handle, other);
  document.body.appendChild(root);

  const calls: string[] = [];
  const handlers = {
    start: jest.fn((target: Element) => (target === handle ? 'chip' : null)),
    begin: jest.fn((subject: string, event: PointerEvent) => {
      calls.push(`begin ${subject} ${event.clientX}`);
    }),
    move: jest.fn((subject: string, event: PointerEvent) => {
      calls.push(`move ${subject} ${event.clientX}`);
    }),
    drop: jest.fn((subject: string, event: PointerEvent) => {
      calls.push(`drop ${subject} ${event.clientX}`);
    }),
    cancel: jest.fn((subject: string) => {
      calls.push(`cancel ${subject}`);
    }),
  } satisfies PointerDragHandlers<string>;
  const drag: PointerDrag = createPointerDrag<string>(env, root, handlers, options);

  cleanups.push(() => {
    drag.destroy();
    root.remove();
  });

  return { root, handle, other, handlers, drag, calls };
}

beforeAll(() => {
  env = mountDragEnv();
});

afterAll(() => {
  env.destroy();
});

beforeEach(() => {
  frames = [];
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    frames.push(callback);

    return frames.length;
  });
  jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
    frames = [];
  });
});

afterEach(() => {
  cleanups.splice(0).forEach(cleanup => cleanup());
  // Ends the controller's own wait for a click after a cancelled drag.
  pointer(document.body, 'pointerdown');
  pointer(document.body, 'pointerup');
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('createPointerDrag', () => {
  it('should stay a click below the threshold', () => {
    const { handle, handlers, drag } = setup();
    const onClick = jest.fn();

    handle.addEventListener('click', onClick);
    pointer(handle, 'pointerdown', 10, 10);
    pointer(handle, 'pointermove', 12, 12);
    frame();
    pointer(handle, 'pointerup', 12, 12);
    handle.click();

    expect(handlers.start).toHaveBeenCalledTimes(1);
    expect(handlers.begin).not.toHaveBeenCalled();
    expect(handlers.move).not.toHaveBeenCalled();
    expect(handlers.drop).not.toHaveBeenCalled();
    expect(drag.dragging).toBe(false);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('should run the gesture on the drag controller of the grid', () => {
    const { handle, drag } = setup();
    const controller = env.hot._getDragController();

    expect(controller.isPressed()).toBe(false);
    pointer(handle, 'pointerdown', 0, 0);
    expect(controller.isPressed(drag)).toBe(true);
    expect(controller.isDragging(drag)).toBe(false);
    pointer(document.body, 'pointermove', 10, 0);
    expect(controller.isDragging(drag)).toBe(true);
    pointer(document.body, 'pointerup', 10, 0);
    expect(controller.isPressed()).toBe(false);
  });

  it('should do nothing when start returns null', () => {
    const { other, handlers } = setup();

    pointer(other, 'pointerdown', 0, 0);
    expect(env.hot._getDragController().isPressed()).toBe(false);
    pointer(document.body, 'pointermove', 50, 0);
    frame();
    pointer(document.body, 'pointerup', 50, 0);
    expect(handlers.begin).not.toHaveBeenCalled();
    expect(handlers.drop).not.toHaveBeenCalled();
  });

  it('should begin once past the threshold and handle moves at most once per frame, latest event first', () => {
    const { handle, drag, calls } = setup();

    pointer(handle, 'pointerdown', 0, 0);
    pointer(document.body, 'pointermove', 3, 0);
    expect(drag.dragging).toBe(false);
    pointer(document.body, 'pointermove', 5, 0);
    expect(drag.dragging).toBe(true);
    pointer(document.body, 'pointermove', 10, 0);
    pointer(document.body, 'pointermove', 15, 0);
    expect(calls).toEqual(['begin chip 5']);
    frame();
    expect(calls).toEqual(['begin chip 5', 'move chip 15']);
    frame();
    pointer(document.body, 'pointermove', 20, 0);
    frame();
    expect(calls).toEqual(['begin chip 5', 'move chip 15', 'move chip 20']);
  });

  it('should deliver the threshold move to move on the next frame when no later move came', () => {
    const { handle, calls } = setup();

    pointer(handle, 'pointerdown', 0, 0);
    pointer(document.body, 'pointermove', 8, 0);
    frame();
    expect(calls).toEqual(['begin chip 8', 'move chip 8']);
  });

  it('should handle a pending move first on a release, then drop', () => {
    const { handle, drag, calls } = setup();

    pointer(handle, 'pointerdown', 0, 0);
    pointer(document.body, 'pointermove', 10, 0);
    pointer(document.body, 'pointermove', 30, 0);
    pointer(document.body, 'pointerup', 30, 0);
    expect(calls).toEqual(['begin chip 10', 'move chip 30', 'drop chip 30']);
    expect(drag.dragging).toBe(false);
    // The cancelled frame never runs.
    frame();
    expect(calls).toHaveLength(3);
  });

  it('should no longer be dragging while drop runs', () => {
    const { handle, handlers, drag } = setup();
    let during: boolean | undefined;

    handlers.drop.mockImplementation(() => {
      during = drag.dragging;
    });
    pointer(handle, 'pointerdown', 0, 0);
    pointer(document.body, 'pointermove', 10, 0);
    pointer(document.body, 'pointerup', 10, 0);
    expect(during).toBe(false);
  });

  it('should ignore a non-primary button', () => {
    const { handle, handlers } = setup();

    pointer(handle, 'pointerdown', 0, 0, { button: 2 });
    pointer(document.body, 'pointermove', 50, 0);
    expect(handlers.start).not.toHaveBeenCalled();
    expect(handlers.begin).not.toHaveBeenCalled();
  });

  it('should ignore a second pointer', () => {
    const { handle, handlers, calls } = setup();

    pointer(handle, 'pointerdown', 0, 0, { pointerId: 1 });
    pointer(handle, 'pointerdown', 0, 0, { pointerId: 2 });
    pointer(document.body, 'pointermove', 50, 0, { pointerId: 2 });
    expect(handlers.start).toHaveBeenCalledTimes(1);
    expect(handlers.begin).not.toHaveBeenCalled();
    pointer(document.body, 'pointermove', 10, 0, { pointerId: 1 });
    pointer(document.body, 'pointerup', 10, 0, { pointerId: 2 });
    pointer(document.body, 'pointercancel', 10, 0, { pointerId: 2 });
    expect(calls).toEqual(['begin chip 10']);
    pointer(document.body, 'pointerup', 10, 0, { pointerId: 1 });
    expect(calls).toEqual(['begin chip 10', 'move chip 10', 'drop chip 10']);
  });

  it('should start over when the same pointer presses again mid-drag', () => {
    const { handle, handlers, calls } = setup();

    pointer(handle, 'pointerdown', 0, 0);
    pointer(document.body, 'pointermove', 10, 0);
    pointer(handle, 'pointerdown', 100, 0);
    expect(calls).toEqual(['begin chip 10', 'cancel chip']);
    expect(handlers.start).toHaveBeenCalledTimes(2);
    pointer(document.body, 'pointermove', 110, 0);
    pointer(document.body, 'pointerup', 110, 0);
    expect(calls).toEqual(['begin chip 10', 'cancel chip', 'begin chip 110', 'move chip 110', 'drop chip 110']);
  });

  describe('cancels and removes its listeners on', () => {
    /**
     * Starts a drag that has begun.
     *
     * @returns {object}
     */
    function begun() {
      const ctx = setup();

      pointer(ctx.handle, 'pointerdown', 0, 0);
      pointer(document.body, 'pointermove', 10, 0);

      return ctx;
    }

    /**
     * Expects one cancel and nothing after it.
     *
     * @param {object} ctx What `setup()` returned.
     */
    function expectCancelled({ handlers, drag, calls }: ReturnType<typeof setup>) {
      expect(handlers.cancel).toHaveBeenCalledTimes(1);
      expect(handlers.cancel).toHaveBeenCalledWith('chip');
      expect(drag.dragging).toBe(false);
      expect(env.hot._getDragController().isPressed()).toBe(false);
      pointer(document.body, 'pointermove', 40, 0);
      frame();
      pointer(document.body, 'pointerup', 40, 0);
      expect(calls).toEqual(['begin chip 10', 'cancel chip']);
    }

    it('Escape, which no other listener sees', () => {
      const ctx = begun();
      const key = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      const onKeyDown = jest.fn();

      document.addEventListener('keydown', onKeyDown);
      cleanups.push(() => document.removeEventListener('keydown', onKeyDown));
      document.body.dispatchEvent(key);
      expect(key.defaultPrevented).toBe(true);
      expect(onKeyDown).not.toHaveBeenCalled();
      expectCancelled(ctx);
    });

    it('pointercancel', () => {
      const ctx = begun();

      pointer(document.body, 'pointercancel', 10, 0);
      expectCancelled(ctx);
    });

    it('window blur', () => {
      const ctx = begun();

      window.dispatchEvent(new Event('blur'));
      expectCancelled(ctx);
    });

    it('cancel()', () => {
      const ctx = begun();

      ctx.drag.cancel();
      expectCancelled(ctx);
    });

    it('a cancel of the drag controller (a data load, another drag of the grid)', () => {
      const ctx = begun();

      env.hot._getDragController().cancel('dataReplace');
      expectCancelled(ctx);
    });

    it('destroy() mid-drag', () => {
      const ctx = begun();

      ctx.drag.destroy();
      expectCancelled(ctx);
      // No new gesture after destroy.
      pointer(ctx.handle, 'pointerdown', 0, 0);
      expect(ctx.handlers.start).toHaveBeenCalledTimes(1);
    });

    it('lost pointer capture', () => {
      const ctx = setup();
      const capture = jest.fn();

      ctx.handle.setPointerCapture = capture;
      pointer(ctx.handle, 'pointerdown', 0, 0);
      pointer(document.body, 'pointermove', 10, 0);
      pointer(ctx.handle, 'lostpointercapture', 10, 0);
      // The drag controller does not take the capture again.
      expect(capture).toHaveBeenCalledTimes(1);
      expectCancelled(ctx);
    });
  });

  it('should end the press without calling cancel on a cancel trigger before the threshold', () => {
    const { handle, handlers } = setup();

    pointer(handle, 'pointerdown', 0, 0);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(env.hot._getDragController().isPressed()).toBe(false);
    pointer(document.body, 'pointermove', 50, 0);
    expect(handlers.begin).not.toHaveBeenCalled();
    expect(handlers.cancel).not.toHaveBeenCalled();
  });

  it('should take the pointer capture on the pressed element when the drag begins', () => {
    const { handle, handlers } = setup();
    const capture = jest.fn();

    handle.setPointerCapture = capture;
    pointer(handle, 'pointerdown', 0, 0, { pointerId: 7 });
    expect(capture).not.toHaveBeenCalled();
    pointer(document.body, 'pointermove', 10, 0, { pointerId: 7 });
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(7);
    expect(handlers.cancel).not.toHaveBeenCalled();
  });

  it('should work without setPointerCapture (jsdom)', () => {
    const { handle, calls } = setup();

    expect('setPointerCapture' in handle && typeof handle.setPointerCapture === 'function').toBe(false);
    pointer(handle, 'pointerdown', 0, 0);
    pointer(document.body, 'pointermove', 10, 0);
    pointer(handle, 'lostpointercapture', 10, 0);
    pointer(document.body, 'pointerup', 10, 0);
    expect(calls).toEqual(['begin chip 10', 'move chip 10', 'drop chip 10']);
  });

  it('should swallow the click that ends a drag, not a later unrelated one', () => {
    jest.useFakeTimers();

    const { handle, other } = setup();
    const onClick = jest.fn();

    document.addEventListener('click', onClick);
    cleanups.push(() => document.removeEventListener('click', onClick));
    pointer(handle, 'pointerdown', 0, 0);
    pointer(document.body, 'pointermove', 10, 0);
    pointer(document.body, 'pointerup', 10, 0);
    handle.click();
    expect(onClick).not.toHaveBeenCalled();
    other.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('should stop swallowing after a drop that fired no click', () => {
    jest.useFakeTimers();

    const { handle } = setup();
    const onClick = jest.fn();

    handle.addEventListener('click', onClick);
    pointer(handle, 'pointerdown', 0, 0);
    pointer(document.body, 'pointermove', 10, 0);
    pointer(document.body, 'pointerup', 10, 0);
    jest.advanceTimersByTime(1);
    handle.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('should stop swallowing on the next pointerdown', () => {
    jest.useFakeTimers();

    const { handle, other } = setup();
    const onClick = jest.fn();

    other.addEventListener('click', onClick);
    pointer(handle, 'pointerdown', 0, 0);
    pointer(document.body, 'pointermove', 10, 0);
    pointer(document.body, 'pointerup', 10, 0);
    pointer(other, 'pointerdown', 0, 0);
    other.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('should honor a custom threshold', () => {
    const { handle, handlers } = setup({ threshold: 20 });

    pointer(handle, 'pointerdown', 0, 0);
    pointer(document.body, 'pointermove', 15, 0);
    expect(handlers.begin).not.toHaveBeenCalled();
    pointer(document.body, 'pointermove', 20, 0);
    expect(handlers.begin).toHaveBeenCalledTimes(1);
  });

  it('should hold only the pointerdown listener between gestures, and none after destroy', () => {
    const before = env.countListeners();
    const { handle, drag } = setup();

    expect(env.countListeners()).toBe(before + 1);
    pointer(handle, 'pointerdown', 0, 0);
    pointer(document.body, 'pointermove', 10, 0);
    pointer(document.body, 'pointerup', 10, 0);
    handle.click();
    expect(env.countListeners()).toBe(before + 1);
    drag.destroy();
    expect(env.countListeners()).toBe(before);
  });
});
