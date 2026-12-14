import { countListeners, createTestContext } from '../../__tests__/testContext';
import { createCheckbox } from '../checkbox';
import { createRadioGroup } from '../radioGroup';

describe('createCheckbox', () => {
  it('builds a native checkbox inside its label, with a hidden icon and no ARIA', async() => {
    const { element, control } = createCheckbox({ ...createTestContext(), label: 'Classic Vest' });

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

  it('names a checkbox without a visible label through aria-label, with ariaTags on or off', async() => {
    [true, false].forEach((ariaTags) => {
      const { control } = createCheckbox({ ...createTestContext({ ariaTags }), ariaLabel: 'Select all rows' });

      expect(control.getAttribute('aria-label')).toBe('Select all rows');
    });
  });

  it('drops the aria-label once a visible label is set', async() => {
    const checkbox = createCheckbox({ ...createTestContext(), ariaLabel: 'Select all rows' });

    checkbox.setLabel('Rows');

    expect(checkbox.control.hasAttribute('aria-label')).toBe(false);
    expect(checkbox.element.textContent).toBe('Rows');
  });

  it('reads and writes the three states', async() => {
    const checkbox = createCheckbox({ ...createTestContext(), label: 'A', checked: 'mixed' });

    expect(checkbox.getChecked()).toBe('mixed');
    expect(checkbox.control.indeterminate).toBe(true);
    expect(checkbox.control.checked).toBe(false);

    checkbox.setChecked(true);

    expect(checkbox.getChecked()).toBe(true);
    expect(checkbox.control.indeterminate).toBe(false);

    checkbox.setChecked(false);

    expect(checkbox.getChecked()).toBe(false);
  });

  it('toggles on a click of its label', async() => {
    const checkbox = createCheckbox({ ...createTestContext(), label: 'A' });

    document.body.appendChild(checkbox.element);
    checkbox.element.querySelector<HTMLElement>('.ht-checkbox__label')!.click();

    expect(checkbox.getChecked()).toBe(true);

    checkbox.element.remove();
  });

  it('uses the native disabled attribute and moves the focus to the input', async() => {
    const checkbox = createCheckbox({ ...createTestContext(), label: 'A', disabled: true });

    expect(checkbox.control.disabled).toBe(true);

    checkbox.setDisabled(false);
    document.body.appendChild(checkbox.element);
    checkbox.focus();

    expect(checkbox.control.disabled).toBe(false);
    expect(document.activeElement).toBe(checkbox.control);

    checkbox.element.remove();
  });

  it('keeps a disabled checkbox focusable with keepFocusable, and mirrors the state in aria-disabled', async() => {
    const checkbox = createCheckbox({ ...createTestContext(), label: 'A', disabled: true, keepFocusable: true });

    expect(checkbox.control.disabled).toBe(false);
    expect(checkbox.control.hasAttribute('data-ht-disabled')).toBe(true);
    expect(checkbox.control.getAttribute('aria-disabled')).toBe('true');

    checkbox.setDisabled(false);

    expect(checkbox.control.hasAttribute('data-ht-disabled')).toBe(false);
    expect(checkbox.control.hasAttribute('aria-disabled')).toBe(false);
  });

  it('keeps the keepFocusable state in data-ht-disabled only, with ariaTags off', async() => {
    const checkbox = createCheckbox({
      ...createTestContext({ ariaTags: false }), label: 'A', disabled: true, keepFocusable: true,
    });

    expect(checkbox.control.disabled).toBe(false);
    expect(checkbox.control.hasAttribute('data-ht-disabled')).toBe(true);
    expect(checkbox.control.hasAttribute('aria-disabled')).toBe(false);
  });

  it('does not toggle a disabled keepFocusable checkbox on a click of the box or its label', async() => {
    const checkbox = createCheckbox({ ...createTestContext(), label: 'A', disabled: true, keepFocusable: true });
    const onChange = jest.fn();

    document.body.appendChild(checkbox.element);
    checkbox.control.addEventListener('change', onChange);

    checkbox.control.click();
    checkbox.element.querySelector<HTMLElement>('.ht-checkbox__label')!.click();

    expect(checkbox.control.checked).toBe(false);
    expect(onChange).not.toHaveBeenCalled();

    checkbox.setDisabled(false);
    checkbox.control.click();

    expect(checkbox.control.checked).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);

    checkbox.destroy();
  });

  it('removes its click listener on destroy', async() => {
    const context = createTestContext();
    const checkbox = createCheckbox({ ...context, label: 'A', disabled: true, keepFocusable: true });

    expect(countListeners(context.eventManager, checkbox.control)).toBe(1);

    checkbox.destroy();

    expect(countListeners(context.eventManager, checkbox.control)).toBe(0);
  });
});

describe('createRadioGroup', () => {
  const options = [
    { value: 'conjunction', label: 'And' },
    { value: 'disjunction', label: 'Or' },
  ];

  it('builds a fieldset named by its legend, with one labeled radio per choice', async() => {
    const { element, control } = createRadioGroup({
      ...createTestContext(), name: 'g1', legend: 'Combine conditions', options, value: 'conjunction',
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

  it('keeps a hidden legend as a legend element', async() => {
    const { element } = createRadioGroup({
      ...createTestContext(), name: 'g2', legend: 'Combine', hideLegend: true, options,
    });
    const legend = element.querySelector('legend')!;

    expect(legend.classList.contains('ht-radio-group__legend--hidden')).toBe(true);
    expect(legend.textContent).toBe('Combine');
  });

  it('reports null when nothing is selected, and reads and writes the value', async() => {
    const group = createRadioGroup({ ...createTestContext(), name: 'g3', legend: 'Combine', options });

    expect(group.getValue()).toBe(null);

    group.setValue('disjunction');

    expect(group.getValue()).toBe('disjunction');
  });

  it('follows a click on a choice label', async() => {
    const group = createRadioGroup({
      ...createTestContext(), name: 'g4', legend: 'Combine', options, value: 'conjunction',
    });

    document.body.appendChild(group.element);
    group.element.querySelectorAll<HTMLElement>('.ht-radio__label')[1].click();

    expect(group.getValue()).toBe('disjunction');

    group.element.remove();
  });

  it('focuses the checked choice, or the first one when none is checked', async() => {
    const group = createRadioGroup({ ...createTestContext(), name: 'g6', legend: 'Combine', options });
    const inputs = group.element.querySelectorAll('input');

    document.body.appendChild(group.element);
    group.focus();

    expect(document.activeElement).toBe(inputs[0]);

    group.setValue('disjunction');
    group.focus();

    expect(document.activeElement).toBe(inputs[1]);

    group.element.remove();
  });

  it('disables every choice through the fieldset', async() => {
    const group = createRadioGroup({
      ...createTestContext(), name: 'g5', legend: 'Combine', options, disabled: true,
    });

    expect(group.element.disabled).toBe(true);
    expect(group.element.querySelector('input')!.matches(':disabled')).toBe(true);

    group.setDisabled(false);

    expect(group.element.disabled).toBe(false);
  });
});
