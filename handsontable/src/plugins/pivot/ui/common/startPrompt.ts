import { createButton } from '../../../../utils/ui/controls/button';
import type { ButtonHandle } from '../../../../utils/ui/controls/types';
import type { PivotUiContext } from '../context';
import { createIcon } from './controls';

const BLOCK = 'ht-pivot-start';

/**
 * Whether the guided wizard exists. While it is a stub (`PivotUiContext#startWizard()` does
 * nothing), the "Guide me" button is built and kept hidden. The step that ports the wizard sets
 * this to `true`; the button then shows whenever the `wizard` option is on.
 */
export const GUIDE_AVAILABLE = false;

/**
 * Options of `createStartPrompt`.
 */
export interface StartPromptOptions {
  /**
   * `block`: the field pane's centered empty state (icon, heading, help text, the buttons stacked).
   * `row`: the toolbar's one row (the heading as a label, then the buttons).
   */
  layout: 'block' | 'row';
  /**
   * "Guide me": starts the wizard. The host wires it to `ctx.startWizard()`.
   */
  onGuide(): void;
  /**
   * "Start from scratch": shows the UI's own empty zones.
   */
  onScratch(): void;
  /**
   * Whether the "Guide me" button can be used. Defaults to `GUIDE_AVAILABLE`; the button also
   * needs the `wizard` option (`ctx.wizard`). A button that cannot be used is hidden and out of
   * the Tab order.
   */
  guideAvailable?: boolean;
}

/**
 * The parts of a start prompt.
 */
export interface StartPrompt {
  /**
   * The prompt element: a group named by its heading.
   */
  root: HTMLElement;
  /**
   * The "Guide me" button. It carries `hidden` while the wizard is not available.
   */
  guide: HTMLButtonElement;
  /**
   * The "Start from scratch" button.
   */
  scratch: HTMLButtonElement;
  /**
   * Removes the prompt element and the listeners of its buttons.
   */
  destroy(): void;
}

/**
 * Creates what a fields UI shows alone on an empty layout: "Create a pivot table" and two buttons,
 * Guide me (primary, starts the wizard) and Start from scratch. The group is named by the heading
 * and, in the block, described by the help text, so each button reads with its context.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {StartPromptOptions} options The prompt options.
 * @returns {StartPrompt}
 */
export function createStartPrompt(ctx: PivotUiContext, options: StartPromptOptions): StartPrompt {
  const { layout, onGuide, onScratch, guideAvailable = GUIDE_AVAILABLE } = options;
  const { labels } = ctx;
  const { rootDocument, ariaTags } = ctx.ui;
  const root = rootDocument.createElement('div');
  const heading = rootDocument.createElement(layout === 'block' ? 'p' : 'span');
  const guide = createButton({
    ...ctx.ui, label: labels.guideMe, variant: 'primary', className: `${BLOCK}__guide`,
  });
  const scratch = createButton({ ...ctx.ui, label: labels.startFromScratch, className: `${BLOCK}__scratch` });
  const buttons: ButtonHandle[] = [guide, scratch];
  const id = ctx.createId('start');

  root.className = `${BLOCK} ${BLOCK}--${layout}`;
  heading.className = `${BLOCK}__heading`;
  heading.id = `${id}-heading`;
  heading.textContent = labels.startHeading;
  guide.onActivate(() => onGuide());
  scratch.onActivate(() => onScratch());

  if (!(guideAvailable && ctx.wizard)) {
    guide.control.hidden = true;
    guide.control.tabIndex = -1;
  }

  if (ariaTags) {
    root.setAttribute('role', 'group');
    root.setAttribute('aria-labelledby', heading.id);
    guide.control.setAttribute('aria-haspopup', 'dialog');
  }

  const destroy = (): void => {
    buttons.forEach(button => button.destroy());
    root.remove();
  };

  if (layout === 'row') {
    root.append(heading, guide.element, scratch.element);

    return { root, guide: guide.control, scratch: scratch.control, destroy };
  }

  const icon = createIcon(ctx, 'pivotColumns', { className: `${BLOCK}__icon` });
  const help = rootDocument.createElement('p');
  const actions = rootDocument.createElement('div');

  help.className = `${BLOCK}__help`;
  help.id = `${id}-help`;
  help.textContent = labels.startHelp;
  actions.className = `${BLOCK}__actions`;
  actions.append(guide.element, scratch.element);
  root.append(icon, heading, help, actions);

  if (ariaTags) {
    root.setAttribute('aria-describedby', help.id);
  }

  return { root, guide: guide.control, scratch: scratch.control, destroy };
}
