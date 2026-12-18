import { mixin } from '../../helpers/object';
import localHooks from '../../mixins/localHooks';

/**
 * Module that observes the editor size after it has been resized by the user.
 *
 * @private
 * @class EditorResizeObserver
 */
export class EditorResizeObserver {
  /**
   * Registers a local hook listener scoped to this instance. Provided by the `localHooks` mixin.
   */
  declare addLocalHook: Function;
  /**
   * Executes all local hook listeners registered under the given name. Provided by the `localHooks` mixin.
   */
  declare runLocalHooks: Function;
  /**
   * The size the editor was given by its placement, the last time `observe()` ran. A report of that size is the
   * observer's initial call, or the placement's own write, and not a resize by the user, so it is ignored.
   *
   * @type {{ width: number, height: number }|null}
   */
  #placedSize: { width: number, height: number } | null = null;
  /**
   * Whether the element is observed. Observing it again would deliver no initial call, and observing an element
   * inside a resize observer's callback raises the browser's loop error, so a repeated `observe()` only records
   * the placed size.
   *
   * @type {boolean}
   */
  #isObserving = false;
  /**
   * The element that is observed by the observer.
   *
   * @type {HTMLElement}
   */
  #observedElement: HTMLElement | null = null;
  /**
   * The ResizeObserver instance.
   *
   * @type {ResizeObserver}
   */
  #observer = new ResizeObserver(entries => this.#onResize(entries));

  /**
   * Sets the observed element.
   *
   * @param {HTMLElement} element The element to observe.
   */
  setObservedElement(element: HTMLElement) {
    this.#observedElement = element;
  }

  /**
   * Stops observing the element.
   */
  unobserve() {
    if (this.#observedElement) {
      this.#observer.unobserve(this.#observedElement);
    }

    this.#isObserving = false;
  }

  /**
   * Starts observing the element.
   */
  observe() {
    if (!this.#observedElement) {
      return;
    }

    this.#placedSize = {
      width: this.#observedElement.offsetWidth,
      height: this.#observedElement.offsetHeight,
    };

    if (!this.#isObserving) {
      this.#isObserving = true;
      this.#observer.observe(this.#observedElement);
    }
  }

  /**
   * Destroys the observer.
   */
  destroy() {
    this.#observer.disconnect();
  }

  /**
   * Listens for event from the ResizeObserver and forwards the through the local hooks.
   *
   * @param {*} entries The entries from the ResizeObserver.
   */
  #onResize(entries: ResizeObserverEntry[]) {
    if (!Array.isArray(entries) || !entries.length) {
      return;
    }

    entries.forEach(({ borderBoxSize }) => {
      const { inlineSize, blockSize } = borderBoxSize[0];
      const placed = this.#placedSize;

      if (placed && Math.round(inlineSize) === placed.width && Math.round(blockSize) === placed.height) {
        return;
      }

      this.#placedSize = null;
      this.runLocalHooks('resize', inlineSize, blockSize);
    });
  }
}

mixin(EditorResizeObserver, localHooks);
