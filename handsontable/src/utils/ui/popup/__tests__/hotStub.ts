import type { HotInstance } from '../../../../core/types';

/**
 * A stand-in for the grid a popup belongs to: a portal element in the test document, and the
 * managers the popup layer talks to, as mocks that record their calls.
 *
 * @param {object} [overrides] Fields to replace.
 * @returns {object} The stub typed as an instance, and the mocks to assert on.
 */
export function createHotStub(overrides: Record<string, unknown> = {}) {
  const portal = document.createElement('div');
  const hooks = new Map<string, Function[]>();
  const shortcuts: {
    keys: string[][]; group?: string; runOnlyIf?: () => boolean; callback: (event?: Event) => unknown;
  }[] = [];
  const context = {
    addShortcut: jest.fn((shortcut: typeof shortcuts[number]) => shortcuts.push(shortcut)),
    removeShortcutsByGroup: jest.fn((group: string) => {
      shortcuts.splice(0, shortcuts.length, ...shortcuts.filter(shortcut => shortcut.group !== group));
    }),
  };
  let activeScopeId: string | null = null;
  let isListening = false;
  const scopeManager = {
    registerScope: jest.fn(),
    unregisterScope: jest.fn(),
    activateScope: jest.fn((scopeId: string) => {
      activeScopeId = scopeId;
    }),
    deactivateScope: jest.fn(() => {
      activeScopeId = null;
    }),
    getActiveScopeId: () => activeScopeId,
  };
  const shortcutManager = { getOrCreateContext: jest.fn(() => context) };
  const cell = document.createElement('td');
  const focusManager = {
    focusOnHighlightedCell: jest.fn((element?: HTMLElement | null) => element?.focus()),
  };
  const wrapper = document.createElement('div');

  portal.className = 'ht-portal';
  cell.tabIndex = -1;
  wrapper.appendChild(cell);
  document.body.append(wrapper, portal);

  const hot = {
    guid: 'ht_stub',
    rootDocument: document,
    // A grid always has a root element; a follower reads it to tell that the grid is alive.
    rootElement: document.createElement('div'),
    rootWindow: window,
    rootPortalElement: portal,
    rootWrapperElement: wrapper,
    isDestroyed: false,
    // As the grid's own: a timer the grid clears when it is destroyed.
    _registerTimeout: (callback: () => void, delay?: number) => setTimeout(callback, delay),
    listen: jest.fn(() => {
      isListening = true;
    }),
    unlisten: jest.fn(() => {
      isListening = false;
    }),
    isListening: () => isListening,
    getSelectedRangeActive: jest.fn((): unknown => ({ highlight: { row: 0, col: 0 } })),
    getCell: jest.fn((): HTMLElement | null => cell),
    isRtl: () => false,
    getCurrentThemeName: () => 'ht-theme-main',
    stylesHandler: { isCoreCssInjectionEnabled: () => true },
    addHook: jest.fn((name: string, callback: Function) => {
      hooks.set(name, [...(hooks.get(name) ?? []), callback]);
    }),
    removeHook: jest.fn((name: string, callback: Function) => {
      hooks.set(name, (hooks.get(name) ?? []).filter(hook => hook !== callback));
    }),
    getFocusScopeManager: () => scopeManager,
    getShortcutManager: () => shortcutManager,
    getFocusManager: () => focusManager,
    ...overrides,
  };

  return {
    // The popup layer reads a handful of members; a whole instance is not needed to test it.
    hot: hot as unknown as HotInstance,
    stub: hot,
    cell,
    portal,
    scopeManager,
    shortcutManager,
    context,
    shortcuts,
    focusManager,
    runHooks: (name: string, ...args: unknown[]) => (hooks.get(name) ?? []).forEach(hook => hook(...args)),
    countHooks: (name: string) => (hooks.get(name) ?? []).length,
  };
}
