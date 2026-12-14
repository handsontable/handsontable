import DisplaySwitch from 'handsontable/plugins/comments/displaySwitch';
import { CellCoords } from 'handsontable/3rdparty/walkontable/src';

const DEFAULT_HIDE_DELAY = 250;

describe('Comments', () => {
  describe('DisplaySwitch', () => {
    it('should not arm any timer after constructing object', () => {
      jest.useFakeTimers();

      const displaySwitch = new DisplaySwitch(200);

      expect(displaySwitch.getPendingShowCell()).toBeNull();
      expect(jest.getTimerCount()).toBe(0);
    });
  });

  describe('DisplaySwitch.show', () => {
    it('should arm a show for the range after triggering `show` function', () => {
      const displaySwitch = new DisplaySwitch(200);
      const range = { from: new CellCoords(0, 1) };

      jest.useFakeTimers();

      displaySwitch.show(range);

      expect(displaySwitch.getPendingShowCell()).toEqual({ row: 0, col: 1 });
      expect(jest.getTimerCount()).toBe(1);
    });

    it('should set `wasLastActionShow` variable to `true`', () => {
      const displaySwitch = new DisplaySwitch(200);

      displaySwitch.showDebounced = jasmine.createSpy('showDebounced');
      const range = { from: new CellCoords(0, 1) };

      displaySwitch.show(range);

      expect(displaySwitch.wasLastActionShow).toBe(true);
    });

    it('should trigger `show` local hook after calling `show` function', () => {
      const displaySwitch = new DisplaySwitch(700);
      const onShow = jasmine.createSpy('onShow');
      const range = { from: new CellCoords(0, 1) };

      jest.useFakeTimers();

      displaySwitch.addLocalHook('show', onShow);
      displaySwitch.show(range);

      jest.runAllTimers();

      expect(onShow).toHaveBeenCalledWith(0, 1);
    });

    it('should not trigger `show` local hook after calling `show` function as not last one', () => {
      const displaySwitch = new DisplaySwitch(700);
      const onShow = jasmine.createSpy('onShow');
      const range = { from: new CellCoords(0, 1) };

      jest.useFakeTimers();

      displaySwitch.addLocalHook('show', onShow);
      displaySwitch.show(range);
      displaySwitch.hide();

      jest.runAllTimers();

      expect(onShow).not.toHaveBeenCalled();
    });
  });

  describe('DisplaySwitch.hide', () => {
    it('should call timeout inside `hide` function after predefined delay', () => {
      const displaySwitch = new DisplaySwitch(700);

      jest.useFakeTimers();
      const setTimeoutSpy = jest.spyOn(global, 'setTimeout');

      setTimeoutSpy.mockClear();

      displaySwitch.hide();

      expect(setTimeoutSpy.mock.calls.length).toBe(1);
      expect(setTimeoutSpy.mock.calls[0][1]).toBe(DEFAULT_HIDE_DELAY);
    });

    it('should set `wasLastActionShow` variable to `false`', () => {
      const displaySwitch = new DisplaySwitch(200);

      displaySwitch.hide();

      expect(displaySwitch.wasLastActionShow).toBe(false);
    });

    it('should trigger `hide` local hook after calling `hide` function', () => {
      const displaySwitch = new DisplaySwitch(700);
      const onHide = jasmine.createSpy('onHide');

      jest.useFakeTimers();

      displaySwitch.addLocalHook('hide', onHide);
      displaySwitch.hide();

      jest.runAllTimers();

      expect(onHide).toHaveBeenCalled();
    });

    it('should not trigger `hide` local hook after calling `hide` function as not last one', () => {
      const displaySwitch = new DisplaySwitch(700);
      const onHide = jasmine.createSpy('onHide');
      const range = { from: new CellCoords(0, 1) };

      jest.useFakeTimers();

      displaySwitch.addLocalHook('hide', onHide);
      displaySwitch.hide();
      displaySwitch.show(range);

      jest.runAllTimers();

      expect(onHide).not.toHaveBeenCalled();
    });

    it('should keep one pending hide for repeated `hide` calls, on its first schedule', () => {
      const displaySwitch = new DisplaySwitch(700);
      const onHide = jasmine.createSpy('onHide');

      jest.useFakeTimers();

      displaySwitch.addLocalHook('hide', onHide);
      displaySwitch.hide();
      jest.advanceTimersByTime(DEFAULT_HIDE_DELAY - 100);
      displaySwitch.hide();

      expect(jest.getTimerCount()).toBe(1);

      jest.advanceTimersByTime(100);

      expect(onHide).toHaveBeenCalledTimes(1);
    });
  });

  describe('DisplaySwitch show delay', () => {
    it('should run the `show` local hook after the defined delay and not before', () => {
      const displaySwitch = new DisplaySwitch(1000);
      const onShow = jasmine.createSpy('onShow');
      const range = { from: new CellCoords(0, 1) };

      jest.useFakeTimers();

      displaySwitch.addLocalHook('show', onShow);
      displaySwitch.show(range);
      jest.advanceTimersByTime(999);

      expect(onShow).not.toHaveBeenCalled();

      jest.advanceTimersByTime(1);

      expect(onShow).toHaveBeenCalledWith(0, 1);
    });
  });

  describe('DisplaySwitch.updateDelay', () => {
    it('should show after the updated delay', () => {
      const displaySwitch = new DisplaySwitch(1000);
      const onShow = jasmine.createSpy('onShow');
      const range = { from: new CellCoords(0, 1) };

      jest.useFakeTimers();

      displaySwitch.addLocalHook('show', onShow);
      displaySwitch.updateDelay(800);
      displaySwitch.show(range);
      jest.advanceTimersByTime(799);

      expect(onShow).not.toHaveBeenCalled();

      jest.advanceTimersByTime(1);

      expect(onShow).toHaveBeenCalledTimes(1);
    });

    it('should keep a pending show when the delay did not change', () => {
      const displaySwitch = new DisplaySwitch(700);
      const onShow = jasmine.createSpy('onShow');
      const range = { from: new CellCoords(0, 1) };

      jest.useFakeTimers();

      displaySwitch.addLocalHook('show', onShow);
      displaySwitch.show(range);

      // The common call by a distance: `updatePlugin()` reaches `updateDelay()` on every
      // `updateSettings()`, and the wrappers re-send unchanged keys on ordinary commits. A hover
      // the user already started must survive one, or the comment never appears until the pointer
      // moves again.
      displaySwitch.updateDelay(700);

      jest.runAllTimers();

      expect(onShow).toHaveBeenCalledTimes(1);
      expect(onShow).toHaveBeenCalledWith(0, 1);
    });

    it('should carry a pending show over to the rebuilt debounced function', () => {
      const displaySwitch = new DisplaySwitch(700);
      const onShow = jasmine.createSpy('onShow');
      const range = { from: new CellCoords(0, 1) };

      jest.useFakeTimers();

      displaySwitch.addLocalHook('show', onShow);
      displaySwitch.show(range);

      // A real delay change does rebuild, and the pending hover has to come with it - exactly once,
      // so neither the old timer nor the new one is left to fire on its own.
      displaySwitch.updateDelay(300);

      jest.runAllTimers();

      expect(onShow).toHaveBeenCalledTimes(1);
      expect(onShow).toHaveBeenCalledWith(0, 1);
    });

    it('should not carry over a show that a hide already overruled', () => {
      const displaySwitch = new DisplaySwitch(700);
      const onShow = jasmine.createSpy('onShow');
      const range = { from: new CellCoords(0, 1) };

      jest.useFakeTimers();

      displaySwitch.addLocalHook('show', onShow);
      displaySwitch.show(range);
      displaySwitch.hide();

      // The hover is already overruled here, so the rebuild must not bring it back to life. It
      // would sit there waiting on the flag, and the next `cancelHiding()` - which is what
      // `showAtCell()` does when the user opens ANOTHER cell's comment - would set that flag and
      // let the stale timer replace the comment that was just opened.
      displaySwitch.updateDelay(300);
      displaySwitch.cancelHiding();

      jest.runAllTimers();

      expect(onShow).not.toHaveBeenCalled();
    });

    it('should let `keepVisible` cancel a show carried over by a rebuild', () => {
      const displaySwitch = new DisplaySwitch(700);
      const onShow = jasmine.createSpy('onShow');
      const range = { from: new CellCoords(0, 1) };

      jest.useFakeTimers();

      displaySwitch.addLocalHook('show', onShow);
      displaySwitch.show(range);
      displaySwitch.updateDelay(300);

      // The replaced function keeps its timer in its own closure. Left running, it still closes
      // over this instance and shows a comment that `keepVisible()` cannot reach, which is how the
      // editor swapped to another cell while the pointer rested on it.
      displaySwitch.keepVisible();

      jest.runAllTimers();

      expect(onShow).not.toHaveBeenCalled();
    });
  });

  describe('DisplaySwitch.cancelHiding', () => {
    it('should not call function after delay', () => {
      const displaySwitch = new DisplaySwitch(700);
      const onHide = jasmine.createSpy('onHide');

      jest.useFakeTimers();
      const setTimeoutSpy = jest.spyOn(global, 'setTimeout');

      setTimeoutSpy.mockClear();

      displaySwitch.addLocalHook('hide', onHide);
      displaySwitch.hide();
      displaySwitch.cancelHiding();

      jest.runAllTimers();

      expect(setTimeoutSpy.mock.calls.length).toBe(1);
      expect(onHide).not.toHaveBeenCalled();
    });

    it('should leave no pending timer', () => {
      const displaySwitch = new DisplaySwitch(700);

      jest.useFakeTimers();

      displaySwitch.hide();
      displaySwitch.cancelHiding();

      expect(jest.getTimerCount()).toBe(0);
    });
  });

  describe('DisplaySwitch.destroy', () => {
    it('should clear all `localHooks`', () => {
      const displaySwitch = new DisplaySwitch(1000);

      displaySwitch.clearLocalHooks = jasmine.createSpy('clearLocalHooks');

      displaySwitch.destroy();

      expect(displaySwitch.clearLocalHooks).toHaveBeenCalled();
    });
  });
});
