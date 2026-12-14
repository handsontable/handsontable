import { getFrameElement, getParentWindow, isHTMLElement, isShadowRoot } from '../../../helpers/dom/element';
import { containsInFlatTree, getFlatTreeParent } from './flatTree';
import type EventManager from '../../../eventManager';
import { getObserverRootBox } from './placement/geometry';

/**
 * What opened a popup anchored at a cell: the pointer resting on the cell (`hover`), the selection moving to
 * the cell (`selection`), or an edit of the cell (`edit`).
 */
export type CellPopupOpener = 'hover' | 'selection' | 'edit';

/**
 * What a popup anchored at a cell does on a scroll or a resize: nothing (it is closed), follow its cell, or
 * close.
 */
export type CellPopupScrollDecision = 'none' | 'follow' | 'close';

/**
 * The shared scroll rule of a popup anchored at a cell. A popup the pointer opened closes when the grid
 * scrolls its cells, because the pointer no longer rests on the cell. A popup the selection or an edit opened
 * follows its cell, and closes once the cell has left the grid's view. A scroll outside the grid (the page, or
 * an element around the grid), or a resize, moves the whole grid, so every open popup follows its cell there,
 * whatever opened it: it leaves the window with its cell and comes back with it, as a comment does. The
 * popups of one cell therefore stay open together. A popup the pointer opened closes when the pointer leaves
 * the cell.
 *
 * @param {CellPopupOpener|null} openedBy What opened the popup, or `null` while it is closed.
 * @param {'grid'|'outside'} source `grid` for the grid's own scroll, `outside` for a scroll around the grid
 * or a resize of the window.
 * @param {boolean} isCellInView Whether the popup's cell is still in the view.
 * @returns {CellPopupScrollDecision}
 */
export function decideCellPopupScroll(
  openedBy: CellPopupOpener | null,
  source: 'grid' | 'outside',
  isCellInView: boolean,
): CellPopupScrollDecision {
  if (openedBy === null) {
    return 'none';
  }

  if (source === 'outside') {
    return 'follow';
  }

  if (openedBy === 'hover') {
    return 'close';
  }

  return isCellInView ? 'follow' : 'close';
}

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
   * sits on a document in the capture phase, because `scroll` does not bubble, and on each shadow root
   * around the grid's root element, because `scroll` does not leave a shadow root either. The walk goes
   * through the slots of open shadow roots only: a slot in a closed one is not readable, so a grid shown in
   * it is not followed. The roots are read at `start()`. Each event runs the callback once, also when it
   * reaches more than one of the listeners (a scroll of a node shown in a slot).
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
   * the page around a frame moves. With `ancestors`, each shadow root around a frame's `<iframe>`
   * element in its parent's document gets the listener too. `own` by default.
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
   * scroll offset) with where it was when the popup was last placed for it (at `start()`, at
   * `watchAnchor()`, or at the last `onMove`) before it calls `onMove`, and arms the observer again without
   * a call when that position is the one it had. The reverse case is a move too: content inserted above the grid while the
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
  /**
   * Applies the shared scroll rule of a popup anchored at a cell (`decideCellPopupScroll()`). `addHook` is the
   * owner's registrar, through which the follower registers one `afterScroll` hook at creation, as for
   * `gridScroll`. The grid's own scroll applies the rule with the `grid` source for the popup's whole life; a
   * scroll outside the grid and a resize of the window apply it with the `outside` source between `start()`
   * and `stop()`. `openedBy` returns `null` while the popup is closed, and nothing is asked or called then.
   * `isCellInView` is asked only for an open popup. `follow` places the popup at its cell again; `close`
   * closes it. A scroll inside the grid is left to the hook (`scrollInsideGrid`). With `gridScrollOnly` the rule
   * runs for the grid's own scroll only, and the owner's `onScroll` and `onResize` answer the other sources: a
   * page-absolute popup (the comment editor) moves with a window scroll, which a `fixed` one does not.
   */
  cellPopup?: {
    addHook: (name: 'afterScroll', callback: () => void) => void;
    openedBy: () => CellPopupOpener | null;
    isCellInView: () => boolean;
    follow: () => void;
    close: () => void;
    gridScrollOnly?: boolean;
  };
}

/**
 * Joins two optional callbacks into one that runs both, in order, or returns `undefined` when there is none.
 *
 * @param {Function} [first] The first callback.
 * @param {Function} [second] The second callback.
 * @returns {Function|undefined}
 */
function combine<A extends unknown[]>(
  first?: (...args: A) => void,
  second?: (...args: A) => void,
): ((...args: A) => void) | undefined {
  if (!first || !second) {
    return first ?? second;
  }

  return (...args: A) => {
    first(...args);
    second(...args);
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
 * What the anchor observer was armed with: the element, its box in the viewport at that moment, the ratio it
 * fires on, and the root it was armed against.
 */
interface ArmedAnchor {
  anchor: Element;
  box: PagePosition;
  threshold: number;
  /**
   * The rectangle the observer's root had before the margin shrank it, in viewport coordinates.
   */
  root: RootBox;
  /**
   * The whole pixels the margin shrank each edge of that root by: top, right, bottom, left.
   */
  insets: [number, number, number, number];
}

/**
 * A rectangle in viewport coordinates.
 */
interface RootBox {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * The page position `onMove` is measured from: where the anchor was when the follower last placed its popup
 * for it (at `start()`, at `watchAnchor()`, or at the last `onMove`). A quiet arm of the observer keeps it,
 * so moves too small to see one by one still add up to a move.
 */
interface FollowBaseline {
  anchor: Element;
  position: PagePosition;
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
    hot, eventManager, gridScroll, onAnchorMove, cellPopup, scrollInsideGrid = 'skip', frames = 'own',
  } = options;
  const applyCellPopupRule = (source: 'grid' | 'outside'): void => {
    const openedBy = cellPopup!.openedBy();

    if (openedBy === null) {
      return;
    }

    const decision = decideCellPopupScroll(openedBy, source, cellPopup!.isCellInView());

    if (decision === 'follow') {
      cellPopup!.follow();
    } else if (decision === 'close') {
      cellPopup!.close();
    }
  };
  const outsideRule = cellPopup && !cellPopup.gridScrollOnly ? () => applyCellPopupRule('outside') : undefined;
  // A scroll moves the cell only when its target holds the grid (or is the document): the popup's own content,
  // another popup's list, or an unrelated element moves nothing, and placing the popup again for it would reset
  // the scroll the user just made inside the popup.
  const outsideScrollRule = outsideRule ? (event?: Event) => {
    const target = event?.target;

    if (isHTMLElement(target) && !containsInFlatTree(target, hot.rootElement!)) {
      return;
    }

    outsideRule();
  } : undefined;
  const onScroll = combine(options.onScroll, outsideScrollRule);
  const onResize = combine(options.onResize, outsideRule);
  const detachers: Array<() => void> = [];
  let started = false;
  let lastScrollEvent: Event | null = null;
  let observer: IntersectionObserver | null = null;
  let resizeObserver: ResizeObserver | null = null;
  let resizeWatched: Element | null = null;
  let armed: ArmedAnchor | null = null;
  let baseline: FollowBaseline | null = null;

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

  if (cellPopup) {
    cellPopup.addHook('afterScroll', () => {
      if (isAlive()) {
        applyCellPopupRule('grid');
      }
    });
  }

  const handleResize = (): void => {
    if (isAlive()) {
      onResize!();
    }
  };

  const releaseIntersection = (): void => {
    observer?.disconnect();
    observer = null;
    armed = null;
  };

  const releaseResize = (): void => {
    resizeObserver?.disconnect();
    resizeObserver = null;
    resizeWatched = null;
  };

  const unobserve = (): void => {
    releaseIntersection();
    releaseResize();
  };

  /**
   * Builds the `rootMargin` that shrinks the observer's root to a box: each inset is the distance of the box
   * from the matching edge of the root, floored to a whole pixel and negated. The root's rectangle is the part
   * of the viewport box the viewport shows (`getObserverRootBox()`), not 0 to `clientWidth`: a reserved
   * scrollbar gutter or a scrollbar drawn on the inline-start side moves its left edge away from 0, and a
   * transformed root element makes the viewport box a rectangle that scrolls and spans the document. Insets
   * counted from either shrank the root past the anchor, so it read as clipped.
   *
   * @param {RootBox} root The root's rectangle.
   * @param {RootBox} box The box in viewport coordinates.
   * @returns {{ margin: string, insets: [number, number, number, number] }}
   */
  const toRootMargin = (root: RootBox, box: RootBox) => {
    const insets: [number, number, number, number] = [
      Math.floor(box.top - root.top),
      Math.floor(root.right - box.right),
      Math.floor(root.bottom - box.bottom),
      Math.floor(box.left - root.left),
    ];

    return { margin: insets.map(inset => `${-inset}px`).join(' '), insets };
  };

  /**
   * Reads the root an entry was measured against: the observer's own rectangle (`rootBounds`, which has the
   * margin applied) with the margin of the arming it came from taken off again. It needs no probe and holds
   * under a transform and with any gutter, which a measurement of the viewport box has to work out. `undefined`
   * where the browser withholds it (the target is in another origin than the root).
   *
   * @param {IntersectionObserverEntry} entry The entry.
   * @param {ArmedAnchor} from The arming the entry belongs to.
   * @returns {RootBox | undefined}
   */
  const readRootOf = (entry: IntersectionObserverEntry, from: ArmedAnchor): RootBox | undefined => {
    const { rootBounds } = entry;

    if (!rootBounds) {
      return undefined;
    }

    const [top, right, bottom, left] = from.insets;

    return {
      top: rootBounds.top - top,
      right: rootBounds.right + right,
      bottom: rootBounds.bottom + bottom,
      left: rootBounds.left - left,
    };
  };

  /**
   * Whether the anchor sits at another place on the page than the baseline.
   *
   * @returns {boolean}
   */
  const isMovedOnPage = (): boolean =>
    !!baseline && isPositionChanged(readPagePosition(baseline.anchor), baseline.position);

  /**
   * Tells the callback of the `ResizeObserver` what to do: a size change that leaves the anchor where it was on
   * the page is nothing, and one that moved it runs `onMove` and arms the intersection observer again at the
   * new box, against the root the last arming had (a size change of the anchor does not change the root).
   */
  const handleAnchorResize = (): void => {
    const current = armed;

    if (!current) {
      return;
    }

    if (!started || !isAlive()) {
      unobserve();
    } else if (isMovedOnPage()) {
      baseline = null;
      onAnchorMove!.onMove();
      observe(1, undefined, current.root);
    }
  };

  /**
   * Keeps one `ResizeObserver` on the anchor for as long as the follower watches that element, and builds a new
   * one only for another anchor. A box that moves to a place inside its old box never leaves the shrunk root of
   * the intersection observer, so the observer sees no entry. A move that comes with a change of size (a sidebar
   * that opens next to the grid, so the grid narrows and moves) is told by this observer, and the page position
   * check decides whether it is a move. It is not built again on each arming: a new `ResizeObserver` delivers
   * the anchor's size once, in the frame it observes it, and one built inside the callback of another raises
   * `ResizeObserver loop completed with undelivered notifications` as a window `error` event. Skipped where
   * `ResizeObserver` is missing (jsdom).
   *
   * @param {Element} anchor The element the intersection observer was armed on.
   * @param {Window} ownerWindow The anchor's window.
   */
  const watchResize = (anchor: Element, ownerWindow: Window & typeof globalThis): void => {
    if (resizeWatched === anchor || typeof ownerWindow.ResizeObserver !== 'function') {
      return;
    }

    releaseResize();
    const watcher = new ownerWindow.ResizeObserver(handleAnchorResize);

    watcher.observe(anchor);
    resizeObserver = watcher;
    resizeWatched = anchor;
  };

  /**
   * Watches the anchor's box. The observer's root is the anchor's document and its `rootMargin` shrinks that
   * root to the anchor's own box, so the anchor is wholly inside it (ratio 1) until it moves, and any move
   * of a pixel or more drops the ratio and fires one callback a frame later. Every entry first asks whether
   * the anchor moved on the page since the baseline: then `onMove` runs and the observer is armed again at
   * the new box, with a new baseline. When it did not, the entry is one of two things. The anchor's box in
   * the viewport is not the one the observer was armed at: the window scrolled, so the observer is armed
   * again at the box it has now, with no call. Or the box is the one it was armed at and the ratio is not
   * the threshold: something clips the anchor (the viewport or an ancestor), so the observer is armed again
   * on the part that shows (the entry's `intersectionRect`) at the ratio it has, and a move of that part
   * drops the ratio too. A quiet arm keeps the baseline, so small moves add up to a move. Clipping is
   * decided only on an unchanged box: during a scroll that lasts several frames the entry's
   * `intersectionRect` is the overlap with a root that no longer surrounds the anchor, and arming on it
   * would watch a stale strip.
   *
   * @param {number} [threshold] The ratio the observer fires on.
   * @param {DOMRectReadOnly} [visible] The part of the anchor that shows, for an anchor that is clipped.
   * @param {RootBox} [known] The root the arming is made against, when the caller has it from an entry. Without
   * it the root is measured, which is a probe in the page.
   */
  const observe = (threshold = 1, visible?: DOMRectReadOnly, known?: RootBox): void => {
    releaseIntersection();

    const anchor = started && isAlive() ? onAnchorMove?.anchor() ?? null : null;
    const ownerWindow = anchor?.ownerDocument.defaultView;

    if (!anchor || !ownerWindow || typeof ownerWindow.IntersectionObserver !== 'function') {
      unobserve();

      return;
    }

    const box = anchor.getBoundingClientRect();

    // A box with no area has nothing to intersect; the popup follows its anchor once it has one.
    if (!box.width || !box.height) {
      unobserve();

      return;
    }

    if (baseline?.anchor !== anchor) {
      baseline = { anchor, position: readPagePosition(anchor) };
    }

    const root = known ?? getObserverRootBox(ownerWindow.document, ownerWindow);
    const { margin, insets } = toRootMargin(root, visible ?? box);
    const state: ArmedAnchor = {
      anchor,
      box: { top: box.top, left: box.left, width: box.width, height: box.height },
      threshold,
      root,
      insets,
    };

    armed = state;
    observer = new ownerWindow.IntersectionObserver((entries) => {
      // An entry queued for an observer that was replaced since (a reopen, a move) describes another arming.
      if (armed !== state) {
        return;
      }

      if (!started || !isAlive()) {
        // The grid is gone or the follower stopped: nothing is left to watch for.
        unobserve();

        return;
      }

      const entry = entries[entries.length - 1];
      // The entry's own root is what the next arming needs: no probe, and right under any transform or gutter.
      const entryRoot = readRootOf(entry, state);

      if (isMovedOnPage()) {
        baseline = null;
        onAnchorMove!.onMove();
        observe(1, undefined, entryRoot);

        return;
      }

      const { intersectionRatio: ratio, intersectionRect, boundingClientRect } = entry;

      if (isPositionChanged(boundingClientRect, state.box)) {
        // The window scrolled: the anchor is where it was on the page, so arm again at its box now.
        observe(1, undefined, entryRoot);
      } else if (ratio > 0 && ratio !== state.threshold) {
        // A clipped anchor, or one whose clipping changed: arm on the part that shows. Nothing is seen of
        // one that is out of view.
        observe(ratio, intersectionRect, entryRoot);
      }
    }, {
      root: anchor.ownerDocument,
      rootMargin: margin,
      threshold: Math.max(0, Math.min(1, threshold)) || 1,
    });
    observer.observe(anchor);

    watchResize(anchor, ownerWindow);
  };

  /**
   * Calls `onMove` when the anchor sits at another place on the page than the baseline, and arms the
   * observer again there. For a move the observer cannot report: the browser shifted the scroll offset to
   * keep the anchor where it was in the viewport (scroll anchoring).
   */
  const followPageMove = (): void => {
    if (onAnchorMove && started && isMovedOnPage()) {
      // Read again when the observer is armed, at the place the popup is put at now.
      baseline = null;
      onAnchorMove.onMove();
      observe();
    }
  };

  /**
   * Arms the observer from a fresh baseline: the popup was just placed for the anchor where it is now.
   */
  const watchFromHere = (): void => {
    baseline = null;
    observe();
  };

  const handleScroll = (event: Event): void => {
    // A scroll of a node shown in a slot passes the slot's shadow root on its way to the document, so it
    // reaches two of the listeners (three with nested slots). Only the first one acts on it.
    if (event === lastScrollEvent || !isAlive()) {
      return;
    }

    lastScrollEvent = event;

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
        const listen = (target: Document | ShadowRoot) => {
          detachers.push(eventManager.addEventListener(target, 'scroll', handleScroll, {
            capture: true,
            passive: true,
          }));
        };
        // A `scroll` event is not composed: one dispatched inside a shadow root stops at that root. So every
        // shadow root a scroller around the node can sit in gets a listener too, up to its document, which
        // `listen()` covers apart. The walk follows the flat tree: a node slotted into a component goes on from
        // its slot, which sits in the component's shadow root, where the component's own scroller is.
        const listenShadowRoots = (node: Node | null) => {
          let current: Node | null = node;

          while (current) {
            if (isShadowRoot(current)) {
              listen(current);
            }

            current = getFlatTreeParent(current);
          }
        };

        listen(hot.rootDocument);
        listenShadowRoots(hot.rootElement);

        let child = hot.rootWindow;
        let frame = frames === 'ancestors' ? getParentWindow(child) : null;

        while (frame) {
          listen(frame.document);
          // The `<iframe>` element sits in the parent's document, and can sit in a shadow root there.
          listenShadowRoots(getFrameElement(child));
          child = frame;
          frame = getParentWindow(frame);
        }
      }

      if (onResize) {
        detachers.push(eventManager.addEventListener(hot.rootWindow, 'resize', handleResize, { passive: true }));
      }

      if (onAnchorMove) {
        watchFromHere();
      }
    },
    stop() {
      detachers.forEach(detach => detach());
      detachers.length = 0;
      started = false;
      unobserve();
      baseline = null;
      lastScrollEvent = null;
    },
    isStarted() {
      return started;
    },
    watchAnchor() {
      if (onAnchorMove && started) {
        watchFromHere();
      }
    },
  };
}
