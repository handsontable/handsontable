import type { HotInstance } from '../../../../core/types';
import { warnOnce } from '../../../../helpers/console';

/**
 * The part of the Dialog plugin of the source grid the pivot dialogs use (the drill-through and the
 * wizard).
 */
export interface DialogApi {
  enabled: boolean;
  show(options: Record<string, unknown>): void;
  hide(): void;
  isVisible(): boolean;
}

/**
 * What a pivot dialog shows.
 */
export interface PivotDialogOptions {
  /**
   * The content element.
   */
  content: HTMLElement;
  /**
   * The class the dialog itself takes (the scoped size rule of the surface).
   */
  className: string;
  /**
   * The dialog's name.
   */
  title: string;
  /**
   * The id of the heading that shows the name.
   */
  titleId: string;
}

/**
 * Returns the Dialog plugin of the source grid, or `null` while it is off.
 *
 * @param {HotInstance} hot The source grid.
 * @returns {DialogApi|null}
 */
export function getDialogPlugin(hot: HotInstance): DialogApi | null {
  const dialog = hot.getPlugin('dialog') as unknown as DialogApi | undefined;

  return dialog?.enabled ? dialog : null;
}

/**
 * Returns the Dialog plugin of the source grid. While it is off, warns once per grid and option, and
 * returns `null`.
 *
 * @param {HotInstance} hot The source grid.
 * @param {string} option The option of the Pivot plugin that needs the dialog (`drillThrough`, `wizard`).
 * @returns {DialogApi|null}
 */
export function requireDialogPlugin(hot: HotInstance, option: string): DialogApi | null {
  const dialog = getDialogPlugin(hot);

  if (!dialog) {
    warnOnce(hot, `pivot.${option}.dialog`,
      `The \`${option}\` option of the Pivot plugin needs the Dialog plugin. Set \`dialog: true\`.`);
  }

  return dialog;
}

/**
 * Shows a pivot dialog: closable, over a dimmed grid, named by its heading.
 *
 * @param {DialogApi} dialog The Dialog plugin of the source grid.
 * @param {PivotDialogOptions} options The content, the class, and the name.
 */
export function showPivotDialog(dialog: DialogApi, options: PivotDialogOptions): void {
  dialog.show({
    content: options.content,
    closable: true,
    customClassName: options.className,
    background: 'semi-transparent',
    contentBackground: true,
    a11y: { role: 'dialog', ariaLabel: options.title, ariaLabelledby: options.titleId, ariaDescribedby: '' },
  });
}

/**
 * Hides the dialog when it is shown. The caller runs its own release after it: a dialog another caller
 * replaced, or a plugin that is going away, sends no `afterDialogHide` for this one.
 *
 * @param {DialogApi} dialog The Dialog plugin of the source grid.
 */
export function hidePivotDialog(dialog: DialogApi): void {
  if (dialog.enabled && dialog.isVisible()) {
    dialog.hide();
  }
}
