/**
 * The main class name for the dialog-related modal elements.
 */
export const DIALOG_CLASS_NAME = 'ht-dialog';

/**
 * The default value of the `a11y.ariaLabel` option. The dialog shows it translated to the grid's language
 * while the option still holds this value.
 */
export const DEFAULT_ARIA_LABEL = 'Dialog';

/**
 * The titles `showAlert()` and `showConfirm()` fall back to when the language dictionary has no phrase for them
 * (an `en-US` dictionary registered over the built-in one replaces it without filling its gaps).
 */
export const FALLBACK_ALERT_TITLE = 'Alert';
export const FALLBACK_CONFIRM_TITLE = 'Confirm';
