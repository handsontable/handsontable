import EventManager from '../../../eventManager';
import type { UiContext } from '../types';

/**
 * A context for the unit tests of the layer: the test document, a fresh event manager, and ARIA on
 * unless the test says otherwise.
 *
 * @param {object} [overrides] Fields to replace.
 * @returns {UiContext}
 */
export function createTestContext(overrides: Partial<UiContext> = {}): UiContext {
  return {
    rootDocument: document,
    eventManager: new EventManager({}),
    ariaTags: true,
    ...overrides,
  };
}

/**
 * Counts the listeners an event manager holds for an element, so a test can prove a handle removed
 * its own.
 *
 * @param {EventManager} eventManager The event manager.
 * @param {Element} element The element.
 * @returns {number}
 */
export function countListeners(eventManager: EventManager, element: Element): number {
  return (eventManager.context?.eventListeners ?? []).filter(entry => entry.element === element).length;
}

/**
 * An icon host whose theme manager records the icons it draws, at icons revision 1.
 *
 * @returns {object} The host and the mock of its `createIcon()`.
 */
export function createIconHostStub() {
  const createIcon = jest.fn((name: string) => {
    const icon = document.createElement('i');

    icon.className = `themed-${name}`;

    return icon;
  });

  return {
    createIcon,
    iconHost: {
      rootDocument: document,
      themeManager: { createIcon, getIconsRevision: () => 1 },
    } as unknown as UiContext['iconHost'],
  };
}
