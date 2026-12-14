import { createField } from '../controls/field';
import { createControlIcon, joinClassNames, setControlDisabled } from '../controls/state';
import type { NativeSelectHandle, SelectOption, SelectOptions } from './types';

/**
 * The classes of the arrow icon in a native select's box. A surface that keeps the arrow in step
 * with the theme through `syncIcon()` passes them back, because a re-sync rewrites the icon's
 * classes.
 *
 * @type {string}
 */
export const SELECT_ARROW_ICON_CLASS_NAME = 'ht-field__icon ht-field__icon--end';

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

  // The select hides its own arrow (`appearance: none`), so the theme's icon stands in for it: the
  // one the page size select of the pagination bar has. The box carries the fill, because a
  // `select` leaves its rounded corners unfilled.
  field.controlBox.classList.add('ht-field__control--select');
  field.controlBox.appendChild(
    createControlIcon(options, 'arrowDown', { className: SELECT_ARROW_ICON_CLASS_NAME })
  );

  /**
   * Disables or enables the select, and mirrors the state on its box: the box paints the fill and
   * holds the arrow, and a stylesheet cannot read the select's state from there.
   *
   * @param {boolean} state `true` to disable.
   */
  const setDisabled = (state: boolean) => {
    setControlDisabled(select, state, disabledModel);
    field.controlBox.toggleAttribute('data-ht-disabled', state);
  };

  setDisabled(disabled);

  const removeChangeListener = eventManager.addEventListener(select, 'change', () => {
    listeners.forEach(listener => listener(select.value));
  });

  return {
    element: field.element,
    control: select,
    label: field.label,
    controlBox: field.controlBox,
    setDisabled,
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
