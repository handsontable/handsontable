import { createField } from '../field';
import { createControlId } from '../ids';
import { createSearchInput, createTextarea, createTextInput } from '../textInput';

const rootDocument = document;

describe('createControlId', () => {
  it('returns a new id on every call, prefixed with the instance guid', () => {
    const hot = { guid: 'ht_1' };

    expect(createControlId(hot, 'filter')).toBe('ht_1-filter-1');
    expect(createControlId(hot, 'filter')).toBe('ht_1-filter-2');
    expect(createControlId({ guid: 'ht_2' }, 'filter')).toBe('ht_2-filter-1');
  });
});

describe('createField', () => {
  it('wires a real label to the control through for and id', () => {
    const control = rootDocument.createElement('input');
    const { element, label } = createField(control, { rootDocument, id: 'f1', label: 'Value' });

    expect(element.className).toBe('ht-field');
    expect(label.tagName).toBe('LABEL');
    expect(label.htmlFor).toBe('f1');
    expect(label.textContent).toBe('Value');
    expect(control.id).toBe('f1');
    expect(control.labels![0]).toBe(label);
    expect(control.hasAttribute('aria-describedby')).toBe(false);
  });

  it('keeps a hidden label in the DOM as a label element', () => {
    const control = rootDocument.createElement('input');
    const { label } = createField(control, { rootDocument, id: 'f2', label: 'Value', hideLabel: true });

    expect(label.tagName).toBe('LABEL');
    expect(label.classList.contains('ht-field__label--hidden')).toBe(true);
    expect(label.hidden).toBe(false);
    expect(control.hasAttribute('aria-label')).toBe(false);
  });

  it('adds the hint to the description of the control', () => {
    const control = rootDocument.createElement('input');
    const { element } = createField(control, { rootDocument, id: 'f3', label: 'Value', hint: 'Use a comma' });
    const hint = element.querySelector('.ht-field__hint')!;

    expect(hint.id).toBe('f3-hint');
    expect(hint.textContent).toBe('Use a comma');
    expect(control.getAttribute('aria-describedby')).toBe('f3-hint');
  });

  it('marks the control invalid, describes it with the message, and clears both', () => {
    const control = rootDocument.createElement('input');
    const field = createField(control, { rootDocument, id: 'f4', label: 'Value', hint: 'Use a comma' });

    field.setInvalid('Not a number');
    field.setInvalid('Still not a number');

    expect(control.getAttribute('aria-invalid')).toBe('true');
    expect(control.getAttribute('aria-describedby')).toBe('f4-hint f4-error');
    expect(field.element.querySelectorAll('.ht-field__error').length).toBe(1);
    expect(field.element.querySelector('.ht-field__error')!.textContent).toBe('Still not a number');

    field.setInvalid(null);

    expect(control.hasAttribute('aria-invalid')).toBe(false);
    expect(control.getAttribute('aria-describedby')).toBe('f4-hint');
    expect(field.element.querySelector('.ht-field__error')).toBe(null);
  });
});

describe('createTextInput', () => {
  it('builds a labeled text input with autocomplete off', () => {
    const { element, control } = createTextInput({ rootDocument, id: 't1', label: 'Value' });

    expect(element.className).toBe('ht-field');
    expect(control.tagName).toBe('INPUT');
    expect(control.type).toBe('text');
    expect(control.className).toBe('ht-input');
    expect(control.getAttribute('autocomplete')).toBe('off');
    expect(control.labels![0].textContent).toBe('Value');
  });

  it('applies the type, value, placeholder, autocomplete, and class name options', () => {
    const { control } = createTextInput({
      rootDocument,
      id: 't2',
      label: 'Date',
      type: 'date',
      value: '2026-01-02',
      placeholder: 'Pick',
      autocomplete: 'on',
      className: 'legacy',
    });

    expect(control.type).toBe('date');
    expect(control.value).toBe('2026-01-02');
    expect(control.placeholder).toBe('Pick');
    expect(control.getAttribute('autocomplete')).toBe('on');
    expect(control.className).toBe('ht-input legacy');
  });

  it('reads and writes the value, the disabled state, and the invalid state', () => {
    const input = createTextInput({ rootDocument, id: 't3', label: 'Value', disabled: true });

    expect(input.control.disabled).toBe(true);

    input.setDisabled(false);
    input.setValue('abc');
    input.setInvalid('Wrong');

    expect(input.control.disabled).toBe(false);
    expect(input.getValue()).toBe('abc');
    expect(input.control.getAttribute('aria-invalid')).toBe('true');
    expect(input.control.getAttribute('aria-describedby')).toBe('t3-error');
  });
});

describe('createSearchInput', () => {
  it('builds a search input with a hidden icon before it and a real label', () => {
    const { element, control } = createSearchInput({ rootDocument, id: 's1', label: 'Search', hideLabel: true });
    const icon = control.previousElementSibling!;

    expect(control.type).toBe('search');
    expect(control.classList.contains('ht-input')).toBe(true);
    expect(icon.tagName).toBe('I');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('label')!.textContent).toBe('Search');
  });
});

describe('createTextarea', () => {
  it('builds a labeled textarea with the value handle', () => {
    const textarea = createTextarea({ rootDocument, id: 'a1', label: 'Comment', value: 'x' });

    expect(textarea.control.tagName).toBe('TEXTAREA');
    expect(textarea.control.className).toBe('ht-textarea');
    expect(textarea.control.labels![0].textContent).toBe('Comment');
    expect(textarea.getValue()).toBe('x');

    textarea.setValue('y');

    expect(textarea.control.value).toBe('y');
  });
});
