import {
  POINTER_DRAG_TOLERANCE,
  getFirstChangedTouch,
  getTouchPointById,
  hasPointerTraveled,
  hasTouchList,
  isEvent,
  isLeftClick,
  isMouseEvent,
  isPastPointerDragTolerance,
  isRightClick,
  isTouchEvent,
} from 'handsontable/helpers/dom/event';

describe('DomEvent helper', () => {
  //
  // Handsontable.dom.isLeftClick
  //
  describe('isLeftClick', () => {
    it('should return true for valid mouse events', () => {
      expect(isLeftClick({ button: 0 })).toBe(true);
    });

    it('should return false for invalid mouse events', () => {
      expect(isLeftClick({ button: '0' })).toBe(false);
      expect(isLeftClick({ button: 1 })).toBe(false);
      expect(isLeftClick({ button: 2 })).toBe(false);
      expect(isLeftClick({ button: 3 })).toBe(false);
      expect(isLeftClick({ button: null })).toBe(false);
      expect(isLeftClick({ button: undefined })).toBe(false);
      expect(isLeftClick({})).toBe(false);
    });
  });
  //
  // Handsontable.dom.isRightClick
  //
  describe('isRightClick', () => {
    it('should return true for valid mouse events', () => {
      expect(isRightClick({ button: 2 })).toBe(true);
    });

    it('should return false for invalid mouse events', () => {
      expect(isRightClick({ button: '0' })).toBe(false);
      expect(isRightClick({ button: 1 })).toBe(false);
      expect(isRightClick({ button: -2 })).toBe(false);
      expect(isRightClick({ button: 3 })).toBe(false);
      expect(isRightClick({ button: null })).toBe(false);
      expect(isRightClick({ button: undefined })).toBe(false);
      expect(isRightClick({})).toBe(false);
    });
  });

  //
  // Handsontable.dom.isTouchEvent
  //
  describe('isTouchEvent', () => {
    it('should return true for valid touch events', () => {
      expect(isTouchEvent(new TouchEvent('touchstart'))).toBe(true);
    });

    it('should return false for invalid touch events', () => {
      expect(isTouchEvent(new MouseEvent('mousedown'))).toBe(false);
    });

    it('should return false if TouchEvent is not supported', () => {
      const OriginalTouchEvent = window.TouchEvent;

      window.TouchEvent = undefined;

      expect(isTouchEvent(new OriginalTouchEvent('touchstart'))).toBe(false);

      window.TouchEvent = OriginalTouchEvent;
    });
  });

  /**
   * Builds a touch event, mirroring what a browser reports.
   *
   * jsdom provides the `TouchEvent` constructor but no `Touch`, so its init cannot populate
   * `touches`/`changedTouches`. The lists are attached as plain properties instead - which is also
   * the shape the property-based check exists for.
   *
   * @param {Array} touches Fingers still on the screen.
   * @param {Array} changedTouches Fingers this event is about.
   * @returns {Event} The event.
   */
  function touchEvent(
    touches: { identifier: number, clientX: number, clientY: number }[],
    changedTouches = touches
  ): Event {
    const event = new Event('touchmove');

    Object.defineProperty(event, 'touches', { value: touches });
    Object.defineProperty(event, 'changedTouches', { value: changedTouches });

    return event;
  }

  const fingerA = { identifier: 7, clientX: 120, clientY: 340 };
  const fingerB = { identifier: 9, clientX: 20, clientY: 30 };

  //
  // Handsontable.dom.hasTouchList
  //
  describe('hasTouchList', () => {
    it('should return true for an event carrying touch lists', () => {
      expect(hasTouchList(touchEvent([fingerA]))).toBe(true);
    });

    it('should return true for an event carrying empty touch lists', () => {
      expect(hasTouchList(touchEvent([]))).toBe(true);
    });

    it('should return true for a real TouchEvent without consulting its constructor', () => {
      // The point of the property check: `instanceof TouchEvent` is false for an event that came
      // from another frame, and desktop Safari has no `TouchEvent` to compare against at all.
      expect(hasTouchList(new TouchEvent('touchstart'))).toBe(true);
    });

    it('should return false for a mouse event', () => {
      expect(hasTouchList(new MouseEvent('mousemove'))).toBe(false);
    });
  });

  //
  // Handsontable.dom.getFirstChangedTouch
  //
  describe('getFirstChangedTouch', () => {
    it('should return the finger the event is about', () => {
      expect(getFirstChangedTouch(touchEvent([fingerA]))).toEqual(fingerA);
    });

    it('should read changedTouches, not the first finger on the screen', () => {
      // A thumb was already resting when this finger landed, so `touches[0]` is the wrong finger.
      expect(getFirstChangedTouch(touchEvent([fingerB, fingerA], [fingerA]))).toEqual(fingerA);
    });

    it('should return null when the event names no changed finger', () => {
      expect(getFirstChangedTouch(touchEvent([fingerA], []))).toBe(null);
    });

    it('should return null for an event that carries no touch lists', () => {
      expect(getFirstChangedTouch(new MouseEvent('mousemove'))).toBe(null);
    });
  });

  //
  // Handsontable.dom.getTouchPointById
  //
  describe('getTouchPointById', () => {
    it('should return the position of the finger with the given identifier', () => {
      expect(getTouchPointById(touchEvent([fingerB, fingerA]), 7))
        .toEqual({ identifier: 7, clientX: 120, clientY: 340 });
    });

    it('should return the same shape as getFirstChangedTouch', () => {
      const event = touchEvent([fingerB, fingerA], [fingerA]);

      expect(Object.keys(getTouchPointById(event, 7)!).sort())
        .toEqual(Object.keys(getFirstChangedTouch(event)!).sort());
    });

    it('should return null once that finger has left the screen', () => {
      // How a lift is detected: the finger is gone from `touches` while `changedTouches` names it.
      expect(getTouchPointById(touchEvent([fingerB], [fingerA]), 7)).toBe(null);
    });

    it('should return null when no finger is left', () => {
      expect(getTouchPointById(touchEvent([], [fingerA]), 7)).toBe(null);
    });

    it('should return null for an event that carries no touch lists', () => {
      expect(getTouchPointById(new MouseEvent('mousemove'), 7)).toBe(null);
    });
  });

  describe('hasPointerTraveled', () => {
    const origin = { x: 100, y: 200 };

    it('should return false when the pointer has not moved', () => {
      expect(hasPointerTraveled(origin, { clientX: 100, clientY: 200 })).toBe(false);
    });

    it('should return false for a move up to the tolerance on either axis', () => {
      expect(POINTER_DRAG_TOLERANCE).toBe(3);
      expect(hasPointerTraveled(origin, { clientX: 103, clientY: 200 })).toBe(false);
      expect(hasPointerTraveled(origin, { clientX: 97, clientY: 200 })).toBe(false);
      expect(hasPointerTraveled(origin, { clientX: 100, clientY: 203 })).toBe(false);
      expect(hasPointerTraveled(origin, { clientX: 100, clientY: 197 })).toBe(false);
    });

    it('should return true for a move past the tolerance on the horizontal axis only', () => {
      expect(hasPointerTraveled(origin, { clientX: 104, clientY: 200 })).toBe(true);
      expect(hasPointerTraveled(origin, { clientX: 96, clientY: 200 })).toBe(true);
    });

    it('should return true for a move past the tolerance on the vertical axis only', () => {
      expect(hasPointerTraveled(origin, { clientX: 100, clientY: 204 })).toBe(true);
      expect(hasPointerTraveled(origin, { clientX: 100, clientY: 196 })).toBe(true);
    });
  });

  describe('isPastPointerDragTolerance', () => {
    it('should return false for a distance up to the tolerance on both axes', () => {
      expect(isPastPointerDragTolerance(0, 0)).toBe(false);
      expect(isPastPointerDragTolerance(3, -3)).toBe(false);
    });

    it('should return true for a distance past the tolerance on either axis', () => {
      expect(isPastPointerDragTolerance(4, 0)).toBe(true);
      expect(isPastPointerDragTolerance(0, -4)).toBe(true);
    });
  });

  describe('isEvent and isMouseEvent', () => {
    it('should accept the events of an iframe, whose constructors are not the ones of the page', () => {
      const frame = document.createElement('iframe');

      document.body.appendChild(frame);

      const frameWindow = frame.contentWindow as Window & typeof globalThis;
      const mouseEvent = new frameWindow.MouseEvent('mousedown');
      const keyboardEvent = new frameWindow.KeyboardEvent('keydown');

      expect(mouseEvent instanceof MouseEvent).toBe(false);
      expect([isEvent(mouseEvent), isMouseEvent(mouseEvent)]).toEqual([true, true]);
      expect([isEvent(keyboardEvent), isMouseEvent(keyboardEvent)]).toEqual([true, false]);

      frame.remove();
    });

    it('should tell a mouse event from the other events of the page', () => {
      expect([isEvent(new MouseEvent('click')), isMouseEvent(new MouseEvent('click'))]).toEqual([true, true]);
      expect(isMouseEvent(new WheelEvent('wheel'))).toBe(true);
      expect([isEvent(new KeyboardEvent('keydown')), isMouseEvent(new KeyboardEvent('keydown'))])
        .toEqual([true, false]);
      expect([isEvent(new TouchEvent('touchstart')), isMouseEvent(new TouchEvent('touchstart'))])
        .toEqual([true, false]);
    });

    it('should reject the positions a menu opens at and empty values', () => {
      const position = { top: 1, left: 2, width: 3, height: 4 };

      [position, { ...position, button: 0 }, null, undefined, 'click'].forEach((value) => {
        expect([isEvent(value), isMouseEvent(value)]).toEqual([false, false]);
      });
    });
  });
});
