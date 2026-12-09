import { substitute } from '../../../../../helpers/templateString';
import EventManager from '../../../../../eventManager';
import enUS from '../../../../../i18n/languages/en-US';
import type { HotInstance } from '../../../../../core/types';
import type { PivotController } from '../../../controller/controller';
import type { PivotUiContext } from '../../context';
import { createLabels } from '../labels';

/**
 * A context of the pivot UI for the unit tests of `ui/common`: the test document, a fresh event
 * manager, the English labels, ARIA on, and ids that count up. It has no grid: a test that needs one
 * passes `hot` and `controller`.
 *
 * @param {object} [overrides] Fields to replace.
 * @returns {PivotUiContext}
 */
export function createTestPivotContext(overrides: Partial<PivotUiContext> = {}): PivotUiContext {
  const eventManager = overrides.eventManager ?? new EventManager({});
  let ids = 0;

  return {
    hot: {} as HotInstance,
    controller: {} as PivotController,
    eventManager,
    ui: { rootDocument: document, eventManager, ariaTags: true },
    labels: createLabels(
      (key, variables = {}) => substitute((enUS as unknown as Record<string, string>)[key], variables)
    ),
    wizard: true,
    guide: true,
    announce: () => {},
    createId: (prefix: string) => {
      ids += 1;

      return `test-pivot-${prefix}-${ids}`;
    },
    startWizard: () => {},
    ...overrides,
  };
}

/**
 * Counts the listeners an event manager holds for an element.
 *
 * @param {EventManager} eventManager The event manager.
 * @param {Element} element The element.
 * @returns {number}
 */
export function countListeners(eventManager: EventManager, element: Element): number {
  return (eventManager.context?.eventListeners ?? []).filter(entry => entry.element === element).length;
}
