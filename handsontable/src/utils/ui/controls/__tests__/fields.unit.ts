import { createTestContext } from '../../__tests__/testContext';
import { createField } from '../field';
import { createControlId } from '../ids';
import { createSearchInput, createTextarea, createTextInput } from '../textInput';

const rootDocument = document;

describe('createControlId', () => {
  it('returns a new id on every call, prefixed with the instance guid', async() => {
    const hot = { guid: 'ht_1' };

    expect(createControlId(hot, 'filter')).toBe('ht_1-filter-1');
    expect(createControlId(hot, 'filter')).toBe('ht_1-filter-2');
    expect(createControlId({ guid: 'ht_2' }, 'filter')).toBe('ht_2-filter-1');
  });
});

describe('createField', () => {
  it('wires a real label to the control through for and id', async() => {
    const control = rootDocument.createElement('input');
    const { element, label } = createField(control, { rootDocument, ariaTags: true, id: 'f1', label: 'Value' });

    expect(element.className).toBe('ht-field');
    expect(label.tagName).toBe('LABEL');
    expect(label.htmlFor).toBe('f1');
    expect(label.textContent).toBe('Value');
    expect(control.id).toBe('f1');
    expect(control.labels![0]).toBe(label);
    expect(control.hasAttribute('aria-describedby')).toBe(false);
  });

  it('puts the control in its own box, between the label and the hint and error', async() => {
    const control = rootDocument.createElement('input');
    const field = createField(control, { rootDocument, ariaTags: true, id: 'f9', label: 'Value', hint: 'A hint' });

    field.setInvalid('Wrong');

    // An icon over the control is placed against this box, so nothing else may be inside it.
    expect(field.controlBox.className).toBe('ht-field__control');
    expect(Array.from(field.controlBox.children)).toEqual([control]);
    expect(Array.from(field.element.children).map(child => child.className)).toEqual([
      'ht-field__label', 'ht-field__control', 'ht-field__hint', 'ht-field__error',
    ]);
  });

  it('keeps a hidden label in the DOM as a label element', async() => {
    const control = rootDocument.createElement('input');
    const { label } = createField(control, {
      rootDocument, ariaTags: true, id: 'f2', label: 'Value', hideLabel: true,
    });

    expect(label.tagName).toBe('LABEL');
    expect(label.classList.contains('ht-field__label--hidden')).toBe(true);
    expect(label.hidden).toBe(false);
    expect(control.hasAttribute('aria-label')).toBe(false);
  });

  it('adds the hint to the description of the control', async() => {
    const control = rootDocument.createElement('input');
    const { element } = createField(control, {
      rootDocument, ariaTags: true, id: 'f3', label: 'Value', hint: 'Use a comma',
    });
    const hint = element.querySelector('.ht-field__hint')!;

    expect(hint.id).toBe('f3-hint');
    expect(hint.textContent).toBe('Use a comma');
    expect(control.getAttribute('aria-describedby')).toBe('f3-hint');
  });

  it('marks the control invalid, describes it with the message, and clears both', async() => {
    const control = rootDocument.createElement('input');
    const field = createField(control, { rootDocument, ariaTags: true, id: 'f4', label: 'Value', hint: 'Use a comma' });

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

  it('removes aria-describedby once the error of a field with no hint clears', async() => {
    const control = rootDocument.createElement('input');
    const field = createField(control, { rootDocument, ariaTags: true, id: 'f6', label: 'Value' });

    field.setInvalid('Wrong');

    expect(control.getAttribute('aria-describedby')).toBe('f6-error');

    field.setInvalid(null);

    expect(control.hasAttribute('aria-describedby')).toBe(false);
  });

  it('treats an empty message as no error', async() => {
    const control = rootDocument.createElement('input');
    const field = createField(control, { rootDocument, ariaTags: true, id: 'f7', label: 'Value' });

    field.setInvalid('Wrong');
    field.setInvalid('');

    expect(control.hasAttribute('aria-invalid')).toBe(false);
    expect(control.hasAttribute('aria-describedby')).toBe(false);
    expect(field.element.querySelector('.ht-field__error')).toBe(null);
  });

  it('keeps the label, the hint, and the error description but writes no aria-invalid with ariaTags off', async() => {
    const control = rootDocument.createElement('input');
    const field = createField(control, { rootDocument, ariaTags: false, id: 'f5', label: 'Value', hint: 'Hint' });

    field.setInvalid('Wrong');

    expect(control.labels![0].textContent).toBe('Value');
    expect(control.getAttribute('aria-describedby')).toBe('f5-hint f5-error');
    expect(control.hasAttribute('aria-invalid')).toBe(false);
  });
});

describe('createTextInput', () => {
  it('builds a labeled text input with autocomplete off', async() => {
    const { element, control } = createTextInput({ ...createTestContext(), id: 't1', label: 'Value' });

    expect(element.className).toBe('ht-field');
    expect(control.tagName).toBe('INPUT');
    expect(control.type).toBe('text');
    expect(control.className).toBe('ht-input');
    expect(control.getAttribute('autocomplete')).toBe('off');
    expect(control.labels![0].textContent).toBe('Value');
  });

  it('returns the label and the control box, for a surface that renames the control on every open', async() => {
    const input = createTextInput({ ...createTestContext(), id: 't4', label: '', hideLabel: true });

    expect(input.label).toBe(input.control.labels![0]);
    expect(input.label.className).toBe('ht-field__label ht-field__label--hidden');
    expect(input.controlBox).toBe(input.control.parentElement);
    expect(input.controlBox.className).toBe('ht-field__control');

    input.label.textContent = 'Header name';

    expect(input.control.labels![0].textContent).toBe('Header name');
  });

  it('applies the type, value, placeholder, autocomplete, and class name options', async() => {
    const { control } = createTextInput({
      ...createTestContext(),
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

  it('reads and writes the value, the disabled state, the invalid state, and the focus', async() => {
    const input = createTextInput({ ...createTestContext(), id: 't3', label: 'Value', disabled: true });

    expect(input.control.disabled).toBe(true);

    input.setDisabled(false);
    input.setValue('abc');
    input.setInvalid('Wrong');
    document.body.appendChild(input.element);
    input.focus();

    expect(input.control.disabled).toBe(false);
    expect(input.getValue()).toBe('abc');
    expect(input.control.getAttribute('aria-invalid')).toBe('true');
    expect(input.control.getAttribute('aria-describedby')).toBe('t3-error');
    expect(document.activeElement).toBe(input.control);

    input.element.remove();
  });
});

describe('createSearchInput', () => {
  it('builds a search input with a hidden icon before it and a real label', async() => {
    const { element, control } = createSearchInput({
      ...createTestContext(), id: 's1', label: 'Search', hideLabel: true,
    });
    const icon = control.previousElementSibling!;

    expect(control.type).toBe('search');
    expect(control.classList.contains('ht-input')).toBe(true);
    expect(control.classList.contains('ht-input--search')).toBe(true);
    expect(icon.tagName).toBe('I');
    expect(icon.getAttribute('aria-hidden')).toBe('true');
    expect(icon.classList.contains('ht-field__icon')).toBe(true);
    // The icon shares the control's box, so it is centered on the input and not on the field.
    expect(icon.parentElement!.className).toBe('ht-field__control');
    expect(icon.parentElement).toBe(control.parentElement);
    expect(element.querySelector('label')!.textContent).toBe('Search');
  });
});

describe('createTextarea', () => {
  it('builds a labeled textarea with the value handle', async() => {
    const textarea = createTextarea({
      ...createTestContext(), id: 'a1', label: 'Comment', value: 'x', placeholder: 'Type',
    });

    expect(textarea.control.tagName).toBe('TEXTAREA');
    expect(textarea.control.className).toBe('ht-textarea');
    expect(textarea.control.labels![0].textContent).toBe('Comment');
    expect(textarea.control.placeholder).toBe('Type');
    expect(textarea.getValue()).toBe('x');

    textarea.setValue('y');

    expect(textarea.control.value).toBe('y');
    expect(textarea.label).toBe(textarea.control.labels![0]);
    expect(textarea.controlBox).toBe(textarea.control.parentElement);
  });
});
