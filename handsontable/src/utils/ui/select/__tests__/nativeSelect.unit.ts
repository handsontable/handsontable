import { createTestContext } from '../../__tests__/testContext';
import { createNativeSelect } from '../nativeSelect';
import { describeSelectContract } from './selectContract';

describeSelectContract({
  name: 'native',
  create: options => createNativeSelect(options),
  // A browser picks no disabled option and fires no change for the option already chosen.
  chooseAsUser: (handle, value) => {
    const select = handle.control as HTMLSelectElement;
    const option = Array.from(select.options).find(item => item.value === value);

    if (!option || option.disabled || select.value === value) {
      return;
    }

    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  },
});

describe('createNativeSelect', () => {
  const create = (context = createTestContext()) => createNativeSelect({
    ...context,
    id: 'native-1',
    label: 'Rows per page',
    className: 'legacy',
    options: [
      { value: '10', label: 'Ten' },
      { value: '20', label: 'Twenty', disabled: true },
    ],
  });

  it('puts the select in a box marked for a select, with the arrow icon after it', async() => {
    const { control, element } = create();
    const box = control.parentElement as HTMLElement;
    const icon = control.nextElementSibling as HTMLElement;

    // The stylesheet fills the box, not the select, and draws the arrow the select hides.
    expect(box.className).toBe('ht-field__control ht-field__control--select');
    expect(box.parentElement).toBe(element);
    expect(Array.from(box.children)).toEqual([control, icon]);
    expect(icon.classList.contains('ht-icon')).toBe(true);
    expect(icon.classList.contains('ht-field__icon')).toBe(true);
    expect(icon.classList.contains('ht-field__icon--end')).toBe(true);
    expect(icon.getAttribute('aria-hidden')).toBe('true');
  });

  it('mirrors the disabled state on the box, which paints the fill and holds the arrow', async() => {
    const handle = create();
    const box = handle.control.parentElement as HTMLElement;

    expect(box.hasAttribute('data-ht-disabled')).toBe(false);

    handle.setDisabled(true);

    expect(handle.control.disabled).toBe(true);
    expect(box.hasAttribute('data-ht-disabled')).toBe(true);

    handle.setDisabled(false);

    expect(box.hasAttribute('data-ht-disabled')).toBe(false);

    const disabled = createNativeSelect({
      ...createTestContext(), id: 'native-2', label: 'Rows per page', disabled: true, options: [],
    });

    expect((disabled.control.parentElement as HTMLElement).hasAttribute('data-ht-disabled')).toBe(true);
  });

  it('builds a native select with one option element per choice', async() => {
    const { control } = create();
    const options = Array.from(control.options);

    expect(control.tagName).toBe('SELECT');
    expect(control.className).toBe('ht-select legacy');
    expect(control.hasAttribute('role')).toBe(false);
    expect(options.map(option => option.value)).toEqual(['10', '20']);
    expect(options.map(option => option.textContent)).toEqual(['Ten', 'Twenty']);
    expect(options.map(option => option.disabled)).toEqual([false, true]);
  });

  it('shows option text as text, never as markup', async() => {
    const select = create();

    select.setOptions([{ value: 'x', label: '<b>bold</b>' }]);

    expect(select.control.options[0].textContent).toBe('<b>bold</b>');
    expect(select.control.querySelector('b')).toBe(null);
  });

  it('stops running onChange once the context event manager is cleared', async() => {
    const context = createTestContext();
    const select = create(context);
    const callback = jest.fn();

    select.onChange(callback);
    context.eventManager.clear();
    select.control.dispatchEvent(new Event('change', { bubbles: true }));

    expect(callback).not.toHaveBeenCalled();
  });
});
