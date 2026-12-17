import { isFunction } from '../../helpers/function';
import { error } from '../../helpers/console';

/**
 * A validation message read into its two parts: the description, and an optional title.
 */
export interface InvalidReason {
  title?: string;
  description: string;
}

/**
 * Reads a validation message: a non-empty string is the description, and an object gives its `description`
 * (a non-empty string) and its `title` (kept only when it is a non-empty string). Any other value is no message.
 *
 * @param {*} message The message, as a validator or the `validationMessage` option gives it.
 * @returns {InvalidReason|undefined}
 */
export function readValidationMessage(message: unknown): InvalidReason | undefined {
  if (typeof message === 'string') {
    return message === '' ? undefined : { description: message };
  }

  if (typeof message !== 'object' || message === null || !('description' in message)) {
    return undefined;
  }

  const { description } = message;
  const title = 'title' in message ? message.title : undefined;

  if (typeof description !== 'string' || description === '') {
    return undefined;
  }

  return typeof title === 'string' && title !== '' ? { title, description } : { description };
}

/**
 * Resolves the message of an invalid cell. The message the validator passed to its callback wins; without
 * one, the cell's `validationMessage` option is read, and a function option is called with the value and
 * the cell meta. A function option that throws is reported to the console and gives no message, so the
 * validation still finishes.
 *
 * @param {*} validatorMessage The second argument the validator passed to its callback.
 * @param {*} value The validated value.
 * @param {object} cellProperties The cell meta.
 * @returns {InvalidReason|undefined}
 */
export function resolveValidationMessage(
  validatorMessage: unknown,
  value: unknown,
  cellProperties: object,
): InvalidReason | undefined {
  const fromValidator = readValidationMessage(validatorMessage);

  if (fromValidator) {
    return fromValidator;
  }

  const option: unknown = Reflect.get(cellProperties, 'validationMessage');

  if (!isFunction(option)) {
    return readValidationMessage(option);
  }

  try {
    return readValidationMessage(option(value, cellProperties));
  } catch (cause) {
    error('The `validationMessage` function threw, so the cell has no validation message.', cause);

    return undefined;
  }
}

/**
 * Writes the message of an invalid cell to its meta, as `invalidReason` and `invalidReasonTitle`, and
 * removes both properties when there is no message.
 *
 * @param {object} cellMeta The cell meta.
 * @param {InvalidReason|undefined} reason The message, or `undefined` to remove it.
 */
export function writeInvalidReason(cellMeta: object, reason: InvalidReason | undefined): void {
  if (reason) {
    Reflect.set(cellMeta, 'invalidReason', reason.description);
  } else {
    Reflect.deleteProperty(cellMeta, 'invalidReason');
  }

  if (reason?.title) {
    Reflect.set(cellMeta, 'invalidReasonTitle', reason.title);
  } else {
    Reflect.deleteProperty(cellMeta, 'invalidReasonTitle');
  }
}

/**
 * Reads the message of an invalid cell from its meta.
 *
 * @param {object} cellMeta The cell meta.
 * @returns {InvalidReason|undefined}
 */
export function readInvalidReason(cellMeta: object): InvalidReason | undefined {
  const title: unknown = Reflect.get(cellMeta, 'invalidReasonTitle');
  const description: unknown = Reflect.get(cellMeta, 'invalidReason');

  return readValidationMessage({ title, description });
}

/**
 * The punctuation that already closes a title as a sentence, so no period is added after it.
 */
const SENTENCE_END = /[.!?…:;。！？]$/u;

/**
 * Builds the text a screen reader reads for a validation message: the title as its own sentence, then the message
 * (`Error. Qty must be 1 to 100`). A title that already ends with punctuation gets no second period, and an empty
 * title leaves the message alone.
 *
 * @param {string} title The title.
 * @param {string} description The message.
 * @returns {string}
 */
export function formatReaderText(title: string, description: string): string {
  const trimmedTitle = title.trim();

  if (trimmedTitle === '') {
    return description;
  }

  return `${SENTENCE_END.test(trimmedTitle) ? trimmedTitle : `${trimmedTitle}.`} ${description}`;
}

