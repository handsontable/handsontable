/**
 * The order index the sizing plugins register their `afterFontsLoad` listeners with. It puts them after
 * the listeners of the application (order index 0, the default, which also applies to a listener declared
 * in the settings), so a listener that drops a custom renderer's cached sizes runs before they measure.
 */
export const FONT_REMEASURE_ORDER_INDEX = 10;

/**
 * The order index AutoRowSize registers its `afterFontsLoad` listener with. It runs after the other sizing
 * plugins, so AutoColumnSize has started widening the columns that the rows wrap in. The enable order is
 * not enough: a plugin turned off and on again registers its listeners last.
 */
export const FONT_REMEASURE_ROWS_ORDER_INDEX = FONT_REMEASURE_ORDER_INDEX + 1;

/**
 * The delay, in milliseconds, of the second wait in a row that finds the fonts still loading. Each later
 * one doubles it, up to `MAX_REWAIT_DELAY`. The first re-wait has no delay.
 */
const MIN_REWAIT_DELAY = 16;

/**
 * The longest delay, in milliseconds, between two waits that find the fonts still loading. It bounds the
 * polling a browser causes when its `ready` stays settled while `status` says `'loading'`.
 */
const MAX_REWAIT_DELAY = 1000;

/**
 * The value `Promise.race()` settles with when the `ready` it is raced against has not settled yet.
 */
const NOT_SETTLED = Symbol('notSettled');

/**
 * The part of `FontFaceSet` the watcher uses. Typed structurally so a document without the CSS Font
 * Loading API, or a test double, can be passed in.
 */
interface FontFaceSetLike {
  readonly status: string;
  readonly ready: Promise<unknown>;
  addEventListener(type: 'loading', listener: () => void): void;
  removeEventListener(type: 'loading', listener: () => void): void;
}

/**
 * Calls `onFontsLoaded` after the document finishes loading web fonts. A font that loads after the grid
 * measured its rows and columns changes the size of the text without changing the grid's container, so
 * no resize observer sees it.
 *
 * The watcher listens for `loading` and then waits for `ready`, not for `loadingdone`: WebKit fires
 * `loading` but never `loadingdone`. `loading` fires once each time the set goes from loaded to loading,
 * not once per font face: a face that starts loading while another one is still loading fires nothing.
 * `ready` settles once every pending font has loaded, so a burst of fonts ends in one call. When another
 * load starts before the callback runs, the watcher waits for that load as well. A load already in
 * progress when the watcher starts is waited for the same way, because its `loading` event fired before
 * the listener was added.
 *
 * A browser can hand out a `ready` that is already settled while `status` still says `'loading'` (seen in
 * WebKit on iPadOS). Waiting on it again within the same task would queue microtasks forever, so the
 * page, and the font load itself, would never run again. So when `status` still says `'loading'`, the
 * watcher checks whether the new `ready` has settled. A pending one (the new load of a browser that
 * follows the specification) is waited for at once. A settled one is read again on a new task, after a
 * delay that grows from none to `MAX_REWAIT_DELAY`, which keeps that browser from waking the page every
 * few milliseconds while a font load hangs.
 *
 * Returns a function that removes the listener and drops a pending call. When the document has no `fonts`
 * set (the CSS Font Loading API is missing), nothing is watched and the returned function does nothing.
 *
 * @param {Document} rootDocument The document whose font loads are watched.
 * @param {Function} onFontsLoaded The callback.
 * @param {Function} scheduleTimeout Schedules the delayed read of a settled `ready` and returns its
 * timer id, which the returned function clears.
 * @returns {Function} The function that stops watching.
 */
export function watchFontLoads(
  rootDocument: { fonts?: FontFaceSetLike },
  onFontsLoaded: () => void,
  scheduleTimeout: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>,
): () => void {
  const fontFaceSet = rootDocument.fonts;

  if (!fontFaceSet || typeof fontFaceSet.addEventListener !== 'function') {
    return () => {};
  }

  let isWaiting = false;
  // Dropped on stop: a `ready` that never settles (a font load that hangs) keeps the pending `then`
  // callback, and through this the grid that is gone, for as long as the document lives.
  let callback: (() => void) | null = onFontsLoaded;
  let rewaitTimeout: ReturnType<typeof setTimeout> | null = null;
  let rewaitDelay = 0;

  const endWait = () => {
    isWaiting = false;
    rewaitDelay = 0;
  };

  const rewaitLater = () => {
    rewaitTimeout = scheduleTimeout(() => {
      rewaitTimeout = null;
      waitForReady();
    }, rewaitDelay);
    rewaitDelay = Math.min(Math.max(rewaitDelay * 2, MIN_REWAIT_DELAY), MAX_REWAIT_DELAY);
  };

  const onReady = () => {
    if (callback === null) {
      return;
    }

    if (fontFaceSet.status !== 'loading') {
      // Before the callback, so a load the callback starts is waited for.
      endWait();
      callback();

      return;
    }

    // A load that started after `ready` settled replaced the promise, and its `loading` event was
    // ignored while this wait was pending, so wait for it too. A settled promise wins the race, because
    // its reaction is queued before the one of the marker.
    const nextReady = fontFaceSet.ready;

    Promise.race([nextReady, NOT_SETTLED]).then((value) => {
      if (callback === null) {
        return;
      }

      if (value === NOT_SETTLED) {
        waitOn(nextReady);
      } else {
        rewaitLater();
      }
    }, () => waitOn(nextReady));
  };

  const waitOn = (ready: Promise<unknown>) => {
    ready.then(onReady, endWait);
  };

  const waitForReady = () => {
    waitOn(fontFaceSet.ready);
  };

  const onLoading = () => {
    if (isWaiting) {
      return;
    }

    isWaiting = true;
    waitForReady();
  };

  fontFaceSet.addEventListener('loading', onLoading);

  // `loading` fires only when the set goes from loaded to loading, so a font that started loading before
  // the watcher (for example, the page's own text asked for it first) fires no event the watcher sees.
  if (fontFaceSet.status === 'loading') {
    onLoading();
  }

  return () => {
    callback = null;

    if (rewaitTimeout !== null) {
      clearTimeout(rewaitTimeout);
      rewaitTimeout = null;
    }

    fontFaceSet.removeEventListener('loading', onLoading);
  };
}
