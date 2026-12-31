import { createUniqueMap } from '../utils/dataStructures/uniqueMap';
import { throwWithCause } from '../helpers/errors';
import { stopImmediatePropagation } from '../helpers/dom/event';
import { isMacOS } from '../helpers/browser';
import type { Context } from './context';
import { createContext, isContextObject } from './context';
import { useRecorder } from './recorder';
import { registerOwnKeyDownState } from './keyDownState';
import { getEventKeyCombinations } from './utils';
import { toSingleLine } from '../helpers/templateLiteralTag';

/**
 * The `ShortcutManager` API lets you store and manage [keyboard shortcut contexts](@/guides/navigation/keyboard-shortcuts/keyboard-shortcuts.md#keyboard-shortcut-contexts) ([`ShortcutContext`](@/api/shortcutContext.md)).
 *
 * Each `ShortcutManager` object:
 * - Stores and manages its own set of keyboard shortcut contexts.
 * - Listens to the [`KeyboardEvent`](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent) events and runs actions for them.
 *
 * @alias ShortcutManager
 * @class ShortcutManager
 * @param {object} options The manager's options
 * @param {EventTarget} options.ownerWindow A starting `window` element
 * @param {Function} options.handleEvent `(event, scope) => boolean` -- whether the active context's shortcut pipeline
 *   may run. `scope` is `'table'` or `'global'` from the active {@link ShortcutContext}. Global-scoped contexts are
 *   also evaluated when this returns `false` (see `dispatchGlobalShortcutsWhenTableBlocked` in the recorder).
 * @param {Function} options.beforeKeyDown A hook fired before the `keydown` event is handled. You can use it to [block a keyboard shortcut's actions](@/guides/navigation/keyboard-shortcuts/keyboard-shortcuts.md#block-a-keyboard-shortcut-s-actions).
 * @param {Function} options.afterKeyDown A hook fired after the `keydown` event is handled
 */
export interface ShortcutManager {
  addContext(contextName: string, scope?: string): Context;
  getActiveContextName(): string;
  getContext(contextName: string): Context | undefined;
  getOrCreateContext(contextName: string, scope?: string): Context;
  setActiveContextName(contextName: string): void;
  hasEventShortcut(contextName: string, event: KeyboardEvent): boolean;
  isCtrlPressed(): boolean;
  releasePressedKeys(): void;
  destroy(): void;
}

export const createShortcutManager = ({ ownerWindow, handleEvent, beforeKeyDown, afterKeyDown }: {
  ownerWindow: EventTarget;
  handleEvent: (event: KeyboardEvent, scope: string) => boolean;
  beforeKeyDown: (event: KeyboardEvent) => void;
  afterKeyDown: (event: KeyboardEvent) => void;
}): ShortcutManager => {
  /**
   * A unique map that stores keyboard shortcut contexts.
   *
   * @type {UniqueMap}
   */
  const CONTEXTS = createUniqueMap({
    errorIdExists: (keys: string) => `The "${keys}" context name is already registered.`
  });
  /**
   * The name of the active [`ShortcutContext`](@/api/shortcutContext.md).
   *
   * @type {string}
   */
  let activeContextName = 'grid';

  /**
   * Create a new [`ShortcutContext`](@/api/shortcutContext.md) object.
   *
   * @memberof ShortcutManager#
   * @param {string} contextName The name of the new shortcut context
   * @param {string} [scope='table'] The scope of the shortcut: `'table'` or `'global'`
   * @returns {object}
   */
  const addContext = (contextName: string, scope: string = 'table'): Context => {
    const context = createContext(contextName, scope);

    CONTEXTS.addItem(contextName, context);

    return context;
  };

  /**
   * Get the ID of the active [`ShortcutContext`](@/api/shortcutContext.md).
   *
   * @memberof ShortcutManager#
   * @returns {string}
   */
  const getActiveContextName = (): string => {
    return activeContextName;
  };

  /**
   * Get a keyboard shortcut context by its name.
   *
   * @memberof ShortcutManager#
   * @param {string} contextName The name of the shortcut context.
   * @returns {object|undefined} A [`ShortcutContext`](@/api/shortcutContext.md) object that stores registered shortcuts.
   */
  const getContext = (contextName: string): Context | undefined => {
    return CONTEXTS.getItem(contextName) as Context | undefined;
  };

  /**
   * Get a keyboard shortcut context by its name, or create it if it doesn't exist.
   *
   * @memberof ShortcutManager#
   * @param {string} contextName The name of the shortcut context
   * @param {string} [scope='table'] The scope of the shortcut: `'table'` or `'global'`
   * @returns {object} A [`ShortcutContext`](@/api/shortcutContext.md) object that stores registered shortcuts
   */
  const getOrCreateContext = (contextName: string, scope: string = 'table'): Context => {
    return getContext(contextName) ?? addContext(contextName, scope);
  };

  /**
   * Start listening to keyboard shortcuts within a given [`ShortcutContext`](@/api/shortcutContext.md).
   *
   * @memberof ShortcutManager#
   * @param {string} contextName The name of the shortcut context
   */
  const setActiveContextName = (contextName: string): void => {
    if (!CONTEXTS.hasItem(contextName)) {
      throwWithCause(toSingleLine`You've tried to activate the "${contextName}" shortcut context\x20
        that does not exist. Before activation, register the context using the "addContext" method.`);
    }

    activeContextName = contextName;
  };

  /**
   * This variable relates to the `captureCtrl` shortcut option,
   * which allows for capturing the state of the Control/Meta modifier key.
   * Some of the default keyboard shortcuts related to cell selection need this feature for working properly.
   *
   * @type {boolean}
   */
  let isCtrlKeySilenced = false;

  /**
   * Set by `destroy()`. A shortcut callback can destroy the grid (a listener of the save an editor
   * shortcut makes), and the shortcuts still queued for the same keydown belong to the destroyed grid.
   *
   * @type {boolean}
   */
  let isManagerDestroyed = false;

  /**
   * Tells whether the context belongs to this manager, which has been destroyed. A shortcut can forward
   * its keys to a context of another manager (`forwardToContext`): a shortcut of a grid destroyed while it
   * runs may forward to a context of a grid that still runs. Until 20.0 a submenu, a grid of its own, did
   * that with Tab.
   *
   * @param {object} context The context to check.
   * @returns {boolean}
   */
  const isContextOfDestroyedManager = (context: Context): boolean => {
    return isManagerDestroyed && CONTEXTS.getItems().some(([, ownContext]) => ownContext === context);
  };

  /**
   * Runs every shortcut the given context registers for the pressed keys, without consulting its
   * fallback.
   *
   * @param {KeyboardEvent} event The keyboard event.
   * @param {string[]} keys Normalized pressed keys.
   * @param {object} context The context to run.
   * @returns {{ hasRunAnyShortcut: boolean, isExecutionCancelled: boolean }}
   */
  const runContextShortcuts = (event: KeyboardEvent, keys: string[], context: Context) => {
    // Processing just actions being in stack at the moment of shortcut pressing (without respecting additions/removals performed dynamically).
    const shortcuts = context.getShortcuts(keys);
    let hasRunAnyShortcut = false;
    let isExecutionCancelled = false;

    // A shortcut callback can destroy the manager. The loop then stops, and so does every later run of
    // its contexts for the same keydown: a context a shortcut forwards to, and the recorder's virtual
    // "control/meta" pass.
    for (let index = 0; index < shortcuts.length && !isContextOfDestroyedManager(context); index++) {
      const {
        callback,
        runOnlyIf,
        preventDefault,
        stopPropagation,
        captureCtrl,
        forwardToContext,
      } = shortcuts[index];

      if (runOnlyIf?.(event) === true) {
        hasRunAnyShortcut = true;
        isCtrlKeySilenced = captureCtrl ?? false;
        isExecutionCancelled = callback(event, keys) === false;
        isCtrlKeySilenced = false;

        if (preventDefault) {
          event.preventDefault();
        }

        if (stopPropagation) {
          stopImmediatePropagation(event);
          event.stopPropagation();
        }

        if (isExecutionCancelled) {
          break;
        }

        if (forwardToContext) {
          recorderCallback(event, keys, forwardToContext);
        }
      }
    }

    return { hasRunAnyShortcut, isExecutionCancelled };
  };

  /**
   * Runs the shortcuts of a context for the pressed keys, and of its fallbacks when it runs none.
   *
   * A context may declare a fallback, so that the keys it does not answer keep working while it is
   * active - an overlay that covers the grid without replacing it, for example. The chain is walked
   * here rather than inside the context, which keeps `hasShortcut()` and `getShortcuts()` answering
   * for a single context, as their documentation promises and as `hasEventShortcut()` needs.
   *
   * **The walk moves on only when NOTHING in the current context ran.** A shortcut whose `runOnlyIf`
   * returned `true` stops it, whether or not its callback did anything - that is what lets a context
   * claim a key deliberately. A shortcut that is registered but declines (its `runOnlyIf` returned
   * `false`) does not shadow the fallback's answer for the same key, which is the whole point of
   * inheriting rather than listing keys by hand.
   *
   * @param {KeyboardEvent} event The keyboard event.
   * @param {string[]} keys Names of the shortcut's keys,
   * (coming from [`KeyboardEvent.key`](https://developer.mozilla.org/en-US/docs/Web/API/KeyboardEvent/key/Key_Values)),
   * in lowercase or uppercase, unified across browsers.
   * @param {object | string} context The context object or name.
   * @returns {{ hasRunAnyShortcut: boolean, isExecutionCancelled: boolean }}
   */
  const runContextChain = (event: KeyboardEvent, keys: string[], context: string | Context) => {
    let currentContext = (isContextObject(context) ? context : getContext(context)) ?? null;
    // Allocated only once a fallback is actually walked - this runs on every keydown, and almost no
    // context declares one. Nothing stops an integration from forming a cycle.
    let visitedContexts: Set<Context> | null = null;

    while (currentContext !== null) {
      const { hasRunAnyShortcut, isExecutionCancelled } = runContextShortcuts(event, keys, currentContext);

      if (hasRunAnyShortcut) {
        return { hasRunAnyShortcut, isExecutionCancelled };
      }

      const fallbackContext = currentContext.getFallbackContext();

      if (fallbackContext === null) {
        break;
      }

      visitedContexts ??= new Set<Context>();
      visitedContexts.add(currentContext);

      if (visitedContexts.has(fallbackContext)) {
        break;
      }

      currentContext = fallbackContext;
    }

    return { hasRunAnyShortcut: false, isExecutionCancelled: false };
  };

  /**
   * Runs the shortcuts of the given context, walking its fallbacks (see `runContextChain()`).
   *
   * @param {KeyboardEvent} event The keyboard event.
   * @param {string[]} keys Normalized pressed keys.
   * @param {object | string} context The context object or name.
   * @returns {boolean} Whether a shortcut canceled further handling.
   */
  const recorderCallback = (
    event: KeyboardEvent, keys: string[], context: string | Context = getActiveContextName()): boolean => {
    return runContextChain(event, keys, context).isExecutionCancelled;
  };

  /**
   * Handle the event with the scope of the active context.
   *
   * @param {KeyboardEvent} event The keyboard event.
   * @returns {boolean}
   */
  const handleEventWithScope = (event: KeyboardEvent): boolean => {
    const contextName = getActiveContextName();
    const activeContext = getContext(contextName);

    return handleEvent(event, activeContext?.scope ?? 'table');
  };

  /**
   * Runs shortcuts registered on `scope: 'global'` contexts when the table shortcut pipeline is blocked.
   *
   * @param {KeyboardEvent} event The keyboard event.
   * @param {string[]} keys Normalized pressed keys.
   * @returns {boolean} Whether a shortcut canceled further handling.
   */
  const runGlobalScopedShortcuts = (event: KeyboardEvent, keys: string[]) => {
    const items = CONTEXTS.getItems();

    for (let i = 0; i < items.length; i += 1) {
      const [, context] = items[i] as [string, Context];

      if (context.scope !== 'global') {
        continue;
      }

      // Deliberately not `recorderCallback()`: this path runs while the TABLE pipeline is blocked, so
      // walking a fallback could reach table-scoped shortcuts the block exists to stop.
      if (runContextShortcuts(event, keys, context).isExecutionCancelled) {
        return true;
      }
    }

    return false;
  };

  /**
   * Runs the active context for a key the table pipeline handles. When nothing in it ran and the context passes
   * unanswered keys on (`setGlobalShortcutsPassThrough()`), the `'global'`-scoped contexts run next, as they do
   * while the grid does not listen. The grid's own context is not reached: only the global contexts run, without
   * their fallbacks.
   *
   * @param {KeyboardEvent} event The keyboard event.
   * @param {string[]} keys Normalized pressed keys.
   * @returns {boolean} Whether a shortcut canceled further handling.
   */
  const runActiveContextShortcuts = (event: KeyboardEvent, keys: string[]): boolean => {
    const activeContext = getContext(getActiveContextName());

    if (!activeContext) {
      return false;
    }

    const { hasRunAnyShortcut, isExecutionCancelled } = runContextChain(event, keys, activeContext);

    if (hasRunAnyShortcut || !activeContext.hasGlobalShortcutsPassThrough() || activeContext.scope === 'global' ||
        isContextOfDestroyedManager(activeContext)) {
      return isExecutionCancelled;
    }

    return runGlobalScopedShortcuts(event, keys);
  };

  /**
   * Internal key recorder.
   *
   * @private
   */
  const keyRecorder = useRecorder(
    ownerWindow as unknown as Window,
    handleEventWithScope,
    beforeKeyDown,
    afterKeyDown,
    runActiveContextShortcuts,
    runGlobalScopedShortcuts,
  );

  keyRecorder.mount();

  /**
   * Check if any shortcut in the given context matches the keyboard event.
   * Uses the same key normalization as the shortcut recorder, including
   * the unified `control/meta` form.
   *
   * @memberof ShortcutManager#
   * @param {string} contextName The name of the shortcut context to check against.
   * @param {KeyboardEvent} event The keyboard event to match.
   * @returns {boolean}
   */
  const hasEventShortcut = (contextName: string, event: KeyboardEvent) => {
    const context = getContext(contextName);

    if (!context) {
      return false;
    }

    const combinations = getEventKeyCombinations(event, isMacOS);

    return combinations.some(keys => context.hasShortcut(keys));
  };

  const manager: ShortcutManager = {
    addContext,
    getActiveContextName,
    getContext,
    getOrCreateContext,
    setActiveContextName,
    hasEventShortcut,
    /**
     * Returns whether `control` or `meta` keys are pressed.
     *
     * The state is re-read from the modifier flags of every keyboard event, so a synthetic
     * keyboard event dispatched without those flags reports the keys as released.
     *
     * @memberof ShortcutManager#
     * @type {Function}
     * @returns {boolean}
     */
    isCtrlPressed: () => !isCtrlKeySilenced && (keyRecorder.isPressed('control') || keyRecorder.isPressed('meta')),
    /**
     * Release every previously pressed key.
     *
     * @type {Function}
     * @memberof ShortcutManager#
     */
    releasePressedKeys: () => keyRecorder.releasePressedKeys(),
    /**
     * Destroy a context manager instance.
     *
     * @type {Function}
     * @memberof ShortcutManager#
     */
    destroy: () => {
      // `unmount()` releases a listener count shared by every manager of the document, so it runs once.
      if (isManagerDestroyed) {
        return;
      }

      isManagerDestroyed = true;
      keyRecorder.unmount();
    },
  };

  registerOwnKeyDownState(manager, () => keyRecorder.isKeyDownInProgress());

  return manager;
};
