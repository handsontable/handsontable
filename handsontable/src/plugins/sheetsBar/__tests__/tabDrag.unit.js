import EventManager from '../../../eventManager';
import { createDragController } from '../../../dragController';
import { TabDrag } from '../ui/tabDrag';

const controllers = [];

/**
 * Creates a real drag controller for the document the tests run in.
 *
 * @returns {DragController}
 */
function dragController() {
  const controller = createDragController({ rootDocument: document, rootWindow: window, getPlugin: () => undefined });

  controllers.push(controller);

  return controller;
}

/**
 * Dispatches a `click` on an element and tells whether it reached the element's listeners.
 *
 * @param {HTMLElement} element The element.
 * @returns {boolean}
 */
function clickReaches(element) {
  const listener = jest.fn();

  element.addEventListener('click', listener);
  element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  element.removeEventListener('click', listener);

  return listener.mock.calls.length > 0;
}

/**
 * Builds a strip of tabs whose geometry jsdom will not compute, so each tab reports a fixed
 * rect: 100px wide, laid out from x=0.
 * @param count
 */
function buildStrip(count) {
  const host = document.createElement('div');

  for (let index = 0; index < count; index += 1) {
    const tab = document.createElement('div');

    tab.className = 'ht-sheets-bar__tab';
    tab.dataset.sheetId = String(index + 1);
    tab.getBoundingClientRect = () => {
      const position = Array.from(host.children).indexOf(tab);

      return { left: position * 100, right: (position + 1) * 100, width: 100 };
    };
    host.appendChild(tab);
  }

  // jsdom computes no geometry: the strip is as wide as its tabs and 30px tall.
  host.getBoundingClientRect = () => ({
    left: 0, right: count * 100, top: 0, bottom: 30, width: count * 100, height: 30,
  });
  document.body.appendChild(host);

  return host;
}

function pointer(type, x, target, pointerId = 1, y = 0) {
  const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y });

  Object.defineProperty(event, 'pointerId', { value: pointerId });
  Object.defineProperty(event, 'target', { value: target });

  return event;
}

describe('TabDrag', () => {
  let host = null;

  /**
   * Dispatches a pointer event where the drag controller listens for the moves and the release.
   *
   * @param {Event} event The event.
   */
  function send(event) {
    host.ownerDocument.documentElement.dispatchEvent(event);
  }

  /**
   * Builds the options of a drag on the current strip.
   *
   * @param {object} [extra] Options that replace the defaults.
   * @returns {object}
   */
  function dragOptions(extra = {}) {
    return { host, dragRoot: host, eventManager: new EventManager({}), dragController: dragController(), ...extra };
  }

  afterEach(() => {
    host?.remove();
    host = null;
    controllers.splice(0).forEach(controller => controller.destroy());
  });

  it('does not start a drag before the pointer passes the threshold', () => {
    const onCommit = jest.fn();

    host = buildStrip(3);

    const drag = new TabDrag(dragOptions(), onCommit);
    const tab = host.children[0];

    tab.setPointerCapture = jest.fn();
    drag.start(pointer('pointerdown', 50, tab), tab, 1);
    send(pointer('pointermove', 52, tab));

    expect(tab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(false);

    drag.destroy();
  });

  it('is a drag for the strip and the drag controller at the same move: 4px on the x axis', () => {
    host = buildStrip(3);

    const controller = dragController();
    const drag = new TabDrag(dragOptions({ dragController: controller }), jest.fn());
    const tab = host.children[0];

    tab.setPointerCapture = jest.fn();
    drag.start(pointer('pointerdown', 50, tab, 1, 10), tab, 1);
    send(pointer('pointermove', 53, tab, 1, 40));

    expect(drag.isDragging()).toBe(false);
    expect(controller.isDragging(drag)).toBe(false);

    send(pointer('pointermove', 54, tab, 1, 40));

    expect(drag.isDragging()).toBe(true);
    expect(controller.isDragging(drag)).toBe(true);

    drag.destroy();
  });

  it('reorders the tabs live once the pointer crosses a neighbour', () => {
    const onCommit = jest.fn();

    host = buildStrip(3);

    const drag = new TabDrag(dragOptions(), onCommit);
    const tab = host.children[0];

    tab.setPointerCapture = jest.fn();
    tab.releasePointerCapture = jest.fn();
    drag.start(pointer('pointerdown', 50, tab), tab, 1);
    send(pointer('pointermove', 160, tab));

    expect(tab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(true);
    expect(Array.from(host.children).indexOf(tab)).toBe(1);

    send(pointer('pointerup', 160, tab));

    expect(onCommit).toHaveBeenCalledWith(1, 1);

    drag.destroy();
  });

  it('reports nothing when the tab is released in its original slot', () => {
    const onCommit = jest.fn();

    host = buildStrip(3);

    const drag = new TabDrag(dragOptions(), onCommit);
    const tab = host.children[0];

    tab.setPointerCapture = jest.fn();
    tab.releasePointerCapture = jest.fn();
    drag.start(pointer('pointerdown', 50, tab), tab, 1);
    send(pointer('pointermove', 80, tab));
    send(pointer('pointerup', 80, tab));

    expect(onCommit).not.toHaveBeenCalled();

    drag.destroy();
  });

  it('restores the original order and reports nothing when Escape cancels', () => {
    const onCommit = jest.fn();

    host = buildStrip(3);

    const drag = new TabDrag(dragOptions(), onCommit);
    const tab = host.children[0];

    tab.setPointerCapture = jest.fn();
    tab.releasePointerCapture = jest.fn();
    drag.start(pointer('pointerdown', 50, tab), tab, 1);
    send(pointer('pointermove', 160, tab));

    expect(Array.from(host.children).indexOf(tab)).toBe(1);

    host.ownerDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(Array.from(host.children).indexOf(tab)).toBe(0);
    expect(onCommit).not.toHaveBeenCalled();
    expect(tab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(false);

    drag.destroy();
  });

  it('restores the original order and reports nothing when the pointer is cancelled', () => {
    const onCommit = jest.fn();

    host = buildStrip(3);

    const drag = new TabDrag(dragOptions(), onCommit);
    const tab = host.children[0];

    tab.setPointerCapture = jest.fn();
    tab.releasePointerCapture = jest.fn();
    drag.start(pointer('pointerdown', 50, tab), tab, 1);
    send(pointer('pointermove', 160, tab));

    expect(Array.from(host.children).indexOf(tab)).toBe(1);

    send(pointer('pointercancel', 160, tab));

    expect(Array.from(host.children).indexOf(tab)).toBe(0);
    expect(onCommit).not.toHaveBeenCalled();
    expect(tab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(false);

    drag.destroy();
  });

  it('restores the original order and reports nothing when destroyed mid-drag', () => {
    const onCommit = jest.fn();

    host = buildStrip(3);

    const drag = new TabDrag(dragOptions(), onCommit);
    const tab = host.children[0];

    tab.setPointerCapture = jest.fn();
    tab.releasePointerCapture = jest.fn();
    drag.start(pointer('pointerdown', 50, tab), tab, 1);
    send(pointer('pointermove', 160, tab));

    expect(Array.from(host.children).indexOf(tab)).toBe(1);

    drag.destroy();

    expect(Array.from(host.children).indexOf(tab)).toBe(0);
    expect(onCommit).not.toHaveBeenCalled();
    expect(tab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(false);
  });

  it('does not touch the DOM or take pointer capture once the dragged tab is detached', () => {
    const onCommit = jest.fn();

    host = buildStrip(3);

    const drag = new TabDrag(dragOptions(), onCommit);
    const tab = host.children[0];

    tab.setPointerCapture = jest.fn();
    drag.start(pointer('pointerdown', 50, tab), tab, 1);

    // Simulates what a mid-gesture repaint leaves behind: the dragged node removed from the
    // host without going through `abort()`.
    tab.remove();

    expect(() => {
      send(pointer('pointermove', 160, tab));
    }).not.toThrow();

    expect(tab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(false);
    expect(Array.from(host.children)).not.toContain(tab);
    expect(tab.setPointerCapture).not.toHaveBeenCalled();

    drag.destroy();
  });

  it('does not reinsert a detached tab when Escape cancels the gesture', () => {
    const onCommit = jest.fn();

    host = buildStrip(3);

    const drag = new TabDrag(dragOptions(), onCommit);
    const tab = host.children[0];

    tab.setPointerCapture = jest.fn();
    drag.start(pointer('pointerdown', 50, tab), tab, 1);
    send(pointer('pointermove', 160, tab));

    expect(tab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(true);

    tab.remove();

    expect(() => {
      host.ownerDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }).not.toThrow();

    expect(Array.from(host.children)).not.toContain(tab);
    expect(host.children.length).toBe(2);
    expect(onCommit).not.toHaveBeenCalled();

    drag.destroy();
  });

  it('ignores a second pointer while a gesture is live, and never abandons the first tab', () => {
    const onCommit = jest.fn();

    host = buildStrip(3);

    const drag = new TabDrag(dragOptions(), onCommit);
    const firstTab = host.children[0];
    const secondTab = host.children[1];

    firstTab.setPointerCapture = jest.fn();
    firstTab.releasePointerCapture = jest.fn();

    drag.start(pointer('pointerdown', 50, firstTab, 1), firstTab, 1);
    send(pointer('pointermove', 160, firstTab, 1));

    expect(firstTab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(true);
    expect(Array.from(host.children).indexOf(firstTab)).toBe(1);

    // A second pointer presses another tab mid-gesture; the live gesture must not restart.
    drag.start(pointer('pointerdown', 10, secondTab, 2), secondTab, 2);

    expect(secondTab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(false);

    // Events carrying the second pointer's id must not drive or end the first tab's gesture.
    send(pointer('pointerup', 10, secondTab, 2));

    expect(onCommit).not.toHaveBeenCalled();
    expect(firstTab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(true);

    // The first pointer's own release still ends and commits its gesture normally.
    send(pointer('pointerup', 160, firstTab, 1));

    expect(onCommit).toHaveBeenCalledWith(1, 1);
    expect(firstTab.classList.contains('ht-sheets-bar__tab--dragging')).toBe(false);

    drag.destroy();
  });

  it('reorders forward without detaching the dragged tab', () => {
    const onCommit = jest.fn();

    host = buildStrip(4);

    const drag = new TabDrag(dragOptions(), onCommit);
    const [first, second, third, fourth] = Array.from(host.children);
    const observer = new MutationObserver(() => {});

    first.setPointerCapture = jest.fn();
    observer.observe(host, { childList: true });
    drag.start(pointer('pointerdown', 50, first), first, 1);
    send(pointer('pointermove', 60, first));
    send(pointer('pointermove', 260, first));

    const removed = observer.takeRecords().flatMap(record => Array.from(record.removedNodes));

    observer.disconnect();

    expect(Array.from(host.children)).toEqual([second, third, first, fourth]);
    expect(removed).not.toContain(first);

    send(pointer('pointerup', 260, first));

    expect(onCommit).toHaveBeenCalledWith(1, 2);

    drag.destroy();
  });

  it('reorders backward without detaching the dragged tab', () => {
    const onCommit = jest.fn();

    host = buildStrip(4);

    const drag = new TabDrag(dragOptions(), onCommit);
    const [first, second, third, fourth] = Array.from(host.children);
    const observer = new MutationObserver(() => {});

    fourth.setPointerCapture = jest.fn();
    observer.observe(host, { childList: true });
    drag.start(pointer('pointerdown', 350, fourth), fourth, 4);
    send(pointer('pointermove', 340, fourth));
    send(pointer('pointermove', 140, fourth));

    const removed = observer.takeRecords().flatMap(record => Array.from(record.removedNodes));

    observer.disconnect();

    expect(Array.from(host.children)).toEqual([first, fourth, second, third]);
    expect(removed).not.toContain(fourth);

    send(pointer('pointerup', 140, fourth));

    expect(onCommit).toHaveBeenCalledWith(4, 1);

    drag.destroy();
  });

  it('captures the pointer on the pressed child of the tab, and cancels only when that child loses it', () => {
    const onCommit = jest.fn();

    host = buildStrip(3);

    const drag = new TabDrag(dragOptions(), onCommit);
    const tabs = Array.from(host.children);
    const [first, second, third] = tabs;
    const label = document.createElement('span');

    first.appendChild(label);
    label.setPointerCapture = jest.fn();
    label.hasPointerCapture = jest.fn(() => true);
    label.releasePointerCapture = jest.fn();
    drag.start(pointer('pointerdown', 50, label), first, 1);
    send(pointer('pointermove', 60, label));
    send(pointer('pointermove', 160, label));

    expect(label.setPointerCapture).toHaveBeenCalledWith(1);
    expect(Array.from(host.children)).toEqual([second, first, third]);

    first.dispatchEvent(pointer('lostpointercapture', 160, first));

    expect(Array.from(host.children)).toEqual([second, first, third]);
    expect(host.classList.contains('ht-sheets-bar-dragging')).toBe(true);

    label.dispatchEvent(pointer('lostpointercapture', 160, label));

    expect(Array.from(host.children)).toEqual(tabs);
    expect(host.classList.contains('ht-sheets-bar-dragging')).toBe(false);

    send(pointer('pointerup', 160, label));

    expect(onCommit).not.toHaveBeenCalled();

    drag.destroy();
  });

  it('cancels the drag without taking the pointer back when the capture is lost', () => {
    const onCommit = jest.fn();

    host = buildStrip(3);

    const drag = new TabDrag(dragOptions(), onCommit);
    const [first, second, third] = Array.from(host.children);

    first.setPointerCapture = jest.fn();
    drag.start(pointer('pointerdown', 50, first), first, 1);
    send(pointer('pointermove', 60, first));
    send(pointer('pointermove', 160, first));

    expect(Array.from(host.children)).toEqual([second, first, third]);
    expect(first.setPointerCapture).toHaveBeenCalledTimes(1);

    first.dispatchEvent(pointer('lostpointercapture', 160, first));

    expect(first.setPointerCapture).toHaveBeenCalledTimes(1);
    expect(Array.from(host.children)).toEqual([first, second, third]);
    expect(host.classList.contains('ht-sheets-bar-dragging')).toBe(false);

    send(pointer('pointerup', 160, first));

    expect(onCommit).not.toHaveBeenCalled();

    drag.destroy();
  });

  it('does not swap back while the displaced neighbour is still sliding into place', () => {
    const onCommit = jest.fn();

    host = buildStrip(2);

    const drag = new TabDrag(dragOptions(), onCommit);
    const [first, second] = Array.from(host.children);

    first.setPointerCapture = jest.fn();
    drag.start(pointer('pointerdown', 50, first), first, 1);
    send(pointer('pointermove', 60, first));
    send(pointer('pointermove', 155, first));

    expect(Array.from(host.children)).toEqual([second, first]);

    // The swap started the neighbour's slide: it now sits in the first slot by layout, but the
    // animation still paints it 80px to the right, under the pointer. A pointer that wobbles
    // two pixels back must not read that in-flight position as the tab standing in its way.
    second.style.transform = 'matrix(1, 0, 0, 1, 80, 0)';

    const settled = second.getBoundingClientRect;

    second.getBoundingClientRect = () => {
      const rect = settled.call(second);

      return { ...rect, left: rect.left + 80, right: rect.right + 80 };
    };

    send(pointer('pointermove', 100, first));

    expect(Array.from(host.children)).toEqual([second, first]);
    expect(host.classList.contains('ht-sheets-bar-dragging')).toBe(true);

    drag.destroy();
  });

  describe('the click a drag ends with', () => {
    /**
     * Starts a press on the first tab of a three-tab strip.
     *
     * @returns {{drag: TabDrag, tab: HTMLElement}}
     */
    function press() {
      host = buildStrip(3);

      const drag = new TabDrag(dragOptions(), jest.fn());
      const tab = host.children[0];

      tab.setPointerCapture = jest.fn();
      tab.releasePointerCapture = jest.fn();
      drag.start(pointer('pointerdown', 50, tab), tab, 1);

      return { drag, tab };
    }

    it('is suppressed once when a real drag is released outside the strip', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      send(pointer('pointerup', 80, tab, 1, 200));

      expect(drag.consumeSuppressedClick()).toBe(true);
      expect(drag.consumeSuppressedClick()).toBe(false);

      drag.destroy();
    });

    it('is not swallowed by a keyboard activation, and the flag is cleared by it', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      send(pointer('pointerup', 80, tab, 1, 200));

      expect(drag.consumeSuppressedClick(true)).toBe(false);
      expect(drag.consumeSuppressedClick()).toBe(false);

      drag.destroy();
    });

    it('is suppressed when a real drag is released past the end of the strip', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      send(pointer('pointerup', 400, tab));

      expect(drag.consumeSuppressedClick()).toBe(true);

      drag.destroy();
    });

    it('is kept when a real drag is released over the strip', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      send(pointer('pointerup', 80, tab, 1, 10));

      expect(drag.consumeSuppressedClick()).toBe(false);

      drag.destroy();
    });

    it('is kept when a press under the drag threshold is released outside the strip', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 52, tab));
      send(pointer('pointerup', 52, tab, 1, 200));

      expect(drag.consumeSuppressedClick()).toBe(false);

      drag.destroy();
    });

    it('is kept for a plain click', () => {
      const { drag, tab } = press();

      send(pointer('pointerup', 50, tab));

      expect(drag.consumeSuppressedClick()).toBe(false);

      drag.destroy();
    });

    it('is cleared by the next press', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      send(pointer('pointerup', 80, tab, 1, 200));
      drag.start(pointer('pointerdown', 50, tab), tab, 1);

      expect(drag.consumeSuppressedClick()).toBe(false);

      drag.destroy();
    });

    it('is swallowed by the drag controller when Escape cancels a drag and the pointer is released outside', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      host.ownerDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      send(pointer('pointerup', 80, tab, 1, 200));

      expect(clickReaches(tab)).toBe(false);
      expect(drag.consumeSuppressedClick()).toBe(false);

      drag.destroy();
    });

    it('is swallowed when Escape cancels a drag and the pointer is released over the strip', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      host.ownerDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      send(pointer('pointerup', 80, tab, 1, 10));

      expect(clickReaches(tab)).toBe(false);

      drag.destroy();
    });

    it('keeps waiting for the click when another pointer is released after Escape', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      host.ownerDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      send(pointer('pointerup', 80, tab, 2, 200));
      send(pointer('pointerup', 80, tab, 1, 200));

      expect(clickReaches(tab)).toBe(false);

      drag.destroy();
    });

    it('swallows only the first click after an Escape', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      host.ownerDocument.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      send(pointer('pointerup', 80, tab, 1, 10));

      expect(clickReaches(tab)).toBe(false);
      expect(clickReaches(tab)).toBe(true);

      drag.destroy();
    });

    it('is swallowed when abort() ends a drag and the pointer is released outside the strip', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      drag.abort();
      send(pointer('pointerup', 80, tab, 1, 200));

      expect(clickReaches(tab)).toBe(false);

      drag.destroy();
    });

    it('is swallowed when abort() ends a drag and the pointer is released over the strip', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      drag.abort();
      send(pointer('pointerup', 80, tab, 1, 10));

      expect(clickReaches(tab)).toBe(false);

      drag.destroy();
    });

    it('is swallowed when a data load ends a drag and the strip focuses a tab before the release', () => {
      host = buildStrip(3);

      const controller = createDragController({
        rootDocument: document,
        rootWindow: window,
        rootElement: host,
        rootWrapperElement: host,
        rootPortalElement: document.createElement('div'),
        getPlugin: () => undefined,
      });

      controllers.push(controller);

      const drag = new TabDrag(dragOptions({ dragController: controller }), jest.fn());
      const tab = host.children[0];

      tab.tabIndex = 0;
      tab.setPointerCapture = jest.fn();
      tab.releasePointerCapture = jest.fn();
      drag.start(pointer('pointerdown', 50, tab), tab, 1);
      send(pointer('pointermove', 80, tab));
      controller.cancel('dataReplace');
      tab.focus();
      send(pointer('pointerup', 80, tab, 1, 10));

      expect(clickReaches(tab)).toBe(false);

      drag.destroy();
    });

    it('is swallowed when the window losing focus ends a drag and the focus comes back before the release', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      host.ownerDocument.defaultView.dispatchEvent(new Event('blur'));
      tab.tabIndex = 0;
      tab.focus();
      send(pointer('pointerup', 80, tab, 1, 10));

      expect(clickReaches(tab)).toBe(false);

      drag.destroy();
    });

    it('is swallowed when the window losing focus ends a drag and the pointer is released outside', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      host.ownerDocument.defaultView.dispatchEvent(new Event('blur'));
      send(pointer('pointerup', 80, tab, 1, 200));

      expect(clickReaches(tab)).toBe(false);

      drag.destroy();
    });

    it('is not swallowed after an abort of a press that moved less than the threshold', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 52, tab));
      drag.abort();
      send(pointer('pointerup', 50, tab, 1, 200));

      expect(clickReaches(tab)).toBe(true);
      expect(drag.consumeSuppressedClick()).toBe(false);

      drag.destroy();
    });

    it('is not swallowed when the browser cancels the pointer or takes the capture away', () => {
      const first = press();

      send(pointer('pointermove', 80, first.tab));
      send(pointer('pointercancel', 80, first.tab));
      send(pointer('pointerup', 80, first.tab, 1, 200));

      expect(first.drag.consumeSuppressedClick()).toBe(false);
      expect(clickReaches(first.tab)).toBe(true);

      first.drag.destroy();
      host.remove();

      const second = press();

      send(pointer('pointermove', 80, second.tab));
      second.tab.dispatchEvent(pointer('lostpointercapture', 80, second.tab));
      send(pointer('pointerup', 80, second.tab, 1, 200));

      expect(second.drag.consumeSuppressedClick()).toBe(false);
      expect(clickReaches(second.tab)).toBe(true);

      second.drag.destroy();
    });

    it('keeps waiting for the click when another pointer is released after abort()', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      drag.abort();
      send(pointer('pointerup', 80, tab, 2, 200));

      expect(clickReaches(tab)).toBe(false);

      drag.destroy();
    });

    it('activates no tab when a data load cancels a press that never moved', () => {
      host = buildStrip(3);

      const controller = dragController();
      const onCommit = jest.fn();
      const drag = new TabDrag(dragOptions({ dragController: controller }), onCommit);
      const tabs = Array.from(host.children);
      const [tab] = tabs;

      tab.setPointerCapture = jest.fn();
      drag.start(pointer('pointerdown', 50, tab), tab, 1);
      controller.cancel('dataReplace');
      send(pointer('pointerup', 50, tab, 1, 10));

      expect(Array.from(host.children)).toEqual(tabs);
      expect(onCommit).not.toHaveBeenCalled();
      expect(drag.consumeSuppressedClick()).toBe(true);
      expect(drag.consumeSuppressedClick()).toBe(false);

      drag.destroy();
    });

    it('moves and activates no tab when a data load cancels a drag', () => {
      host = buildStrip(3);

      const controller = dragController();
      const onCommit = jest.fn();
      const drag = new TabDrag(dragOptions({ dragController: controller }), onCommit);
      const tabs = Array.from(host.children);
      const [first, second, third] = tabs;

      first.setPointerCapture = jest.fn();
      drag.start(pointer('pointerdown', 50, first), first, 1);
      send(pointer('pointermove', 60, first));
      send(pointer('pointermove', 160, first));

      expect(Array.from(host.children)).toEqual([second, first, third]);

      controller.cancel('dataReplace');
      send(pointer('pointerup', 160, first, 1, 10));

      expect(Array.from(host.children)).toEqual(tabs);
      expect(onCommit).not.toHaveBeenCalled();
      expect(clickReaches(first)).toBe(false);

      drag.destroy();
    });

    it('stops waiting for the release once destroyed', () => {
      const { drag, tab } = press();

      send(pointer('pointermove', 80, tab));
      drag.destroy();
      send(pointer('pointerup', 80, tab, 1, 200));

      expect(drag.consumeSuppressedClick()).toBe(false);
    });
  });

  describe('a touch press', () => {
    const timers = {
      setTimeout: (callback, delay) => setTimeout(callback, delay),
      clearTimeout: handle => clearTimeout(handle),
    };

    /**
     * Builds a pointer event of a finger.
     *
     * @param {string} type The event type.
     * @param {number} x The horizontal position.
     * @param {HTMLElement} target The element under the finger.
     * @returns {Event} The event.
     */
    function finger(type, x, target) {
      const event = pointer(type, x, target);

      Object.defineProperty(event, 'pointerType', { value: 'touch' });

      return event;
    }

    /**
     * Builds a touch event with the fingers still on the screen.
     *
     * @param {string} type The event type.
     * @param {number} fingersLeft How many fingers are still down.
     * @returns {Event} The event.
     */
    function touch(type, fingersLeft) {
      const event = new Event(type, { bubbles: true, cancelable: true });

      Object.defineProperty(event, 'touches', { value: Array.from({ length: fingersLeft }, () => ({})) });

      return event;
    }

    /**
     * Holds the first tab of a fresh strip until it lifts.
     *
     * @returns {{ drag: TabDrag, tab: HTMLElement }} The controller and the lifted tab.
     */
    function holdUntilLifted() {
      host = buildStrip(3);

      const drag = new TabDrag(dragOptions({ timers }), jest.fn());
      const tab = host.children[0];

      tab.setPointerCapture = jest.fn();
      tab.releasePointerCapture = jest.fn();
      drag.start(finger('pointerdown', 50, tab), tab, 1);
      jest.advanceTimersByTime(500);

      return { drag, tab };
    }

    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('stops blocking the pan once the browser cancels the touches', () => {
      const { drag, tab } = holdUntilLifted();

      expect(tab.classList.contains('ht-sheets-bar__tab--lifted')).toBe(true);

      host.dispatchEvent(touch('touchcancel', 0));

      const move = touch('touchmove', 1);

      host.dispatchEvent(move);

      expect(move.defaultPrevented).toBe(false);

      drag.destroy();
    });

    it('removes its touch listeners when a press that never lifted ends', () => {
      host = buildStrip(3);

      const eventManager = new EventManager({});
      const removeEventListener = jest.spyOn(eventManager, 'removeEventListener');
      const drag = new TabDrag(dragOptions({ eventManager, timers }), jest.fn());
      const tab = host.children[0];

      drag.start(finger('pointerdown', 50, tab), tab, 1);
      removeEventListener.mockClear();
      send(finger('pointerup', 50, tab));

      expect(removeEventListener).toHaveBeenCalledWith(host, 'touchend', expect.any(Function));

      drag.destroy();
    });

    it('keeps blocking the pan while the held finger stays after a second one lifts', () => {
      const { drag, tab } = holdUntilLifted();

      tab.dispatchEvent(touch('touchend', 1));

      const move = touch('touchmove', 1);

      tab.dispatchEvent(move);

      expect(move.defaultPrevented).toBe(true);

      drag.destroy();
    });
  });
});
