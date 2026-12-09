import { watchFontLoads } from '../fontLoad';

/**
 * A stand-in for `document.fonts`: `startLoading()` fires `loading` and replaces `ready` with a pending
 * promise, `finishLoading()` settles it.
 */
class FakeFontFaceSet extends EventTarget {
  status = 'loaded';

  ready: Promise<unknown> = Promise.resolve();

  #resolveReady: () => void = () => {};

  startLoading() {
    if (this.status !== 'loading') {
      this.status = 'loading';
      this.ready = new Promise<void>((resolve) => {
        this.#resolveReady = resolve;
      });
    }

    this.dispatchEvent(new Event('loading'));
  }

  finishLoading() {
    this.status = 'loaded';
    this.#resolveReady();
  }
}

/**
 * A stand-in for a `document.fonts` that hands out a settled `ready` while `status` still says
 * `'loading'`. It counts the reads of `ready`, and after `bailOutReads` of them it reports `'loaded'`,
 * so a watcher that re-waits without yielding ends instead of hanging the test.
 */
class StaleReadyFontFaceSet extends EventTarget {
  status = 'loading';

  readyReads = 0;

  bailOutReads = 1000;

  rejectsNextRead = false;

  get ready(): Promise<unknown> {
    this.readyReads += 1;

    if (this.readyReads >= this.bailOutReads) {
      this.status = 'loaded';
    }

    if (this.rejectsNextRead) {
      this.rejectsNextRead = false;

      return Promise.reject(new Error('font failed'));
    }

    return Promise.resolve();
  }
}

const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));

/**
 * The scheduler the watcher gets. It reads the global `setTimeout` on each call, so it follows Jest's
 * fake timers.
 */
const schedule = (callback: () => void, delay: number) => setTimeout(callback, delay);

describe('watchFontLoads', () => {
  it('should call back once the fonts that started loading are ready', async() => {
    const fonts = new FakeFontFaceSet();
    const onFontsLoaded = jest.fn();

    watchFontLoads({ fonts }, onFontsLoaded, schedule);
    fonts.startLoading();
    await flushPromises();

    expect(onFontsLoaded).not.toHaveBeenCalled();

    fonts.finishLoading();
    await flushPromises();

    expect(onFontsLoaded).toHaveBeenCalledTimes(1);
  });

  it('should call back once for a burst of fonts that load together', async() => {
    const fonts = new FakeFontFaceSet();
    const onFontsLoaded = jest.fn();

    watchFontLoads({ fonts }, onFontsLoaded, schedule);
    fonts.startLoading();
    fonts.startLoading();
    fonts.startLoading();
    fonts.finishLoading();
    await flushPromises();

    expect(onFontsLoaded).toHaveBeenCalledTimes(1);
  });

  it('should call back again for a font that loads later', async() => {
    const fonts = new FakeFontFaceSet();
    const onFontsLoaded = jest.fn();

    watchFontLoads({ fonts }, onFontsLoaded, schedule);
    fonts.startLoading();
    fonts.finishLoading();
    await flushPromises();
    fonts.startLoading();
    fonts.finishLoading();
    await flushPromises();

    expect(onFontsLoaded).toHaveBeenCalledTimes(2);
  });

  it('should wait for a load that starts before the pending callback runs', async() => {
    const fonts = new FakeFontFaceSet();
    const onFontsLoaded = jest.fn();

    watchFontLoads({ fonts }, onFontsLoaded, schedule);
    fonts.startLoading();
    // `ready` settles, and a new load starts before the watcher's `then` callback runs.
    fonts.finishLoading();
    fonts.startLoading();
    await flushPromises();

    expect(onFontsLoaded).not.toHaveBeenCalled();

    fonts.finishLoading();
    await flushPromises();

    expect(onFontsLoaded).toHaveBeenCalledTimes(1);
  });

  it('should call back once a load that started before it began watching is ready', async() => {
    const fonts = new FakeFontFaceSet();
    const onFontsLoaded = jest.fn();

    // The `loading` event fired before the watcher started, and a face that joins the load in progress
    // fires none, so the watcher sees no event at all.
    fonts.startLoading();
    watchFontLoads({ fonts }, onFontsLoaded, schedule);
    await flushPromises();

    expect(onFontsLoaded).not.toHaveBeenCalled();

    fonts.finishLoading();
    await flushPromises();

    expect(onFontsLoaded).toHaveBeenCalledTimes(1);
  });

  it('should call back once when the `loading` event of a load in progress arrives after it began watching', async() => {
    const fonts = new FakeFontFaceSet();
    const onFontsLoaded = jest.fn();
    let resolveReady: () => void = () => {};

    // The load started in the same task, so its `loading` event is still queued.
    fonts.status = 'loading';
    fonts.ready = new Promise<void>((resolve) => {
      resolveReady = resolve;
    });
    watchFontLoads({ fonts }, onFontsLoaded, schedule);
    fonts.dispatchEvent(new Event('loading'));
    fonts.status = 'loaded';
    resolveReady();
    await flushPromises();

    expect(onFontsLoaded).toHaveBeenCalledTimes(1);
  });

  it('should not call back when nothing started loading', async() => {
    const fonts = new FakeFontFaceSet();
    const onFontsLoaded = jest.fn();

    watchFontLoads({ fonts }, onFontsLoaded, schedule);
    await flushPromises();

    expect(onFontsLoaded).not.toHaveBeenCalled();
  });

  it('should not call back after it stopped watching, even for a load already pending', async() => {
    const fonts = new FakeFontFaceSet();
    const onFontsLoaded = jest.fn();
    const stop = watchFontLoads({ fonts }, onFontsLoaded, schedule);

    fonts.startLoading();
    stop();
    fonts.finishLoading();
    await flushPromises();
    fonts.startLoading();
    fonts.finishLoading();
    await flushPromises();

    expect(onFontsLoaded).not.toHaveBeenCalled();
  });

  it('should keep watching after a rejected `ready`', async() => {
    const fonts = new FakeFontFaceSet();
    const onFontsLoaded = jest.fn();

    watchFontLoads({ fonts }, onFontsLoaded, schedule);
    fonts.status = 'loading';
    fonts.ready = Promise.reject(new Error('font failed'));
    fonts.dispatchEvent(new Event('loading'));
    await flushPromises();
    fonts.status = 'loaded';
    fonts.startLoading();
    fonts.finishLoading();
    await flushPromises();

    expect(onFontsLoaded).toHaveBeenCalledTimes(1);
  });

  it('should wait for a load that the callback itself starts', async() => {
    const fonts = new FakeFontFaceSet();
    const onFontsLoaded = jest.fn();

    onFontsLoaded.mockImplementationOnce(() => fonts.startLoading());
    watchFontLoads({ fonts }, onFontsLoaded, schedule);
    fonts.startLoading();
    fonts.finishLoading();
    await flushPromises();

    expect(onFontsLoaded).toHaveBeenCalledTimes(1);

    fonts.finishLoading();
    await flushPromises();

    expect(onFontsLoaded).toHaveBeenCalledTimes(2);
  });

  it('should remove the listener it added when it stops watching', () => {
    const fonts = new FakeFontFaceSet();
    const addEventListener = jest.spyOn(fonts, 'addEventListener');
    const removeEventListener = jest.spyOn(fonts, 'removeEventListener');
    const stop = watchFontLoads({ fonts }, jest.fn(), schedule);

    expect(addEventListener).toHaveBeenCalledTimes(1);
    expect(removeEventListener).not.toHaveBeenCalled();

    stop();

    expect(removeEventListener).toHaveBeenCalledTimes(1);
    expect(removeEventListener).toHaveBeenCalledWith('loading', addEventListener.mock.calls[0][1]);
  });

  it('should watch nothing when the `fonts` set cannot take listeners', () => {
    const onFontsLoaded = jest.fn();
    const stop = watchFontLoads({ fonts: {} as unknown as FakeFontFaceSet }, onFontsLoaded, schedule);

    expect(() => stop()).not.toThrow();
    expect(onFontsLoaded).not.toHaveBeenCalled();
  });

  it('should watch nothing when the document has no `fonts` set', () => {
    const onFontsLoaded = jest.fn();
    const stop = watchFontLoads({}, onFontsLoaded, schedule);

    expect(() => stop()).not.toThrow();
    expect(onFontsLoaded).not.toHaveBeenCalled();
  });
});

describe('watchFontLoads with a `ready` that is settled while the fonts still load', () => {
  /**
   * Runs the queued promise callbacks, without letting any timer run.
   */
  const settle = async() => {
    for (let i = 0; i < 5; i++) {
      await Promise.resolve(); // eslint-disable-line no-await-in-loop
    }
  };

  /**
   * Moves the fake clock forward by `ms`, one millisecond at a time, running the promise callbacks the
   * timers of each millisecond queue before the clock moves on.
   */
  const runFor = async(ms: number) => {
    await settle();

    for (let elapsed = 0; elapsed < ms; elapsed++) {
      jest.advanceTimersByTime(1);
      await settle(); // eslint-disable-line no-await-in-loop
    }
  };

  beforeEach(() => {
    jest.useFakeTimers('modern');
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('should wait for the new load at once, with no timer, when its `ready` is pending', async() => {
    const fonts = new FakeFontFaceSet();
    const onFontsLoaded = jest.fn();

    watchFontLoads({ fonts }, onFontsLoaded, schedule);
    fonts.startLoading();

    // A chain of loads, each one starting before the watcher sees the previous `ready` settle.
    for (let i = 0; i < 20; i++) {
      fonts.finishLoading();
      fonts.startLoading();
      await settle(); // eslint-disable-line no-await-in-loop

      expect(jest.getTimerCount()).toBe(0);
    }

    expect(onFontsLoaded).not.toHaveBeenCalled();

    fonts.finishLoading();
    await settle();

    expect(onFontsLoaded).toHaveBeenCalledTimes(1);
  });

  it('should leave the task before it waits again', async() => {
    const fonts = new StaleReadyFontFaceSet();
    const onFontsLoaded = jest.fn();
    const stop = watchFontLoads({ fonts }, onFontsLoaded, schedule);

    await settle();

    // One read to wait, one to check whether the next `ready` has settled.
    expect(fonts.readyReads).toBe(2);
    expect(jest.getTimerCount()).toBe(1);
    expect(onFontsLoaded).not.toHaveBeenCalled();

    stop();
  });

  it('should wait longer each time, up to one second, while the fonts keep loading', async() => {
    const fonts = new StaleReadyFontFaceSet();
    const onFontsLoaded = jest.fn();
    const stop = watchFontLoads({ fonts }, onFontsLoaded, schedule);

    await runFor(10000);

    // Delays of 0, 16, 32, ..., 512 ms and then 1 s each: 7 waits in the first second, about 9 after it,
    // and each wait reads `ready` twice. A fixed delay of 0 (clamped to 4 ms in a browser) would read it
    // thousands of times.
    expect(fonts.readyReads).toBeGreaterThanOrEqual(24);
    expect(fonts.readyReads).toBeLessThanOrEqual(40);
    expect(onFontsLoaded).not.toHaveBeenCalled();

    stop();
  });

  it('should call back once when the fonts finish loading', async() => {
    const fonts = new StaleReadyFontFaceSet();
    const onFontsLoaded = jest.fn();

    watchFontLoads({ fonts }, onFontsLoaded, schedule);
    await runFor(2000);

    expect(onFontsLoaded).not.toHaveBeenCalled();

    fonts.status = 'loaded';
    await runFor(2000);

    expect(onFontsLoaded).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('should start again from no delay for a load that starts after the callback', async() => {
    const fonts = new StaleReadyFontFaceSet();
    const onFontsLoaded = jest.fn();

    watchFontLoads({ fonts }, onFontsLoaded, schedule);
    await runFor(5000);
    fonts.status = 'loaded';
    await runFor(2000);

    expect(onFontsLoaded).toHaveBeenCalledTimes(1);

    const readsBeforeLoad = fonts.readyReads;

    fonts.status = 'loading';
    fonts.dispatchEvent(new Event('loading'));
    await settle();
    // The first re-wait of the new load has no delay.
    jest.advanceTimersByTime(0);
    await settle();

    // Two waits of two reads each: the one the event starts, and the re-wait with no delay.
    expect(fonts.readyReads).toBe(readsBeforeLoad + 4);
  });

  it('should start again from no delay for a load that starts after a rejected `ready`', async() => {
    const fonts = new StaleReadyFontFaceSet();
    const onFontsLoaded = jest.fn();

    watchFontLoads({ fonts }, onFontsLoaded, schedule);
    // Let the delay grow to its cap, then reject the next `ready` the watcher reads.
    await runFor(3000);
    fonts.rejectsNextRead = true;
    await runFor(2000);

    expect(jest.getTimerCount()).toBe(0);

    const readsBeforeLoad = fonts.readyReads;

    fonts.dispatchEvent(new Event('loading'));
    await settle();
    jest.advanceTimersByTime(0);
    await settle();

    // Two waits of two reads each: the one the event starts, and the re-wait with no delay.
    expect(fonts.readyReads).toBe(readsBeforeLoad + 4);
    expect(onFontsLoaded).not.toHaveBeenCalled();
  });

  it('should not start a second wait for a `loading` event that arrives between two waits', async() => {
    const fonts = new StaleReadyFontFaceSet();
    const onFontsLoaded = jest.fn();

    watchFontLoads({ fonts }, onFontsLoaded, schedule);
    await settle();
    fonts.dispatchEvent(new Event('loading'));
    await settle();

    expect(fonts.readyReads).toBe(2);
    expect(jest.getTimerCount()).toBe(1);

    fonts.status = 'loaded';
    await runFor(2000);

    expect(onFontsLoaded).toHaveBeenCalledTimes(1);
  });

  it('should not schedule a wait when it stopped watching before the pending `ready` settled', async() => {
    const fonts = new StaleReadyFontFaceSet();
    const onFontsLoaded = jest.fn();
    const stop = watchFontLoads({ fonts }, onFontsLoaded, schedule);

    stop();
    await settle();

    expect(jest.getTimerCount()).toBe(0);
    expect(fonts.readyReads).toBe(1);
    expect(onFontsLoaded).not.toHaveBeenCalled();
  });

  it('should drop the pending wait and stop reading `ready` once it stopped watching', async() => {
    const fonts = new StaleReadyFontFaceSet();
    const onFontsLoaded = jest.fn();
    const stop = watchFontLoads({ fonts }, onFontsLoaded, schedule);

    await runFor(100);

    expect(jest.getTimerCount()).toBe(1);

    stop();

    expect(jest.getTimerCount()).toBe(0);

    const readsAtStop = fonts.readyReads;

    fonts.status = 'loaded';
    await runFor(2000);

    expect(fonts.readyReads).toBe(readsAtStop);
    expect(onFontsLoaded).not.toHaveBeenCalled();
  });
});
