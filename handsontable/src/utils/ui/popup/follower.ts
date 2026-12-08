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
   * Follows the anchor's place on the page, for a move no event reports: content inserted above the grid,
   * an image that loads, a sibling that grows. The anchor sits at another place and nothing scrolled or
   * resized. `anchor` returns the element the popup is attached to, or `null` while there is none (a
   * closed popup, a cell the grid does not render), and an `IntersectionObserver` watches it between
   * `start()` and `stop()`. `onMove` runs once for each move of the anchor on the page, a frame or more
   * after it happened (the browser delivers the entry with the next frame), and the observer is armed
   * again at the new place. A scroll of the window moves the anchor in the viewport and not on the page,
   * so it is not a move: the follower compares the anchor's page position (its box plus the window's
   * scroll offset) before it calls `onMove`, and arms the observer again without a call when that
   * position is the one it had. The reverse case is a move too: content inserted above the grid while the
   * page is scrolled down makes the browser (scroll anchoring) shift the scroll offset by the same amount,
   * the anchor stays put in the viewport and the observer sees nothing, so a `scroll` of the window
   * compares the page position as well. A move of a pixel is seen for an anchor that is wholly visible.
   * One that an ancestor or the viewport clips is watched on the part that shows, and a move that changes
   * nothing about that part is not seen. The observer sees the anchor's own document only: a popup
   * rendered in the parent document of a grid in an iframe (`frames: 'ancestors'`, a menu in a
   * `uiContainer`) is not moved when the page moves the iframe, because the anchor keeps its place inside
   * its frame. Where `IntersectionObserver` is missing (jsdom), nothing is armed and nothing moves.
   */
  onAnchorMove?: {
    anchor: () => Element | null;
    onMove: () => void;
  };
}

/**
 * Where an element sits on the page: its box in the viewport plus the window's scroll offset, so a
 * scroll of the window leaves it as it was.
 */
interface PagePosition {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * What the anchor observer was armed with: the element, the place it was at, and the ratio it fires on.
 */
interface ArmedAnchor {
  anchor: Element;
  position: PagePosition;
  threshold: number;
}

/**
 * Reads where an element sits on the page. The scroll offset comes from the element's own window, which
 * is the one a scroll of its own page moves.
 *
 * @param {Element} element The element to read.
 * @returns {PagePosition}
 */
function readPagePosition(element: Element): PagePosition {
  const { top, left, width, height } = element.getBoundingClientRect();
  const view = element.ownerDocument.defaultView;

  return { top: top + (view?.scrollY ?? 0), left: left + (view?.scrollX ?? 0), width, height };
}

/**
 * Whether the two positions differ by a pixel or more on any side.
 *
 * @param {PagePosition} a The first position.
 * @param {PagePosition} b The second position.
 * @returns {boolean}
 */
function isPositionChanged(a: PagePosition, b: PagePosition): boolean {
  return Math.abs(a.top - b.top) >= 1 || Math.abs(a.left - b.left) >= 1 ||
    Math.abs(a.width - b.width) >= 1 || Math.abs(a.height - b.height) >= 1;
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
   * Reads `onAnchorMove.anchor()` again and watches what it returns: the anchor's current box, or nothing
   * (the observer in place is released) when there is none. `start()` arms it already, so only an owner whose
   * follower runs while its popup is closed (an editor's list, started on the first open) calls it, each
   * time the popup opens, hides for a scroll, comes back, or closes. Does nothing while the follower is
   * stopped or has no `onAnchorMove`.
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
  let armed: ArmedAnchor | null = null;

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

  const handleResize = (): void => {
    if (isAlive()) {
      onResize!();
    }
  };

  const unobserve = (): void => {
    observer?.disconnect();
    observer = null;
    armed = null;
  };

  /**
   * Builds the `rootMargin` that shrinks the observer's root to a box: each inset is the distance of the box
   * from the matching edge of the document, floored to a whole pixel and negated.
   *
   * @param {Document} ownerDocument The document the root is.
   * @param {object} box The box in viewport coordinates.
   * @param {number} box.top The top edge.
   * @param {number} box.right The right edge.
   * @param {number} box.bottom The bottom edge.
   * @param {number} box.left The left edge.
   * @returns {string}
   */
  const toRootMargin = (ownerDocument: Document, box: { top: number, right: number, bottom: number, left: number }) => {
    const { clientWidth, clientHeight } = ownerDocument.documentElement;

    return [box.top, clientWidth - box.right, clientHeight - box.bottom, box.left]
      .map(inset => `${-Math.floor(inset)}px`).join(' ');
  };

  /**
   * Watches the anchor's box. The observer's root is the anchor's document and its `rootMargin` shrinks that
   * root to the anchor's own box, so the anchor is wholly inside it (ratio 1) until it moves, and any move
   * of a pixel or more drops the ratio and fires one callback a frame later. An anchor the viewport or an
   * ancestor clips shows a ratio below 1 from the start, so the ratio it has then is the threshold, and the
   * root shrinks to the part that shows (the first entry's `intersectionRect`): a move of that part by a
   * pixel then drops the ratio too. The first entry only reports where the anchor is, and counts as a move
   * only when the anchor's page position is no longer the one it was armed at (a move or a removal in the
   * frames before the entry arrived). Every entry after it is a move only when the page position changed
   * too: a scroll of the window moves the anchor in the viewport and leaves it where it is on the page, and
   * the observer is then armed again at the new viewport box with no call. A callback that moved the popup
   * arms the observer again at the new box.
   *
   * @param {number} [threshold] The ratio the observer fires on.
   * @param {DOMRectReadOnly} [visible] The part of the anchor that shows, for an anchor that is clipped.
   */
  const observe = (threshold = 1, visible?: DOMRectReadOnly): void => {
    unobserve();

    const anchor = started && isAlive() ? onAnchorMove?.anchor() ?? null : null;
    const ownerWindow = anchor?.ownerDocument.defaultView;

    if (!anchor || !ownerWindow || typeof ownerWindow.IntersectionObserver !== 'function') {
      return;
    }

    const box = anchor.getBoundingClientRect();

    // A box with no area has nothing to intersect; the popup follows its anchor once it has one.
    if (!box.width || !box.height) {
      return;
    }

    const state: ArmedAnchor = { anchor, position: readPagePosition(anchor), threshold };
    let isFirstEntry = true;

    armed = state;
    observer = new ownerWindow.IntersectionObserver((entries) => {
      const { intersectionRatio: ratio, intersectionRect } = entries[entries.length - 1];
      const wasFirstEntry = isFirstEntry;

      isFirstEntry = false;

      if (!started || !isAlive()) {
        // The grid is gone or the follower stopped: nothing is left to watch for.
        unobserve();

        return;
      }

      if (!isPositionChanged(readPagePosition(anchor), state.position)) {
        if (wasFirstEntry) {
          // A clipped anchor: arm again on the part that shows and the ratio it has, once. Nothing is
          // seen of one that is out of view.
          if (ratio > 0 && (ratio !== threshold || (ratio < 1 && !visible))) {
            observe(ratio, intersectionRect);
          }
        } else if (ratio !== threshold) {
          // The window scrolled: the anchor is where it was on the page, so arm again, and call nothing.
          observe(threshold);
        }

        return;
      }

      if (!wasFirstEntry && ratio === threshold) {
        return;
      }

      onAnchorMove!.onMove();
      observe(threshold);
    }, {
      root: anchor.ownerDocument,
      rootMargin: toRootMargin(anchor.ownerDocument, visible ?? box),
      threshold: Math.max(0, Math.min(1, threshold)) || 1,
    });
    observer.observe(anchor);
  };

  /**
   * Calls `onMove` when the armed anchor sits at another place on the page than the one it was armed at,
   * and arms the observer again there. For a move the observer cannot report: the browser shifted the
   * scroll offset to keep the anchor where it was in the viewport.
   */
  const followPageMove = (): void => {
    if (armed && onAnchorMove && started && isPositionChanged(readPagePosition(armed.anchor), armed.position)) {
      const { threshold } = armed;

      onAnchorMove.onMove();
      observe(threshold);
    }
  };

  const handleScroll = (event: Event): void => {
    if (!isAlive()) {
      return;
    }

    // A scroll of the window can move the anchor on the page without moving it in the viewport (scroll
    // anchoring), which the observer cannot see; the page position can.
    if (event.target === hot.rootDocument) {
      followPageMove();
    }

    // `isHTMLElement()`, not `instanceof Node`: the check has to hold for a node from another realm
    // (a grid built inside an iframe from the parent's constructor), and a bare `instanceof` is bound
    // to the realm this file was compiled in, so it answers `false` there and the skip stops working.
    if (scrollInsideGrid === 'skip' && isHTMLElement(event.target) && hot.rootElement!.contains(event.target)) {
      return;
    }

    onScroll?.(event);
  };

  return {
    start() {
      if (started) {
        return;
      }

      started = true;

      if (onScroll || onAnchorMove) {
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
