import EventManager from '../../../../../../eventManager';
import type { HotInstance } from '../../../../../../core/types';
import { mountPivot } from '../../../../__tests__/helpers/mount';
import type { DragEnvironment } from '../../gesture';

/**
 * A real grid for the drag helpers, with an event manager of its own that stands in for the plugin's.
 */
export interface MountedDragEnv extends DragEnvironment {
  /**
   * The source grid.
   */
  hot: HotInstance;
  /**
   * The event manager the helpers under test add their listeners to.
   */
  eventManager: EventManager;
  /**
   * Counts the listeners the helpers under test still hold.
   *
   * @returns {number}
   */
  countListeners(): number;
  /**
   * Removes the listeners and destroys the grid.
   */
  destroy(): void;
}

/**
 * Mounts a small source grid in a `data-shared` host, so one grid serves a whole test file.
 *
 * @param {object} [settings] Settings merged over the defaults of `mountPivot()`.
 * @returns {MountedDragEnv}
 */
export function mountDragEnv(settings: Record<string, unknown> = {}): MountedDragEnv {
  const host = document.createElement('div');

  host.dataset.shared = '';
  document.body.appendChild(host);

  const { raw } = mountPivot(settings, host, { rows: 20, seed: 1 });
  const eventManager = new EventManager({});

  return {
    hot: raw,
    eventManager,
    countListeners: () => eventManager.context?.eventListeners.length ?? 0,
    destroy() {
      eventManager.destroy();
      raw.destroy();
      host.remove();
    },
  };
}

/**
 * Builds a client rect. The jsdom of the unit tests has no `DOMRect`.
 *
 * @param {number} left The left edge.
 * @param {number} top The top edge.
 * @param {number} width The width.
 * @param {number} height The height.
 * @returns {DOMRect}
 */
export function rectOf(left: number, top: number, width: number, height: number): DOMRect {
  return {
    x: left, y: top, left, top, width, height, right: left + width, bottom: top + height, toJSON: () => ({}),
  };
}

/**
 * Makes an element report the rect it is given: jsdom has no layout.
 *
 * @param {Element} el The element.
 * @param {number} left The left edge.
 * @param {number} top The top edge.
 * @param {number} width The width.
 * @param {number} height The height.
 */
export function placeRect(el: Element, left: number, top: number, width: number, height: number): void {
  el.getBoundingClientRect = () => rectOf(left, top, width, height);
}

/**
 * Stubs `matchMedia` so the reduced motion query answers `reduce`.
 *
 * @param {boolean} reduce Whether the user asks for reduced motion.
 */
export function stubReducedMotion(reduce: boolean): void {
  window.matchMedia = ((query: string) => ({
    matches: reduce && query.includes('prefers-reduced-motion: reduce'),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}
