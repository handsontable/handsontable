import { createUniqueMap } from '../utils/dataStructures/uniqueMap';
import { normalizeKeys, getKeysList } from './utils';
import { isUndefined, isDefined } from '../helpers/mixed';
import { isFunction } from '../helpers/function';
import { objectEach, isObject } from '../helpers/object';
import { toSingleLine } from '../helpers/templateLiteralTag';
import { throwWithCause } from '../helpers/errors';

const __kindOf = Symbol('shortcut-context');

export interface Shortcut {
  keys: string[][];
  callback: (event: KeyboardEvent, keys?: string[]) => boolean | void;
  group?: string;
  runOnlyIf?: (event?: KeyboardEvent) => boolean;
  captureCtrl?: boolean;
  preventDefault?: boolean;
  stopPropagation?: boolean;
  relativeToGroup?: string;
  position?: 'before' | 'after';
  // eslint-disable-next-line no-use-before-define
  forwardToContext?: Context;
}

export interface Context {
  __kindOf: symbol;
  scope: string;
  addShortcut(shortcut: Shortcut): void;
  addShortcuts(shortcuts: Shortcut[], options?: Partial<Shortcut>): void;
  getShortcuts(keys: string[]): Shortcut[];
  hasShortcut(keys: string[]): boolean;
  removeShortcutsByKeys(keys: string[]): void;
  removeShortcutsByGroup(group: string): void;
  /**
   * Internal. Sets the context consulted when this one holds no shortcut for the pressed keys.
   */
  // eslint-disable-next-line no-use-before-define
  setFallbackContext(context: Context | null): void;
  /**
   * Internal. Returns the context consulted when this one holds no shortcut for the pressed keys.
   */
  // eslint-disable-next-line no-use-before-define
  getFallbackContext(): Context | null;
  /**
   * Internal. Sets whether a key that no shortcut of this context (or of its fallbacks) runs for goes on to the
   * `'global'`-scoped contexts while this context is the active one.
   */
  setGlobalShortcutsPassThrough(enabled: boolean): void;
  /**
   * Internal. Tells whether a key this context leaves unanswered goes on to the `'global'`-scoped contexts.
   */
  hasGlobalShortcutsPassThrough(): boolean;
}

/**
 * Checks if the provided object is a context object.
 *
 * @param {*} objectToCheck An object to check.
 * @returns {boolean}
 */
export function isContextObject(objectToCheck: unknown): objectToCheck is Context {
  return isObject(objectToCheck) && (objectToCheck as Record<string, unknown>).__kindOf === __kindOf;
}

/**
 * Checks whether a shortcut was added `before` the given group of actions.
 *
 * @param {object} shortcut The registered shortcut.
 * @param {string} group The name of the group of actions.
 * @returns {boolean}
 */
const isPlacedBefore = (shortcut: Partial<Shortcut>, group: string | undefined): boolean => {
  return shortcut.relativeToGroup === group && shortcut.position === 'before';
};

/**
 * The `ShortcutContext` API lets you store and manage [keyboard shortcuts](@/guides/navigation/keyboard-shortcuts/keyboard-shortcuts.md) in a given [context](@/guides/navigation/keyboard-shortcuts/keyboard-shortcuts.md#keyboard-shortcut-contexts).
 *
 * Each `ShortcutContext` object stores and manages its own set of keyboard shortcuts.
 *
 * You don't create a `ShortcutContext` object directly. Instead, get one from the
 * [`ShortcutManager`](@/api/shortcutManager.md), through its `getContext()`, `addContext()`, or
 * `getOrCreateContext()` method.
 *
 * @alias ShortcutContext
 * @class ShortcutContext
 * @param {string} name The name of the keyboard shortcut context
 * @param {string} [scope='table'] The scope of the shortcut: `'table'` or `'global'`
 * @returns {object}
 */
export const createContext = (name: string, scope: string = 'table'): Context => {
  const SHORTCUTS = createUniqueMap({
    errorIdExists: (keys: string) => `The "${keys}" shortcut is already registered in the "${name}" context.`
  });

  /**
   * The context consulted when this one holds no shortcut for the pressed keys.
   *
   * `getShortcuts()` and `hasShortcut()` deliberately ignore it - both are public API documented as
   * answering for *this* context, and `ShortcutManager#hasEventShortcut()` relies on that. The chain
   * is walked by the manager instead, when it dispatches a key event.
   */
  // eslint-disable-next-line no-use-before-define
  let fallbackContext: Context | null = null;

  /**
   * Sets the context consulted when this one holds no shortcut for the pressed keys.
   *
   * @param {object|null} context The fallback context, or `null` to drop it.
   */
  const setFallbackContext = (context: Context | null): void => {
    fallbackContext = context;
  };

  /**
   * Returns the context consulted when this one holds no shortcut for the pressed keys.
   *
   * @returns {object|null}
   */
  const getFallbackContext = (): Context | null => {
    return fallbackContext;
  };

  /**
   * Whether a key that no shortcut of this context runs for goes on to the `'global'`-scoped contexts. A surface
   * that takes the grid's keys without being the grid (an open menu) turns it on: the grid listens for it, so the
   * manager never takes the path that runs the global contexts while the grid does not listen.
   */
  let globalShortcutsPassThrough = false;

  /**
   * Sets whether a key this context leaves unanswered goes on to the `'global'`-scoped contexts.
   *
   * @param {boolean} enabled `true` to pass such keys on.
   */
  const setGlobalShortcutsPassThrough = (enabled: boolean): void => {
    globalShortcutsPassThrough = enabled;
  };

  /**
   * Tells whether a key this context leaves unanswered goes on to the `'global'`-scoped contexts.
   *
   * @returns {boolean}
   */
  const hasGlobalShortcutsPassThrough = (): boolean => {
    return globalShortcutsPassThrough;
  };

  /**
   * Add a keyboard shortcut to this context.
   *
   * @memberof ShortcutContext#
   * @param {object} options The shortcut's options
   * @param {Array<Array<string>>} options.keys Names of the shortcut's keys,
   * in lowercase or uppercase, unified across browsers. You can use
   * [`KeyboardEvent.key`](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/key/Key_Values)
   * values, such as `ArrowLeft`, and the Handsontable-specific `control/meta` virtual key name.
   * `control/meta` matches `Control` on Windows and Linux, and `Meta` on macOS.
   * @param {Function} options.callback The shortcut's action
   * @param {object} options.group A group of shortcuts to which the shortcut belongs
   * @param {object} [options.runOnlyIf] A condition on which the shortcut's action runs
   * @param {object} [options.stopPropagation=false] If set to `true`: stops the event's propagation
   * @param {object} [options.captureCtrl=false] If set to `true`: captures the state of the Control/Meta modifier key
   * @param {object} [options.preventDefault=true] If set to `true`: prevents the default behavior
   * @param {object} [options.position='after'] The order in which the shortcut's action runs:
   * `'before'` or `'after'` the `relativeToGroup` group of actions. The action goes next to the first action
   * of that group. When you add several actions next to the same group, the newest one runs first.
   * @param {object} [options.relativeToGroup] The name of a group of actions, used to determine an action's `position`
   * @param {object} [options.forwardToContext] The context object where the event will be forwarded to.
   */
  const addShortcut = (
    {
      keys,
      callback,
      group,
      runOnlyIf = () => true,
      captureCtrl = false,
      preventDefault = true,
      stopPropagation = false,
      relativeToGroup,
      position,
      forwardToContext,
    }: Shortcut = {} as Shortcut): void => {

    if (isUndefined(group)) {
      throwWithCause('You need to define the shortcut\'s group.');
    }

    if (isFunction(callback) === false) {
      throwWithCause('The shortcut\'s callback needs to be a function.');
    }

    if (Array.isArray(keys) === false) {
      throwWithCause(toSingleLine`Pass the shortcut\'s keys as an array of arrays,\x20
      using the KeyboardEvent.key properties:\x20
      declare https: //developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/key/Key_Values.`);
    }

    const newShortcut: Partial<Shortcut> = {
      callback,
      group,
      runOnlyIf,
      captureCtrl,
      preventDefault,
      stopPropagation,
    };

    if (isDefined(relativeToGroup)) {
      newShortcut.relativeToGroup = relativeToGroup;
      newShortcut.position = position;
    }

    if (isContextObject(forwardToContext)) {
      newShortcut.forwardToContext = forwardToContext;
    }

    keys.forEach((keyCombination) => {
      const normalizedKeys = normalizeKeys(keyCombination);
      const hasKeyCombination = SHORTCUTS.hasItem(normalizedKeys);

      if (hasKeyCombination) {
        const shortcuts = SHORTCUTS.getItem(normalizedKeys) as Partial<Shortcut>[];
        let insertionIndex = shortcuts.findIndex((shortcut: Partial<Shortcut>) => shortcut.group === relativeToGroup);

        if (insertionIndex !== -1) {
          if (position === 'before') {
            // `splice` inserts in front of the index. Step back over the actions already placed before the same
            // group, so the newest one runs first, like with `'after'`.
            while (insertionIndex > 0 && isPlacedBefore(shortcuts[insertionIndex - 1], relativeToGroup)) {
              insertionIndex -= 1;
            }

          } else {
            insertionIndex += 1;
          }

        } else {
          insertionIndex = shortcuts.length;
        }

        shortcuts.splice(insertionIndex, 0, newShortcut);

      } else {
        SHORTCUTS.addItem(normalizedKeys, [newShortcut]);
      }
    });
  };

  /**
   * Add multiple keyboard shortcuts to this context.
   *
   * @memberof ShortcutContext#
   * @param {Array<object>} shortcuts List of shortcuts to add to this shortcut context
   * @param {object} [options] A shortcut's options
   * @param {Function} [options.callback] A shortcut's action
   * @param {object} [options.group] A group of shortcuts to which a shortcut belongs
   * @param {object} [options.runOnlyIf] A condition on which a shortcut's action runs
   * @param {object} [options.stopPropagation=false] If set to `true`: stops the event's propagation
   * @param {object} [options.preventDefault=true] If set to `true`: prevents the default behavior
   * @param {object} [options.position='after'] The order in which a shortcut's action runs:
   * `'before'` or `'after'` a `relativeToGroup` group of actions. The action goes next to the first action
   * of that group. When you add several actions next to the same group, the newest one runs first.
   * @param {object} [options.relativeToGroup] The name of a group of actions, used to determine an action's `position`
   * @param {object} [options.forwardToContext] The context object where the event will be forwarded to.
   */
  const addShortcuts = (shortcuts: Shortcut[], options: Partial<Shortcut> = {}): void => {
    shortcuts.forEach((shortcut) => {
      objectEach(options, (value, key) => {
        if (Object.prototype.hasOwnProperty.call(shortcut, key) === false) {
          (shortcut as unknown as Record<string, unknown>)[key] = (options as unknown as Record<string, unknown>)[key];
        }
      });

      addShortcut(shortcut);
    });
  };

  /**
   * Remove a shortcut from this context.
   *
   * @memberof ShortcutContext#
   * @param {Array<string>} keys Names of the shortcut's keys,
   * in lowercase or uppercase, unified across browsers. You can use
   * [`KeyboardEvent.key`](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/key/Key_Values)
   * values, such as `ArrowLeft`, and the Handsontable-specific `control/meta` virtual key name.
   * `control/meta` matches `Control` on Windows and Linux, and `Meta` on macOS.
   */
  const removeShortcutsByKeys = (keys: string[]): void => {
    const normalizedKeys = normalizeKeys(keys);

    SHORTCUTS.removeItem(normalizedKeys);
  };

  /**
   * Remove a group of shortcuts from this context.
   *
   * @memberof ShortcutContext#
   * @param {string} group The name of the group of shortcuts
   */
  const removeShortcutsByGroup = (group: string): void => {
    const shortcuts = SHORTCUTS.getItems();

    shortcuts.forEach(([normalizedKeys, shortcutOptions]) => {
      const typedOptions = shortcutOptions as Partial<Shortcut>[];
      const leftOptions = typedOptions.filter((option: Partial<Shortcut>) => option.group !== group);

      if (leftOptions.length === 0) {
        removeShortcutsByKeys(getKeysList(normalizedKeys as string));

      } else {
        typedOptions.length = 0;

        typedOptions.push(...leftOptions);
      }
    });
  };

  /**
   * Get a shortcut's details.
   *
   * @memberof ShortcutContext#
   * @param {Array<string>} keys Names of the shortcut's keys,
   * in lowercase or uppercase, unified across browsers. You can use
   * [`KeyboardEvent.key`](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/key/Key_Values)
   * values, such as `ArrowLeft`, and the Handsontable-specific `control/meta` virtual key name.
   * `control/meta` matches `Control` on Windows and Linux, and `Meta` on macOS.
   * @returns {Array}
   */
  const getShortcuts = (keys: string[]): Shortcut[] => {
    const normalizedKeys = normalizeKeys(keys);
    const shortcuts = SHORTCUTS.getItem(normalizedKeys);

    return isDefined(shortcuts) ? (shortcuts as Shortcut[]).slice() : [];
  };

  /**
   * Check if a shortcut exists in this context.
   *
   * @memberof ShortcutContext#
   * @param {Array<string>} keys Names of the shortcut's keys,
   * in lowercase or uppercase, unified across browsers. You can use
   * [`KeyboardEvent.key`](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/key/Key_Values)
   * values, such as `ArrowLeft`, and the Handsontable-specific `control/meta` virtual key name.
   * `control/meta` matches `Control` on Windows and Linux, and `Meta` on macOS.
   * @returns {boolean}
   */
  const hasShortcut = (keys: string[]): boolean => {
    const normalizedKeys = normalizeKeys(keys);

    return SHORTCUTS.hasItem(normalizedKeys);
  };

  return {
    __kindOf,
    scope,
    addShortcut,
    addShortcuts,
    getShortcuts,
    hasShortcut,
    removeShortcutsByKeys,
    removeShortcutsByGroup,
    setFallbackContext,
    getFallbackContext,
    setGlobalShortcutsPassThrough,
    hasGlobalShortcutsPassThrough,
  };
};
