import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { HEAVY_WORK_CELL_COUNT, HEAVY_WORK_ROW_COUNT, HOLD_INDICATOR_DELAY } from '../index';

describe('GridHold', () => {
  let container: HTMLElement;
  let hot: Handsontable;

  /**
   * Builds a grid in the test container.
   *
   * @param {object} settings The settings on top of the defaults of this suite.
   * @returns {Handsontable}
   */
  function createGrid(settings: Handsontable.GridSettings = {}): Handsontable {
    hot = new Handsontable(container, {
      data: [[1, 'a'], [2, 'b'], [3, 'c']],
      rowHeaders: true,
      colHeaders: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot;
  }

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    jest.useRealTimers();

    if (!hot.isDestroyed) {
      hot.destroy();
    }

    container.remove();
  });

  describe('hold()', () => {
    it('should keep the grid on hold until the returned function is called', () => {
      createGrid();

      expect(hot.isOnHold()).toBe(false);

      const release = hot.hold();

      expect(hot.isOnHold()).toBe(true);

      release();

      expect(hot.isOnHold()).toBe(false);
    });

    it('should stay on hold until the last holder releases it', () => {
      createGrid();

      const releaseFirst = hot.hold();
      const releaseSecond = hot.hold();

      releaseFirst();

      expect(hot.isOnHold()).toBe(true);

      releaseSecond();

      expect(hot.isOnHold()).toBe(false);
    });

    it('should ignore a second call of the same release function', () => {
      createGrid();

      const releaseFirst = hot.hold();

      hot.hold();
      releaseFirst();
      releaseFirst();

      expect(hot.isOnHold()).toBe(true);
    });

    it('should fire the hooks once per on-hold state, in order', () => {
      const calls: string[] = [];

      createGrid({
        beforeHold() {
          calls.push(`beforeHold:${this.isOnHold()}`);
        },
        afterHold() {
          calls.push(`afterHold:${this.isOnHold()}`);
        },
        afterRelease() {
          calls.push(`afterRelease:${this.isOnHold()}`);
        },
      });

      const releaseFirst = hot.hold();
      const releaseSecond = hot.hold();

      releaseFirst();

      expect(calls).toEqual(['beforeHold:false', 'afterHold:true']);

      releaseSecond();

      expect(calls).toEqual(['beforeHold:false', 'afterHold:true', 'afterRelease:false']);
    });

    it('should mark the grid as busy for assistive technology only while it is on hold', () => {
      createGrid();

      const release = hot.hold();

      expect(hot.rootElement.getAttribute('aria-busy')).toBe('true');
      expect(hot.rootWrapperElement.classList.contains('ht-on-hold')).toBe(true);
      expect(hot.rootPortalElement.classList.contains('ht-on-hold')).toBe(true);

      release();

      expect(hot.rootElement.hasAttribute('aria-busy')).toBe(false);
      expect(hot.rootWrapperElement.classList.contains('ht-on-hold')).toBe(false);
      expect(hot.rootPortalElement.classList.contains('ht-on-hold')).toBe(false);
    });

    it('should write no ARIA attribute when `ariaTags` is off', () => {
      createGrid({ ariaTags: false });

      hot.hold();

      expect(hot.rootElement.hasAttribute('aria-busy')).toBe(false);
    });

    it('should cancel the drag in progress', () => {
      createGrid();

      const cancel = jest.spyOn(hot._getDragController(), 'cancel');

      hot.hold();

      expect(cancel).toHaveBeenCalledWith('api');
    });

    it('should keep an open editor open and make its field read-only for the hold', () => {
      createGrid();
      hot.selectCell(0, 1);
      hot.getActiveEditor()!.beginEditing();

      const field = (hot.getActiveEditor() as unknown as { TEXTAREA: HTMLTextAreaElement }).TEXTAREA;
      const release = hot.hold();

      expect(hot.getActiveEditor()!.isOpened()).toBe(true);
      expect(field.readOnly).toBe(true);

      release();

      expect(hot.getActiveEditor()!.isOpened()).toBe(true);
      expect(field.readOnly).toBe(false);
    });
  });

  describe('spinner', () => {
    it('should show after the delay, and hide with the release', () => {
      jest.useFakeTimers();
      createGrid();

      const release = hot.hold();

      expect(hot.rootElement.classList.contains('ht-on-hold-indicator')).toBe(false);

      jest.advanceTimersByTime(HOLD_INDICATOR_DELAY);

      expect(hot.rootElement.classList.contains('ht-on-hold-indicator')).toBe(true);

      release();

      expect(hot.rootElement.classList.contains('ht-on-hold-indicator')).toBe(false);
    });

    it('should not show when the hold ends before the delay', () => {
      jest.useFakeTimers();
      createGrid();

      hot.hold()();
      jest.advanceTimersByTime(HOLD_INDICATOR_DELAY * 2);

      expect(hot.rootElement.classList.contains('ht-on-hold-indicator')).toBe(false);
    });

    it('should show at once with a delay of 0', () => {
      createGrid();

      hot.hold({ indicatorDelay: 0 });

      expect(hot.rootElement.classList.contains('ht-on-hold-indicator')).toBe(true);
    });

    it('should not show for a freeze-only hold', () => {
      jest.useFakeTimers();
      createGrid();

      hot.hold({ indicator: false });
      jest.advanceTimersByTime(HOLD_INDICATOR_DELAY * 2);

      expect(hot.isOnHold()).toBe(true);
      expect(hot.rootElement.classList.contains('ht-on-hold-indicator')).toBe(false);
    });

    it('should hide when only a freeze-only holder is left', () => {
      createGrid();

      const releaseWithSpinner = hot.hold({ indicatorDelay: 0 });

      hot.hold({ indicator: false });
      releaseWithSpinner();

      expect(hot.isOnHold()).toBe(true);
      expect(hot.rootElement.classList.contains('ht-on-hold-indicator')).toBe(false);
    });

    it('should not show on a grid without a corner header cell', () => {
      createGrid({ rowHeaders: false });

      hot.hold({ indicatorDelay: 0 });

      expect(hot.isOnHold()).toBe(true);
      expect(hot.rootElement.classList.contains('ht-on-hold-indicator')).toBe(false);
    });
  });

  describe('runOnHold()', () => {
    it('should run the work on hold and resolve with its result', async() => {
      createGrid();

      let wasOnHold = false;
      const result = hot.runOnHold(() => {
        wasOnHold = hot.isOnHold();

        return 42;
      });

      expect(hot.isOnHold()).toBe(true);
      expect(wasOnHold).toBe(false);
      await expect(result).resolves.toBe(42);
      expect(wasOnHold).toBe(true);
      expect(hot.isOnHold()).toBe(false);
    });

    it('should release the hold and reject when the work throws', async() => {
      createGrid();

      const error = new Error('work failed');

      await expect(hot.runOnHold(() => {
        throw error;
      })).rejects.toBe(error);
      expect(hot.isOnHold()).toBe(false);
    });

    it('should stay on hold until the promise the work returned settles', async() => {
      createGrid();

      let finishWork: (value: string) => void = () => {};
      let markStarted: () => void = () => {};
      const started = new Promise<void>((resolve) => {
        markStarted = resolve;
      });
      const result = hot.runOnHold(() => new Promise<string>((resolve) => {
        finishWork = resolve;
        markStarted();
      }));

      await started;

      expect(hot.isOnHold()).toBe(true);

      finishWork('saved');

      await expect(result).resolves.toBe('saved');
      expect(hot.isOnHold()).toBe(false);
    });

    it('should not run the work on a grid destroyed while it waited for the frame', async() => {
      createGrid();

      const work = jest.fn();
      const result = hot.runOnHold(work);

      hot.destroy();

      await expect(result).resolves.toBeUndefined();
      expect(work).not.toHaveBeenCalled();
    });
  });

  describe('_runHeavyUserAction()', () => {
    it('should run the action at once on a grid with few rows', () => {
      createGrid();

      const action = jest.fn();

      hot._runHeavyUserAction(action);

      expect(action).toHaveBeenCalledTimes(1);
      expect(hot.isOnHold()).toBe(false);
    });

    it('should run the action on hold on a grid with many rows', async() => {
      createGrid({ data: Array.from({ length: HEAVY_WORK_ROW_COUNT }, (_, index) => [index]) });

      const action = jest.fn();
      const released = new Promise<void>(resolve => hot.addHookOnce('afterRelease', () => resolve()));

      hot._runHeavyUserAction(action);

      expect(action).not.toHaveBeenCalled();
      expect(hot.isOnHold()).toBe(true);

      await released;

      expect(action).toHaveBeenCalledTimes(1);
    });

    it('should run the action at once inside a batch', () => {
      createGrid({ data: Array.from({ length: HEAVY_WORK_ROW_COUNT }, (_, index) => [index]) });

      const action = jest.fn();

      hot.batch(() => hot._runHeavyUserAction(action));

      expect(action).toHaveBeenCalledTimes(1);
      expect(hot.isOnHold()).toBe(false);
    });

    it('should run an action that writes few cells at once on a grid with few rows', () => {
      createGrid();

      const action = jest.fn();

      hot._runHeavyUserAction(action, { cellCount: HEAVY_WORK_CELL_COUNT - 1 });

      expect(action).toHaveBeenCalledTimes(1);
      expect(hot.isOnHold()).toBe(false);
    });

    it('should run an action that writes many cells on hold on a grid with few rows', async() => {
      createGrid();

      const action = jest.fn();
      const released = new Promise<void>(resolve => hot.addHookOnce('afterRelease', () => resolve()));

      hot._runHeavyUserAction(action, { cellCount: HEAVY_WORK_CELL_COUNT });

      expect(action).not.toHaveBeenCalled();
      expect(hot.isOnHold()).toBe(true);

      await released;

      expect(action).toHaveBeenCalledTimes(1);
    });

    it('should run an action the caller reports as heavy on hold on a grid with few rows', async() => {
      createGrid();

      const action = jest.fn();
      const released = new Promise<void>(resolve => hot.addHookOnce('afterRelease', () => resolve()));

      hot._runHeavyUserAction(action, { isHeavy: true });

      expect(action).not.toHaveBeenCalled();

      await released;

      expect(action).toHaveBeenCalledTimes(1);
    });

    it('should run an action reported as heavy at once while the grid is on hold already', () => {
      createGrid();

      const action = jest.fn();
      const release = hot.hold();

      hot._runHeavyUserAction(action, { isHeavy: true });

      expect(action).toHaveBeenCalledTimes(1);

      release();
    });

    it('should keep the hold until a write that waits for its validator has landed', async() => {
      createGrid({
        validator(value: unknown, callback: (valid: boolean) => void) {
          Promise.resolve().then(() => callback(true));
        },
      });

      let valueAtRelease: unknown;
      const released = new Promise<void>((resolve) => {
        hot.addHookOnce('afterRelease', () => {
          valueAtRelease = hot.getDataAtCell(0, 0);
          resolve();
        });
      });

      hot._runHeavyUserAction(() => hot.setDataAtCell(0, 0, 77), { isHeavy: true });

      await released;

      expect(valueAtRelease).toBe(77);
    });

    it('should keep the hold until a validator that answers on a later task has answered', async() => {
      let answer: (valid: boolean) => void = () => {};

      createGrid({
        validator(value: unknown, callback: (valid: boolean) => void) {
          answer = callback;
        },
      });

      const afterRelease = jest.fn();
      const painted = new Promise<void>(resolve => hot.addHookOnce('beforeValidate', () => resolve()));

      hot.addHook('afterRelease', afterRelease);
      hot._runHeavyUserAction(() => hot.setDataAtCell(0, 0, 77), { isHeavy: true });

      await painted;
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(hot.isOnHold()).toBe(true);
      expect(afterRelease).not.toHaveBeenCalled();

      const released = new Promise<void>(resolve => hot.addHookOnce('afterRelease', () => resolve()));

      answer(true);

      await released;

      expect(hot.isOnHold()).toBe(false);
      expect(hot.getDataAtCell(0, 0)).toBe(77);
    });

    it('should end the hold when a data load drops the validator calls that are out', async() => {
      createGrid({
        validator() {},
      });

      const validated = new Promise<void>(resolve => hot.addHookOnce('beforeValidate', () => resolve()));

      hot._runHeavyUserAction(() => hot.setDataAtCell(0, 0, 77), { isHeavy: true });

      await validated;
      await new Promise(resolve => setTimeout(resolve, 0));

      expect(hot.isOnHold()).toBe(true);

      const released = new Promise<void>(resolve => hot.addHookOnce('afterRelease', () => resolve()));

      hot.loadData([[5, 'e']]);

      await released;

      expect(hot.isOnHold()).toBe(false);
      expect(hot.getDataAtCell(0, 0)).toBe(5);
    });

    it('should tell the caller whether the action runs later, on hold', async() => {
      createGrid();

      expect(hot._runHeavyUserAction(() => {})).toBe(false);

      const released = new Promise<void>(resolve => hot.addHookOnce('afterRelease', () => resolve()));

      expect(hot._runHeavyUserAction(() => {}, { isHeavy: true })).toBe(true);

      await released;
    });
  });

  describe('_extendHold()', () => {
    it('should return `null` on a grid that is not on hold', () => {
      createGrid();

      expect(hot._extendHold()).toBe(null);
      expect(hot.isOnHold()).toBe(false);
    });

    it('should keep the grid on hold after the holder that raised it released, and run no hook', () => {
      createGrid();

      const hooks: string[] = [];

      ['beforeHold', 'afterHold', 'afterRelease'].forEach((name) => {
        hot.addHook(name as 'beforeHold', () => hooks.push(name));
      });

      const release = hot.hold();
      const releaseExtension = hot._extendHold()!;

      release();

      expect(hot.isOnHold()).toBe(true);
      expect(hooks).toEqual(['beforeHold', 'afterHold']);

      releaseExtension();
      releaseExtension();

      expect(hot.isOnHold()).toBe(false);
      expect(hooks).toEqual(['beforeHold', 'afterHold', 'afterRelease']);
    });

    it('should keep the spinner of a hold that shows one, and add none to a freeze-only hold', () => {
      createGrid();

      const release = hot.hold({ indicatorDelay: 0 });
      const releaseExtension = hot._extendHold()!;

      release();

      expect(hot.rootElement.classList.contains('ht-on-hold-indicator')).toBe(true);

      releaseExtension();

      expect(hot.rootElement.classList.contains('ht-on-hold-indicator')).toBe(false);

      jest.useFakeTimers();

      const releaseFreeze = hot.hold({ indicator: false });
      const releaseFreezeExtension = hot._extendHold()!;

      releaseFreeze();
      jest.advanceTimersByTime(HOLD_INDICATOR_DELAY * 2);

      expect(hot.isOnHold()).toBe(true);
      expect(hot.rootElement.classList.contains('ht-on-hold-indicator')).toBe(false);

      releaseFreezeExtension();
    });
  });

  describe('_whenValidationSettled()', () => {
    it('should call the listener at once when no validator call is out', () => {
      createGrid();

      const listener = jest.fn();

      hot._whenValidationSettled(listener);

      expect(listener).toHaveBeenCalledTimes(1);
    });

    it('should call the listener once, from the last answer, before the change is written', async() => {
      const answers: Array<(valid: boolean) => void> = [];

      createGrid({
        validator(value: unknown, callback: (valid: boolean) => void) {
          answers.push(callback);
        },
      });

      hot.setDataAtCell([[0, 0, 7], [1, 0, 8]]);

      await new Promise(resolve => setTimeout(resolve, 0));

      const valuesAtCall: unknown[] = [];
      const listener = jest.fn(() => valuesAtCall.push(hot.getDataAtCell(0, 0)));

      hot._whenValidationSettled(listener);
      answers[0](true);

      expect(listener).not.toHaveBeenCalled();

      answers[1](true);

      expect(listener).toHaveBeenCalledTimes(1);
      expect(valuesAtCall).toEqual([1]);
      expect(hot.getDataAtCell(0, 0)).toBe(7);
    });
  });
});
