import { substitute } from '../../../../../../helpers/templateString';
import enUS from '../../../../../../i18n/languages/en-US';
import { createLabels } from '../../labels';
import type { PivotLabels } from '../../labels';

/**
 * Returns the labels of the pivot fields UI in English, read from the `en-US` dictionary.
 *
 * @returns {PivotLabels}
 */
export function englishLabels(): PivotLabels {
  const dictionary = enUS as unknown as Record<string, string>;

  return createLabels((key, variables = {}) => substitute(dictionary[key], variables));
}
