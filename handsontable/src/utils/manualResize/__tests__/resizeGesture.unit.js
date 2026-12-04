import EventManager from '../../../eventManager';
import { OperationScope } from '../../../core/operationScope';
import { DragController } from '../../../dragController';
import { ResizeGesture } from '../resizeGesture';

/**
 * The gesture takes the grid, the axis and its owning plugin through its constructor, so these
 * specs hand it small stand-ins through that same interface - no module is mocked. What they pin is
 * what the shared module owns and a real grid cannot isolate: the press, double-click and
 * autoresize state, the teardown traps recorded under DEV-2719, and which CSS property each
 * orientation moves. Layout is jsdom's, where every offset size is 0.
 */
describe('ResizeGesture', () => {
  let rootElement;
  let eventManager;
  let dragController;

  afterEach(() => {
    dragController?.destroy();
    eventManager?.destroy();
    rootElement?.remove();
  });

  function createGrid({ rtl = false, selectedRanges = [], frozen = {} } = {}) {
    rootElement = document.createElement('div');

    const table = document.createElement('table');
    const tbody = document.createElement('tbody');
    const tr = document.createElement('tr');
    const th = document.createElement('th');

    tr.appendChild(th);
    tbody.appendChild(tr);
    table.appendChild(tbody);
    rootElement.appendChild(table);
    document.body.appendChild(rootElement);

    const timeouts = [];
    const microtasks = [];
    const state = { rtl };
    const operationScope = new OperationScope();
    const hookCallbacks = new Map();

    dragController = new DragController({ rootDocument: document, rootWindow: window, getPlugin: () => undefined });

    const hot = {
      _getDragController: () => dragController,
      _getOperationScope: () => operationScope,
      runOperation: (name, callback, source) => operationScope.run(name, source, callback),
      rootDocument: document,
      rootWindow: window,
      rootElement,
      isRtl: () => state.rtl,
      getDirectionFactor: () => (state.rtl ? -1 : 1),
      _registerTimeout: jest.fn((callback) => {
        timeouts.push(callback);

        return timeouts.length;
      }),
      _registerMicrotask: jest.fn(callback => microtasks.push(callback)),
      runHooks: jest.fn(),
      addHook: (name, callback) => {
        const callbacks = hookCallbacks.get(name) ?? [];

        if (!callbacks.includes(callback)) {
          callbacks.push(callback);
          hookCallbacks.set(name, callbacks);
        }
      },
      removeHook: (name, callback) => {
        const callbacks = hookCallbacks.get(name) ?? [];

        hookCallbacks.set(name, callbacks.filter(entry => entry !== callback));
      },
      fireHook: (name) => {
        (hookCallbacks.get(name) ?? []).forEach(callback => callback());
      },
      listen: jest.fn(),
      render: jest.fn(),
      getTranslatedPhrase: jest.fn(key => key),
      getSelectedRange: () => selectedRanges,
      getSettings: () => ({ fixedRowsTop: 0, fixedRowsBottom: 0, fixedColumnsStart: 0, ...frozen }),
      countRows: () => frozen.rows ?? 10,
      countCols: () => frozen.cols ?? 10,
      selection: {
        isSelected: () => selectedRanges.length > 0,
        isSelectedByCorner: () => false,
      },
      view: {
        _wt: { wtTable: { getCoords: () => ({ row: 2, col: 3 }) } },
        getTableWidth: () => 400,
        getTableHeight: () => 300,
        countFixedColumnsEnd: () => frozen.fixedColumnsEnd ?? 0,
        countFixedColumnsStart: () => frozen.fixedColumnsStart ?? 0,
        countFixedRowsTop: () => frozen.fixedRowsTop ?? 0,
        countFixedRowsBottom: () => frozen.fixedRowsBottom ?? 0,
      },
    };

    return { hot, th, state, timeouts, microtasks, operationScope };
  }

  function createAxis(orientation, overrides = {}) {
    return {
      orientation,
      handleClassName: 'testResizer',
      guideClassName: 'testResizerGuide',
      beforeResizeHook: 'beforeTestResize',
      afterResizeHook: 'afterTestResize',
      operationName: 'resize_test',
      operationSource: 'test.resize_test',
      getIndexMapper: () => ({ getVisualFromRenderableIndex: index => index }),
      getCoordsIndex: coords => (orientation === 'vertical' ? coords.row : coords.col),
      isSelectedByHeader: () => true,
      isHeaderElement: () => true,
      canResizeHeader: () => true,
      getHeaderPosition: () => ({ top: 100, start: 50 }),
      getHookSize: (_hot, _index, newSize) => newSize,
      ...overrides,
    };
  }

  function createOwner() {
    return {
      isActive: jest.fn(() => true),
      clampSize: jest.fn(size => size),
      setManualSize: jest.fn((_index, size) => size),
    };
  }

  function createGesture({ orientation = 'vertical', rtl = false, selectedRanges, frozen, axis: axisOverrides } = {}) {
    const grid = createGrid({ rtl, selectedRanges, frozen });
    const axis = createAxis(orientation, axisOverrides);
    const owner = createOwner();
    const gesture = new ResizeGesture(grid.hot, axis, owner);

    eventManager = new EventManager({});
    gesture.bindEvents(eventManager);

    return {
      ...grid,
      axis,
      owner,
      gesture,
      handle: () => rootElement.querySelector('.testResizer'),
      guide: () => rootElement.querySelector('.testResizerGuide'),
    };
  }

  function mouse(type, target, { pageX = 0, pageY = 0 } = {}) {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true });

    Object.defineProperty(event, 'pageX', { value: pageX });
    Object.defineProperty(event, 'pageY', { value: pageY });
    target.dispatchEvent(event);
  }

  function afterResizeCalls(hot) {
    return hot.runHooks.mock.calls.filter(([hookName]) => hookName === 'afterTestResize');
  }

  describe('drag', () => {
    it('should store the size the pointer describes and confirm it through the axis hooks', () => {
      const { hot, th, owner, handle } = createGesture({
        // The row axis reports the rendered height rather than the dragged one - the payload must come
        // from the axis, not from the stored size.
        axis: { getHookSize: (_hot, _index, newSize) => newSize + 5 },
      });

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 10 });
      mouse('mousemove', document.documentElement, { pageY: 40 });

      // Nothing is stored before the release, so a step that settles during the drag records none
      // of it.
      expect(owner.clampSize).toHaveBeenLastCalledWith(30);
      expect(owner.setManualSize).not.toHaveBeenCalled();

      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize.mock.calls).toEqual([[2, 30]]);
      expect(hot.runHooks).toHaveBeenCalledWith('beforeTestResize', 35, 2, false);
      expect(hot.runHooks).toHaveBeenCalledWith('afterTestResize', 35, 2, false);
    });

    it('should record a whole drag as one undo step that the press opens and the release closes', () => {
      const { th, owner, handle, operationScope } = createGesture();
      const opened = jest.fn();
      const settled = jest.fn();
      // Whether the step was still open when each size was written.
      const writesInsideStep = [];

      operationScope.addOpenListener(opened);
      operationScope.addSettleListener(settled);
      owner.setManualSize.mockImplementation((_index, size) => {
        writesInsideStep.push(opened.mock.calls.length === 1 && settled.mock.calls.length === 0);

        return size;
      });

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 10 });

      // The press opens the step, so the state before the drag is the one an undo returns to.
      expect(opened).toHaveBeenCalledTimes(1);
      expect(settled).not.toHaveBeenCalled();

      mouse('mousemove', document.documentElement, { pageY: 20 });
      mouse('mousemove', document.documentElement, { pageY: 40 });

      expect(settled).not.toHaveBeenCalled();

      mouse('mouseup', document.documentElement);

      expect(opened).toHaveBeenCalledTimes(1);
      expect(settled).toHaveBeenCalledTimes(1);
      expect(settled.mock.calls[0][0].name).toBe('resize_test');
      expect(writesInsideStep.every(Boolean)).toBe(true);
    });

    it('should end the undo step of a drag the context menu aborts', () => {
      const { th, handle, operationScope } = createGesture();
      const settled = jest.fn();

      operationScope.addSettleListener(settled);

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 10 });
      mouse('mousemove', document.documentElement, { pageY: 40 });
      mouse('contextmenu', handle());

      expect(settled).toHaveBeenCalledTimes(1);
    });

    it('should store nothing and keep the start size when Escape cancels a drag', () => {
      const { th, owner, handle, guide } = createGesture();

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 10 });
      mouse('mousemove', document.documentElement, { pageY: 40 });
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize).not.toHaveBeenCalled();
      expect(guide()).toBeNull();
    });

    it('should end the press, storing nothing, when the release comes after the owner was disabled', () => {
      const { th, owner, handle } = createGesture();

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 10 });
      mouse('mousemove', document.documentElement, { pageY: 40 });
      owner.isActive.mockReturnValue(false);
      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize).not.toHaveBeenCalled();

      owner.isActive.mockReturnValue(true);
      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 10 });
      mouse('mousemove', document.documentElement, { pageY: 40 });
      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize).toHaveBeenCalledWith(2, 30);
    });

    it('should close a step left by a press with no release, and record the next drag in a step of its own', () => {
      const { th, owner, handle, operationScope } = createGesture();
      const opened = jest.fn();
      const settled = jest.fn();
      const writtenInto = [];

      operationScope.addOpenListener(opened);
      operationScope.addSettleListener(settled);
      owner.setManualSize.mockImplementation((_index, size) => {
        writtenInto.push(operationScope.current());

        return size;
      });

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 10 });
      mouse('mousemove', document.documentElement, { pageY: 30 });
      // The mouseup of that drag never arrives. The next press closes its step, empty.
      mouse('mousedown', handle(), { pageY: 10 });

      expect(opened).toHaveBeenCalledTimes(2);
      expect(settled).toHaveBeenCalledTimes(1);
      expect(settled.mock.calls[0][0]).toBe(opened.mock.calls[0][0]);
      expect(settled.mock.calls[0][0].journal).toEqual([]);

      mouse('mousemove', document.documentElement, { pageY: 40 });
      mouse('mouseup', document.documentElement);

      expect(opened).toHaveBeenCalledTimes(2);
      expect(settled).toHaveBeenCalledTimes(2);
      expect(settled.mock.calls[1][0]).toBe(opened.mock.calls[1][0]);
      expect(writtenInto).toEqual([opened.mock.calls[1][0]]);
    });

    it('should resize every index of a header selection the drag starts in', () => {
      const range = {
        getTopStartCorner: () => ({ row: 1, col: 0 }),
        getBottomEndCorner: () => ({ row: 3, col: 4 }),
      };
      const { th, owner, handle } = createGesture({ selectedRanges: [range] });

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 0 });
      mouse('mousemove', document.documentElement, { pageY: 25 });
      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize.mock.calls).toEqual([[1, 25], [2, 25], [3, 25]]);
    });

    it('should resize only the dragged index when the drag starts outside the selection', () => {
      // The other half of the same rule: the selection covers rows 5-7, the drag starts on row 2.
      // Without the fallback the drag would resize the selected rows and leave the dragged one.
      const range = {
        getTopStartCorner: () => ({ row: 5, col: 0 }),
        getBottomEndCorner: () => ({ row: 7, col: 4 }),
      };
      const { th, owner, handle } = createGesture({ selectedRanges: [range] });

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 0 });
      mouse('mousemove', document.documentElement, { pageY: 25 });
      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize.mock.calls).toEqual([[2, 25]]);
    });

    it('should resize only the dragged index when the selection is not a whole-row selection', () => {
      // The gate, not the range, is what limits this one: rows 1-3 DO contain the dragged row 2, so
      // if `isSelectedByHeader` stopped being consulted the drag would resize all three.
      const range = {
        getTopStartCorner: () => ({ row: 1, col: 0 }),
        getBottomEndCorner: () => ({ row: 3, col: 4 }),
      };
      const { th, owner, handle } = createGesture({
        selectedRanges: [range],
        axis: { isSelectedByHeader: () => false },
      });

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 0 });
      mouse('mousemove', document.documentElement, { pageY: 25 });
      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize.mock.calls).toEqual([[2, 25]]);
    });

    it('should resize an index once when two selection ranges overlap', () => {
      // Rows 1-3 and 2-4 share rows 2 and 3. Without the `Set` those two get `setManualSize()` twice
      // and their resize hooks fire twice.
      const ranges = [
        {
          getTopStartCorner: () => ({ row: 1, col: 0 }),
          getBottomEndCorner: () => ({ row: 3, col: 4 }),
        },
        {
          getTopStartCorner: () => ({ row: 2, col: 0 }),
          getBottomEndCorner: () => ({ row: 4, col: 4 }),
        },
      ];
      const { th, owner, handle } = createGesture({ selectedRanges: ranges });

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 0 });
      mouse('mousemove', document.documentElement, { pageY: 25 });
      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize.mock.calls).toEqual([[1, 25], [2, 25], [3, 25], [4, 25]]);
    });

    it('should do nothing on a mouseup that ends no drag', () => {
      const { hot, th } = createGesture();

      mouse('mouseover', th);
      mouse('mouseup', document.documentElement);

      expect(hot.runHooks).not.toHaveBeenCalled();
    });

    it.each([['middle', 1], ['right', 2]])(
      'should open no step, arm no timer and count no double-click on a %s press of the handle', (_name, button) => {
        const { hot, th, handle } = createGesture();

        mouse('mouseover', th);

        const press = () => handle().dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button }));

        press();
        press();

        expect(hot._registerTimeout).not.toHaveBeenCalled();
        expect(hot.listen).not.toHaveBeenCalled();
        expect(hot._getDragController().isPressed()).toBe(false);

        mouse('mousedown', handle(), { pageY: 10 });

        expect(hot._registerTimeout).toHaveBeenCalledTimes(1);

        mouse('mouseup', document.documentElement, { pageY: 10 });
        mouse('mousedown', handle(), { pageY: 10 });

        expect(afterResizeCalls(hot)).toHaveLength(0);
      });

    it('should listen when the handle is pressed', () => {
      const { hot, th, handle } = createGesture();

      mouse('mouseover', th);

      expect(hot.listen).not.toHaveBeenCalled();

      mouse('mousedown', handle(), { pageY: 10 });

      expect(hot.listen).toHaveBeenCalledTimes(1);
    });
  });

  describe('geometry', () => {
    it('should move the handle onto the header an undo or a redo leaves behind', () => {
      let top = 100;
      const { hot, th, handle } = createGesture({
        axis: { getHeaderPosition: () => ({ top, start: 50 }) },
      });

      mouse('mouseover', th);

      expect(handle().style.top).toBe('94px');

      top = 60;
      hot.fireHook('afterUndo');

      expect(handle().style.top).toBe('54px');

      top = 20;
      hot.fireHook('afterRedo');

      expect(handle().style.top).toBe('14px');
    });

    it('should keep the handle where the drag put it when an undo runs during the press', () => {
      let top = 100;
      const { hot, th, owner, handle } = createGesture({
        axis: { getHeaderPosition: () => ({ top, start: 50 }) },
      });

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 10 });
      mouse('mousemove', document.documentElement, { pageY: 40 });

      expect(handle().style.top).toBe('124px');

      top = 60;
      hot.fireHook('afterUndo');

      expect(handle().style.top).toBe('124px');

      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize).toHaveBeenCalledWith(2, 30);
    });

    it('should leave the handle detached when an undo runs after it was removed', () => {
      let top = 100;
      const { hot, th, gesture, handle } = createGesture({
        axis: { getHeaderPosition: () => ({ top, start: 50 }) },
      });

      mouse('mouseover', th);
      gesture.detach();

      top = 60;
      hot.fireHook('afterUndo');

      expect(handle()).toBeNull();
    });

    it('should detach the handle when an undo removes the header it sits on', () => {
      const { hot, th, handle } = createGesture();

      mouse('mouseover', th);
      expect(handle()).not.toBeNull();

      th.remove();
      hot.fireHook('afterUndo');

      expect(handle()).toBeNull();
    });

    it('should ignore undo and redo after destroy', () => {
      let top = 100;
      const { hot, th, gesture, handle } = createGesture({
        axis: { getHeaderPosition: () => ({ top, start: 50 }) },
      });

      mouse('mouseover', th);

      const element = handle();

      expect(element.style.top).toBe('94px');

      gesture.destroy();
      rootElement.appendChild(element);

      top = 60;
      hot.fireHook('afterUndo');
      hot.fireHook('afterRedo');

      expect(element.isConnected).toBe(true);
      expect(element.style.top).toBe('94px');
    });

    it('should move the top of the handle for a vertical axis', () => {
      const { th, handle } = createGesture({ orientation: 'vertical' });

      mouse('mouseover', th);

      // Along the axis: the header's top minus the 6px handle offset, plus its height (0 in jsdom).
      expect(handle().style.top).toBe('94px');
      expect(handle().style.left).toBe('50px');
      expect(handle().style.width).toBe('0px');
      expect(handle().style.height).toBe('');
    });

    it('should move the inline start edge of the handle for a horizontal axis', () => {
      const { th, handle } = createGesture({ orientation: 'horizontal' });

      mouse('mouseover', th);

      expect(handle().style.left).toBe('44px');
      expect(handle().style.top).toBe('100px');
      expect(handle().style.height).toBe('0px');
      expect(handle().style.width).toBe('');
    });

    it('should resolve the inline edge when it writes, so RTL enabled after construction moves the right edge', () => {
      const { th, state, handle } = createGesture({ orientation: 'horizontal', rtl: false });

      // Flipped after the gesture was built. A property captured at construction would still write `left`.
      state.rtl = true;
      mouse('mouseover', th);

      expect(handle().style.right).toBe('44px');
      expect(handle().style.left).toBe('');
    });

    // Two grids cannot share one `it()`: `afterEach` tears down whichever grid the module-level
    // `eventManager` and `rootElement` hold, so a second grid built inside the same test leaks the
    // first one's window listeners into the rest of this file whenever an assertion throws first.
    it('should flip the pointer delta under RTL for a horizontal axis', () => {
      const horizontal = createGesture({ orientation: 'horizontal', rtl: true });

      mouse('mouseover', horizontal.th);
      mouse('mousedown', horizontal.handle(), { pageX: 100 });
      // Moving towards the inline start (left under RTL) widens the column.
      mouse('mousemove', document.documentElement, { pageX: 70 });
      mouse('mouseup', document.documentElement);

      expect(horizontal.owner.setManualSize).toHaveBeenLastCalledWith(3, 30);
    });

    describe('a header anchored to the inline end (the frozen end columns)', () => {
      // The header is 80px wide and starts 50px from the inline start. Its inline-end edge cannot move.
      function createAnchored({ rtl }) {
        const grid = createGesture({
          orientation: 'horizontal',
          rtl,
          axis: { isAnchoredAtInlineEnd: () => true },
        });

        Object.defineProperty(grid.th, 'offsetWidth', { value: 80 });

        return grid;
      }

      it('should put the handle on the inline-start edge of the header', () => {
        const { th, handle } = createAnchored({ rtl: false });

        mouse('mouseover', th);

        // The header starts at 50, the handle is centered on that edge (6px before it).
        expect(handle().style.left).toBe('44px');
      });

      it('should widen the column when the pointer moves towards the inline start, and move the handle with it', () => {
        const { th, handle, owner } = createAnchored({ rtl: false });

        mouse('mouseover', th);
        mouse('mousedown', handle(), { pageX: 100 });
        mouse('mousemove', document.documentElement, { pageX: 70 });

        expect(owner.clampSize).toHaveBeenLastCalledWith(110);
        expect(handle().style.left).toBe('14px');

        mouse('mouseup', document.documentElement);

        expect(owner.setManualSize).toHaveBeenLastCalledWith(3, 110);
      });

      it('should narrow the column when the pointer moves towards the inline end', () => {
        const { th, handle, owner } = createAnchored({ rtl: false });

        mouse('mouseover', th);
        mouse('mousedown', handle(), { pageX: 100 });
        mouse('mousemove', document.documentElement, { pageX: 130 });
        mouse('mouseup', document.documentElement);

        expect(owner.setManualSize).toHaveBeenLastCalledWith(3, 50);
      });

      it('should widen the column when the pointer moves towards the inline start under RTL (to the right)', () => {
        const { th, handle, owner } = createAnchored({ rtl: true });

        mouse('mouseover', th);

        expect(handle().style.right).toBe('44px');

        mouse('mousedown', handle(), { pageX: 100 });
        mouse('mousemove', document.documentElement, { pageX: 130 });

        expect(handle().style.right).toBe('14px');

        mouse('mouseup', document.documentElement);

        expect(owner.setManualSize).toHaveBeenLastCalledWith(3, 110);
      });

      it('should leave a header that is not anchored on its inline-end edge', () => {
        const { th, handle } = createGesture({ orientation: 'horizontal' });

        Object.defineProperty(th, 'offsetWidth', { value: 80 });
        mouse('mouseover', th);

        expect(handle().style.left).toBe('124px');
      });
    });

    it('should not flip the pointer delta under RTL for a vertical axis', () => {
      const vertical = createGesture({ orientation: 'vertical', rtl: true });

      mouse('mouseover', vertical.th);
      mouse('mousedown', vertical.handle(), { pageY: 100 });
      mouse('mousemove', document.documentElement, { pageY: 130 });
      mouse('mouseup', document.documentElement);

      expect(vertical.owner.setManualSize).toHaveBeenLastCalledWith(2, 30);
    });
  });

  describe('the mark of a frozen edge', () => {
    // The stand-in header sits at row 2 and column 3, so a vertical handle belongs to the edge after 3 rows, and a
    // horizontal one to the edge after 4 columns (after 3 when the header is anchored to the inline end).
    function hover({ orientation = 'vertical', frozen, axis } = {}) {
      const grid = createGesture({ orientation, frozen, axis });

      mouse('mouseover', grid.th);

      return grid.handle().classList;
    }

    it('should mark the handle on the edge where the first frozen rows end', () => {
      const classes = hover({ frozen: { fixedRowsTop: 3 } });

      expect(classes.contains('ht-resize-handle--freeze-before')).toBe(true);
      expect(classes.contains('ht-resize-handle--freeze-after')).toBe(false);
    });

    it('should mark the handle on the edge where the last frozen rows start', () => {
      // 10 rows, the last 7 are frozen: the band starts after the first 3
      const classes = hover({ frozen: { fixedRowsBottom: 7 } });

      expect(classes.contains('ht-resize-handle--freeze-after')).toBe(true);
      expect(classes.contains('ht-resize-handle--freeze-before')).toBe(false);
    });

    it('should mark the handle on the edge where the first frozen columns end', () => {
      const classes = hover({ orientation: 'horizontal', frozen: { fixedColumnsStart: 4 } });

      expect(classes.contains('ht-resize-handle--freeze-before')).toBe(true);
    });

    it('should mark the handle of a header anchored to the inline end with the edge where the end columns start',
      () => {
        // 10 columns, the last 7 are frozen: the band starts after the first 3, which is the edge of this header
        const classes = hover({
          orientation: 'horizontal',
          frozen: { fixedColumnsEnd: 7 },
          axis: { isAnchoredAtInlineEnd: () => true },
        });

        expect(classes.contains('ht-resize-handle--freeze-after')).toBe(true);
        expect(classes.contains('ht-resize-handle--freeze-before')).toBe(false);
      });

    it('should not mark a handle on an edge that is not the edge of a frozen band', () => {
      const classes = hover({ frozen: { fixedRowsTop: 5, fixedRowsBottom: 2 } });

      expect(classes.contains('ht-resize-handle--freeze-before')).toBe(false);
      expect(classes.contains('ht-resize-handle--freeze-after')).toBe(false);
    });

    it('should not read the end of the grid as a frozen edge when nothing is frozen at the bottom', () => {
      // 3 rows, so the edge after the third row is the end of the grid, and the empty band must not claim it
      const classes = hover({ frozen: { rows: 3 } });

      expect(classes.contains('ht-resize-handle--freeze-after')).toBe(false);
    });

    it('should clear the mark when the handle moves to an edge that is not frozen', () => {
      const grid = createGesture({ frozen: { fixedRowsTop: 3 } });

      mouse('mouseover', grid.th);
      expect(grid.handle().classList.contains('ht-resize-handle--freeze-before')).toBe(true);

      grid.hot.view._wt.wtTable.getCoords = () => ({ row: 5, col: 3 });
      mouse('mouseover', grid.th);

      expect(grid.handle().classList.contains('ht-resize-handle--freeze-before')).toBe(false);
    });
  });

  describe('a header that renders wider than the size the owner stores for it', () => {
    // The header renders 80px wide, 15px of which the owner adds on every render, so it stores 65.
    function createPadded(options) {
      const grid = createGesture({ orientation: 'horizontal', ...options });

      grid.owner.getRenderedOverhead = jest.fn(() => 15);
      Object.defineProperty(grid.th, 'offsetWidth', { value: 80 });

      return grid;
    }

    it('should ask the owner for the overhead of the header being resized', () => {
      const { th, owner } = createPadded();

      mouse('mouseover', th);

      expect(owner.getRenderedOverhead).toHaveBeenCalledWith(3);
    });

    it('should store the pointer travel on top of the size without the overhead', () => {
      const { th, handle, owner, hot } = createPadded();

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageX: 100 });
      mouse('mousemove', document.documentElement, { pageX: 130 });

      expect(owner.clampSize).toHaveBeenLastCalledWith(95);

      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize).toHaveBeenLastCalledWith(3, 95);
      expect(hot.runHooks).toHaveBeenCalledWith('afterTestResize', 95, 3, false);
    });

    it('should keep the handle on the rendered edge of the header', () => {
      const { th, handle, guide, gesture } = createPadded();

      mouse('mouseover', th);

      // The header starts at 50 and renders 80px wide: its end is 130, the handle is 6px before it.
      expect(handle().style.left).toBe('124px');

      mouse('mousedown', handle(), { pageX: 100 });
      mouse('mousemove', document.documentElement, { pageX: 130 });

      expect(handle().style.left).toBe('154px');
      // The guide follows the handle, and the size the pointer describes is the rendered one.
      expect(guide().style.left).toBe('154px');
      expect(gesture.getCurrentSize()).toBe(110);
    });

    it('should store nothing when the pointer does not move', () => {
      const { th, handle, owner } = createPadded();

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageX: 100 });
      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize).not.toHaveBeenCalled();
    });

    it('should store the pointer travel on top of the size without the overhead for a header anchored to the inline end', () => {
      const { th, handle, owner } = createPadded({ axis: { isAnchoredAtInlineEnd: () => true } });

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageX: 100 });
      mouse('mousemove', document.documentElement, { pageX: 70 });

      // The handle stays on the inline-start edge, which moves with the pointer.
      expect(handle().style.left).toBe('14px');

      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize).toHaveBeenLastCalledWith(3, 95);
    });

    it('should store the pointer travel on top of the size without the overhead under RTL', () => {
      const { th, handle, owner } = createPadded({ rtl: true });

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageX: 100 });
      mouse('mousemove', document.documentElement, { pageX: 70 });
      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize).toHaveBeenLastCalledWith(3, 95);
    });

    it('should restore the size without the overhead when a before-resize hook cancels the drag', () => {
      const { th, handle, owner, hot } = createPadded();

      hot.runHooks.mockImplementation(hookName => (hookName === 'beforeTestResize' ? false : undefined));
      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageX: 100 });
      mouse('mousemove', document.documentElement, { pageX: 130 });
      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize).toHaveBeenLastCalledWith(3, 65);
    });
  });

  describe('teardown (DEV-2719)', () => {
    it('should keep a drag in flight across detach(), so its mouseup still confirms the size', () => {
      // `updatePlugin()` runs `disablePlugin(); enablePlugin();` - and so `detach()` - on every
      // `updateSettings()` carrying the plugin's own key, which a framework wrapper sends on every
      // re-render. Resetting the drag there dropped the drag with no after-resize hook.
      const { hot, th, gesture, owner, handle, guide, operationScope } = createGesture();
      const opened = jest.fn();
      const settled = jest.fn();
      const writtenInto = [];

      operationScope.addOpenListener(opened);
      operationScope.addSettleListener(settled);
      owner.setManualSize.mockImplementation((_index, size) => {
        writtenInto.push(operationScope.current());

        return size;
      });

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 0 });
      mouse('mousemove', document.documentElement, { pageY: 20 });

      // The premise: a drag attaches both elements, so the detach below has something to remove.
      expect(handle().parentNode).toBe(rootElement);
      expect(guide().parentNode).toBe(rootElement);

      gesture.detach();

      expect(rootElement.querySelector('.testResizer')).toBe(null);
      expect(rootElement.querySelector('.testResizerGuide')).toBe(null);
      // The detach closes the step the press holds. Nothing was stored in it yet.
      expect(settled).toHaveBeenCalledTimes(1);
      expect(settled.mock.calls[0][0].journal).toEqual([]);

      mouse('mouseup', document.documentElement);

      expect(afterResizeCalls(hot)).toEqual([['afterTestResize', 20, 2, false]]);
      // The release records the drag in a step of its own.
      expect(opened).toHaveBeenCalledTimes(2);
      expect(settled).toHaveBeenCalledTimes(2);
      expect(writtenInto).toEqual([opened.mock.calls[1][0]]);
    });

    it('should keep both elements attached, but inactive, after a completed drag', () => {
      const { th, handle, guide } = createGesture();

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 0 });
      mouse('mousemove', document.documentElement, { pageY: 20 });
      mouse('mouseup', document.documentElement);

      expect(handle().parentNode).toBe(rootElement);
      expect(guide().parentNode).toBe(rootElement);
      expect(handle().classList.contains('active')).toBe(false);
      expect(guide().classList.contains('active')).toBe(false);
    });

    it('should abort a drag on a context menu over the handle, and ignore the mouseover that follows it', () => {
      const { hot, th, handle, microtasks } = createGesture();

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 0 });
      mouse('mousemove', document.documentElement, { pageY: 20 });

      const handleElement = handle();

      mouse('contextmenu', handleElement);

      expect(rootElement.querySelector('.testResizer')).toBe(null);

      mouse('mouseup', document.documentElement);

      expect(hot.runHooks).not.toHaveBeenCalled();

      mouse('mouseover', th);

      expect(rootElement.querySelector('.testResizer')).toBe(null);

      microtasks.forEach(callback => callback());
      mouse('mouseover', th);

      expect(rootElement.querySelector('.testResizer')).toBe(handleElement);
    });

    it('should not resize from a double-click window that closes after the owner was disabled', () => {
      const { hot, th, owner, handle, timeouts } = createGesture();

      mouse('mouseover', th);
      mouse('mousedown', handle());
      mouse('mouseup', document.documentElement);
      mouse('mousedown', handle());
      mouse('mouseup', document.documentElement);

      // the double-click window, and the announcement of the pick that the first release armed
      expect(hot._registerTimeout).toHaveBeenCalledTimes(2);

      owner.isActive.mockReturnValue(false);
      timeouts[0]();

      expect(hot.runHooks).not.toHaveBeenCalled();
      expect(owner.setManualSize).not.toHaveBeenCalled();

      // The bail resets the window, so a press after a re-enable arms a fresh one.
      owner.isActive.mockReturnValue(true);
      mouse('mouseover', th);
      mouse('mousedown', handle());

      expect(hot._registerTimeout).toHaveBeenCalledTimes(3);
    });
  });

  describe('click, then click', () => {
    function press(target, { clientX = 0, clientY = 0 } = {}) {
      target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, clientX, clientY }));
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX, clientY }));
    }

    // a click on the handle that moves nothing arms the pick
    function arm({ th, handle }) {
      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageX: 30, pageY: 30 });
      mouse('mouseup', document.documentElement, { pageX: 30, pageY: 30 });
    }

    function placeHeader(th) {
      th.getBoundingClientRect = () => ({ left: 100, right: 150, top: 20, bottom: 40, width: 50, height: 20 });
    }

    it('should store the distance from the start of the header to the click, on the column axis', () => {
      const context = createGesture({ orientation: 'horizontal' });

      placeHeader(context.th);
      arm(context);
      press(context.th, { clientX: 260 });

      expect(context.owner.setManualSize.mock.calls).toEqual([[3, 160]]);
      expect(context.hot.runHooks).toHaveBeenCalledWith('beforeTestResize', 160, 3, false);
      expect(context.hot.runHooks).toHaveBeenCalledWith('afterTestResize', 160, 3, false);
    });

    it('should store the distance from the top of the header to the click, on the row axis', () => {
      const context = createGesture({ orientation: 'vertical' });

      placeHeader(context.th);
      arm(context);
      press(context.th, { clientY: 110 });

      expect(context.owner.setManualSize.mock.calls).toEqual([[2, 90]]);
    });

    it('should measure from the inline end of the header under RTL', () => {
      const context = createGesture({ orientation: 'horizontal', rtl: true });

      placeHeader(context.th);
      arm(context);
      press(context.th, { clientX: 20 });

      expect(context.owner.setManualSize.mock.calls).toEqual([[3, 130]]);
    });

    it('should measure from the inline end of the grid for a header anchored there', () => {
      const context = createGesture({ orientation: 'horizontal', axis: { isAnchoredAtInlineEnd: () => true } });

      placeHeader(context.th);
      arm(context);
      press(context.th, { clientX: 70 });

      expect(context.owner.setManualSize.mock.calls).toEqual([[3, 80]]);
    });

    it('should store nothing when a drag of the handle moved, and arm no pick', () => {
      const context = createGesture({ orientation: 'horizontal' });

      placeHeader(context.th);
      mouse('mouseover', context.th);
      mouse('mousedown', context.handle(), { pageX: 30 });
      mouse('mousemove', document.documentElement, { pageX: 50 });
      mouse('mouseup', document.documentElement, { pageX: 50 });
      context.owner.setManualSize.mockClear();
      press(context.th, { clientX: 260 });

      expect(context.owner.setManualSize).not.toHaveBeenCalled();
    });

    it('should arm no pick when the clamp leaves the size as it was after a drag', () => {
      const context = createGesture({ orientation: 'horizontal' });

      // a column at its minimum width dragged narrower: the clamp answers the start size again
      context.owner.clampSize.mockImplementation(() => 0);
      placeHeader(context.th);
      mouse('mouseover', context.th);
      mouse('mousedown', context.handle(), { pageX: 30 });
      mouse('mousemove', document.documentElement, { pageX: 15 });
      mouse('mouseup', document.documentElement, { pageX: 15 });
      context.owner.setManualSize.mockClear();
      press(context.th, { clientX: 260 });

      expect(context.owner.setManualSize).not.toHaveBeenCalled();
    });

    it('should arm the pick for a press held past the double-click window', () => {
      const context = createGesture({ orientation: 'horizontal' });

      placeHeader(context.th);
      mouse('mouseover', context.th);
      mouse('mousedown', context.handle(), { pageX: 30 });
      // 500ms later the window ends and the count is back to 0
      context.gesture.afterMouseDownTimeout();
      mouse('mouseup', document.documentElement, { pageX: 30 });
      press(context.th, { clientX: 260 });

      expect(context.owner.setManualSize.mock.calls).toEqual([[3, 160]]);
    });

    it('should stay armed through detach(), which a wrapper re-render runs', () => {
      const context = createGesture({ orientation: 'horizontal' });

      placeHeader(context.th);
      arm(context);
      context.gesture.detach();
      press(context.th, { clientX: 260 });

      expect(context.owner.setManualSize.mock.calls).toEqual([[3, 160]]);
    });

    it('should end the pick when abort() runs, so the next click resizes nothing', () => {
      const context = createGesture({ orientation: 'horizontal' });

      placeHeader(context.th);
      arm(context);
      context.gesture.abort();
      press(context.th, { clientX: 260 });

      expect(context.owner.setManualSize).not.toHaveBeenCalled();
    });

    it('should end the pick when destroy() runs', () => {
      const context = createGesture({ orientation: 'horizontal' });

      placeHeader(context.th);
      arm(context);
      context.gesture.destroy();
      press(context.th, { clientX: 260 });

      expect(context.owner.setManualSize).not.toHaveBeenCalled();
    });

    it('should resize nothing when the header the pick waited on is another one by the click', () => {
      const context = createGesture({ orientation: 'horizontal' });

      placeHeader(context.th);
      arm(context);
      // the grid scrolled and recycled the header element for another column
      context.hot.view._wt.wtTable.getCoords = () => ({ row: 2, col: 5 });
      press(context.th, { clientX: 260 });

      expect(context.owner.setManualSize).not.toHaveBeenCalled();
    });

    it('should resize nothing when a press on the handle ended the pick', () => {
      const context = createGesture({ orientation: 'horizontal' });

      placeHeader(context.th);
      arm(context);
      mouse('mousedown', context.handle(), { pageX: 30 });
      mouse('mouseup', document.documentElement, { pageX: 30 });
      press(context.th, { clientX: 260 });

      expect(context.owner.setManualSize).not.toHaveBeenCalled();
    });
  });

  describe('double-click', () => {
    it('should store the size the before-resize hook answers with', () => {
      const { hot, th, owner, handle, timeouts } = createGesture();

      hot.runHooks.mockImplementation(hookName => (hookName === 'beforeTestResize' ? 55 : undefined));

      mouse('mouseover', th);
      mouse('mousedown', handle());
      mouse('mouseup', document.documentElement);
      mouse('mousedown', handle());
      mouse('mouseup', document.documentElement);

      timeouts[0]();

      expect(owner.setManualSize).toHaveBeenCalledWith(2, 55);
      expect(afterResizeCalls(hot)).toEqual([['afterTestResize', 55, 2, true]]);
    });

    it('should not resize from a double-click window that an abort() ended', () => {
      const { hot, th, owner, gesture, handle, timeouts } = createGesture();

      mouse('mouseover', th);
      mouse('mousedown', handle());
      mouse('mouseup', document.documentElement);
      mouse('mousedown', handle());
      mouse('mouseup', document.documentElement);

      owner.setManualSize.mockClear();
      hot.runHooks.mockClear();
      gesture.abort();
      timeouts[0]();

      expect(hot.runHooks).not.toHaveBeenCalled();
      expect(owner.setManualSize).not.toHaveBeenCalled();
    });

    it('should not resize from a single press', () => {
      const { hot, th, owner, handle, timeouts } = createGesture();

      mouse('mouseover', th);
      mouse('mousedown', handle());
      mouse('mouseup', document.documentElement);

      timeouts[0]();

      expect(hot.runHooks).not.toHaveBeenCalled();
      expect(owner.setManualSize).not.toHaveBeenCalled();
    });

    it('should hide the guide as soon as a held double-click autosizes, without detaching it (DEV-1038)', () => {
      // The second mousedown shows the guide and arms the 500ms window. Autosize runs on that
      // timer, not on mouseup, so a hold after the second press used to leave the guide `active`
      // until the button came up. Hide it when autosize runs. Do not detach it: that is the
      // DEV-2719 flicker, and `hideHandleAndGuide()` only strips `active`.
      const { hot, th, owner, handle, guide, timeouts } = createGesture();

      hot.runHooks.mockImplementation(hookName => (hookName === 'beforeTestResize' ? 55 : undefined));

      mouse('mouseover', th);
      mouse('mousedown', handle());
      mouse('mouseup', document.documentElement);
      mouse('mousedown', handle());

      expect(handle().classList.contains('active')).toBe(true);
      expect(guide().classList.contains('active')).toBe(true);

      timeouts[0]();

      expect(owner.setManualSize).toHaveBeenCalledWith(2, 55);
      expect(afterResizeCalls(hot)).toEqual([['afterTestResize', 55, 2, true]]);
      expect(handle().classList.contains('active')).toBe(false);
      expect(guide().classList.contains('active')).toBe(false);
      expect(handle().parentNode).toBe(rootElement);
      expect(guide().parentNode).toBe(rootElement);

      owner.setManualSize.mockClear();
      hot.runHooks.mockClear();
      mouse('mousemove', document.documentElement, { pageY: 40 });
      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize).not.toHaveBeenCalled();
      expect(hot.runHooks).not.toHaveBeenCalled();
    });

    it('should keep the guide active through a held single press whose window closes without autosize', () => {
      // The other half of DEV-1038: a first mousedown that is held is a drag, not an autosize.
      // Closing the 500ms window must not hide the guide while the button is still down, and
      // must not clear `#pressed` – a later mousemove has to keep following the pointer.
      const { th, owner, handle, guide, timeouts } = createGesture();

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 10 });

      timeouts[0]();

      expect(handle().classList.contains('active')).toBe(true);
      expect(guide().classList.contains('active')).toBe(true);

      mouse('mousemove', document.documentElement, { pageY: 40 });
      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize).toHaveBeenCalledWith(2, 30);
    });

    it('should keep a drag that starts on the second press alive after the autosize timer', () => {
      // A click on the handle followed by a press that starts dragging before the 500ms window
      // closes: the timer still autosizes and hides the guide (DEV-1038), but `#pressed` stays
      // so later mousemove follows the pointer and mouseup saves that size. `#newSize` already
      // differs from `#startSize` after the in-window move, which is how the timeout tells a
      // drag from a still hold.
      const { hot, th, owner, handle, guide, timeouts } = createGesture();

      hot.runHooks.mockImplementation(hookName => (hookName === 'beforeTestResize' ? 55 : undefined));

      mouse('mouseover', th);
      mouse('mousedown', handle(), { pageY: 10 });
      mouse('mouseup', document.documentElement);
      mouse('mousedown', handle(), { pageY: 10 });
      mouse('mousemove', document.documentElement, { pageY: 40 });

      expect(owner.clampSize).toHaveBeenLastCalledWith(30);
      expect(owner.setManualSize).not.toHaveBeenCalled();

      timeouts[0]();

      expect(owner.setManualSize.mock.calls).toEqual([[2, 55]]);
      expect(afterResizeCalls(hot)).toEqual([['afterTestResize', 55, 2, true]]);
      expect(handle().classList.contains('active')).toBe(false);
      expect(guide().classList.contains('active')).toBe(false);

      owner.setManualSize.mockClear();
      hot.runHooks.mockReset();
      mouse('mousemove', document.documentElement, { pageY: 70 });

      expect(owner.clampSize).toHaveBeenLastCalledWith(60);
      expect(owner.setManualSize).not.toHaveBeenCalled();

      mouse('mouseup', document.documentElement);

      expect(owner.setManualSize.mock.calls).toEqual([[2, 60]]);
      expect(hot.runHooks).toHaveBeenCalledWith('beforeTestResize', 60, 2, false);
      expect(hot.runHooks).toHaveBeenCalledWith('afterTestResize', 60, 2, false);
    });
  });
});
