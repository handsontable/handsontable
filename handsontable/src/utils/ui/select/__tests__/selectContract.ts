import { createTestContext } from '../../__tests__/testContext';
import type { SelectHandle, SelectOption, SelectOptions } from '../types';

/**
 * What a select variant gives the shared suite.
 */
export interface SelectVariant {
  /**
   * The name shown in the test output.
   */
  name: string;
  /**
   * Creates the select.
   */
  create(options: SelectOptions): SelectHandle;
  /**
   * Chooses an option the way a user does, so `onChange` listeners run.
   */
  chooseAsUser(handle: SelectHandle, value: string): void;
}

const OPTIONS: SelectOption[] = [
  { value: 'eq', label: 'Is equal to' },
  { value: 'neq', label: 'Is not equal to' },
  { value: 'empty', label: 'Is empty', disabled: true },
];

/**
 * The behavior both select variants share. Each variant runs this suite, so a caller can move
 * from one variant to the other without a change.
 *
 * @param {SelectVariant} variant The variant under test.
 */
export function describeSelectContract(variant: SelectVariant): void {
  describe(`select contract: ${variant.name}`, () => {
    const create = (extra: Partial<SelectOptions> = {}) => variant.create({
      ...createTestContext(),
      id: 'select-1',
      label: 'Condition',
      options: OPTIONS,
      ...extra,
    });

    it('returns a field element that holds the control and its label', async() => {
      const { element, control } = create();
      const label = element.querySelector('label')!;

      expect(element.contains(control)).toBe(true);
      expect(control.id).toBe('select-1');
      expect(label.htmlFor).toBe('select-1');
      expect(label.textContent).toBe('Condition');
    });

    it('starts with the given value', async() => {
      expect(create({ value: 'neq' }).getValue()).toBe('neq');
    });

    it('reads back a value set from code and does not run onChange for it', async() => {
      const select = create();
      const callback = jest.fn();

      select.onChange(callback);
      select.setValue('neq');

      expect(select.getValue()).toBe('neq');
      expect(callback).not.toHaveBeenCalled();
    });

    it('runs onChange with the new value for a choice the user made', async() => {
      const select = create();
      const callback = jest.fn();

      select.onChange(callback);
      variant.chooseAsUser(select, 'neq');

      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenCalledWith('neq');
      expect(select.getValue()).toBe('neq');
    });

    it('keeps the value when the new options still hold it', async() => {
      const select = create({ value: 'neq' });

      select.setOptions([{ value: 'gt', label: 'Greater than' }, { value: 'neq', label: 'Is not equal to' }]);

      expect(select.getValue()).toBe('neq');
    });

    it('enables and disables the control', async() => {
      const select = create({ disabled: true });

      expect(select.control.disabled).toBe(true);

      select.setDisabled(false);

      expect(select.control.disabled).toBe(false);
    });

    it('stops running onChange and removes its element on destroy()', async() => {
      const select = create();
      const callback = jest.fn();
      const host = document.createElement('div');

      host.appendChild(select.element);
      select.onChange(callback);
      select.destroy();
      variant.chooseAsUser(select, 'neq');

      expect(callback).not.toHaveBeenCalled();
      expect(host.childElementCount).toBe(0);
    });
  });
}
