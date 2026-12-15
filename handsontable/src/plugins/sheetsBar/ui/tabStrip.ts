import { mixin } from '../../../helpers/object';
import localHooks from '../../../mixins/localHooks';
import * as C from '../../../i18n/constants';
import {
  setAttribute,
  removeAttribute,
  isHTMLElement,
  addClass,
  removeClass,
  getDeepActiveElement,
} from '../../../helpers/dom/element';
import { A11Y_LABEL } from '../../../helpers/a11y';
import { stopImmediatePropagation } from '../../../helpers/dom/event';
import { getMouseEventTouchOrigin } from '../../../helpers/dom/inputOrigin';
import type EventManager from '../../../eventManager';
import type { DragController } from '../../../dragController';
import type { LongPressTimers } from '../../../helpers/dom/longPress';
import { TabDrag, translationOf } from './tabDrag';
import { truncateSheetName } from '../sheetModel';
import type { SheetDescriptor } from '../sheetModel';
import { entranceElapsedMs } from './switchTiming';
import type { IconSlotSync } from '../../../themes/engine/icons';
import type { IconKey } from '../../../themes/types';

/**
 * The `syncIcon()` slot class of the icon inside a tab's menu chevron.
 *
 * @type {string}
 */
const CHEVRON_ICON_SLOT_CLASS = 'ht-sheets-bar__tab-chevron-icon';

/**
 * The `syncIcon()` slot class of the icon a marked tab shows before its name.
 *
 * @type {string}
 */
const MARK_ICON_SLOT_CLASS = 'ht-sheets-bar__tab-mark';

/**
 * What a marked sheet tab shows beside its name: the mark of a plugin that owns the sheet (the Pivot
 * plugin marks the tab of a pivot table).
 */
export interface TabMark {
  /**
   * The icon drawn before the name. It is decoration: assistive technology gets the description.
   */
  icon: IconKey;
  /**
   * Returns the text that describes the tab to assistive technology (`aria-description`), in the
   * grid's language. Read on every paint of the tab.
   */
  description?: () => string;
}

/**
 * The class of the temporary element that slides the active tab marker to a new tab.
 *
 * @type {string}
 */
const INDICATOR_CLASS = 'ht-sheets-bar__tab-indicator';

/**
 * The class the strip wears while the marker slides. It hands the active styling to the
 * sliding element for that time.
 *
 * @type {string}
 */
const INDICATOR_MOVING_CLASS = 'ht-sheets-bar__tabs--indicator-moving';

/**
 * The class of a tab the sliding marker passes over. Only those tabs let the marker show
 * through their own background.
 *
 * @type {string}
 */
const INDICATOR_PATH_CLASS = 'ht-sheets-bar__tab--indicator-path';

/**
 * The class a newly created tab wears while it slides into the strip.
 *
 * @type {string}
 */
const ENTERING_CLASS = 'ht-sheets-bar__tab--entering';

/**
 * The class the strip wears while its tabs slide from their old places to new ones after a
 * sheet moved. It switches the tabs' `transform` transition to the slide's easing.
 *
 * @type {string}
 */
const SLIDING_CLASS = 'ht-sheets-bar__tabs--sliding';

/**
 * The class the moved tab wears while the tabs slide, so it passes over the tabs it trades
 * places with rather than under them.
 *
 * @type {string}
 */
const SLIDE_LEAD_CLASS = 'ht-sheets-bar__tab--slide-lead';

/**
 * The custom property, written on the strip, that carries the slide's duration to the tabs'
 * `transform` transition.
 *
 * @type {string}
 */
const SLIDE_DURATION_PROPERTY = '--ht-private-tab-slide-duration';

/**
 * The class of the copy of a removed tab that fades out of the strip after the tab is gone.
 *
 * @type {string}
 */
const GHOST_CLASS = 'ht-sheets-bar__tab-ghost';

/**
 * A copy of a removed tab leaving the strip: the element, when its exit started on the strip
 * window's `performance` clock, how long it runs, both in milliseconds, and the timeout that
 * removes it.
 */
interface LeavingTab {
  /**
   * The copy of the removed tab.
   */
  element: HTMLElement;
  /**
   * The exit's start, on the strip window's `performance` clock, in milliseconds.
   */
  start: number;
  /**
   * The exit's length, in milliseconds.
   */
  duration: number;
  /**
   * The handle of the timeout that removes the copy.
   */
  timeout: number;
}

/**
 * A slide of the tabs to new places: where each tab started, by sheet id, in the strip's
 * unscrolled layout coordinates, the end of the slide on the strip window's `performance` clock,
 * and the sheet whose tab leads it.
 */
export interface TabSlide {
  /**
   * Each tab's left edge before the slide, by sheet id, in pixels.
   */
  from: Map<number, number>;
  /**
   * The end of the slide on the strip window's `performance` clock, in milliseconds.
   */
  endsAt: number;
  /**
   * The sheet whose tab leads the slide, or `-1` for none.
   */
  leadId: number;
}

/**
 * A tab that is sliding into the strip: when its entrance started, how long it runs, and the
 * timeout that ends it.
 */
interface EnteringTab {
  /**
   * The entrance's start, on the strip window's `performance` clock, in milliseconds.
   */
  start: number;
  /**
   * The entrance's length, in milliseconds.
   */
  duration: number;
  /**
   * The handle of the timeout that ends the entrance.
   */
  timeout: number;
}

/**
 * A tab's horizontal box inside the strip, in the strip's unscrolled layout coordinates.
 */
export interface TabBox {
  /**
   * The distance from the strip's left padding edge, in pixels.
   */
  left: number;
  /**
   * The width, in pixels.
   */
  width: number;
}

/**
 * The motion a strip hands over to the strip that replaces it: the running marker slide, and the
 * tabs still sliding in.
 */
export interface TabStripMotion {
  /**
   * The marker's on-screen box and the end of its slide on the strip window's `performance`
   * clock, or `null` when no slide runs.
   */
  indicator: { box: TabBox, endsAt: number } | null;
  /**
   * The tabs sliding in: the sheet id, the entrance's start on the `performance` clock, and its
   * length, both in milliseconds.
   */
  entering: Array<{ id: number, start: number, duration: number }>;
  /**
   * The tabs sliding to new places after a sheet moved, from where they are on screen, or `null`
   * when no slide runs.
   */
  slide: TabSlide | null;
  /**
   * The copies of removed tabs still leaving the strip: the element, the exit's start on the
   * `performance` clock, and its length, both in milliseconds.
   */
  leaving: Array<{ element: HTMLElement, start: number, duration: number }>;
}

/**
 * What the strip needs from the plugin to render.
 */
export interface TabStripOptions {
  /**
   * The strip host element (owned by SheetsBarUI).
   */
  host: HTMLElement;
  /**
   * The bar element, which wears the dragging class for the length of a drag.
   */
  dragRoot: HTMLElement;
  /**
   * The plugin's event manager, for the touch listeners a drag installs.
   */
  eventManager: EventManager;
  /**
   * The grid's drag controller, which runs the press, move and release cycle of a tab drag.
   */
  dragController: DragController;
  /**
   * Phrase translation callback.
   */
  translate: (key: string, args?: unknown) => string;
  /**
   * Whether the grid emits ARIA attributes (`ariaTags` setting).
   */
  ariaTags: boolean;
  /**
   * Whether the grid runs right-to-left, which mirrors the arrow keys.
   */
  isRtl: boolean;
  /**
   * Keeps one icon slot of a container in step with the theme (`syncIcon()` bound to the grid).
   * Injected so the strip stays decoupled from the theme engine.
   */
  syncIcon: IconSlotSync;
  /**
   * The grid's window, whose `setTimeout()` ends the strip's motion. The strip clears every
   * pending timeout itself (`destroy()` and the `finish*()` methods), so none is registered on
   * the grid, where a cleared handle would stay listed for the grid's whole life.
   */
  rootWindow: Window;
  /**
   * Starts the `id` of each tab label, so the grid can be named after the label of the sheet it
   * shows (`aria-labelledby`). Unique per grid.
   */
  labelIdPrefix: string;
  /**
   * Returns the name a tab shows once its rename commits the given draft: the draft when the commit
   * accepts it, the current name when it refuses it. The rename input is sized by it. Without it, a blank
   * draft keeps the current name and any other draft is taken as accepted.
   */
  committedLabel?: (id: number, draft: string) => string;
  /**
   * Answers, for one sheet by its id, whether its tab offers the sheet menu and the gestures that stand for its
   * commands: the chevron, the menu itself, a rename on double-click, and a reorder by drag. `false` leaves the
   * tab switching sheets only. Without it, every tab offers them.
   */
  tabMenuFor?: (id: number) => boolean;
  /**
   * Answers, for one sheet by its id, the mark its tab shows, or `null` for a plain tab. Without it, every
   * tab is plain.
   */
  tabMarkFor?: (id: number) => TabMark | null;
}

/**
 * Where the focus sat inside the strip before a repaint: the sheet, and its tab's position as
 * a fallback for when the sheet is gone.
 */
interface CapturedFocus {
  sheetId: string;
  index: number;
}

/**
 * Renders the sheet tabs and the inline-rename input. Reports interactions through
 * local hooks; holds no sheet state of its own.
 *
 * The keyboard is left to the plugin's shortcut context: this class exposes what a key does
 * ({@link activateFocusedTab}, {@link focusRelativeTab}, {@link abortDrag}) and the plugin
 * binds the keys, the way every other plugin with a focusable UI does.
 */
export class TabStrip {
  /**
   * Registers a callback for a local hook.
   */
  declare addLocalHook: (hookName: string, callback: Function) => TabStrip;
  /**
   * Runs callbacks of a local hook.
   */
  declare runLocalHooks: (...args: unknown[]) => void;
  /**
   * Clears local hooks.
   */
  declare clearLocalHooks: () => void;
  /**
   * The strip host element (owned by SheetsBarUI).
   */
  readonly #host: HTMLElement;
  /**
   * Phrase translation callback.
   */
  readonly #translate: (key: string, args?: unknown) => string;
  /**
   * Whether ARIA attributes are emitted.
   */
  readonly #ariaTags: boolean;
  /**
   * Whether the strip runs right-to-left.
   */
  readonly #isRtl: boolean;
  /**
   * Keeps one icon slot of a container in step with the theme (`syncIcon()` bound to the grid).
   * Injected so the strip stays decoupled from the theme engine.
   *
   * @type {Function}
   */
  readonly #syncIcon: IconSlotSync;
  /**
   * Drags tabs along the strip and reports where they land.
   */
  readonly #drag: TabDrag;
  /**
   * The sheet the strip last scrolled into view. Repaints that leave the active sheet alone —
   * a rename, a paging click, an overflow refresh — must not pull the strip back to it.
   */
  #revealedId = -1;
  /**
   * Ends the rename in progress without committing it, or `null` when none is in progress. A
   * repaint that drops the renamed sheet would otherwise take the input away silently. The `silent`
   * flag skips the `tabRenameCancel` dispatch for the cancel `render()` itself performs — the
   * hook's handler repaints the strip, and re-entering `render()` from inside a render pass
   * leaves the outer pass restoring focus and scroll against tabs the inner pass has replaced.
   */
  #cancelRename: ((silent?: boolean) => void) | null = null;

  /**
   * The `pointerType` of the last press on a tab, read by the click that follows it. Firefox and
   * Safari send `click` as a plain `MouseEvent`, with no `pointerType` of its own.
   */
  #pressPointerType: string | null = null;
  /**
   * The sheet whose tab holds an open rename input, or `null`.
   */
  #renamingId: number | null = null;
  /**
   * Answers whether one sheet's tab offers the menu (`TabStripOptions#tabMenuFor`), or `null` when every tab
   * offers it.
   *
   * @type {Function|null}
   */
  #tabMenuFor: ((id: number) => boolean) | null = null;
  /**
   * Answers the mark of one sheet's tab (`TabStripOptions#tabMarkFor`), or `null` when no tab is marked.
   *
   * @type {Function|null}
   */
  #tabMarkFor: ((id: number) => TabMark | null) | null = null;
  /**
   * The strip's `scrollLeft` right after the last reveal of the active tab, or `null` before the
   * first one. While the strip still sits there, the user has not paged it since, so a layout
   * change may repeat the reveal (`settleReveal()`).
   */
  #revealedScrollLeft: number | null = null;
  /**
   * The sheet whose tab holds the strip's one Tab stop while the focus moves along the strip, or
   * `null` when the active tab holds it. The arrow keys move the stop with the focus; once the
   * focus leaves the strip, the stop goes back to the active tab.
   */
  #rovingId: number | null = null;
  /**
   * Starts the `id` of each tab label (`TabStripOptions.labelIdPrefix`).
   */
  readonly #labelIdPrefix: string;
  /**
   * The name a tab shows once its rename commits a draft (`TabStripOptions.committedLabel`), or `null` to
   * take a non-blank draft as accepted.
   */
  readonly #committedLabel: ((id: number, draft: string) => string) | null;
  /**
   * The sheets the tabs show, by id, as the last `render()` received them.
   */
  readonly #sheets = new Map<number, SheetDescriptor>();
  /**
   * The grid's window, which runs the timeouts that end the strip's motion.
   */
  readonly #rootWindow: Window;
  /**
   * The element that slides the active tab marker, or `null` when no slide is running.
   */
  #indicator: HTMLElement | null = null;
  /**
   * The handle of the timeout that ends the running slide, or `null` when none is pending.
   */
  #indicatorTimeout: number | null = null;
  /**
   * The span of the strip the running slide covers, from its start box to its end box, or
   * `null` when no slide is running.
   */
  #indicatorPath: { start: number, end: number } | null = null;
  /**
   * The end of the running slide on the strip window's `performance` clock, in milliseconds.
   */
  #indicatorEndsAt = 0;
  /**
   * The tabs sliding into the strip, by sheet id. A repaint keeps a tab and its slide; the entry is
   * what lets a tab built again (a rename that ended) or handed to a rebuilt strip continue the slide
   * instead of restarting it.
   */
  readonly #entering = new Map<number, EnteringTab>();
  /**
   * The running slide of the tabs to new places, or `null` when none runs.
   */
  #slide: TabSlide | null = null;
  /**
   * The handle of the timeout that ends the running slide of the tabs, or `null` when none is
   * pending.
   */
  #slideTimeout: number | null = null;
  /**
   * The slide duration the strip carries while no slide runs, or `null` for none. The tabs a drag
   * pushes aside read it, so `0ms` makes that displacement instant.
   */
  #restingSlideDuration: string | null = null;
  /**
   * The copies of removed tabs still leaving the strip. A repaint removes every node it does not
   * keep as a tab, so the entry is what puts each copy back at the point its exit reached.
   */
  #leaving: LeavingTab[] = [];

  /**
   * Binds the strip to its host element.
   */
  constructor(options: TabStripOptions) {
    this.#host = options.host;
    this.#translate = options.translate;
    this.#ariaTags = options.ariaTags;
    this.#isRtl = options.isRtl;
    this.#syncIcon = options.syncIcon;
    this.#rootWindow = options.rootWindow;
    this.#labelIdPrefix = options.labelIdPrefix;
    this.#committedLabel = options.committedLabel ?? null;
    this.#tabMenuFor = options.tabMenuFor ?? null;
    this.#tabMarkFor = options.tabMarkFor ?? null;
    this.#drag = new TabDrag(
      {
        host: options.host,
        dragRoot: options.dragRoot,
        eventManager: options.eventManager,
        dragController: options.dragController,
        onDragStart: () => {
          this.finishIndicator();
          this.finishEntrances();
          this.finishSlide();
          this.finishLeaving();
        },
        timers: options.rootWindow as unknown as LongPressTimers,
        onHoldRelease: (id: number) => {
          const sheet = this.#sheets.get(id);

          if (sheet !== undefined) {
            this.#openMenuFor(sheet, false);
          }
        },
      },
      (id, toIndex) => this.runLocalHooks('tabDragCommit', id, toIndex),
    );

    this.#listenToTabs(true);
  }

  /**
   * Brings the tabs in step with the sheet descriptors. A tab whose sheet is still in the strip
   * is kept and updated in place; only the tabs of new sheets are built, and a kept tab is moved
   * only when its place changed. A press that has not become a drag (a touch press timing its hold
   * included) survives a repaint that keeps its tab where it was, and is canceled otherwise; a drag
   * in progress is always canceled, because its tabs are out of their places. An open rename
   * survives too: its tab is never moved, the others move around it, and it is canceled, silently,
   * only when its sheet is gone. Sheet names render via `textContent` only (XSS-safe).
   *
   * @param {object[]} sheets The sheets in tab order.
   */
  render(sheets: SheetDescriptor[]): void {
    if (this.#drag.isDragging()) {
      this.#drag.abort();
    }

    if (this.#renamingId !== null && !sheets.some(sheet => sheet.id === this.#renamingId)) {
      this.#cancelRename?.(true);
    }

    const focused = this.#capturedFocus();
    const indicatorBox = this.#indicator === null ? null : this.captureActiveTabBox();
    const slide = this.#takeSlide();
    const previous = new Map(this.#tabs().map(tab => [Number(tab.dataset.sheetId), tab]));

    this.#sheets.clear();
    sheets.forEach(sheet => this.#sheets.set(sheet.id, sheet));

    const tabs = sheets.map((sheet) => {
      const kept = previous.get(sheet.id);

      return kept !== undefined && this.#canReuseTab(kept, sheet)
        ? this.#updateTab(kept, sheet)
        : this.#buildTab(sheet);
    });
    const keep = new Set<Node>(tabs);
    const held = this.#drag.heldTab();

    if (held !== null && tabs.indexOf(held) !== this.#tabs().indexOf(held)) {
      this.#drag.abort();
    }

    Array.from(this.#host.childNodes).forEach((node) => {
      if (!keep.has(node)) {
        node.parentNode?.removeChild(node);
      }
    });
    this.#placeTabs(tabs);

    if (slide !== null) {
      this.#startSlide(slide.from, slide.endsAt - this.#now(), slide.leadId);
    }

    if (indicatorBox !== null) {
      this.#runIndicator(indicatorBox, this.#indicatorEndsAt - this.#now());
    }

    this.#leaving.forEach(entry => this.#placeLeaving(entry));

    this.#restoreFocus(focused);
    this.#revealActiveTab(sheets.find(sheet => sheet.isActive)?.id ?? -1);
  }

  /**
   * Puts the kept and new tabs in the given order. A tab holding an open rename is never moved:
   * moving a node takes the focus off the input inside it, which left the rename open and unfocused,
   * or committed it from a `blur` in the middle of this pass. Its neighbors are moved around it
   * instead, as the drag does with the tab it holds.
   *
   * @param {HTMLElement[]} tabs The tabs in their new order, already the only tabs in the host.
   */
  #placeTabs(tabs: HTMLElement[]): void {
    const pinnedIndex = tabs.findIndex(tab => Number(tab.dataset.sheetId) === this.#renamingId);

    if (pinnedIndex === -1) {
      tabs.forEach((tab, index) => {
        const current = this.#host.children[index] ?? null;

        if (current !== tab) {
          this.#host.insertBefore(tab, current);
        }
      });

      return;
    }

    const pinned = tabs[pinnedIndex];

    let following = pinned;

    tabs.slice(0, pinnedIndex).reverse().forEach((tab) => {
      if (tab.nextSibling !== following) {
        this.#host.insertBefore(tab, following);
      }

      following = tab;
    });

    let previous = pinned;

    tabs.slice(pinnedIndex + 1).forEach((tab) => {
      if (previous.nextSibling !== tab) {
        this.#host.insertBefore(tab, previous.nextSibling);
      }

      previous = tab;
    });
  }

  /**
   * Returns the box the active tab marker occupies now: the sliding marker's on-screen position
   * while a slide runs, otherwise the active tab's layout box. `offsetLeft` and `offsetWidth`
   * ignore transforms, so a drag FLIP in flight cannot skew the reading.
   */
  captureActiveTabBox(): TabBox | null {
    if (this.#indicator !== null) {
      const hostRect = this.#host.getBoundingClientRect();
      const rect = this.#indicator.getBoundingClientRect();

      return {
        left: rect.left - hostRect.left - this.#host.clientLeft + this.#host.scrollLeft,
        width: rect.width,
      };
    }

    return this.#activeTabBox();
  }

  /**
   * Slides the active tab marker from a box to the active tab. The element starts at `from`,
   * then transitions to the active tab over `durationMs`, and is removed after that time, when
   * the active tab's own styling takes over.
   */
  slideIndicator(from: TabBox, durationMs: number): void {
    this.finishIndicator();

    if (durationMs <= 0 || this.#activeTabBox() === null) {
      return;
    }

    this.#scheduleIndicatorEnd(durationMs);
    this.#runIndicator(from, durationMs);
  }

  /**
   * Hands the running marker slide and tab entrances over to a strip that replaces this one, and
   * forgets them here without ending them. The marker element goes with this strip's tabs.
   */
  releaseMotion(): TabStripMotion {
    const box = this.#indicator === null ? null : this.captureActiveTabBox();
    const entering = Array.from(this.#entering, ([id, { start, duration }]) => ({ id, start, duration }));
    const slide = this.#takeSlide();
    const leaving = this.#leaving.map(({ element, start, duration }) => ({ element, start, duration }));

    this.#entering.forEach(entry => this.#rootWindow.clearTimeout(entry.timeout));
    this.#entering.clear();
    this.#leaving.forEach(entry => this.#rootWindow.clearTimeout(entry.timeout));
    this.#leaving = [];
    this.finishIndicator();

    return {
      indicator: box === null ? null : { box, endsAt: this.#indicatorEndsAt },
      entering,
      slide,
      leaving,
    };
  }

  /**
   * Continues the motion another strip handed over through `releaseMotion()`: the marker slides
   * on from where it was on screen to the active tab in the time its slide had left, and every
   * tab still sliding in resumes at the point its entrance reached. Called once the tabs are
   * rendered.
   */
  resumeMotion(motion: TabStripMotion): void {
    const now = this.#now();

    motion.entering.forEach(({ id, start, duration }) => {
      if (entranceElapsedMs(start, now, duration) === null) {
        return;
      }

      this.#trackEntrance(id, start, duration, start + duration - now);

      const tab = this.getTab(id);

      if (tab !== null) {
        this.#applyEntrance(tab, id);
      }
    });

    if (motion.indicator !== null) {
      this.slideIndicator(motion.indicator.box, motion.indicator.endsAt - now);
    }

    if (motion.slide !== null) {
      this.#startSlide(motion.slide.from, motion.slide.endsAt - now, motion.slide.leadId);
    }

    motion.leaving.forEach(({ element, start, duration }) => {
      if (entranceElapsedMs(start, now, duration) !== null) {
        this.#trackLeaving(element, start, duration, start + duration - now);
      }
    });
  }

  /**
   * Builds a copy of a sheet's tab as it stands now, at its layout box, for `slideTabOut()` to
   * fade out once the tab is gone. The copy is decoration: hidden from assistive technology,
   * inert, and out of every tab query. Answers `null` when the sheet has no tab.
   */
  captureLeavingTab(id: number): HTMLElement | null {
    const tab = this.getTab(id);

    if (tab === null) {
      return null;
    }

    const ghost = this.#host.ownerDocument.createElement('div');

    ghost.className = GHOST_CLASS;
    ghost.inert = true;
    this.#setAria(ghost, [['aria-hidden', 'true']]);
    ghost.style.setProperty('--ht-private-tab-ghost-x', `${tab.offsetLeft}px`);
    ghost.style.setProperty('--ht-private-tab-ghost-width', `${tab.offsetWidth}px`);
    Array.from(tab.querySelectorAll(
      `.${MARK_ICON_SLOT_CLASS}, .ht-sheets-bar__tab-label, .ht-sheets-bar__tab-chevron`
    ))
      .forEach(part => ghost.appendChild(part.cloneNode(true)));

    return ghost;
  }

  /**
   * Fades a copy `captureLeavingTab()` built out of the strip, toward the inline start, over
   * `durationMs`, and removes it after that time. A zero duration places nothing.
   */
  slideTabOut(ghost: HTMLElement, durationMs: number): void {
    if (durationMs <= 0) {
      return;
    }

    this.#trackLeaving(ghost, this.#now(), durationMs, durationMs);
  }

  /**
   * Removes every copy of a removed tab still leaving the strip at once. A no-op when none is.
   */
  finishLeaving(): void {
    this.#leaving.forEach((entry) => {
      this.#rootWindow.clearTimeout(entry.timeout);
      entry.element.remove();
    });
    this.#leaving = [];
  }

  /**
   * Records a leaving copy, puts it into the strip, and schedules its removal `remainingMs` from
   * now.
   */
  #trackLeaving(element: HTMLElement, start: number, duration: number, remainingMs: number): void {
    const entry: LeavingTab = {
      element,
      start,
      duration,
      timeout: this.#rootWindow.setTimeout(() => {
        this.#leaving = this.#leaving.filter(leaving => leaving !== entry);
        element.remove();
      }, remainingMs),
    };

    this.#leaving.push(entry);
    this.#placeLeaving(entry);
  }

  /**
   * Puts a leaving copy into the strip under the tabs and the marker, at the point its exit has
   * reached, through a negative `animation-delay`.
   */
  #placeLeaving(entry: LeavingTab): void {
    entry.element.style.animationDelay = `${-Math.max(this.#now() - entry.start, 0)}ms`;
    this.#host.insertBefore(entry.element, this.#host.firstChild);
  }

  /**
   * Returns where every tab stands now, by sheet id: its layout left edge, plus the part of a
   * running slide it has not travelled yet. `offsetLeft` ignores transforms, so an entrance or a
   * drag in flight cannot skew the reading.
   */
  captureTabPositions(): Map<number, number> {
    const positions = new Map<number, number>();
    const isSliding = this.#slide !== null;

    this.#tabs().forEach((tab) => {
      positions.set(Number(tab.dataset.sheetId), tab.offsetLeft + (isSliding ? translationOf(tab) : 0));
    });

    return positions;
  }

  /**
   * Slides every tab from the position `captureTabPositions()` recorded before a repaint to its
   * place now, over `durationMs`. The tab of `leadId` passes over the tabs it trades places with,
   * and an active tab carries its own marker along. A zero duration slides nothing.
   */
  slideTabs(from: Map<number, number>, durationMs: number, leadId: number = -1): void {
    this.finishSlide();

    if (durationMs <= 0) {
      return;
    }

    this.finishEntrances();
    this.#startSlide(from, durationMs, leadId);
  }

  /**
   * Sets whether the tabs a drag pushes aside slide to their new places, the way a move slides
   * them. When off, the drag displacement is instant. A running move slide keeps its own
   * duration until it ends.
   */
  setDragSlide(enabled: boolean): void {
    this.#restingSlideDuration = enabled ? null : '0ms';

    if (this.#slide === null) {
      this.#applyRestingSlideDuration();
    }
  }

  /**
   * Writes the resting slide duration onto the strip, or takes the property off when there is
   * none.
   */
  #applyRestingSlideDuration(): void {
    if (this.#restingSlideDuration === null) {
      this.#host.style.removeProperty(SLIDE_DURATION_PROPERTY);
    } else {
      this.#host.style.setProperty(SLIDE_DURATION_PROPERTY, this.#restingSlideDuration);
    }
  }

  /**
   * Ends the running slide of the tabs at once, leaving each tab in its place. A no-op when no
   * slide runs.
   */
  finishSlide(): void {
    if (this.#takeSlide() === null) {
      return;
    }

    const tabs = this.#tabs();

    tabs.forEach((tab) => {
      tab.style.transition = 'none';
    });
    this.#host.getBoundingClientRect();
    tabs.forEach((tab) => {
      tab.style.removeProperty('transition');
    });
  }

  /**
   * Forgets the running slide of the tabs, cancels its timeout, and takes its styles off the
   * strip and the lead mark off the tabs, leaving their transforms untouched. A slide that goes
   * on marks its lead again; one that stops here, because no tab is left to shift, must not leave
   * a tab raised above its neighbors. Returns the slide it forgot, with every tab's position read
   * from the screen first, or `null` when none runs.
   */
  #takeSlide(): TabSlide | null {
    if (this.#slide === null) {
      return null;
    }

    const slide = { ...this.#slide, from: this.captureTabPositions() };

    if (this.#slideTimeout !== null) {
      this.#rootWindow.clearTimeout(this.#slideTimeout);
      this.#slideTimeout = null;
    }

    this.#slide = null;
    removeClass(this.#host, SLIDING_CLASS);
    this.#tabs().forEach(tab => removeClass(tab, SLIDE_LEAD_CLASS));
    this.#applyRestingSlideDuration();

    return slide;
  }

  /**
   * Puts every tab whose recorded position differs from its place back at that position, then
   * releases it into a `transform` transition of `durationMs` to its place, and schedules the end
   * of the slide. Starts nothing when no time is left or no tab moved.
   */
  #startSlide(from: Map<number, number>, durationMs: number, leadId: number): void {
    if (durationMs <= 0) {
      return;
    }

    const shifted = this.#tabs()
      .map((tab) => {
        const left = from.get(Number(tab.dataset.sheetId));

        return { tab, delta: left === undefined ? 0 : left - tab.offsetLeft };
      })
      .filter(({ delta }) => Math.abs(delta) >= 0.5);

    if (shifted.length === 0) {
      return;
    }

    addClass(this.#host, SLIDING_CLASS);
    this.#host.style.setProperty(SLIDE_DURATION_PROPERTY, `${durationMs}ms`);
    shifted.forEach(({ tab, delta }) => {
      tab.style.transition = 'none';
      tab.style.transform = `translateX(${delta}px)`;
      tab.classList.toggle(SLIDE_LEAD_CLASS, Number(tab.dataset.sheetId) === leadId);
    });
    this.#host.getBoundingClientRect();
    shifted.forEach(({ tab }) => {
      tab.style.removeProperty('transition');
      tab.style.removeProperty('transform');
    });

    this.#slide = { from, endsAt: this.#now() + durationMs, leadId };
    this.#slideTimeout = this.#rootWindow.setTimeout(() => {
      this.#slideTimeout = null;
      this.finishSlide();
    }, durationMs);
  }

  /**
   * Records when the running slide ends and schedules its removal for that point.
   */
  #scheduleIndicatorEnd(durationMs: number): void {
    this.#indicatorEndsAt = this.#now() + durationMs;
    this.#indicatorTimeout = this.#rootWindow.setTimeout(() => {
      this.#indicatorTimeout = null;
      this.finishIndicator();
    }, durationMs);
  }

  /**
   * Puts the marker element at `from` and starts its transition to the active tab's current box
   * over `durationMs`. Creates the element when no slide runs, and puts it back after a repaint
   * that cleared the strip. Ends the slide when no tab is active or no time is left.
   */
  #runIndicator(from: TabBox, durationMs: number): void {
    const target = this.#activeTabBox();

    if (target === null || durationMs <= 0) {
      this.finishIndicator();

      return;
    }

    const indicator = this.#indicator ?? this.#host.ownerDocument.createElement('div');

    indicator.className = INDICATOR_CLASS;
    this.#setAria(indicator, [['aria-hidden', 'true']]);
    indicator.style.transitionProperty = 'none';
    this.#writeIndicatorBox(indicator, from);
    addClass(this.#host, INDICATOR_MOVING_CLASS);
    this.#host.insertBefore(indicator, this.#host.firstChild);
    this.#indicator = indicator;
    this.#indicatorPath = {
      start: Math.min(from.left, target.left),
      end: Math.max(from.left + from.width, target.left + target.width),
    };
    this.#markIndicatorPath();

    indicator.getBoundingClientRect();
    indicator.style.removeProperty('transition-property');
    indicator.style.transitionDuration = `${durationMs}ms`;
    this.#writeIndicatorBox(indicator, target);
  }

  /**
   * Ends the running slide at once: the marker element goes, and the active tab shows its own
   * styling again. A no-op when no slide runs.
   */
  finishIndicator(): void {
    if (this.#indicatorTimeout !== null) {
      this.#rootWindow.clearTimeout(this.#indicatorTimeout);
      this.#indicatorTimeout = null;
    }

    if (this.#indicator !== null) {
      this.#indicator.remove();
      this.#indicator = null;
      this.#indicatorPath = null;
      this.#markIndicatorPath();
      removeClass(this.#host, INDICATOR_MOVING_CLASS);
    }
  }

  /**
   * Slides the tab of a newly created sheet into the strip over `durationMs`. A repaint within
   * that time keeps the tab sliding; a tab built again (a rename that ended) resumes the slide at
   * the point it has reached. A zero duration marks nothing.
   */
  markEntering(id: number, durationMs: number): void {
    if (durationMs <= 0) {
      return;
    }

    this.#trackEntrance(id, this.#now(), durationMs, durationMs);
  }

  /**
   * Records a tab entrance, replacing any the tab had, and schedules its end `remainingMs` from
   * now.
   */
  #trackEntrance(id: number, start: number, duration: number, remainingMs: number): void {
    this.#endEntrance(id);

    const timeout = this.#rootWindow.setTimeout(() => this.#endEntrance(id), remainingMs);

    this.#entering.set(id, { start, duration, timeout });
  }

  /**
   * Ends every running tab entrance at once, leaving each tab in its resting place. A no-op when
   * no tab is sliding in.
   */
  finishEntrances(): void {
    Array.from(this.#entering.keys()).forEach(id => this.#endEntrance(id));
  }

  /**
   * Ends one tab's entrance: forgets it, cancels its timeout, and takes the sliding styles off
   * the tab.
   */
  #endEntrance(id: number): void {
    const entry = this.#entering.get(id);

    if (entry === undefined) {
      return;
    }

    this.#rootWindow.clearTimeout(entry.timeout);
    this.#entering.delete(id);

    const tab = this.getTab(id);

    if (tab !== null) {
      removeClass(tab, ENTERING_CLASS);
      tab.style.removeProperty('animation-delay');
    }
  }

  /**
   * Puts a freshly built tab at the point its entrance has reached, through a negative
   * `animation-delay`, or ends the entrance when its time is up.
   */
  #applyEntrance(tab: HTMLElement, id: number): void {
    const entry = this.#entering.get(id);

    if (entry === undefined) {
      return;
    }

    const elapsed = entranceElapsedMs(entry.start, this.#now(), entry.duration);

    if (elapsed === null) {
      this.#endEntrance(id);

      return;
    }

    addClass(tab, ENTERING_CLASS);
    tab.style.animationDelay = `${-elapsed}ms`;
  }

  /**
   * Reads the strip window's `performance` clock, in milliseconds.
   */
  #now(): number {
    return this.#host.ownerDocument.defaultView?.performance.now() ?? 0;
  }

  /**
   * Returns the active tab's layout box inside the strip, or `null` when no tab is active.
   */
  #activeTabBox(): TabBox | null {
    const tab = this.#host.querySelector('.ht-sheets-bar__tab--active');

    if (!isHTMLElement(tab)) {
      return null;
    }

    return { left: tab.offsetLeft, width: tab.offsetWidth };
  }

  /**
   * Marks the tabs the running slide passes over, and unmarks the rest. The span the marked tabs
   * cover goes onto the strip, which paints the inactive tab surface there, under the marker.
   * With no slide running, every tab is unmarked.
   */
  #markIndicatorPath(): void {
    const path = this.#indicatorPath;
    let start = Infinity;
    let end = -Infinity;

    this.#tabs().forEach((tab) => {
      const left = tab.offsetLeft;
      const right = left + tab.offsetWidth;

      if (path !== null && left < path.end && right > path.start) {
        addClass(tab, INDICATOR_PATH_CLASS);
        start = Math.min(start, left);
        end = Math.max(end, right);
      } else {
        removeClass(tab, INDICATOR_PATH_CLASS);
      }
    });

    if (end > start) {
      this.#host.style.setProperty('--ht-private-tab-indicator-path-x', `${start}px`);
      this.#host.style.setProperty('--ht-private-tab-indicator-path-width', `${end - start}px`);
    } else {
      this.#host.style.removeProperty('--ht-private-tab-indicator-path-x');
      this.#host.style.removeProperty('--ht-private-tab-indicator-path-width');
    }
  }

  /**
   * Writes a box onto the marker element through the custom properties its styles read.
   */
  #writeIndicatorBox(indicator: HTMLElement, box: TabBox): void {
    indicator.style.setProperty('--ht-private-tab-indicator-x', `${box.left}px`);
    indicator.style.setProperty('--ht-private-tab-indicator-width', `${box.width}px`);
  }

  /**
   * Returns the `id` of the active tab's label, which names the grid while the sheet is shown.
   *
   * @returns {string|null} The id, or `null` when no tab is active.
   */
  getActiveLabelId(): string | null {
    const active = [...this.#sheets.values()].find(sheet => sheet.isActive);

    return active === undefined ? null : this.#labelId(active.id);
  }

  /**
   * Returns the element that holds the active tab's label `id`: the label, or, while the tab is
   * renamed, the hidden span that keeps the saved name (`startRename()`).
   *
   * @returns {HTMLElement|null} The element, or `null` when no tab is active or its tab holds none.
   */
  getActiveLabelElement(): HTMLElement | null {
    const active = [...this.#sheets.values()].find(sheet => sheet.isActive);

    if (active === undefined) {
      return null;
    }

    const labelId = this.#labelId(active.id);
    const holder = Array.from(this.getTab(active.id)?.children ?? []).find(child => child.id === labelId);

    return isHTMLElement(holder) ? holder : null;
  }

  /**
   * Builds the `id` of a tab's label.
   *
   * @param {number} sheetId The sheet the tab represents.
   * @returns {string} The id.
   */
  #labelId(sheetId: number): string {
    return `${this.#labelIdPrefix}-${sheetId}`;
  }

  /**
   * Whether a tab holds the strip's one Tab stop: the tab the arrow keys last moved the focus
   * to, while the focus is in the strip, and the active tab otherwise. A tab being renamed holds none.
   *
   * @param {object} sheet The sheet the tab represents.
   * @returns {boolean} `true` for the tab that takes the focus on Tab.
   */
  #holdsTabStop(sheet: SheetDescriptor): boolean {
    // A tab under rename has no role (its name field is the control), so it has no stop either: the
    // field is the one stop there, and a stop on the tab around it would be a focus stop with no role.
    if (sheet.id === this.#renamingId) {
      return false;
    }

    if (this.#rovingId !== null && this.#sheets.has(this.#rovingId)) {
      return sheet.id === this.#rovingId;
    }

    return sheet.isActive;
  }

  /**
   * Gives the strip's Tab stop to one tab and takes it from the others.
   *
   * @param {number|null} id The sheet whose tab takes the stop, or `null` for the active tab.
   */
  #moveTabStop(id: number | null): void {
    this.#rovingId = id;

    this.#tabs().forEach((tab) => {
      const sheet = this.#sheets.get(Number(tab.dataset.sheetId));

      tab.tabIndex = sheet !== undefined && this.#holdsTabStop(sheet) ? 0 : -1;
    });
  }

  /**
   * Builds one tab: the control, its label, and its menu trigger.
   *
   * The tab is a native `<button type="button">`, so it has the button role, the Enter and Space
   * activation and the disabled-state semantics of the platform with no ARIA of its own. The whole
   * tab is the control: its label and its menu trigger are decoration inside it
   * rather than controls of their own, which is what lets the two activations mean different
   * things. The strip is one stop in the tab order (a roving tab stop, `#holdsTabStop()`), and
   * the arrow, Home and End keys move along it, so a strip of thirty sheets does not cost thirty
   * presses on the way past.
   *
   * @param {object} sheet The sheet the tab represents.
   * @returns {HTMLElement} The tab element.
   */
  #buildTab(sheet: SheetDescriptor): HTMLElement {
    const tab = this.#host.ownerDocument.createElement('button');
    const label = this.#host.ownerDocument.createElement('span');

    tab.type = 'button';
    tab.className = `ht-sheets-bar__tab${sheet.isActive ? ' ht-sheets-bar__tab--active' : ''}`;
    tab.dataset.sheetId = String(sheet.id);
    tab.tabIndex = this.#holdsTabStop(sheet) ? 0 : -1;

    // Only the active tab advertises the popup: on any other tab an activation moves to that
    // sheet, and a "menu button" that navigates instead would promise the wrong thing.
    this.#setAria(tab, this.#activeTabAria(sheet));

    label.className = 'ht-sheets-bar__tab-label';
    label.id = this.#labelId(sheet.id);
    label.textContent = sheet.name;
    // The menus ellipsize long names and the strip can scroll a tab half out of view, so the
    // full name stays reachable on hover.
    label.title = sheet.name;
    label.dir = 'auto';

    tab.appendChild(label);
    this.#syncMark(tab, sheet.id);
    this.#syncChevron(tab, sheet.id);
    this.#applyEntrance(tab, sheet.id);

    return tab;
  }

  /**
   * Returns the ARIA attributes only the active tab carries. The popup is advertised only while the
   * tabs offer the sheet menu.
   *
   * @param {object} sheet The sheet the tab represents.
   * @returns {Array} The attribute name and value pairs.
   */
  #activeTabAria(sheet: SheetDescriptor): string[][] {
    if (!sheet.isActive) {
      return [];
    }

    return this.#offersTabMenu(sheet.id)
      ? [['aria-current', 'true'], ['aria-haspopup', 'menu'], ['aria-expanded', 'false']]
      : [['aria-current', 'true']];
  }

  /**
   * Whether a tab from the previous paint can show a sheet again. A tab that still holds the
   * input of a rename that ended has no label any more, so it is built anew.
   *
   * @param {HTMLElement} tab The tab from the previous paint.
   * @param {object} sheet The sheet it showed.
   * @returns {boolean} `true` when the tab can be updated in place.
   */
  #canReuseTab(tab: HTMLElement, sheet: SheetDescriptor): boolean {
    return sheet.id === this.#renamingId || tab.querySelector('.ht-sheets-bar__tab-label') !== null;
  }

  /**
   * Tells whether a sheet's tab offers the sheet menu, the rename on double-click and the reorder by drag.
   *
   * @param {number} id The sheet id.
   * @returns {boolean}
   */
  #offersTabMenu(id: number): boolean {
    return this.#tabMenuFor?.(id) ?? true;
  }

  /**
   * Gives a tab the chevron when it offers the sheet menu and takes it away when it does not. Runs on every
   * build and every in-place update, so a `tabMenu` value the host changed in place never leaves a chevron that
   * opens nothing, or a tab that advertises a menu with no anchor for it.
   *
   * @param {HTMLElement} tab The tab, with its label in place.
   * @param {number} id The sheet id.
   */
  #syncChevron(tab: HTMLElement, id: number) {
    const chevron = tab.querySelector('.ht-sheets-bar__tab-chevron');

    if (!this.#offersTabMenu(id)) {
      chevron?.remove();

      return;
    }

    if (chevron) {
      return;
    }

    const glyph = this.#host.ownerDocument.createElement('span');

    glyph.className = 'ht-sheets-bar__tab-chevron';
    this.#syncIcon(glyph, CHEVRON_ICON_SLOT_CLASS, 'selectArrow');

    // Pointer-only: the keyboard route to the same menu is the second activation of the tab,
    // so the glyph is decoration to a screen reader rather than a control it should offer.
    // The tab around it is what advertises the popup and takes the focus back.
    this.#setAria(glyph, [['aria-hidden', 'true']]);
    tab.appendChild(glyph);
  }

  /**
   * Gives a marked tab its icon, before the name, and its description, and takes both from a tab that is
   * not marked. Runs on every build and every in-place update, and from `refreshTabMarks()`. The icon
   * is decoration (`aria-hidden`); the description is the tab's `aria-description`, so the tab's name and
   * its text content stay the sheet name.
   *
   * @param {HTMLElement} tab The tab.
   * @param {number} id The sheet id.
   */
  #syncMark(tab: HTMLElement, id: number) {
    const mark = this.#tabMarkFor?.(id) ?? null;
    const icon = this.#syncIcon(tab, MARK_ICON_SLOT_CLASS, mark?.icon ?? null);

    if (icon) {
      this.#setAria(icon, [['aria-hidden', 'true']]);

      if (tab.firstElementChild !== icon) {
        tab.insertBefore(icon, tab.firstChild);
      }
    }

    const description = mark?.description?.() ?? '';

    if (description === '' || !this.#ariaTags) {
      removeAttribute(tab, 'aria-description');
    } else if (tab.getAttribute('aria-description') !== description) {
      setAttribute(tab, [['aria-description', description]]);
    }
  }

  /**
   * Updates a tab from the previous paint in place to show a sheet: its active state, its Tab
   * stop, its ARIA, its label and its chevron. The tab under an open rename keeps its input, and its ARIA
   * stays as the rename set it. The motion a tab is in (an entrance, a slide, the marker's path)
   * is left as it is: it runs on, on the same element, with no restart.
   *
   * @param {HTMLElement} tab The tab from the previous paint.
   * @param {object} sheet The sheet the tab represents.
   * @returns {HTMLElement} The same tab.
   */
  #updateTab(tab: HTMLElement, sheet: SheetDescriptor): HTMLElement {
    const isRenaming = sheet.id === this.#renamingId;

    tab.classList.toggle('ht-sheets-bar__tab--active', sheet.isActive);
    tab.classList.toggle('ht-sheets-bar__tab--renaming', isRenaming);
    tab.tabIndex = this.#holdsTabStop(sheet) ? 0 : -1;

    if (!isRenaming) {
      const label = tab.querySelector('.ht-sheets-bar__tab-label') as HTMLElement;

      removeAttribute(tab, ['aria-current', 'aria-haspopup', 'aria-expanded']);
      this.#setAria(tab, this.#activeTabAria(sheet));
      label.textContent = sheet.name;
      label.title = sheet.name;
      this.#syncChevron(tab, sheet.id);
    }

    this.#syncMark(tab, sheet.id);

    return tab;
  }

  /**
   * Runs the activation of the tab that holds the focus: on an inactive sheet it moves there,
   * on the active one it opens the sheet's menu. Bound to <kbd>Enter</kbd> and <kbd>Space</kbd>
   * by the plugin, so a tab answers the keys its `button` role promises.
   *
   * @returns {boolean} `true` when a tab held the focus and was activated.
   */
  activateFocusedTab(): boolean {
    const tab = this.getFocusedTab();

    if (!tab) {
      return false;
    }

    const isActive = tab.classList.contains('ht-sheets-bar__tab--active');
    const sheet = { id: Number(tab.dataset.sheetId), name: '', isActive };

    if (isActive) {
      this.#openMenuFor(sheet, true);
    } else {
      this.runLocalHooks('tabClick', sheet.id);
    }

    return true;
  }

  /**
   * Moves the focus along the strip from the tab that holds it. Bound to the arrow, Home and
   * End keys by the plugin. The arrows follow the reading direction: under RTL the next tab is
   * the one to the left. The strip reveals the tab itself, before the focus moves: the browser's focus
   * scroll leaves a tab that is partly in view where it is, and the bar's own reveal, which runs on the
   * focus, must measure the tab where the strip put it.
   *
   * @param {number|'first'|'last'} step `1` or `-1` for the neighbouring tab in reading order,
   *   or an end of the strip.
   * @returns {boolean} `true` when a tab held the focus and the focus moved.
   */
  focusRelativeTab(step: 1 | -1 | 'first' | 'last'): boolean {
    const tabs = this.#tabs();
    const current = this.getFocusedTab();

    if (!current || tabs.length === 0) {
      return false;
    }

    let index = tabs.indexOf(current);

    if (step === 'first') {
      index = 0;
    } else if (step === 'last') {
      index = tabs.length - 1;
    } else {
      index = Math.min(Math.max(index + step, 0), tabs.length - 1);
    }

    this.#scrollIntoStrip(tabs[index]);
    tabs[index].focus({ preventScroll: true });

    return true;
  }

  /**
   * Returns the arrow step that reads as "forward" for the given key name, mirroring the
   * horizontal arrows under RTL.
   *
   * @param {string} key The key name, `ArrowLeft` or `ArrowRight`.
   * @returns {1|-1} The step along the strip's DOM order.
   */
  arrowStep(key: 'ArrowLeft' | 'ArrowRight'): 1 | -1 {
    const forward = key === 'ArrowRight';

    return (forward !== this.#isRtl) ? 1 : -1;
  }

  /**
   * Returns the tab that holds the focus, or `null` when the focus is elsewhere or inside the
   * rename input, which owns its own keys.
   *
   * @returns {HTMLElement|null} The focused tab.
   */
  getFocusedTab(): HTMLElement | null {
    const active = getDeepActiveElement(this.#host.ownerDocument);

    if (!isHTMLElement(active) || !active.classList.contains('ht-sheets-bar__tab')) {
      return null;
    }

    return active;
  }

  /**
   * Brings every tab's chevron icon in step with the theme after a theme change, in place. Unlike
   * `render()`, which aborts a drag in progress, it touches nothing but the icons: `afterSetTheme`
   * also fires for a color-scheme or density switch, which must not cost the user what they were
   * typing. `syncIcon()` leaves an icon whose mapping did not move untouched.
   */
  refreshIcons(): void {
    this.#host.querySelectorAll<HTMLElement>('.ht-sheets-bar__tab-chevron').forEach((chevron) => {
      this.#syncIcon(chevron, CHEVRON_ICON_SLOT_CLASS, 'selectArrow');
    });
    this.refreshTabMarks();
  }

  /**
   * Brings the mark of every tab in step with `TabStripOptions#tabMarkFor`, in place: the icon before
   * the name and the description. Like `refreshIcons()`, it touches nothing else, so a mark set or
   * cleared while a tab is renamed or dragged ends neither.
   */
  refreshTabMarks(): void {
    this.#tabs().forEach(tab => this.#syncMark(tab, Number(tab.dataset.sheetId)));
  }

  /**
   * Whether a tab drag is in progress.
   *
   * @returns {boolean} `true` mid-gesture.
   */
  isDragging(): boolean {
    return this.#drag.isDragging();
  }

  /**
   * Puts the strip back the way it was before the drag in progress, if any.
   */
  abortDrag(): void {
    this.#drag.abort();
  }

  /**
   * Opens a sheet's menu, moving to that sheet first when it is not the active one.
   *
   * The anchor is looked up after the move rather than captured before it: activating a sheet
   * repaints the strip, so the element the gesture started on is no longer in the document.
   *
   * @param {object} sheet The sheet whose menu to open.
   * @param {boolean} fromKeyboard Whether the request came from the keyboard, which decides
   *   whether the menu preselects its first item.
   */
  #openMenuFor(sheet: SheetDescriptor, fromKeyboard: boolean): void {
    if (!this.#offersTabMenu(sheet.id)) {
      return;
    }

    if (!sheet.isActive) {
      this.runLocalHooks('tabClick', sheet.id);
    }

    const tab = this.getTab(sheet.id);

    // A refused switch leaves another sheet in front of the user, and the menu would act on the
    // sheet they cannot see.
    if (!tab?.classList.contains('ht-sheets-bar__tab--active')) {
      return;
    }
    const chevron = tab?.querySelector('.ht-sheets-bar__tab-chevron');

    // The tab is the control the menu belongs to — it is what takes the focus back and what
    // carries `aria-expanded` — while the menu lines up under the trigger glyph inside it.
    if (tab && isHTMLElement(chevron)) {
      this.runLocalHooks('tabMenuClick', sheet.id, tab, fromKeyboard, chevron);
    }
  }

  /**
   * Checks whether an event landed on a tab's menu trigger.
   *
   * @param {Event} event The event to test.
   * @returns {boolean} `true` when the trigger owns it.
   */
  #isWithinChevron(event: Event): boolean {
    const target = event.target;

    return isHTMLElement(target) && target.closest('.ht-sheets-bar__tab-chevron') !== null;
  }

  /**
   * Records which tab inside the strip holds the focus, so a repaint can hand it back.
   *
   * A repaint removes the tab of a sheet that is gone and builds the tab of a sheet that is new,
   * which drops the focus to the document body when it sat on a removed tab — the user would
   * otherwise lose their place in the tab order. Focus outside the strip is left alone: a
   * repaint must never pull it in.
   *
   * @returns {object|null} The sheet id and the tab's position, or `null`.
   */
  #capturedFocus(): CapturedFocus | null {
    const active = getDeepActiveElement(this.#host.ownerDocument);

    if (!isHTMLElement(active) || !this.#host.contains(active)) {
      return null;
    }

    const tab = active.closest('[data-sheet-id]');

    if (!isHTMLElement(tab) || tab.dataset.sheetId === undefined) {
      return null;
    }

    return { sheetId: tab.dataset.sheetId, index: this.#tabs().indexOf(tab) };
  }

  /**
   * Puts the focus back on the tab that held it, when a repaint built that tab again (a rename that
   * ended) — or, when that sheet is gone, on the
   * tab that took its place, and on the last tab when it was the last one. The focus must land
   * somewhere in the strip either way; the document body is not a place to leave a user.
   *
   * @param {object|null} focused What `#capturedFocus()` recorded.
   */
  #restoreFocus(focused: CapturedFocus | null): void {
    const active = getDeepActiveElement(this.#host.ownerDocument);

    if (focused === null || (isHTMLElement(active) && this.#host.contains(active))) {
      return;
    }

    const tabs = this.#tabs();
    const tab = this.#host.querySelector(`[data-sheet-id="${focused.sheetId}"]`);
    const target = isHTMLElement(tab) ? tab : tabs[Math.min(focused.index, tabs.length - 1)];

    target?.focus();
  }

  /**
   * Scrolls the strip just far enough to bring the active tab fully into view.
   *
   * Every route to a new active sheet — the add button, either menu, the API — ends in a
   * repaint, so doing it here covers them all. Only a repaint that changed which sheet is
   * active scrolls, or paging the strip by hand would be undone by the next render. The scroll
   * is applied to the strip itself rather than through `scrollIntoView()`, which would also
   * scroll the page the grid sits on. The tab is measured by its layout box, which leaves out
   * the transform of an entrance or a drag in flight, in the coordinates `scrollLeft` uses under
   * both directions.
   *
   * @param {number} activeId The active sheet's id, or `-1` when there is none.
   */
  #revealActiveTab(activeId: number): void {
    if (activeId === this.#revealedId) {
      return;
    }

    const tab = this.#host.querySelector('.ht-sheets-bar__tab--active');

    if (activeId !== -1 && (!isHTMLElement(tab) || this.#host.clientWidth === 0)) {
      return;
    }

    this.#revealedId = activeId;

    if (isHTMLElement(tab)) {
      this.#scrollIntoStrip(tab);
      this.#revealedScrollLeft = this.#host.scrollLeft;
    }
  }

  /**
   * Repeats the last reveal of the active tab after the strip's layout changed under it: the
   * paging arrows took or gave back their room, the strip was resized, or the theme changed the
   * size of the tabs (the bar is built before the grid's theme is applied, so the first reveal
   * measures unthemed tabs). The reveal is repeated only while the strip still sits where that
   * reveal left it, so a strip the user paged by hand stays put.
   */
  settleReveal(): void {
    if (this.#revealedScrollLeft === null || !this.#sitsWhereRevealLeftIt(this.#revealedScrollLeft)) {
      return;
    }

    const tab = this.#host.querySelector('.ht-sheets-bar__tab--active');

    if (isHTMLElement(tab)) {
      this.#scrollIntoStrip(tab);
      this.#revealedScrollLeft = this.#host.scrollLeft;
    }
  }

  /**
   * Tells whether the strip still sits where the last reveal left it. Tabs that shrank leave a
   * shorter scroll range, and the browser then clamps `scrollLeft` to its new end, which is not a
   * page the user made, so the reveal's offset is compared after the same clamp. The range runs to
   * negative values under RTL.
   *
   * @param {number} revealed The `scrollLeft` the reveal left.
   * @returns {boolean} `true` when the user has not paged the strip since.
   */
  #sitsWhereRevealLeftIt(revealed: number): boolean {
    const range = Math.max(0, this.#host.scrollWidth - this.#host.clientWidth);
    const expected = Math.max(-range, Math.min(revealed, range));

    return Math.abs(this.#host.scrollLeft - expected) < 1;
  }

  /**
   * Brings the active tab into view when no reveal has been measured for it yet. A strip with
   * no width (a grid built or switched inside a hidden container, or the first paint before
   * the bar is laid out) cannot be scrolled, so the reveal waits for the strip to get a size;
   * the plugin calls this when the strip is resized.
   */
  revealPendingActiveTab(): void {
    const active = [...this.#sheets.values()].find(sheet => sheet.isActive);

    this.#revealActiveTab(active?.id ?? -1);
  }

  /**
   * Scrolls the strip just far enough to bring a sheet's tab fully into view, measured by its
   * layout box, so a tab still sliding to its place is revealed at that place.
   */
  revealTab(id: number): void {
    const tab = this.getTab(id);

    if (tab !== null) {
      this.#scrollIntoStrip(tab);
    }
  }

  /**
   * Scrolls the strip just far enough to bring a tab fully into view, flush with the edge it comes
   * in at. The tab is measured by its fractional box less its in-flight translation (an entrance, a
   * slide, or a drag), relative to the strip's visible part. `offsetLeft` and `offsetWidth` are
   * rounded to whole pixels, so a tab of fractional width could end up to a pixel past the edge,
   * which is exactly where its focus ring is drawn (an inset outline), and the controls or the
   * paging arrows cut the ring. The strip is scrolled by the difference, which reads the same under
   * both directions, and the offset is rounded away from the tab (down at the start, up at the end):
   * the browser snaps `scrollLeft` to whole pixels, which put the tab a fraction past the edge again.
   */
  #scrollIntoStrip(tab: HTMLElement): void {
    const host = this.#host;
    const visibleWidth = host.clientWidth;
    const tabBox = tab.getBoundingClientRect();
    const start = tabBox.left - translationOf(tab) - host.getBoundingClientRect().left - host.clientLeft;
    const end = start + tabBox.width;

    if (start < 0) {
      host.scrollLeft = Math.floor(host.scrollLeft + start);
    } else if (end > visibleWidth) {
      host.scrollLeft = Math.ceil(host.scrollLeft + end - visibleWidth);
    }
  }

  /**
   * Swaps a tab label for a rename input. Enter/blur commit, Escape cancels; the
   * commit is reported through the `tabRenameCommit` local hook. Keyboard-driven
   * endings (Enter/Escape) request a focus restore on the rebuilt tab label, while a
   * blur-driven commit keeps the focus where the user just moved it.
   */
  startRename(id: number): void {
    const button = this.getTab(id);
    const label = button?.querySelector('.ht-sheets-bar__tab-label') as HTMLElement | null;

    if (!button || !label) {
      return;
    }

    this.finishIndicator();
    this.finishSlide();
    this.finishLeaving();
    // The rename `div` copies the button's class and inline style, so a tab still entering would
    // start its slide again on the new element under the field. The rename ends it first.
    this.#endEntrance(id);

    const input = this.#host.ownerDocument.createElement('input');
    const mirror = this.#host.ownerDocument.createElement('span');
    const tabWidthBeforeEdit = button.getBoundingClientRect().width;
    const labelWidthBeforeEdit = label.getBoundingClientRect().width;
    // An `<input>` may not sit inside a `<button>`: a button's content is phrasing content with no
    // interactive descendant, and its children are presentational to assistive technology. The
    // edit therefore runs in a `div` that takes the button's place and its attributes (class,
    // sheet id, inline style, any attribute the host stamped), so every tab query, the reveal and
    // the drag see the same tab. The popup state goes, since the field is not a menu trigger. The
    // rename's end rebuilds the tab (`#canReuseTab()` finds no label in it), which brings the
    // button back.
    const tab = this.#host.ownerDocument.createElement('div');

    Array.from(button.attributes).forEach(({ name, value }) => tab.setAttribute(name, value));
    removeAttribute(tab, ['type', 'aria-haspopup', 'aria-expanded']);
    tab.append(...Array.from(button.childNodes));
    button.replaceWith(tab);
    const savedText = label.textContent ?? '';
    let finished = false;
    let reserve = 0;
    const finish = (commit: boolean, restoreFocus: boolean, silent = false) => {
      if (finished) {
        return;
      }
      finished = true;
      this.#cancelRename = null;
      this.#renamingId = null;
      mirror.remove();
      removeClass(tab, 'ht-sheets-bar__tab--renaming');

      if (commit) {
        this.runLocalHooks('tabRenameCommit', id, input.value, restoreFocus);
      } else if (!silent) {
        this.runLocalHooks('tabRenameCancel', id, restoreFocus);
      }
    };

    this.#cancelRename = (silent = false) => finish(false, false, silent);
    this.#renamingId = id;

    input.className = 'ht-sheets-bar__tab-rename';
    input.value = label.textContent ?? '';
    input.dir = 'auto';
    input.setAttribute('data-hot-input', '');
    setAttribute(input, [A11Y_LABEL(this.#translate(C.SHEETS_BAR_RENAME_SHEET))]);
    input.addEventListener('keydown', (event) => {
      // Mid-composition, Enter and Escape belong to the IME: they confirm or discard the
      // candidate, not the name. The browser reports either as an unfinished character.
      if (event.isComposing || event.keyCode === 229) {
        return;
      }

      if (event.key !== 'Enter' && event.key !== 'Escape') {
        return;
      }

      // Ending the edit hands the focus back to the tab while this keystroke is still on its way
      // to the document, where the bar's shortcuts would read the same Enter as an activation of
      // the tab it just landed on. The input owns its keys; nothing above it gets them.
      // Once the button is back and focused, a default left on Enter would activate it.
      event.preventDefault();
      event.stopPropagation();
      stopImmediatePropagation(event);
      finish(event.key === 'Enter', true);
    });
    // The limit is counted the way the model counts it — in characters a reader sees, so an
    // emoji costs one — rather than through the input's own `maxlength`, which counts UTF-16
    // units and would stop an emoji-heavy name at half the length the API accepts.
    const applyLengthCap = () => {
      const limited = truncateSheetName(input.value);

      if (limited !== input.value) {
        input.value = limited;
      }

      this.#syncRenameWidth(id, input, mirror, savedText, reserve);
    };

    input.addEventListener('blur', () => finish(true, false));
    input.addEventListener('input', (event) => {
      // Mid-composition the value belongs to the IME: writing `input.value` here cancels the
      // session, committing or dropping the candidate instead of leaving it in the composition
      // window. The cap waits for `compositionend`; only the width tracks the interim text.
      if ((event as InputEvent).isComposing) {
        this.#syncRenameWidth(id, input, mirror, savedText, reserve);

        return;
      }

      applyLengthCap();
    });
    input.addEventListener('compositionend', applyLengthCap);

    mirror.className = 'ht-sheets-bar__tab-rename-mirror';
    mirror.setAttribute('aria-hidden', 'true');

    // The grid's `aria-labelledby` points at this span while the edit is open. When the rebuilt
    // tab's label takes the `id` back, the plugin writes the attribute again (`#syncGridName()`),
    // or Firefox keeps the name it read from this span.
    const savedName = this.#host.ownerDocument.createElement('span');

    savedName.hidden = true;
    savedName.textContent = label.textContent;

    if (label.id !== '') {
      savedName.id = label.id;
    }

    // The renaming class hides the menu chevron for the duration of the edit: the tab is a
    // text field at that point, and the trigger would open a menu acting on a name the user
    // is still typing.
    addClass(tab, 'ht-sheets-bar__tab--renaming');
    tab.tabIndex = -1;
    label.replaceWith(input);
    tab.appendChild(mirror);
    tab.appendChild(savedName);
    this.#syncRenameWidth(id, input, mirror, savedText, 0);

    // Entering the edit hides the gap and the chevron next to the label. The room they take is
    // handed to the input for the whole edit, on top of the text it holds, so the tab is as wide
    // as it will be once the name is committed and the chevron is back, and the double-click
    // does not make it narrower. The commit runs on the blur of a press on another tab; a tab
    // that changed width there moved the pressed tab away from the pointer before the release,
    // and the browser sent the `click` to the strip instead of the tab, so the sheet did not
    // switch. The room is the tab's width around its label before the edit, less its width
    // around the input's content now (the paddings both have). The input has no CSS minimum, so a
    // one-character name keeps its committed width too.
    const editChrome = tab.getBoundingClientRect().width - this.#contentWidthOf(input);

    reserve = Math.max(0, tabWidthBeforeEdit - labelWidthBeforeEdit - editChrome);
    this.#syncRenameWidth(id, input, mirror, savedText, reserve);

    // The rename always starts from something the user just clicked, so the field is on
    // screen already; letting focus scroll to it only jerks the page under them.
    input.focus({ preventScroll: true });
    input.select();
  }

  /**
   * Sizes the rename input to the name the tab will show once the edit commits, plus the room the
   * label's neighbors take then, so the tab keeps the width it has after the commit whatever the
   * commit decides.
   *
   * The name is measured on a mirror element that sits inside the same tab and therefore
   * inherits the input's typography, so the width follows the rendered text rather than a
   * character count — proportional fonts make those two disagree. A draft the commit refuses (a
   * blank one, a name another sheet has) is measured as the saved name, because the tab goes back
   * to it: sized to the draft, the tab changed width between the press on another tab and its
   * release, and the browser sent the `click` to the strip. A refused draft wider than the saved
   * name scrolls inside the input. The input has no CSS `min-width`, which held a short name wider
   * than its committed tab; its `max-width` stays in CSS.
   *
   * @param {number} id The sheet being renamed.
   * @param {HTMLInputElement} input The rename input being edited.
   * @param {HTMLElement} mirror The hidden element the value is measured on.
   * @param {string} savedText The name the tab showed when the edit started.
   * @param {number} reserve The room the gap and the chevron take after the edit, in pixels.
   */
  #syncRenameWidth(id: number, input: HTMLInputElement, mirror: HTMLElement, savedText: string, reserve: number): void {
    if (this.#committedLabel !== null) {
      mirror.textContent = this.#committedLabel(id, input.value);
    } else {
      mirror.textContent = input.value.trim() === '' ? savedText : input.value;
    }

    input.style.width = `${mirror.getBoundingClientRect().width + reserve}px`;
  }

  /**
   * Measures an element's content box, which is what a `width` set on an `input` addresses —
   * the base styles normalize inputs to `content-box`, so its border box carries the padding
   * and border on top of whatever width was assigned.
   *
   * @param {HTMLElement} element The element to measure.
   * @returns {number} The content-box width in pixels.
   */
  #contentWidthOf(element: HTMLElement): number {
    const view = element.ownerDocument.defaultView;
    const borderBox = element.getBoundingClientRect().width;

    if (!view) {
      return borderBox;
    }

    const styles = view.getComputedStyle(element);
    const edges = ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'] as const;

    return edges.reduce((width, edge) => width - (parseFloat(styles[edge]) || 0), borderBox);
  }

  /**
   * Moves the browser focus onto a tab, when it still exists. The tab is the control, so this
   * is where every focus restore lands.
   *
   * @param {number} id The sheet whose tab to focus.
   */
  focusTab(id: number): void {
    this.getTab(id)?.focus();
  }

  /**
   * Returns a sheet's tab as it stands now.
   *
   * @param {number} id The sheet's id.
   * @returns {HTMLElement|null} The tab, or `null` when the sheet has none.
   */
  getTab(id: number): HTMLElement | null {
    const tab = this.#host.querySelector(`[data-sheet-id="${id}"]`);

    return isHTMLElement(tab) ? tab : null;
  }

  /**
   * Returns the tabs in strip order.
   *
   * @returns {HTMLElement[]} The tab elements.
   */
  #tabs(): HTMLElement[] {
    return Array.from(this.#host.querySelectorAll('.ht-sheets-bar__tab')).filter(isHTMLElement);
  }

  /**
   * Writes ARIA attributes when the grid emits them.
   *
   * @param {HTMLElement} element The element to decorate.
   * @param {Array} attributes `[name, value]` pairs.
   */
  #setAria(element: HTMLElement, attributes: string[][]): void {
    if (this.#ariaTags) {
      setAttribute(element, attributes as Array<[string, string]>);
    }
  }

  /**
   * Checks whether an event comes from the inline-rename input, which owns its own text
   * interactions and must keep them.
   *
   * @param {Event} event The event to classify.
   * @returns {boolean} `true` when the event originates inside the rename input.
   */
  #isWithinRenameInput(event: Event): boolean {
    return isHTMLElement(event.target) && event.target.closest('.ht-sheets-bar__tab-rename') !== null;
  }

  /**
   * Clears the strip contents and local hooks.
   */
  destroy(): void {
    this.finishIndicator();
    this.finishEntrances();
    this.finishSlide();
    this.finishLeaving();
    this.#drag.destroy();
    this.clearLocalHooks();
    this.#listenToTabs(false);
    this.#host.textContent = '';
    this.#sheets.clear();
  }

  /**
   * Adds or removes the listeners the strip host carries for every tab inside it. They are added once, when
   * the strip is built, and not to each tab on every repaint: a listener is bound to the context of the call
   * that adds it (Angular's zone, for one), and a repaint the host's own code triggers would otherwise bind
   * the tabs' listeners to that code's context.
   *
   * @param {boolean} listen `true` to add the listeners, `false` to remove them.
   */
  #listenToTabs(listen: boolean): void {
    const host = this.#host;
    const toggle = <K extends keyof HTMLElementEventMap>(
      type: K,
      listener: (event: HTMLElementEventMap[K]) => void,
    ) => {
      if (listen) {
        host.addEventListener(type, listener);
      } else {
        host.removeEventListener(type, listener);
      }
    };

    toggle('click', this.#onTabClick);
    toggle('dblclick', this.#onTabDoubleClick);
    toggle('pointerdown', this.#onTabPointerDown);
    toggle('contextmenu', this.#onTabContextMenu);
    toggle('focusin', this.#onTabFocusIn);
    toggle('focusout', this.#onTabFocusOut);
  }

  /**
   * Gives the Tab stop to the tab that took the focus, so <kbd>Shift</kbd>+<kbd>Tab</kbd> back into
   * the strip returns to it.
   *
   * @param {FocusEvent} event The `focusin` event.
   */
  #onTabFocusIn = (event: FocusEvent): void => {
    const target = this.#tabOfEvent(event);

    if (target !== null && target.sheet.id !== this.#rovingId) {
      this.#moveTabStop(target.sheet.id);
    }
  };

  /**
   * Gives the Tab stop back to the active tab once the focus leaves the strip.
   *
   * @param {FocusEvent} event The `focusout` event.
   */
  #onTabFocusOut = (event: FocusEvent): void => {
    const next = event.relatedTarget;

    if (this.#rovingId !== null && !(isHTMLElement(next) && this.#host.contains(next))) {
      this.#moveTabStop(null);
    }
  };

  /**
   * Returns the tab an event landed in, and the sheet it shows.
   *
   * @param {Event} event The event.
   * @returns {object|null} The tab and its sheet, or `null` outside a tab.
   */
  #tabOfEvent(event: Event): { tab: HTMLElement, sheet: SheetDescriptor } | null {
    const target = event.target;
    const tab = isHTMLElement(target) ? target.closest('.ht-sheets-bar__tab') : null;

    if (!isHTMLElement(tab) || tab.parentElement !== this.#host) {
      return null;
    }

    const sheet = this.#sheets.get(Number(tab.dataset.sheetId));

    return sheet ? { tab, sheet } : null;
  }

  /**
   * Switches to the clicked tab's sheet, or opens the active sheet's menu from its chevron.
   *
   * @param {Event} event The `click` event.
   */
  #onTabClick = (event: MouseEvent) => {
    // The click of a drag released outside the strip: the pointer capture sent it here.
    // A keyboard activation has no pointer behind it (`detail` is 0), so it is never that click.
    if (this.#drag.consumeSuppressedClick(event.detail === 0)) {
      return;
    }

    const target = this.#tabOfEvent(event);

    if (target === null || this.#isWithinRenameInput(event)) {
      return;
    }

    // Safari, and Firefox on macOS, give a clicked `<button>` no focus, where the `div` the tab
    // used to be took it on every engine. A mouse or pen click focuses the tab itself, so the
    // arrow keys and the Tab order go on from the tab the user clicked. It waits for the click:
    // a focus on the press matches `:focus-visible` in Chromium, and the bar's reveal then
    // scrolled the tab away from under the pointer before the release.
    const pressPointerType = this.#pressPointerType;

    this.#pressPointerType = null;

    if (event.detail > 0 && pressPointerType !== 'touch' && !target.tab.matches(':focus')) {
      target.tab.focus({ preventScroll: true });
    }

    // The trigger is on every tab, but it only opens a menu for the sheet you are already
    // on. On any other tab the first click means "come here", and the second — now on the
    // active tab — opens the menu. A menu acts on a sheet, so it waits until that sheet is
    // the one in front of you.
    if (target.sheet.isActive && this.#isWithinChevron(event)) {
      this.#openMenuFor(target.sheet, false);

      return;
    }

    this.runLocalHooks('tabClick', target.sheet.id);
  };

  /**
   * Starts renaming the double-clicked tab's sheet.
   *
   * @param {Event} event The `dblclick` event.
   */
  #onTabDoubleClick = (event: MouseEvent) => {
    const target = this.#tabOfEvent(event);

    if (target !== null && this.#offersTabMenu(target.sheet.id) && !this.#isWithinRenameInput(event) &&
      !this.#isWithinChevron(event)) {
      this.startRename(target.sheet.id);
    }
  };

  /**
   * Starts a drag of the pressed tab.
   *
   * @param {Event} event The `pointerdown` event.
   */
  #onTabPointerDown = (event: PointerEvent) => {
    const target = this.#tabOfEvent(event);

    if (target === null) {
      return;
    }

    this.#pressPointerType = event.pointerType;

    if (this.#offersTabMenu(target.sheet.id) && event.button === 0 && !this.#isWithinRenameInput(event)) {
      if (this.#cancelRename) {
        target.tab.focus({ preventScroll: true });
      }

      this.#drag.start(event, target.tab, target.sheet.id);
    }
  };

  /**
   * Opens the sheet menu of the tab the context menu was raised on.
   *
   * Right-clicking a tab opens the same menu, which is what a spreadsheet user expects.
   * On another sheet it moves there first — the menu acts on a sheet, so it has to be the
   * sheet in front of you. The rename input keeps the browser's own menu; that one is for
   * editing text, not for the sheet. The keyboard raises the same event — Shift+F10, the
   * Menu key — and only then does the menu open with an item preselected. `button` alone
   * cannot tell those apart: a touch long-press and a macOS Ctrl+click both report
   * `button: 0`, so the keyboard is recognized by no button being held, no pointer
   * having gone down on the tab, and no touch origin reported by the browser
   * (`sourceCapabilities.firesTouchEvents`): a repaint can end the press a long-press began
   * before the browser raises its `contextmenu`. The long-press half is pinned by
   * `tests/e2e/sheets-bar-touch-menus.spec.ts`, which holds the finger with `page.clock`, and the
   * touch-raised `contextmenu` after a repaint by a unit test in `__tests__/sheetsBar.unit.js`; a
   * genuine macOS Ctrl+click cannot be synthesized from Playwright, so that half rides on the same
   * flag untested.
   *
   * @param {Event} event The `contextmenu` event.
   */
  #onTabContextMenu = (event: MouseEvent) => {
    const target = this.#tabOfEvent(event);

    if (target === null || this.#isWithinRenameInput(event)) {
      return;
    }

    if (this.#drag.isTouchPressing()) {
      event.preventDefault();

      return;
    }

    const fromKeyboard = event.button === 0 && event.buttons === 0 && !this.#drag.isPressing() &&
      getMouseEventTouchOrigin(event) !== true;

    event.preventDefault();
    event.stopPropagation();
    this.#openMenuFor(target.sheet, fromKeyboard);
  };
}

mixin(TabStrip, localHooks);
