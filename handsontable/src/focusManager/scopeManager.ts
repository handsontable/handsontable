import type { HotInstance } from '../core/types';
import { createUniqueMap } from '../utils/dataStructures/uniqueMap';
import { throwWithCause } from '../helpers/errors';
import { createFocusScope } from './scope';
import { useEventListener } from './eventListener';
import { FOCUS_SOURCES, DEFAULT_SHORTCUTS_CONTEXT } from './constants';
import { FOCUS_OWNER_SELECTOR } from '../utils/ui/popup/marker';
import { runAsKeyboardMove } from '../shortcuts/keyDownState';
import { EDITOR_SCOPE, GRID_SCOPE } from '../shortcuts/contexts/constants';
import {
  getComposedEventTargetEl,
  getDeepActiveElement,
  getShadowHostChain,
  isHTMLElement,
  isVisible,
} from '../helpers/dom/element';

type FocusScopeType = 'modal' | 'inline';
type FocusScopeActivationSource = 'unknown' | 'click' | 'tab_from_above' | 'tab_from_below';

export type FocusScopeOptions = {
  shortcutsContextName?: string;
  fallbackShortcutsContextName?: string;
  coversGridBody?: boolean;
  type?: FocusScopeType;
  contains?: (target: HTMLElement) => boolean;
  runOnlyIf?: () => boolean;
  enableFocusCatchers?: boolean;
  onActivate?: (focusSource: FocusScopeActivationSource) => void;
  onDeactivate?: () => void;
};

export interface FocusScopeManager {
  getActiveScopeId(): string | null;
  isGridBodyCovered(): boolean;
  registerScope(scopeId: string, container: HTMLElement, options?: FocusScopeOptions): void;
  unregisterScope(scopeId: string): void;
  activateScope(scopeId: string, focusSource?: string): void;
  deactivateScope(scopeId: string): void;
  destroy(): void;
}

/**
 * @typedef {object} FocusScopeManager
 * @property {function(): string | null} getActiveScopeId Returns the ID of the active scope.
 * @property {function(): boolean} isGridBodyCovered Whether any enabled scope currently covers the grid body.
 * @property {function(string, HTMLElement, object): void} registerScope Registers a new focus scope.
 * @property {function(string): void} unregisterScope Unregisters a scope by its ID.
 * @property {function(string, ('unknown' | 'click' | 'tab_from_above' | 'tab_from_below')?): void} activateScope Activates a focus scope by its ID.
 * @property {function(string): void} deactivateScope Deactivates a scope by its ID.
 * @property {function(): void} destroy Destroys the focus scope manager.
 */

/**
 * The catcher refresh of each instance's scope manager. A module-level map, not a method of the manager, so
 * the refresh stays off the public `getFocusScopeManager()` type.
 */
const catcherRefreshers: WeakMap<object, () => void> = new WeakMap();

/**
 * Brings the focus catchers of an instance in line with where the focus is now. A menu calls it after it
 * closed: the manager disarms the catchers while a menu holds the focus, and a menu can close without a
 * `focusin` or a click for the manager to hear, so nothing else would arm them again.
 *
 * @param {Handsontable} hot The Handsontable instance. An instance with no scope manager is left alone.
 */
export function refreshFocusCatchers(hot: HotInstance): void {
  const refresh = catcherRefreshers.get(hot);

  if (refresh) {
    refresh();
  }
}

/**
 * The enabled check of each instance's scope manager, kept off the public type the same way.
 */
const scopeEnabledCheckers: WeakMap<object, (scopeId: string) => boolean> = new WeakMap();

/**
 * Checks whether a focus scope of an instance is registered and enabled (its `runOnlyIf` answers `true`).
 * `activateScope()` does not ask it, and a scope activated while disabled is deactivated by the next
 * `focusin` inside it. That `focusin` also unlistens the grid, unless it lands in the grid's own area while the
 * grid's scope is the disabled one (a cell, a header, or the comment editor's field).
 *
 * @param {Handsontable} hot The Handsontable instance.
 * @param {string} scopeId The ID of the scope.
 * @returns {boolean} `false` for an instance with no scope manager.
 */
export function isFocusScopeEnabled(hot: HotInstance, scopeId: string): boolean {
  const isEnabled = scopeEnabledCheckers.get(hot);

  return isEnabled !== undefined && isEnabled(scopeId);
}

/**
 * Creates a focus scope manager for a Handsontable instance. The manager handles focus
 * scopes by listening to keydown, focusin, and click events on the document. Based on
 * the currently focused element, it activates or deactivates the appropriate scope.
 * Focus scope contains its own boundaries and logic that once activated allows to focus
 * specific focusable element within the scope container element and/or switch to specific
 * shortcuts context.
 *
 * The manager also automatically updates the {@link Core#isListening} state of the Handsontable
 * instance based on the current state of the scopes.
 *
 * @alias FocusScopeManager
 * @class FocusScopeManager
 * @param {Core} hotInstance The Handsontable instance.
 */
export function createFocusScopeManager(hotInstance: HotInstance): FocusScopeManager {
  const SCOPES = createUniqueMap({
    errorIdExists: (name: string) => `The "${name}" focus scope is already registered.`
  });

  const shortcutManager = hotInstance.getShortcutManager();
  let activeScope: ReturnType<typeof createFocusScope> | null = null;

  /**
   * Returns the ID of the active scope.
   *
   * @memberof FocusScopeManager#
   * @returns {string | null} The ID of the active scope.
   */
  function getActiveScopeId(): string | null {
    if (!activeScope) {
      return null;
    }

    return SCOPES.getId(activeScope) as string | null;
  }

  /**
   * Whether any enabled scope currently covers the grid body.
   *
   * Asked of every registered scope rather than only the active one: an overlay is on screen whether or
   * not it holds the keyboard, and that is what puts the cells underneath out of reach. Shortcuts that
   * act on cell content consult this through `canAccessCellContent()` in `../shortcuts/guards.ts`.
   *
   * @memberof FocusScopeManager#
   * @returns {boolean}
   */
  function isGridBodyCovered(): boolean {
    return (SCOPES.getValues() as ReturnType<typeof createFocusScope>[])
      .some((scope: ReturnType<typeof createFocusScope>) => scope.getCoversGridBody() && scope.runOnlyIf());
  }

  /**
   * Registers a new focus scope.
   *
   * @memberof FocusScopeManager#
   * @param {string} scopeId Unique identifier for the scope.
   * @param {HTMLElement} container Container element for the scope.
   * @param {object} [options] Configuration options.
   * @param {string} [options.shortcutsContextName='grid'] The name of the shortcuts context to switch to when
   * the scope is activated.
   * @param {string} [options.fallbackShortcutsContextName] The name of a shortcuts context consulted for keys the
   * scope's own context does not define. Pass `'grid'` for a scope that covers the grid without replacing it.
   * It must differ from `shortcutsContextName`, which defaults to `'grid'`.
   * @param {boolean} [options.coversGridBody=false] Whether the scope covers the grid body while it is showing,
   * so the cells underneath are drawn but out of reach. Covering and inheriting are separate questions: a
   * pagination bar may inherit without covering.
   * @param {'modal' | 'inline'} [options.type='inline'] The type of the scope:<br/>
   *   - `modal`: The scope is modal and blocks the rest of the grid from receiving focus.<br/>
   *   - `inline`: The scope is inline and allows the rest of the grid to receive focus in the order of the rendered elements in the DOM.
   * @param {function(): boolean} [options.runOnlyIf] Whether the scope is enabled or not depends on the custom logic.
   * @param {function(HTMLElement): boolean} [options.contains] Whether the target element is within the scope. If the option is not
   *  provided, the scope will be activated if the target element is within the container element.
   * @param {function(): void} [options.onActivate] Callback function to be called when the scope is activated.
   * The first argument is the source of the activation:<br/>
   *   - `unknown`: The scope is activated by an unknown source.<br/>
   *   - `click`: The scope is activated by a click event.<br/>
   *   - `tab_from_above`: The scope is activated by a tab key press.<br/>
   *   - `tab_from_below`: The scope is activated by a shift+tab key press.<br/>
   * The callback runs again when the focus comes back into the scope that is already active through its focus
   * catcher (a `tab_from_above` or `tab_from_below` source), so it must be safe to run more than once.
   * @param {function(): void} [options.onDeactivate] Callback function to be called when the scope is deactivated.
   *
   * @example
   * For regular element (inline scope)
   *
   * ```js
   * hot.getFocusScopeManager().registerScope('myPluginName', containerElement, {
   *   shortcutsContextName: 'plugin:myPluginName',
   *   onActivate: (focusSource) => {
   *     // Focus the internal focusable element within the plugin UI element
   *   },
   * });
   * ```
   *
   * or for modal scope
   *
   * ```js
   * hot.getFocusScopeManager().registerScope('myPluginName', containerElement, {
   *   shortcutsContextName: 'plugin:myPluginName',
   *   type: 'modal',
   *   runOnlyIf: () => isDialogOpened(),
   *   onActivate: (focusSource) => {
   *     // Focus the internal focusable element within the plugin UI element
   *   },
   * });
   * ```
   */
  function registerScope(scopeId: string, container: HTMLElement, options: FocusScopeOptions = {}): void {
    if (SCOPES.hasItem(scopeId)) {
      throwWithCause(`Scope with id "${scopeId}" already registered`);
    }

    const scope = createFocusScope(hotInstance, container, options);

    SCOPES.addItem(scopeId, scope);

    const contextName = scope.getShortcutsContextName();
    const scopeContext = shortcutManager.getOrCreateContext(contextName);
    const fallbackContextName = scope.getFallbackShortcutsContextName();

    if (fallbackContextName === contextName) {
      SCOPES.removeItem(scopeId);
      scope.destroy();
      throwWithCause(`The "${scopeId}" focus scope falls back to its own shortcuts context ` +
        `("${contextName}"). \`shortcutsContextName\` defaults to "grid", so a scope that declares only ` +
        '`fallbackShortcutsContextName` names the same context twice.');
    }

    // The fallback lives on the shortcuts CONTEXT, which several scopes may share, so a second scope
    // naming the same context with a different fallback would silently replace the first one's - and
    // `hasOtherScopeWithSameFallback()` below, which matches on the pair, would then let the first
    // scope's teardown clear the fallback the second one still needs. Refuse the pair instead, the
    // same way the self-referencing one above is refused.
    const conflicting = (SCOPES.getValues() as ReturnType<typeof createFocusScope>[]).find(
      (other: ReturnType<typeof createFocusScope>) => other !== scope &&
        other.getShortcutsContextName() === contextName &&
        other.getFallbackShortcutsContextName() !== fallbackContextName);

    if (conflicting) {
      SCOPES.removeItem(scopeId);
      scope.destroy();
      throwWithCause(`The "${scopeId}" focus scope shares the "${contextName}" shortcuts context with a ` +
        'scope that declares a different `fallbackShortcutsContextName`. The fallback is a property of ' +
        'the context, not of the scope, so scopes sharing a context must agree on it.');
    }

    if (fallbackContextName !== null) {
      scopeContext.setFallbackContext(shortcutManager.getOrCreateContext(fallbackContextName));
    }
  }

  /**
   * Whether a scope other than the one given still declares the same context/fallback pair.
   *
   * The fallback lives on the shortcuts CONTEXT, which several scopes may share, so unregistering one
   * of them must not drop a fallback the others still rely on.
   *
   * @param {object} scopeToSkip The scope being unregistered.
   * @returns {boolean}
   */
  function hasOtherScopeWithSameFallback(scopeToSkip: ReturnType<typeof createFocusScope>): boolean {
    return (SCOPES.getValues() as ReturnType<typeof createFocusScope>[]).some(
      (scope: ReturnType<typeof createFocusScope>) => scope !== scopeToSkip &&
        scope.getShortcutsContextName() === scopeToSkip.getShortcutsContextName() &&
        scope.getFallbackShortcutsContextName() === scopeToSkip.getFallbackShortcutsContextName());
  }

  /**
   * Unregisters a scope completely.
   *
   * @memberof FocusScopeManager#
   * @param {string} scopeId The scope to remove.
   */
  function unregisterScope(scopeId: string): void {
    if (!SCOPES.hasItem(scopeId)) {
      throwWithCause(`Scope with id "${scopeId}" not found`);
    }

    const scope = SCOPES.getItem(scopeId) as ReturnType<typeof createFocusScope>;

    // Unregistering is as explicit as `deactivateScope(scopeId)` - the scope is going away - so it
    // restores the same way, and for the same reason it does not check whether this scope is the active
    // one. A focus event may have dropped it already while keeping the context, and destroying it then
    // would leave the manager on a context whose shortcuts and fallback are both gone (DEV-2917).
    deactivateScope(scope, false);
    restoreDisplacedShortcutsContext(scope);

    if (scope.getFallbackShortcutsContextName() !== null && !hasOtherScopeWithSameFallback(scope)) {
      shortcutManager.getContext(scope.getShortcutsContextName())?.setFallbackContext(null);
    }

    scope.destroy();
    SCOPES.removeItem(scopeId);
  }

  /**
   * Activates a focus scope by its ID.
   *
   * Activating a scope that is already active does nothing, except for the `tab_from_above` and `tab_from_below`
   * sources, which run its `onActivate` callback again: the focus came back into the scope through its focus
   * catcher.
   *
   * @memberof FocusScopeManager#
   * @alias FocusScopeManager#activateScope
   * @param {string} scopeId The ID of the scope to activate.
   * @param {'unknown' | 'click' | 'tab_from_above' | 'tab_from_below'} [focusSource='unknown'] Passed to the scope's `onActivate` callback (same values as document `htFocusSource`).
   */
  function activateScopeById(scopeId: string, focusSource: string = FOCUS_SOURCES.UNKNOWN): void {
    if (!SCOPES.hasItem(scopeId)) {
      throwWithCause(`Scope with id "${scopeId}" not found`);
    }

    const resolvedSource = focusSource ?? FOCUS_SOURCES.UNKNOWN;

    activateScope(SCOPES.getItem(scopeId) as ReturnType<typeof createFocusScope>, resolvedSource);
  }

  /**
   * Deactivates a scope by its ID.
   *
   * @memberof FocusScopeManager#
   * @alias FocusScopeManager#deactivateScope
   * @param {string} scopeId The ID of the scope to deactivate.
   */
  function deactivateScopeById(scopeId: string): void {
    if (!SCOPES.hasItem(scopeId)) {
      throwWithCause(`Scope with id "${scopeId}" not found`);
    }

    const scope = SCOPES.getItem(scopeId) as ReturnType<typeof createFocusScope>;

    deactivateScope(scope, false);
    // Attempted even when this scope was no longer the active one. A focus event may have dropped it
    // already - opening a context menu does exactly that - and the caller still means "I am done, take
    // the keyboard back". `restoreDisplacedShortcutsContext()` is a no-op while another scope holds the
    // keyboard or the context has moved on, so a scope that lost the keyboard cannot clobber who took it.
    restoreDisplacedShortcutsContext(scope);
  }

  /**
   * Activates a specific scope.
   *
   * @param {object} scope The scope to activate.
   * @param {'unknown' | 'click' | 'tab_from_above' | 'tab_from_below'} focusSource The source of the focus event.
   */
  function activateScope(
    scope: ReturnType<typeof createFocusScope>, focusSource: string = FOCUS_SOURCES.UNKNOWN): void {
    // A focus catcher is disarmed while the focus is inside the active scope, so a Tab source reaching
    // the scope that is already active normally means the focus left the document with no `focusin` to say
    // so (a Tab past the last element goes to the browser UI) and has now come back. The scope must take
    // the entry again, or a keyboard user cannot get back in. A caller that activates the scope with a Tab
    // source on purpose (the notification region handing the focus on to the grid) gets the same re-run.
    const isReentryThroughCatcher = focusSource === FOCUS_SOURCES.TAB_FROM_ABOVE ||
      focusSource === FOCUS_SOURCES.TAB_FROM_BELOW;

    const wasActive = activeScope === scope;

    if (wasActive && !isReentryThroughCatcher) {
      return;
    }

    if (activeScope !== null && activeScope !== scope) {
      deactivateScope(activeScope);
    }

    activeScope = scope;

    // Captured and switched BEFORE `activate()`. Its `onActivate` commonly moves DOM focus, which fires
    // `focusin` and re-enters `processScopes()` - and a deactivation in that window would find nothing
    // recorded to restore, leaving the manager on the plugin's context with no active scope: the dead
    // shortcuts of DEV-2917 by another route. The previous scope was already deactivated above, so what
    // is read here is the rolled-back name and nesting still unwinds in order.
    //
    // A scope never records its OWN context as the one it displaced. It can find it there legitimately:
    // deactivation through a focus event leaves the context alone (see `deactivateScope`), so a scope
    // that stood aside and was re-activated reads its own name back. Recording it would make the later
    // rollback a no-op that pins the plugin's context forever.
    //
    // What it keeps instead is whatever it recorded the FIRST time, which that same focus-event path
    // deliberately preserved - overwriting it with the default would send a scope that displaced
    // `editor` back to `grid`. The default is only for a scope that has nothing recorded at all.
    const currentContextName = shortcutManager.getActiveContextName();

    // A re-entry leaves the shortcuts context alone. The scope set it when it was first activated, and
    // whatever holds it now took it over while the focus was away (an editor left open): that holder keeps
    // its Enter and Escape, and rolling back to its context later would pin that state.
    //
    // An open cell editor whose cell is inside the scope keeps its context too. Its field taking the focus
    // can be what activates the scope for the first time (with `ariaTags: false` an API selection leaves
    // the focus on `body`), and switching to the scope's context then would leave the editor open on the
    // grid's keys. The scope keeps what it recorded before, or records the default when it has nothing,
    // never the editor's context, which is gone once the editor closes.
    //
    // A scope that does take the context from an open editor (the focus moved to an application's own field
    // outside the grid) records `editor`, so the focus returning to the editor's field gives the editor its
    // keys back. A record of `editor` is read as the default once the editor has closed.
    if (!wasActive && isOpenEditorContextIn(scope, currentContextName)) {
      if (scope.getDisplacedShortcutsContextName() === null) {
        scope.setDisplacedShortcutsContextName(DEFAULT_SHORTCUTS_CONTEXT);
      }

    } else if (!wasActive) {
      if (currentContextName !== scope.getShortcutsContextName()) {
        scope.setDisplacedShortcutsContextName(currentContextName);
      } else if (scope.getDisplacedShortcutsContextName() === null) {
        scope.setDisplacedShortcutsContextName(DEFAULT_SHORTCUTS_CONTEXT);
      }

      shortcutManager.setActiveContextName(scope.getShortcutsContextName());
    }

    const scopeToActivate = activeScope;

    if (isReentryThroughCatcher) {
      runAsKeyboardMove(shortcutManager, () => scopeToActivate.activate(focusSource));
    } else {
      scopeToActivate.activate(focusSource);
    }
  }

  /**
   * Checks whether the shortcuts context belongs to an open cell editor whose cell is inside the scope, and
   * the focus is not on the scope's own part outside the grid.
   *
   * The edited cell decides, not the editor's field: an editor without a text field (the select editor)
   * focuses an element of its own, and a cell is what every editor has. A scope an application wraps around
   * the grid still takes the context when the focus moves to its own field outside the grid with the editor
   * left open, so the application's shortcuts run there.
   *
   * @param {object} scope The scope being activated.
   * @param {string} contextName The name of the active shortcuts context.
   * @returns {boolean}
   */
  function isOpenEditorContextIn(scope: ReturnType<typeof createFocusScope>, contextName: string): boolean {
    if (contextName !== EDITOR_SCOPE) {
      return false;
    }

    // The editor manager does not exist yet while the grid is built.
    const editor = hotInstance.getActiveEditor();

    if (editor === undefined || !editor.isOpened() || !scopeContains(scope, editor.TD)) {
      return false;
    }

    const focused = getDeepActiveElement(hotInstance.rootDocument);

    // An activation the focus did not cause (the notification region hands the keyboard back to the grid
    // through the API while the focus is still in the region) leaves the editor its keys.
    if (!isHTMLElement(focused) || !scopeContains(scope, focused)) {
      return true;
    }

    // A sandboxed host (Lightning Web Security) reports the focus on a shadow host that wraps the grid,
    // which the grid scope does not contain. The focus is in the grid then as far as the page can tell.
    if (getShadowHostChain(hotInstance.rootElement).includes(focused)) {
      return true;
    }

    const gridScope = getGridScope();

    return gridScope !== undefined && scopeContains(gridScope, focused);
  }

  /**
   * Deactivates a scope.
   *
   * @param {object} scope The scope to deactivate.
   * @param {boolean} [restoreShortcutsContext=true] Whether to roll the shortcuts context back to the one
   * the scope displaced. False when a focus event moved the user, which means only "the user is elsewhere
   * now" - the displaced name is KEPT there, so a later explicit deactivation can still use it.
   */
  function deactivateScope(
    scope: ReturnType<typeof createFocusScope>, restoreShortcutsContext: boolean = true): void {
    updateScopesFocusVisibilityState();

    if (activeScope !== scope) {
      return;
    }

    activeScope = null;

    if (restoreShortcutsContext) {
      restoreDisplacedShortcutsContext(scope);
    }

    scope.deactivate();
  }

  /**
   * Rolls the shortcuts context back to whatever the scope displaced when it was activated.
   *
   * Deactivation used to leave the context alone, so nothing but a later focus or click event reaching
   * `processScopes()` ever rolled it back. Undoing a full row removal from the context menu fires
   * neither, so the grid came back full of data, looking completely normal, with every shortcut dead
   * until the user clicked a cell (DEV-2917).
   *
   * Only an EXPLICIT `deactivateScope()` restores. A deactivation driven by a focus event leaves the
   * context alone, because a scope may stand aside while the user is still working inside it: the sheets
   * bar disables its own scope while its menu is open (`runOnlyIf: () => !menus.isOpened()`) precisely so
   * that activating it would not hand the keyboard back to the grid, and rolling the context back there
   * broke every keyboard command in that menu. The stale name that leaves behind is handled where it is
   * created - `activateScope()` never records a scope's own context as the one it displaced.
   *
   * @param {object} scope The scope being deactivated.
   */
  function restoreDisplacedShortcutsContext(scope: ReturnType<typeof createFocusScope>): void {
    const displacedContextName = scope.getDisplacedShortcutsContextName();

    scope.setDisplacedShortcutsContextName(null);

    if (displacedContextName === null) {
      return;
    }

    // Another scope holds the keyboard. Every caller runs after THIS scope stopped being the active one,
    // so a non-null `activeScope` is someone else - and when it shares this scope's shortcuts context,
    // the name check below cannot tell the two apart and would roll the context back from under it.
    if (activeScope !== null) {
      return;
    }

    // Something else took the context over while the scope was active - an open editor, for example.
    // Rolling back then would close over that state instead of this scope's.
    if (shortcutManager.getActiveContextName() !== scope.getShortcutsContextName()) {
      return;
    }

    shortcutManager.setActiveContextName(resolveDisplacedContextName(displacedContextName));
  }

  /**
   * Reads a displaced shortcuts context as the default one when it belongs to a cell editor that is no
   * longer open.
   *
   * A scope that takes the context from an open editor (an application's field outside the grid) records
   * `editor`, so that the focus coming back to the editor's field rolls back to it. Once the editor has
   * closed, that record would put the editor's context back with no editor open, and the grid keys would
   * stop working.
   *
   * @param {string} contextName The displaced context name.
   * @returns {string}
   */
  function resolveDisplacedContextName(contextName: string): string {
    if (contextName !== EDITOR_SCOPE) {
      return contextName;
    }

    // The editor manager does not exist yet while the grid is built.
    const editor = hotInstance.getActiveEditor();

    return editor !== undefined && editor.isOpened() ? contextName : DEFAULT_SHORTCUTS_CONTEXT;
  }

  /**
   * Updates the focus scopes state by enabling or disabling them or their focus catchers to make sure
   * that the next native focus move won't be disturbed.
   */
  function updateScopesFocusVisibilityState(): void {
    const scopes = SCOPES.getValues() as ReturnType<typeof createFocusScope>[];
    const focusedElement = getDeepActiveElement(hotInstance.rootDocument);
    // The menu of THIS instance only: its menus render into its own portal, and a popup with a focus layer
    // into the portal or into the grid's own element (an editor list). Another grid's menu says nothing about
    // where a Tab from this grid goes, and neither does a focus owner around the whole grid, nor one of a grid
    // nested in a cell: the nearest grid wrapper around the owner must be this grid's.
    // A closed menu hides its container and keeps it in the document, and the browser takes the focus off a
    // hidden element only at the next rendering update, so a hidden menu does not hold the focus.
    const focusOwner = isHTMLElement(focusedElement) ? focusedElement.closest<HTMLElement>(FOCUS_OWNER_SELECTOR) : null;
    const focusedMenu = focusOwner !== null && (hotInstance.rootPortalElement?.contains(focusOwner) ||
      focusOwner.closest('.ht-root-wrapper') === hotInstance.rootWrapperElement) ? focusOwner : null;
    const isFocusInMenu = focusedMenu !== null && isVisible(focusedMenu);
    const modalScopes = scopes.filter(
      (scope: ReturnType<typeof createFocusScope>) => scope.runOnlyIf() && scope.getType() === 'modal');

    scopes.forEach((scope: ReturnType<typeof createFocusScope>) => {
      if (
        modalScopes.length > 0 && modalScopes.includes(scope) ||
        modalScopes.length === 0 ||
        scope.hasContainerDetached()
      ) {
        scope.enable();
      } else {
        scope.disable();
      }

      if (isFocusInMenu) {
        // A menu answers Tab itself (it moves the selection and closes, or moves the focus within the menu),
        // so the keystroke never reaches a catcher, and an armed one would only be a tab stop with no role
        // that nobody can land on.
        scope.deactivateFocusCatchers();

      } else if (scope === activeScope) {
        if (scopeContains(scope, focusedElement)) {
          scope.deactivateFocusCatchers();
        } else {
          scope.activateFocusCatchers();
        }

      } else if (scope.runOnlyIf()) {
        scope.activateFocusCatchers();

      } else {
        scope.deactivateFocusCatchers();
      }
    });
  }

  /**
   * Checks whether the scope contains the target element, looking through the shadow boundaries
   * the target is rendered behind.
   *
   * A scope answers containment with `Node.contains()`, which stops at a shadow root, so a target
   * resolved from inside a shadow tree the scope's container merely hosts (a web component rendered
   * in a cell) is reported as outside it. Falling back to the target's shadow hosts asks the same
   * question about the elements the container can actually see.
   *
   * @param {object} scope The focus scope to ask.
   * @param {Element|null} target The target element. `getDeepActiveElement()` reports `null` for a document
   * with no body, and no scope contains a target that is not an element to begin with.
   * @returns {boolean} `true` when the target, or one of the hosts it is rendered behind, is within the scope.
   */
  function scopeContains(scope: ReturnType<typeof createFocusScope>, target: Element | null): boolean {
    if (!isHTMLElement(target)) {
      return false;
    }

    return scope.contains(target) ||
      getShadowHostChain(target).some((host: HTMLElement) => scope.contains(host));
  }

  /**
   * Where the focus was, and whether the grid listened, when the current click started its dispatch (read in
   * the capture phase on the window, before the clicked element's own handlers), or `null` outside a click.
   */
  let clickStartState: { focused: Element | null; listening: boolean; documentFocused: boolean } | null = null;

  /**
   * Records the focus and the listening state at the start of a click's dispatch.
   */
  function recordClickStart(): void {
    clickStartState = {
      focused: getDeepActiveElement(hotInstance.rootDocument),
      listening: hotInstance.isListening(),
      documentFocused: hotInstance.rootDocument.hasFocus(),
    };
  }

  /**
   * Returns the element a click is judged by: its own target, except when the click's own handler moved the
   * focus into a scope. The scope manager's click listener sits on the document element, so it runs after
   * the clicked element's handler. A page button whose handler calls `selectCell()`, or opens a dialog that
   * focuses its first button, has its target outside every scope while the focus is already inside one, and
   * judged by the target that click deactivated the scope and unlistened the grid. The handler counts as
   * having moved the focus when the focused element changed since the click started, the grid started
   * listening during it (a handler that selects the cell that already had the focus), or the grid's document
   * got the focus back during it (a button in the parent page of a grid in an iframe, whose press took the
   * focus to the parent page, and whose handler selects the cell that had the focus before). A focus that was
   * inside a scope before the click and stayed there (a toolbar whose `mousedown` prevents default, a click
   * on another grid's non-cell area, a click in the parent page of a grid in an iframe that does not focus
   * the grid, a synthetic click) keeps the click judged by its target.
   *
   * @param {HTMLElement} target The click's target.
   * @returns {HTMLElement}
   */
  function resolveClickTarget(target: HTMLElement): HTMLElement {
    const startState = clickStartState;

    clickStartState = null;

    const enabledScopes = (SCOPES.getValues() as ReturnType<typeof createFocusScope>[]).filter(
      (scope: ReturnType<typeof createFocusScope>) => scope.runOnlyIf());

    if (startState === null || enabledScopes.some(scope => scopeContains(scope, target))) {
      return target;
    }

    const focused = getDeepActiveElement(hotInstance.rootDocument);
    const handlerMovedFocus = focused !== startState.focused ||
      (!startState.listening && hotInstance.isListening()) ||
      (!startState.documentFocused && hotInstance.rootDocument.hasFocus());

    if (handlerMovedFocus && isHTMLElement(focused) && enabledScopes.some(scope => scopeContains(scope, focused))) {
      return focused;
    }

    return target;
  }

  /**
   * Returns the grid's own focus scope, or `undefined` before it is registered.
   *
   * @returns {object|undefined}
   */
  function getGridScope(): ReturnType<typeof createFocusScope> | undefined {
    return SCOPES.getItem(GRID_SCOPE) as ReturnType<typeof createFocusScope> | undefined;
  }

  /**
   * Checks whether the target is inside the grid's own area while the grid's focus scope is disabled.
   *
   * The grid's scope is disabled with `navigableHeaders` and no row or column headers, and while no cell is
   * drawn (an empty data set, or only the corner while the empty data state shows). No enabled scope then
   * holds a cell, a header, or the comment editor's field in the portal, yet a focus or click there stays in
   * the grid. The grid scope's own containment decides, so a
   * menu or a popup with a focus layer in the portal still counts as outside the grid. The caller reaches this
   * only when no enabled scope holds the target; the `runOnlyIf()` check keeps the answer true on its own.
   *
   * @param {HTMLElement} target The element the focus or click event is judged by.
   * @returns {boolean}
   */
  function isInDisabledGridScope(target: HTMLElement): boolean {
    const gridScope = getGridScope();

    return gridScope !== undefined && !gridScope.runOnlyIf() && scopeContains(gridScope, target);
  }

  /**
   * Checks whether a focus left the grid's own area while the grid's focus scope is disabled. With no scope
   * active, nothing else unlistens the grid then: a click on a cell under an application's scope leaves no
   * scope active, and a later focus on a page field would type into the grid. A click is left out, because
   * the grid's own outside-click handling judges it, and keeps the grid listening when the click's handler
   * selected a cell.
   *
   * @param {HTMLElement} target The element the focus event is judged by.
   * @param {string} focusSource The source of the focus event.
   * @returns {boolean}
   */
  function isFocusOutOfDisabledGridScope(target: HTMLElement, focusSource: string): boolean {
    const gridScope = getGridScope();

    return focusSource !== FOCUS_SOURCES.CLICK && gridScope !== undefined && !gridScope.runOnlyIf() &&
      !scopeContains(gridScope, target);
  }

  /**
   * Activates or deactivates the appropriate scope based on the target element that was
   * triggered by the focus or click event.
   *
   * @param {HTMLElement} target The target element.
   * @param {'unknown' | 'click' | 'tab_from_above' | 'tab_from_below'} focusSource The source of the focus event.
   */
  function processScopes(target: HTMLElement, focusSource: string): void {
    if (!target.isConnected || !isVisible(target)) {
      return;
    }

    const allEnabledScopes = (SCOPES.getValues() as ReturnType<typeof createFocusScope>[]).filter(
      (scope: ReturnType<typeof createFocusScope>) => scope.runOnlyIf());
    let hasActiveScope = false;

    allEnabledScopes.forEach((scope: ReturnType<typeof createFocusScope>) => {
      if (!hasActiveScope && scopeContains(scope, target)) {
        hasActiveScope = true;

        if (focusSource !== FOCUS_SOURCES.UNKNOWN) {
          hotInstance.listen();
        }

        activateScope(scope, focusSource);
      }
    });

    if (!hasActiveScope && activeScope) {
      const scopeLeft = activeScope;

      deactivateScope(scopeLeft, false);

      if (isInDisabledGridScope(target)) {
        // The focus moved into the grid, which has no enabled scope to take the keyboard: the grid keeps
        // listening, and gets back the shortcuts context the scope displaced. A context that moved on (the
        // comment editor set its own before this `focusin`) is left alone by the rollback.
        restoreDisplacedShortcutsContext(scopeLeft);

      } else {
        hotInstance.unlisten();
      }

    } else if (!hasActiveScope) {
      if (isFocusOutOfDisabledGridScope(target, focusSource)) {
        hotInstance.unlisten();
      }

      // No scope held the focus to begin with (a menu took it, then closed), so no deactivation will refresh
      // the catchers. Without this, a focus that ends outside every scope leaves them in the state the menu
      // put them in, and a Tab from the browser UI, which sends no keydown to the page, skips the grid.
      updateScopesFocusVisibilityState();
    }
  }

  /**
   * Returns the focus source of a `focusin`: the one the focused element names, or `unknown`.
   *
   * The grid's root element names a Tab source while it is the Tab entry from above, and unlike a focus
   * catcher it is a real element that assistive technology and scripts can focus: VoiceOver moves the
   * keyboard focus to it when its cursor reaches the table. Its source therefore counts only for a focus a
   * key press brought. Any other focus on it is an `unknown` one: the root keeps the focus, and no cell is
   * selected.
   *
   * @param {HTMLElement} target The focused element.
   * @param {boolean} isKeyboardEntry Whether a Tab key press, or a move into the window, brought the focus.
   * @returns {string}
   */
  function resolveFocusSource(target: HTMLElement, isKeyboardEntry: boolean): string {
    const focusSource = target.dataset.htFocusSource ?? FOCUS_SOURCES.UNKNOWN;

    if (target === hotInstance.rootElement && !isKeyboardEntry) {
      return FOCUS_SOURCES.UNKNOWN;
    }

    return focusSource;
  }

  const eventListener = useEventListener(
    hotInstance.rootWindow,
    {
      onFocus: (event, isKeyboardEntry) => {
        const target = getComposedEventTargetEl(event)!;

        processScopes(target, resolveFocusSource(target, isKeyboardEntry));
      },
      onClickCapture: () => {
        recordClickStart();
      },
      onClick: (event) => {
        processScopes(resolveClickTarget(getComposedEventTargetEl(event)!), FOCUS_SOURCES.CLICK);
      },
      onTabKeyDown: () => {
        updateScopesFocusVisibilityState();
      },
    }
  );

  eventListener.mount();
  catcherRefreshers.set(hotInstance, updateScopesFocusVisibilityState);
  scopeEnabledCheckers.set(hotInstance, scopeId => (
    SCOPES.hasItem(scopeId) && (SCOPES.getItem(scopeId) as ReturnType<typeof createFocusScope>).runOnlyIf()
  ));

  return {
    getActiveScopeId,
    isGridBodyCovered,
    registerScope,
    unregisterScope,
    activateScope: (scopeId: string, focusSource?: string) => activateScopeById(scopeId, focusSource),
    deactivateScope: scopeId => deactivateScopeById(scopeId),
    destroy: () => {
      catcherRefreshers.delete(hotInstance);
      scopeEnabledCheckers.delete(hotInstance);
      clickStartState = null;
      eventListener.unmount();
    },
  };
}
