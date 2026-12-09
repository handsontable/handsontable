import { isPlainObject } from '../../../helpers/object';
import { isFlag } from './animationSettings';

/**
 * The object form of the sheets bar's `controls` setting: one flag per button in front of the tabs.
 * A key left out keeps its button.
 */
export interface SheetsBarControlsSettings {
  /**
   * The "+" button, which adds a sheet and switches to it.
   */
  addSheet?: boolean;
  /**
   * The "≡" button, which opens the menu that lists every sheet.
   */
  allSheets?: boolean;
}

/**
 * One button the `controls` setting can hide.
 */
export type SheetsBarControl = keyof SheetsBarControlsSettings;

/**
 * The `controls` setting resolved to one flag per button.
 */
export type ResolvedSheetsBarControls = Record<SheetsBarControl, boolean>;

/**
 * Every button the `controls` setting names, in the order the bar shows them.
 */
const CONTROLS: readonly SheetsBarControl[] = ['addSheet', 'allSheets'];

/**
 * Tells whether a key names a button of the `controls` setting.
 */
function isControl(key: string): key is SheetsBarControl {
  return (CONTROLS as readonly string[]).includes(key);
}

/**
 * Tells whether a value is a valid `controls` setting: a boolean, or a plain object whose own keys
 * name buttons and hold booleans or `undefined`.
 */
export function isValidControlsSetting(value: unknown): boolean {
  if (typeof value === 'boolean') {
    return true;
  }

  if (!isPlainObject(value)) {
    return false;
  }

  return Object.keys(value).every(key => isControl(key) && isFlag(value[key]));
}

/**
 * Resolves a `controls` setting to one flag per button. `false` hides both buttons, an object hides
 * the buttons it sets to `false`, and anything else shows both.
 */
export function resolveControlsSetting(value: unknown): ResolvedSheetsBarControls {
  if (value === false) {
    return { addSheet: false, allSheets: false };
  }

  const flags = isPlainObject(value) ? value : {};

  return {
    addSheet: flags.addSheet !== false,
    allSheets: flags.allSheets !== false,
  };
}
