import type { ShortcutManager } from './manager';

/**
 * Returns `true` while a manager's recorder runs its `keydown` listener.
 */
type KeyDownReader = () => boolean;

/**
 * The reader of each manager's own `keydown` state.
 */
const OWN_KEY_DOWN = new WeakMap<ShortcutManager, KeyDownReader>();
/**
 * The managers whose keys count as the key of another manager: a menu grid's manager, linked to its host
 * grid's manager while the menu is open.
 */
const LINKED_SOURCES = new WeakMap<ShortcutManager, Set<ShortcutManager>>();
/**
 * The depth of the keyboard moves each manager runs outside its recorder's `keydown` listener (see
 * `runAsKeyboardMove()`).
 */
const KEYBOARD_MOVE_DEPTH = new WeakMap<ShortcutManager, number>();

/**
 * Registers the reader of a manager's own `keydown` state. The manager calls it once, when it is created.
 *
 * @private
 * @param {ShortcutManager} manager The manager.
 * @param {Function} reader Returns `true` while the manager's recorder handles a `keydown` event.
 */
export function registerOwnKeyDownState(manager: ShortcutManager, reader: () => boolean): void {
  OWN_KEY_DOWN.set(manager, reader);
}

/**
 * Runs a callback as a keyboard move of a manager's grid, for a key whose effect reaches the grid after the
 * `keydown` event ended: a Tab from the page moves the focus into the grid's focus catcher, and the grid
 * selects its entry cell from that `focus` event. `isKeyDownInProgress()` returns `true` while the callback
 * runs.
 *
 * @private
 * @param {ShortcutManager} manager The grid's manager.
 * @param {Function} callback The move.
 */
export function runAsKeyboardMove(manager: ShortcutManager, callback: () => void): void {
  KEYBOARD_MOVE_DEPTH.set(manager, (KEYBOARD_MOVE_DEPTH.get(manager) ?? 0) + 1);

  try {
    callback();
  } finally {
    KEYBOARD_MOVE_DEPTH.set(manager, (KEYBOARD_MOVE_DEPTH.get(manager) ?? 1) - 1);
  }
}

/**
 * Checks whether a manager, or a manager linked to it, is handling a `keydown` event at the moment, from its
 * `beforeKeyDown` hook to its `afterKeyDown` hook, or runs a keyboard move (`runAsKeyboardMove()`). A selection
 * change made while this is true comes from a key the user pressed in this grid or in one of its own menus; a
 * key another grid on the page handles does not count.
 *
 * @private
 * @param {ShortcutManager} manager The grid's manager (`hot.getShortcutManager()`).
 * @returns {boolean}
 */
export function isKeyDownInProgress(manager: ShortcutManager): boolean {
  if (OWN_KEY_DOWN.get(manager)?.() === true || (KEYBOARD_MOVE_DEPTH.get(manager) ?? 0) > 0) {
    return true;
  }

  const sources = LINKED_SOURCES.get(manager);

  if (!sources) {
    return false;
  }

  for (const source of sources) {
    if (OWN_KEY_DOWN.get(source)?.() === true) {
      return true;
    }
  }

  return false;
}

/**
 * Makes a key that the source manager handles count as a key of the host manager. A menu links its own grid's
 * manager to its host grid's manager while it is open, so a Tab in the menu that moves the host's selection is
 * a keyboard move of the host.
 *
 * @private
 * @param {ShortcutManager} host The host grid's manager.
 * @param {ShortcutManager} source The manager whose keys count for the host.
 * @returns {Function} Removes the link.
 */
export function linkKeyDownSource(host: ShortcutManager, source: ShortcutManager): () => void {
  let sources = LINKED_SOURCES.get(host);

  if (!sources) {
    sources = new Set();
    LINKED_SOURCES.set(host, sources);
  }

  sources.add(source);

  return () => {
    LINKED_SOURCES.get(host)?.delete(source);
  };
}
