/**
 * Minimal typed event emitter.
 */
export class Emitter<E extends Record<string, unknown[]>> {
  /**
   * The callbacks of each event.
   */
  #listeners = new Map<keyof E, Set<(...args: unknown[]) => void>>();

  /**
   * Adds a callback for `event`.
   *
   * @param {string} event The event name.
   * @param {Function} callback Called with the event arguments.
   */
  on<K extends keyof E>(event: K, callback: (...args: E[K]) => void): void {
    const set = this.#listeners.get(event) ?? new Set();

    set.add(callback as (...args: unknown[]) => void);
    this.#listeners.set(event, set);
  }

  /**
   * Removes a callback added with `on`.
   *
   * @param {string} event The event name.
   * @param {Function} callback The callback to remove.
   */
  off<K extends keyof E>(event: K, callback: (...args: E[K]) => void): void {
    this.#listeners.get(event)?.delete(callback as (...args: unknown[]) => void);
  }

  /**
   * Calls every callback of `event` with `args`, in the order they were added.
   *
   * @param {string} event The event name.
   * @param {...unknown} args The event arguments.
   */
  emit<K extends keyof E>(event: K, ...args: E[K]): void {
    for (const callback of [...(this.#listeners.get(event) ?? [])]) {
      (callback as (...a: unknown[]) => void)(...args);
    }
  }

  /**
   * Removes every callback of every event.
   */
  clear(): void {
    this.#listeners.clear();
  }
}
