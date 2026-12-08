import { getParentWindow, isHTMLElement } from '../../../helpers/dom/element';
import type EventManager from '../../../eventManager';

/**
 * What the follower reads from the grid it follows. It reads every field on every event, because a
 * scroll or a resize can arrive after the grid was destroyed: `Core#destroy()` sets `isDestroyed`
 * and nulls `rootElement` on its way past.
 */
export interface PopupFollowerHost {
  /**
   * The window of the grid's own frame.
   */
  rootWindow: Window;
  /**
   * The grid's document.
   */
  rootDocument: Document;
  /**
   * The grid's root element, or `null` once the grid is destroyed.
   */
  rootElement: HTMLElement | null;
  /**
   * Whether the grid was destroyed.
   */
  isDestroyed: boolean;
}

/**
 * The options of `createPopupFollower()`. Each popup asks for the sources it follows today, so one
 * follower keeps every popup where it was without changing what moves it.
 */
export interface PopupFollowerOptions {
  /**
   * The grid the popup belongs to.
   */
  hot: PopupFollowerHost;
  /**
   * The owner's event manager. Every DOM listener goes through it, so the owner's teardown removes
   * them all; `stop()` removes them earlier.
   */
  eventManager: EventManager;
  /**
   * The grid's own scroll: `onScroll` runs after the grid scrolled its cells (`afterScroll`, once for
   * each axis that moved). The hook goes through `addHook`, the owner's own registrar (a plugin's or
   * an editor's `addHook`), so the owner's teardown removes it as it removed the hooks it replaces.
   * The two come as one option, so a registrar cannot be forgotten. The hook is registered when the
   * follower is created and runs for the follower's whole life, with or without `start()`.
   */
  gridScroll?: {
    addHook: (name: 'afterScroll', callback: () => void) => void;
    onScroll: () => void;
  };
  /**
   * Runs for a `scroll` of the page or of an element, between `start()` and `stop()`. The listener
   * sits on a document in the capture phase, because `scroll` does not bubble.
   */
  onScroll?: (event: Event) => void;
  /**
   * What to do with a `scroll` whose target is the grid's root element or inside it. `skip` for an
   * owner that follows the grid's own scroll through `gridScroll` or another hook: the capture
   * listener runs before the grid moved its cells, so acting on it would place the popup from a
   * stale box and then again. `report` for an owner that decides itself (a menu closes on it).
   * `skip` by default.
   */
  scrollInsideGrid?: 'skip' | 'report';
  /**
   * The documents that get the `scroll` listener: the grid's own (`own`), or that one and the
   * document of every parent frame the page can reach (`ancestors`), for a popup that a scroll of
   * the page around a frame moves. `own` by default.
   */
  frames?: 'own' | 'ancestors';
  /**
   * Runs for a `resize` of the grid's window, between `start()` and `stop()`.
   */
  onResize?: () => void;
  /**
   * Follows the anchor's own box, for a move no event reports: content inserted above the grid, an image
   * that loads, a sibling that grows. The anchor sits at another place and nothing scrolled or resized.
   * `anchor` returns the element the popup is attached to, or `null` while there is none (a closed popup,
   * a cell the grid does not render), and an `IntersectionObserver` watches it between `start()` and
   * `stop()`. `onMove` runs once for each move, in the frame it happened in, and the observer is armed
   * again at the new place. A window scroll fires it too, so an owner places its popup the way it does
   * for a scroll and compares in page coordinates. Where `IntersectionObserver` is missing (jsdom) or
   * cannot see the anchor (a frame from another origin), nothing is armed and nothing moves.
   */
  onAnchorMove?: {
    anchor: () => Element | null;
    onMove: () => void;
  };
}

/**
 * The handle `createPopupFollower()` returns.
 */
export interface PopupFollower {
  /**
   * Adds the DOM listeners (`onScroll`, `onResize`). Adds nothing while they are added already.
   */
  start(): void;
  /**
   * Removes the DOM listeners. The grid scroll hook stays: the owner's teardown removes it.
   */
  stop(): void;
  /**
   * Whether the DOM listeners are added.
   */
  isStarted(): boolean;
  /**
   * Arms the anchor observer again from `onAnchorMove.anchor()`: at the anchor's current box, or not at
   * all when there is none. `start()` arms it already, so only an owner whose follower runs while its
   * popup is closed (an editor's list, started on the first open) calls it, each time the popup opens.
   * Does nothing while the follower is stopped or has no `onAnchorMove`.
   */
  watchAnchor(): void;
}

/**
 * Builds the one follower that moves a popup when the grid, the page, or the window moves its
 * anchor: the grid's own scroll, a scroll outside the grid, and a resize. It places nothing: each
 * owner places its popup in its callbacks, with the placement engine. What it owns is where the
 * listeners sit, when they are added and removed, and the checks every owner made the same way:
 * nothing runs for a destroyed grid, and a scroll inside the grid is skipped or reported.
 *
 * @param {PopupFollowerOptions} options The sources to follow and the callbacks.
 * @returns {PopupFollower}
 */
export function createPopupFollower(options: PopupFollowerOptions): PopupFollower {
  const {
    hot, eventManager, gridScroll, onScroll, onResize, onAnchorMove, scrollInsideGrid = 'skip', frames = 'own',
  } = options;
  const detachers: Array<() => void> = [];
  let started = false;
  let observer: IntersectionObserver | null = null;

  // The liveness check comes first, the order `handsontable/AGENTS.md` requires of any callback that
  // can outlive a task boundary: a `scroll` dispatched just before `destroy()` can run after it, and
  // reading `rootElement` before asking whether the grid is gone would throw rather than return.
  const isAlive = (): boolean => !hot.isDestroyed && !!hot.rootElement;

  if (gridScroll) {
    gridScroll.addHook('afterScroll', () => {
      if (isAlive()) {
        gridScroll.onScroll();
      }
    });
  }

  const handleScroll = (event: Event): void => {
    if (!isAlive()) {
      return;
    }

    // `isHTMLElement()`, not `instanceof Node`: the check has to hold for a node from another realm
    // (a grid built inside an iframe from the parent's constructor), and a bare `instanceof` is bound
    // to the realm this file was compiled in, so it answers `false` there and the skip stops working.
    if (scrollInsideGrid === 'skip' && isHTMLElement(event.target) && hot.rootElement!.contains(event.target)) {
      return;
    }

    onScroll!(event);
  };

  const handleResize = (): void => {
    if (isAlive()) {
      onResize!();
    }
  };

  const unobserve = (): void => {
    observer?.disconnect();
    observer = null;
  };

  /**
   * Watches the anchor's box. The observer's root is the anchor's document and its `rootMargin` shrinks that
   * root to the anchor's own box, so the anchor is wholly inside it (ratio 1) until it moves, and any move
   * of a pixel or more drops the ratio and fires one callback in the frame it happened in. An anchor the
   * viewport or an ancestor clips shows a ratio below 1 from the start, so the ratio it has then is the
   * threshold: a move changes that ratio too. The first entry only reports where the anchor is, and counts as a
   * move only when the anchor's box is no longer the one it was armed at (a move or a removal in the frames
   * before the entry arrived). A callback that moved the popup arms the observer again at the new box.
   *
   * @param {number} [threshold] The ratio the observer fires on.
   */
  const observe = (threshold = 1): void => {
    unobserve();

    const anchor = started && isAlive() ? onAnchorMove?.anchor() ?? null : null;
    const ownerWindow = anchor?.ownerDocument.defaultView;

    if (!anchor || !ownerWindow || typeof ownerWindow.IntersectionObserver !== 'function') {
      return;
    }

    const { top, left, width, height } = anchor.getBoundingClientRect();
    const { clientWidth, clientHeight } = anchor.ownerDocument.documentElement;

    // A box with no area has nothing to intersect; the popup follows its anchor once it has one.
    if (!width || !height) {
      return;
    }

    let isFirstEntry = true;
    const margin = [
      top,
      clientWidth - (left + width),
      clientHeight - (top + height),
      left,
    ].map(inset => `${-Math.floor(inset)}px`).join(' ');

    /**
     * Whether the anchor's box is not the one the observer was armed at. The first entry arrives a frame or more
     * after `observe()`, so a move or a removal in between reaches the observer as its starting state and no
     * change of ratio ever follows it.
     *
     * @returns {boolean}
     */
    const hasMovedSinceArmed = (): boolean => {
      const now = anchor.getBoundingClientRect();

      return Math.abs(now.top - top) >= 1 || Math.abs(now.left - left) >= 1 ||
        Math.abs(now.width - width) >= 1 || Math.abs(now.height - height) >= 1;
    };

    observer = new ownerWindow.IntersectionObserver((entries) => {
      const ratio = entries[entries.length - 1].intersectionRatio;
      const wasFirstEntry = isFirstEntry;

      isFirstEntry = false;

      if (wasFirstEntry && !hasMovedSinceArmed()) {
        // A clipped anchor: arm again on the ratio it has. Nothing is seen of one that is out of view.
        if (ratio !== threshold && ratio > 0) {
          observe(ratio);
        }

        return;
      }

      if (!wasFirstEntry && ratio === threshold) {
        return;
      }

      if (started && isAlive()) {
        onAnchorMove!.onMove();
        observe(threshold);
      }
    }, {
      root: anchor.ownerDocument,
      rootMargin: margin,
      threshold: Math.max(0, Math.min(1, threshold)) || 1,
    });
    observer.observe(anchor);
  };

  return {
    start() {
      if (started) {
        return;
      }

      started = true;

      if (onScroll) {
        const listen = (target: Document) => {
          detachers.push(eventManager.addEventListener(target, 'scroll', handleScroll, {
            capture: true,
            passive: true,
          }));
        };

        listen(hot.rootDocument);

        let frame = frames === 'ancestors' ? getParentWindow(hot.rootWindow) : null;

        while (frame) {
          listen(frame.document);
          frame = getParentWindow(frame);
        }
      }

      if (onResize) {
        detachers.push(eventManager.addEventListener(hot.rootWindow, 'resize', handleResize, { passive: true }));
      }

      if (onAnchorMove) {
        observe();
      }
    },
    stop() {
      detachers.forEach(detach => detach());
      detachers.length = 0;
      started = false;
      unobserve();
    },
    isStarted() {
      return started;
    },
    watchAnchor() {
      if (onAnchorMove && started) {
        observe();
      }
    },
  };
}
