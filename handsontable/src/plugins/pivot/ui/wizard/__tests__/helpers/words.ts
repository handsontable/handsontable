import { substitute } from '../../../../../../helpers/templateString';
import enUS from '../../../../../../i18n/languages/en-US';
import { createWizardWords } from '../../words';
import type { WizardWords } from '../../words';

/**
 * Returns the words of the wizard in English, read from the `en-US` dictionary.
 *
 * @returns {WizardWords}
 */
export function englishWords(): WizardWords {
  const dictionary = enUS as unknown as Record<string, string>;

  return createWizardWords((key, variables = {}) => substitute(dictionary[key], variables));
}
