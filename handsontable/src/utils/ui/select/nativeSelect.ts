import { createField } from '../controls/field';
import { joinClassNames, setControlDisabled } from '../controls/state';
import type { NativeSelectHandle, SelectOption, SelectOptions } from './types';

/**
 * Creates a labeled native `select`. The browser supplies the keyboard, the popup, type-ahead,
 * and the picker of a touch device.
 *
 * @param {SelectOptions} options The select options.
 * @returns {NativeSelectHandle}
 */
export function createNativeSelect(options: SelectOptions): NativeSelectHandle {
  const {
    rootDocument, eventManager, ariaTags, id, label, hideLabel, className, value, disabled = false,
  } = options;
  const select = rootDocument.createElement('select');
  const listeners: ((value: string) => void)[] = [];
  const disabledModel = { ariaTags };

  const setOptions = (items: SelectOption[]) => {
    const previous = select.value;

    select.replaceChildren(...items.map((item) => {
      const option = rootDocument.createElement('option');

      option.value = item.value;
      option.textContent = item.label;
      option.disabled = item.disabled === true;

      return option;
    }));

    if (items.some(item => item.value === previous)) {
      select.value = previous;
    }
  };

  select.className = joinClassNames('ht-select', className);
  setOptions(options.options);

  if (value !== undefined) {
    select.value = value;
  }

  const field = createField(select, { rootDocument, ariaTags, id, label, hideLabel });

  setControlDisabled(select, disabled, disabledModel);

  const removeChangeListener = eventManager.addEventListener(select, 'change', () => {
    listeners.forEach(listener => listener(select.value));
  });

  return {
    element: field.element,
    control: select,
    setDisabled: state => setControlDisabled(select, state, disabledModel),
    focus: () => select.focus(),
    getValue: () => select.value,
    setValue: (next) => {
      select.value = next;
    },
    setOptions,
    onChange: (callback) => {
      listeners.push(callback);
    },
    destroy: () => {
      removeChangeListener();
      listeners.length = 0;
      field.element.remove();
    },
  };
}
