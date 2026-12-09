import type { DragEnvironment } from './gesture';
import type { SlotRect } from './dropSlot';

/**
 * Slide duration and easing, as the sheets bar's tab reorder.
 */
const TRANSITION = 'transform 150ms ease-out';

/**
 * Fallback clean-up when no `transitionend` arrives (the element left the document, or the
 * transition was interrupted).
 */
const CLEANUP_DELAY = 200;

/**
 * The clean-up of each element's slide in flight, so a new flip restarts it from where it is. Keyed by
 * the sliding element and dropped with it, so it holds nothing of a grid.
 */
const inFlight: WeakMap<HTMLElement, VoidFunction> = new WeakMap();

/**
 * An element and how far its old place is from its new one.
 */
interface Moved {
  el: HTMLElement;
  dx: number;
  dy: number;
}

/**
 * Tells whether the user asks for reduced motion.
 *
 * @param {Window} rootWindow The window of the grid.
 * @returns {boolean}
 */
export function prefersReducedMotion(rootWindow: Window): boolean {
  return typeof rootWindow.matchMedia === 'function' &&
    rootWindow.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * FLIP: records rects of `elements`, runs `mutate`, then slides each from its old place (150 ms
 * ease-out; none under reduced motion).
 *
 * An element still sliding starts its new slide from where it is painted. The inline `transform` and
 * `transition` belong to `flip` until the slide ends (on `transitionend`, or a timeout): do not pass an
 * element whose transform the caller sets itself, such as the one being dragged.
 *
 * @param {DragEnvironment} env The grid and the plugin's event manager.
 * @param {HTMLElement[]} elements The elements that may move.
 * @param {Function} mutate Changes the DOM.
 */
export function flip(env: DragEnvironment, elements: HTMLElement[], mutate: () => void): void {
  if (prefersReducedMotion(env.hot.rootWindow)) {
    elements.forEach(el => inFlight.get(el)?.());
    mutate();

    return;
  }

  const before = elements.map(el => el.getBoundingClientRect());

  mutate();
  elements.forEach(el => inFlight.get(el)?.());

  const moved: Moved[] = [];

  elements.forEach((el, i) => {
    pushMoved(moved, el, before[i]);
  });

  play(env, moved);
}

/**
 * FLIP across a re-render: records the rects of the elements under `root` that match `selector`, by
 * `keyOf` (`undefined` skips an element), runs `mutate`, then slides each new element whose key was
 * there before from the old element's place. Used when `mutate` replaces the elements (the swap of
 * Rows and Columns re-renders every pill). New keys and elements that did not move stay still.
 *
 * @param {DragEnvironment} env The grid and the plugin's event manager.
 * @param {ParentNode} root The element the pills live under.
 * @param {string} selector Matches the elements that may move.
 * @param {Function} keyOf Returns the key of an element, or `undefined` to skip it.
 * @param {Function} mutate Changes the DOM.
 */
export function flipByKey(
  env: DragEnvironment,
  root: ParentNode,
  selector: string,
  keyOf: (el: HTMLElement) => string | undefined,
  mutate: () => void,
): void {
  const collect = (): [string, HTMLElement][] => Array.from(root.querySelectorAll<HTMLElement>(selector))
    .map(el => [keyOf(el), el] as const)
    .filter((entry): entry is [string, HTMLElement] => entry[0] !== undefined);
  const first = collect();

  if (first.length === 0 || prefersReducedMotion(env.hot.rootWindow)) {
    mutate();

    return;
  }

  const before = new Map(first.map(([key, el]) => [key, el.getBoundingClientRect()]));

  mutate();

  const moved: Moved[] = [];

  collect().forEach(([key, el]) => {
    const old = before.get(key);

    if (old) {
      inFlight.get(el)?.();
      pushMoved(moved, el, old);
    }
  });

  play(env, moved);
}

/**
 * Adds an element to the moved ones when its place changed.
 *
 * @param {object[]} moved The moved elements so far.
 * @param {HTMLElement} el The element.
 * @param {DOMRect} old Where the element was before the change.
 */
function pushMoved(moved: Moved[], el: HTMLElement, old: DOMRect): void {
  const now = el.getBoundingClientRect();
  const dx = old.left - now.left;
  const dy = old.top - now.top;

  if (dx !== 0 || dy !== 0) {
    moved.push({ el, dx, dy });
  }
}

/**
 * Sets each element at its inverted offset, then releases it to slide home.
 *
 * @param {DragEnvironment} env The grid and the plugin's event manager.
 * @param {object[]} moved The moved elements.
 */
function play(env: DragEnvironment, moved: Moved[]): void {
  if (moved.length === 0) {
    return;
  }

  moved.forEach(({ el, dx, dy }) => {
    el.style.transition = 'none';
    el.style.transform = `translate(${dx}px, ${dy}px)`;
  });
  // Flush the inverted offsets into a rendered frame, or the writes below collapse into one.
  moved[0].el.getBoundingClientRect();
  moved.forEach(({ el }) => {
    el.style.transition = TRANSITION;
    el.style.transform = 'translate(0px, 0px)';
    slide(env, el);
  });
}

/**
 * Clears the slide's inline styles once it ends. The fallback timer is never cleared: when it fires
 * after the slide ended, or after a newer slide of the element started, it does nothing.
 *
 * @param {DragEnvironment} env The grid and the plugin's event manager.
 * @param {HTMLElement} el The sliding element.
 */
function slide(env: DragEnvironment, el: HTMLElement): void {
  const done = (): void => {
    if (inFlight.get(el) !== done) {
      return;
    }

    removeListener();
    inFlight.delete(el);
    el.style.transition = '';
    el.style.transform = '';
  };
  const removeListener = env.eventManager.addEventListener<TransitionEvent>(el, 'transitionend', (event) => {
    const name = event.propertyName;

    if (event.target === el && (!name || name === 'transform')) {
      done();
    }
  });

  inFlight.set(el, done);
  env.hot._registerTimeout(done, CLEANUP_DELAY);
}

/**
 * Reads how far an in-flight transform (a FLIP slide) shifts the element, from the computed style.
 *
 * @param {HTMLElement} el The element.
 * @returns {{x: number, y: number}}
 */
function translationOf(el: HTMLElement): { x: number; y: number } {
  const transform = el.ownerDocument.defaultView?.getComputedStyle(el).transform;
  const matrix = transform?.match(/matrix(3d)?\(([^)]+)\)/);

  if (!matrix) {
    return { x: 0, y: 0 };
  }

  const values = matrix[2].split(',').map(parseFloat);

  return matrix[1] ? { x: values[12] || 0, y: values[13] || 0 } : { x: values[4] || 0, y: values[5] || 0 };
}

/**
 * Returns the element's rect where it rests: its bounding rect with an in-flight slide (`flip`)
 * subtracted. `computeDropSlot` takes these, so a slot does not flicker while the neighbors slide.
 *
 * @param {HTMLElement} el The element.
 * @returns {SlotRect}
 */
export function restingRect(el: HTMLElement): SlotRect {
  const rect = el.getBoundingClientRect();
  const shift = translationOf(el);

  return {
    left: rect.left - shift.x,
    top: rect.top - shift.y,
    right: rect.right - shift.x,
    bottom: rect.bottom - shift.y,
  };
}
