import { A11Y_DESCRIBED_BY, A11Y_INVALID } from '../../../helpers/a11y';
import type { FieldHandle, FieldOptions } from './types';

const [DESCRIBED_BY] = A11Y_DESCRIBED_BY('');
const [INVALID, INVALID_VALUE] = A11Y_INVALID();

const BLOCK = 'ht-field';

/**
 * Adds an id to, or removes it from, the `aria-describedby` list of a control.
 *
 * @param {HTMLElement} control The native control.
 * @param {string} id The id of the describing element.
 * @param {boolean} present Whether the id belongs on the list.
 */
function toggleDescribedBy(control: HTMLElement, id: string, present: boolean): void {
  const ids = (control.getAttribute(DESCRIBED_BY) ?? '').split(' ').filter(item => item && item !== id);

  if (present) {
    ids.push(id);
  }

  if (ids.length > 0) {
    control.setAttribute(DESCRIBED_BY, ids.join(' '));
  } else {
    control.removeAttribute(DESCRIBED_BY);
  }
}

/**
 * Wraps a control in a labeled field and wires `for`, `id`, and `aria-describedby`.
 *
 * The label is a real `label` element in every case. `hideLabel` hides it visually and keeps it
 * in the accessibility tree. The label and the description are names, so they are written with
 * `ariaTags` off too.
 *
 * @param {HTMLElement} control The native control.
 * @param {FieldOptions} options The field options.
 * @returns {FieldHandle}
 */
export function createField(control: HTMLElement, options: FieldOptions): FieldHandle {
  const { rootDocument, ariaTags, id, label, hideLabel = false, hint } = options;
  const element = rootDocument.createElement('div');
  const labelElement = rootDocument.createElement('label');
  const controlBox = rootDocument.createElement('div');
  const errorId = `${id}-error`;
  let errorElement: HTMLSpanElement | null = null;

  element.className = BLOCK;
  labelElement.className = hideLabel ? `${BLOCK}__label ${BLOCK}__label--hidden` : `${BLOCK}__label`;
  labelElement.htmlFor = id;
  labelElement.textContent = label;
  control.id = id;

  controlBox.className = `${BLOCK}__control`;
  controlBox.appendChild(control);
  element.appendChild(labelElement);
  element.appendChild(controlBox);

  if (hint !== undefined) {
    const hintElement = rootDocument.createElement('span');

    hintElement.className = `${BLOCK}__hint`;
    hintElement.id = `${id}-hint`;
    hintElement.textContent = hint;
    element.appendChild(hintElement);
    toggleDescribedBy(control, hintElement.id, true);
  }

  return {
    element,
    label: labelElement,
    controlBox,
    setInvalid: (message) => {
      if (message === null || message === '') {
        control.removeAttribute(INVALID);
        toggleDescribedBy(control, errorId, false);
        errorElement?.remove();
        errorElement = null;

        return;
      }

      if (!errorElement) {
        errorElement = rootDocument.createElement('span');
        errorElement.className = `${BLOCK}__error`;
        errorElement.id = errorId;
        element.appendChild(errorElement);
      }

      errorElement.textContent = message;
      toggleDescribedBy(control, errorId, true);

      if (ariaTags) {
        control.setAttribute(INVALID, INVALID_VALUE);
      }
    },
  };
}
