import { createCheckbox } from '../checkbox';
import { createRadioGroup } from '../radioGroup';

const rootDocument = document;

describe('createCheckbox', () => {
  it('builds a native checkbox inside its label, with a hidden icon and no ARIA', () => {
    const { element, control } = createCheckbox({ rootDocument, label: 'Classic Vest' });

    expect(element.tagName).toBe('LABEL');
    expect(element.className).toBe('ht-checkbox');
    expect(control.type).toBe('checkbox');
    expect(control.hasAttribute('role')).toBe(false);
    expect(control.hasAttribute('aria-checked')).toBe(false);
    expect(control.hasAttribute('aria-label')).toBe(false);
    expect(control.labels![0]).toBe(element);
    expect(element.querySelector('i')!.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelector('.ht-checkbox__label')!.textContent).toBe('Classic Vest');
  });

  it('names a checkbox without a visible label through aria-label', () => {
    const { control } = createCheckbox({ rootDocument, ariaLabel: 'Select all rows' });

    expect(control.getAttribute('aria-label')).toBe('Select all rows');
  });

  it('ignores ariaLabel when a visible label is set', () => {
    const { control } = createCheckbox({ rootDocument, label: 'Rows', ariaLabel: 'Select all rows' });

    expect(control.hasAttribute('aria-label')).toBe(false);
  });

  it('drops the aria-label once a visible label is set', () => {
    const checkbox = createCheckbox({ rootDocument, ariaLabel: 'Select all rows' });

    checkbox.setLabel('Rows');

    expect(checkbox.control.hasAttribute('aria-label')).toBe(false);
    expect(checkbox.element.textContent).toBe('Rows');
  });

  it('reads and writes the three states', () => {
    const checkbox = createCheckbox({ rootDocument, label: 'A', checked: 'mixed' });

    expect(checkbox.getChecked()).toBe('mixed');
    expect(checkbox.control.indeterminate).toBe(true);
    expect(checkbox.control.checked).toBe(false);

    checkbox.setChecked(true);

    expect(checkbox.getChecked()).toBe(true);
    expect(checkbox.control.indeterminate).toBe(false);

    checkbox.setChecked(false);

    expect(checkbox.getChecked()).toBe(false);
  });

  it('toggles on a click of its label', () => {
    const checkbox = createCheckbox({ rootDocument, label: 'A' });

    rootDocument.body.appendChild(checkbox.element);
    checkbox.element.querySelector<HTMLElement>('.ht-checkbox__label')!.click();

    expect(checkbox.getChecked()).toBe(true);

    checkbox.element.remove();
  });

  it('uses the native disabled attribute', () => {
    const checkbox = createCheckbox({ rootDocument, label: 'A', disabled: true });

    expect(checkbox.control.disabled).toBe(true);

    checkbox.setDisabled(false);

    expect(checkbox.control.disabled).toBe(false);
  });
});

describe('createRadioGroup', () => {
  const options = [
    { value: 'conjunction', label: 'And' },
    { value: 'disjunction', label: 'Or' },
  ];

  it('builds a fieldset named by its legend, with one labeled radio per choice', () => {
    const { element, control } = createRadioGroup({
      rootDocument, name: 'g1', legend: 'Combine conditions', options, value: 'conjunction',
    });
    const inputs = Array.from(element.querySelectorAll('input'));

    expect(element).toBe(control);
    expect(element.tagName).toBe('FIELDSET');
    expect(element.firstElementChild!.tagName).toBe('LEGEND');
    expect(element.firstElementChild!.textContent).toBe('Combine conditions');
    expect(inputs.map(input => input.type)).toEqual(['radio', 'radio']);
    expect(inputs.map(input => input.name)).toEqual(['g1', 'g1']);
    expect(inputs.map(input => input.value)).toEqual(['conjunction', 'disjunction']);
    expect(inputs.map(input => input.labels![0].textContent)).toEqual(['And', 'Or']);
    expect(inputs.map(input => input.checked)).toEqual([true, false]);
    expect(element.hasAttribute('role')).toBe(false);
  });

  it('keeps a hidden legend as a legend element', () => {
    const { element } = createRadioGroup({ rootDocument, name: 'g2', legend: 'Combine', hideLegend: true, options });
    const legend = element.querySelector('legend')!;

    expect(legend.classList.contains('ht-radio-group__legend--hidden')).toBe(true);
    expect(legend.textContent).toBe('Combine');
  });

  it('reports null when nothing is selected, and reads and writes the value', () => {
    const group = createRadioGroup({ rootDocument, name: 'g3', legend: 'Combine', options });

    expect(group.getValue()).toBe(null);

    group.setValue('disjunction');

    expect(group.getValue()).toBe('disjunction');
  });

  it('follows a click on a choice label', () => {
    const group = createRadioGroup({ rootDocument, name: 'g4', legend: 'Combine', options, value: 'conjunction' });

    rootDocument.body.appendChild(group.element);
    group.element.querySelectorAll<HTMLElement>('.ht-radio__label')[1].click();

    expect(group.getValue()).toBe('disjunction');

    group.element.remove();
  });

  it('disables every choice through the fieldset', () => {
    const group = createRadioGroup({ rootDocument, name: 'g5', legend: 'Combine', options, disabled: true });

    expect(group.element.disabled).toBe(true);
    expect(group.element.querySelector('input')!.matches(':disabled')).toBe(true);

    group.setDisabled(false);

    expect(group.element.disabled).toBe(false);
  });
});
