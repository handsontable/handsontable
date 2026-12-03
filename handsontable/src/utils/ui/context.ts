import type EventManager from '../../eventManager';
import type { HotInstance } from '../../core/types';
import type { UiContext } from './types';

/**
 * Builds the context the factories of the layer take, from the instance that owns the surface.
 *
 * @param {object} hot The Handsontable instance.
 * @param {EventManager} eventManager The owner's event manager.
 * @returns {UiContext}
 */
export function createUiContext(
  hot: Pick<HotInstance, 'rootDocument' | 'themeManager' | 'getSettings'>, eventManager: EventManager
): UiContext {
  return {
    rootDocument: hot.rootDocument,
    eventManager,
    ariaTags: hot.getSettings().ariaTags !== false,
    iconHost: hot,
  };
}
