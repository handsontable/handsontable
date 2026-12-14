import { createControlIcon, joinClassNames, setControlDisabled } from './state';
import type { RadioGroupHandle, RadioGroupOptions } from './types';

const BLOCK = 'ht-radio-group';
const ITEM = 'ht-radio';

/**
 * Creates a radio group: a `fieldset` named by its `legend`, with one labeled radio per choice.
 *
 * The inputs share one `name`, so the browser moves between them with the arrow keys and keeps
 * one Tab stop for the group. Callers listen for `change` on the group element.
 *
 * @param {RadioGroupOptions} options The group options.
 * @returns {RadioGroupHandle}
 */
export function createRadioGroup(options: RadioGroupOptions): RadioGroupHandle {
  const { rootDocument, ariaTags, name, legend, hideLegend = false, className, value, disabled = false } = options;
  const element = rootDocument.createElement('fieldset');
  const legendElement = rootDocument.createElement('legend');
  const inputs: HTMLInputElement[] = [];
  const disabledModel = { ariaTags };

  element.className = joinClassNames(BLOCK, className);
  legendElement.className = hideLegend ? `${BLOCK}__legend ${BLOCK}__legend--hidden` : `${BLOCK}__legend`;
  legendElement.textContent = legend;
  element.appendChild(legendElement);

  options.options.forEach((option) => {
    const label = rootDocument.createElement('label');
    const input = rootDocument.createElement('input');
    const text = rootDocument.createElement('span');

    label.className = ITEM;
    input.type = 'radio';
    input.className = `${ITEM}__input`;
    input.name = name;
    input.value = option.value;
    input.checked = option.value === value;
    text.className = `${ITEM}__label`;
    text.textContent = option.label;

    label.appendChild(input);
    label.appendChild(createControlIcon(options, 'radio'));
    label.appendChild(text);
    element.appendChild(label);
    inputs.push(input);
  });

  setControlDisabled(element, disabled, disabledModel);

  return {
    element,
    control: element,
    setDisabled: state => setControlDisabled(element, state, disabledModel),
    focus: () => (inputs.find(input => input.checked) ?? inputs[0])?.focus(),
    destroy: () => element.remove(),
    getValue: () => inputs.find(input => input.checked)?.value ?? null,
    setValue: (next) => {
      inputs.forEach((input) => {
        input.checked = input.value === next;
      });
    },
  };
}
