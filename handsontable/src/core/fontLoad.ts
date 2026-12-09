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
 * Each wait that follows a settled `ready` starts on a new task, after a delay that grows from none to
 * `MAX_REWAIT_DELAY`. A browser can hand out a `ready` that is already settled while `status` still says
 * `'loading'` (seen in WebKit on iPadOS). Waiting on it again within the same task would queue microtasks
 * forever, so the page, and the font load itself, would never run again. The growing delay keeps that
 * browser from waking the page every few milliseconds while a font load hangs.
 *
 * Returns a function that removes the listener and drops a pending call. When the document has no `fonts`
 * set (the CSS Font Loading API is missing), nothing is watched and the returned function does nothing.
 *
 * @param {Document} rootDocument The document whose font loads are watched.
 * @param {Function} onFontsLoaded The callback.
 * @returns {Function} The function that stops watching.
 */
export function watchFontLoads(
  rootDocument: { fonts?: FontFaceSetLike },
  onFontsLoaded: () => void,
): () => void {
  const fontFaceSet = rootDocument.fonts;

  if (!fontFaceSet || typeof fontFaceSet.addEventListener !== 'function') {
    return () => {};
  }

  let isWaiting = false;
  // Dropped on stop: a `ready` that never settles (a font load that hangs) keeps the pending `then`
  // callback, and through this the grid that is gone, for as long as the document lives.
  let callback: (() => void) | null = onFontsLoaded;
  // A raw timer, because there is no Handsontable instance here to register it with: the function this
  // watcher returns clears it, and the instance calls that function when it is destroyed.
  let rewaitTimeout: ReturnType<typeof setTimeout> | null = null;
  let rewaitDelay = 0;

  const endWait = () => {
    isWaiting = false;
    rewaitDelay = 0;
  };

  const waitForReady = () => {
    fontFaceSet.ready.then(() => {
      if (callback === null) {
        return;
      }

      // A load that started after `ready` settled replaced the promise, and its `loading` event was
      // ignored while this wait was pending, so wait for it too. The next wait starts on a new task,
      // because a `ready` that stays settled while the set reports `'loading'` would otherwise loop here
      // in microtasks and never let the page run.
      if (fontFaceSet.status === 'loading') {
        rewaitTimeout = setTimeout(() => {
          rewaitTimeout = null;
          waitForReady();
        }, rewaitDelay);
        rewaitDelay = Math.min(Math.max(rewaitDelay * 2, MIN_REWAIT_DELAY), MAX_REWAIT_DELAY);

        return;
      }

      endWait();
      callback();
    }, endWait);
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
