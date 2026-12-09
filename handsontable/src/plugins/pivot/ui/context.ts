import type EventManager from '../../../eventManager';
import type { HotInstance } from '../../../core/types';
import { announce } from '../../../utils/a11yAnnouncer';
import { createUiContext } from '../../../utils/ui/context';
import { createControlId } from '../../../utils/ui/controls/ids';
import type { UiContext } from '../../../utils/ui/types';
import type { PivotController } from '../controller/controller';
import { createLabels } from './common/labels';
import type { PivotLabels } from './common/labels';

/**
 * What every part of the pivot fields UI gets from the plugin: the source grid, the controller, the
 * plugin's event manager, the context of the shared UI layer, and the translated labels. One context
 * exists per enabled plugin, so nothing in `ui/` keeps module-level state.
 */
export interface PivotUiContext {
  /**
   * The source grid, the root instance that carries the plugin.
   */
  readonly hot: HotInstance;
  /**
   * The one API the UI reads and changes the pivot through.
   */
  readonly controller: PivotController;
  /**
   * The plugin's event manager. Every DOM listener of the UI goes through it.
   */
  readonly eventManager: EventManager;
  /**
   * The context the factories of `utils/ui` take.
   */
  readonly ui: UiContext;
  /**
   * The translated labels. Read on each use, so a language change shows on the next render.
   */
  readonly labels: PivotLabels;
  /**
   * Whether an empty layout offers the guided wizard (the `wizard` option).
   */
  readonly wizard: boolean;
  /**
   * Whether the start prompt offers "Guide me": the `wizard` option is on and the Dialog plugin of
   * the source grid, which shows the wizard, is enabled.
   */
  readonly guide: boolean;
  /**
   * Whether the pivot has a sheet tab of its own (a pivot created "in a new sheet" with the SheetsBar
   * plugin). Such a pivot has no source rows to switch back to in its tab, so the fields UI shows no
   * Pivot switch, and an empty layout shows the start prompt although the view is on.
   */
  readonly ownTab: boolean;
  /**
   * Announces a change that happens without a focus move to screen readers (polite).
   *
   * @param {string} message The translated message.
   */
  announce(message: string): void;
  /**
   * Returns an id that is unique in the document for this grid.
   *
   * @param {string} prefix What the id is for.
   * @returns {string}
   */
  createId(prefix: string): string;
  /**
   * Starts the guided wizard (`ui/wizard/`).
   */
  startWizard(): void;
}

/**
 * The parts of the context the plugin supplies.
 */
export interface PivotUiContextOptions {
  hot: HotInstance;
  controller: PivotController;
  eventManager: EventManager;
  wizard: boolean;
  guide: boolean;
  ownTab?: boolean;
  startWizard: () => void;
}

/**
 * Builds the context of the pivot fields UI.
 *
 * @param {PivotUiContextOptions} options The parts the plugin supplies.
 * @returns {PivotUiContext}
 */
export function createPivotUiContext(options: PivotUiContextOptions): PivotUiContext {
  const { hot, controller, eventManager, wizard, guide, ownTab = false, startWizard } = options;

  return {
    hot,
    controller,
    eventManager,
    ui: createUiContext(hot, eventManager),
    labels: createLabels((phrase, variables) => hot.getTranslatedPhrase(phrase, variables) as string),
    wizard,
    guide,
    ownTab,
    announce: (message: string) => {
      announce(message, 'polite');
    },
    createId: (prefix: string) => createControlId(hot, `pivot-${prefix}`),
    startWizard,
  };
}
