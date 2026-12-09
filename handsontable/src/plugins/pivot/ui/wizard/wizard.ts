import { getDialogPlugin } from '../common/dialog';
import type { PivotUiContext } from '../context';
import { WizardDialog } from './wizardDialog';
import { createWizardWords } from './words';

/**
 * How long the "done" notification stays, in milliseconds.
 */
export const DONE_MESSAGE_MS = 6000;

/**
 * The part of the Notification plugin of the source grid the wizard uses.
 */
interface NotificationApi {
  enabled: boolean;
  showMessage(options: Record<string, unknown>): string;
  hide(id: string): void;
  isVisible(id?: string): boolean;
}

/**
 * What the wizard needs from the plugin besides the context.
 */
export interface WizardOptions {
  /**
   * Moves the focus to the fields UI: after Finish, and when the control that opened the wizard is gone.
   */
  focusFieldsUi(): void;
}

/**
 * The guided wizard of the Pivot plugin (the `wizard` option).
 */
export interface Wizard {
  /**
   * Opens the wizard dialog. Does nothing while one is open, while another dialog is shown on the
   * grid, or while the Dialog plugin is off.
   */
  open(): void;
  /**
   * Returns the open dialog, or `null`.
   */
  getDialog(): WizardDialog | null;
  /**
   * Closes an open dialog, dropping its draft, and hides the "done" notification.
   */
  destroy(): void;
}

/**
 * The "Create a pivot table" wizard: the dialog, and the notification after it created a pivot table.
 */
class PivotWizard implements Wizard {
  /**
   * The context of the pivot UI.
   *
   * @type {PivotUiContext}
   */
  #ctx: PivotUiContext;
  /**
   * What the wizard needs from the plugin.
   *
   * @type {WizardOptions}
   */
  #options: WizardOptions;
  /**
   * The open dialog.
   *
   * @type {WizardDialog | null}
   */
  #dialog: WizardDialog | null = null;
  /**
   * The id of the "done" notification this wizard showed last.
   *
   * @type {string}
   */
  #doneToast = '';

  /**
   * @param {PivotUiContext} ctx The context of the pivot UI.
   * @param {WizardOptions} options What the wizard needs from the plugin.
   */
  constructor(ctx: PivotUiContext, options: WizardOptions) {
    this.#ctx = ctx;
    this.#options = options;
  }

  /**
   * Opens the wizard dialog.
   */
  open(): void {
    const { hot, controller } = this.#ctx;
    const dialog = getDialogPlugin(hot);

    if (this.#dialog || !dialog || dialog.isVisible()) {
      return;
    }

    // The focus goes back to what opened the wizard ("Guide me").
    const opener = hot.rootDocument.activeElement as HTMLElement | null;
    // Only a new pivot table is announced as ready; finishing an edit is not.
    const { rows, columns, values } = controller.getConfig();
    const creating = rows.length + columns.length + values.length === 0;

    // The notification sits at the bottom end, over the wizard's Next and Finish.
    this.#hideDone();
    this.#dialog = new WizardDialog(this.#ctx, dialog, (applied) => {
      this.#dialog = null;

      if (hot.isDestroyed) {
        return;
      }

      if (applied && creating) {
        this.#showDone();
      }

      if (!applied && opener?.isConnected && opener !== hot.rootDocument.body) {
        opener.focus();
      }

      // Finish replaced the start prompt with the fields; a cancel may have rebuilt the opener.
      if (applied || hot.rootDocument.activeElement !== opener) {
        this.#options.focusFieldsUi();
      }
    });
  }

  /**
   * Returns the open dialog, or `null`.
   *
   * @returns {WizardDialog | null}
   */
  getDialog(): WizardDialog | null {
    return this.#dialog;
  }

  /**
   * Closes an open dialog, dropping its draft, and hides the "done" notification.
   */
  destroy(): void {
    this.#dialog?.close();
    this.#dialog = null;

    if (!this.#ctx.hot.isDestroyed) {
      this.#hideDone();
    }
  }

  /**
   * Returns the Notification plugin of the source grid, or `null` while it is off.
   *
   * @returns {NotificationApi | null}
   */
  #notification(): NotificationApi | null {
    const plugin = this.#ctx.hot.getPlugin('notification') as unknown as NotificationApi | undefined;

    return plugin?.enabled ? plugin : null;
  }

  /**
   * Shows the "Your pivot table is ready" notification, when the Notification plugin is on.
   */
  #showDone(): void {
    const { hot } = this.#ctx;
    const words = createWizardWords(
      (phrase, variables) => hot.getTranslatedPhrase(phrase, variables as never) as string,
    );

    this.#doneToast = this.#notification()?.showMessage({
      message: words.done, variant: 'success', position: 'bottom-end', duration: DONE_MESSAGE_MS,
    }) ?? '';
  }

  /**
   * Hides the "done" notification while it is still shown.
   */
  #hideDone(): void {
    const notification = this.#notification();
    const id = this.#doneToast;

    this.#doneToast = '';

    if (id !== '' && notification?.isVisible(id)) {
      notification.hide(id);
    }
  }
}

/**
 * Mounts the wizard of the Pivot plugin.
 *
 * @param {PivotUiContext} ctx The context of the pivot UI.
 * @param {WizardOptions} options What the wizard needs from the plugin.
 * @returns {Wizard}
 */
export function mountWizard(ctx: PivotUiContext, options: WizardOptions): Wizard {
  return new PivotWizard(ctx, options);
}
