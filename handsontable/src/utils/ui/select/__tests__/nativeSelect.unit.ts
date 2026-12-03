import { createTestContext } from '../../__tests__/testContext';
import { createNativeSelect } from '../nativeSelect';
import { describeSelectContract } from './selectContract';

describeSelectContract({
  name: 'native',
  create: options => createNativeSelect(options),
  chooseAsUser: (handle, value) => {
    const select = handle.control as HTMLSelectElement;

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
