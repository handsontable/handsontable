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
