import EventManager from '../../../../eventManager';
import { createNativeSelect } from '../nativeSelect';
import { describeSelectContract } from './selectContract';

let eventManager: EventManager;

beforeEach(() => {
  eventManager = new EventManager({});
});

afterEach(() => {
  eventManager.destroy();
});

describeSelectContract({
  name: 'native',
  create: options => createNativeSelect(options),
  chooseAsUser: (handle, value) => {
    const select = handle.control as HTMLSelectElement;

    select.value = value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  },
}, () => eventManager);

describe('createNativeSelect', () => {
  const create = () => createNativeSelect({
    rootDocument: document,
    eventManager,
    id: 'native-1',
    label: 'Rows per page',
    className: 'legacy',
    options: [
      { value: '10', label: 'Ten' },
      { value: '20', label: 'Twenty', disabled: true },
    ],
  });

  it('builds a native select with one option element per choice', () => {
    const { control } = create();
    const options = Array.from(control.options);

    expect(control.tagName).toBe('SELECT');
    expect(control.className).toBe('ht-select legacy');
    expect(control.hasAttribute('role')).toBe(false);
    expect(options.map(option => option.value)).toEqual(['10', '20']);
    expect(options.map(option => option.textContent)).toEqual(['Ten', 'Twenty']);
    expect(options.map(option => option.disabled)).toEqual([false, true]);
  });

  it('shows option text as text, never as markup', () => {
    const select = create();

    select.setOptions([{ value: 'x', label: '<b>bold</b>' }]);

    expect(select.control.options[0].textContent).toBe('<b>bold</b>');
    expect(select.control.querySelector('b')).toBe(null);
  });

  it('stops running onChange once the event manager is cleared', () => {
    const select = create();
    const callback = jest.fn();

    select.onChange(callback);
    eventManager.clear();
    select.control.dispatchEvent(new Event('change', { bubbles: true }));

    expect(callback).not.toHaveBeenCalled();
  });
});
