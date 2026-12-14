import { countListeners, createTestContext } from '../../__tests__/testContext';
import type { UiContext } from '../../types';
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
   * Chooses an option the way a user does, so `onChange` listeners run. A harness follows the
   * browser: it does nothing for a disabled option, and fires no change for the option already
   * chosen.
   */
  chooseAsUser(handle: SelectHandle, value: string): void;
  /**
   * Whether the control is disabled. The native variant reads the `disabled` property; the list variant, whose
   * control is a `div`, reads its state attribute.
   */
  isDisabled?(control: HTMLElement): boolean;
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
    let context: UiContext;

    beforeEach(() => {
      context = createTestContext();
    });

    const create = (extra: Partial<SelectOptions> = {}) => variant.create({
      ...context,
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

    it('exposes its label and the box around the control', async() => {
      const { element, control, label, controlBox } = create();

      expect(label).toBe(element.querySelector('label'));
      expect(controlBox.classList.contains('ht-field__control')).toBe(true);
      expect(controlBox.parentElement).toBe(element);
      expect(controlBox.contains(control)).toBe(true);
    });

    it('starts with the given value', async() => {
      expect(create({ value: 'neq' }).getValue()).toBe('neq');
    });

    it('starts with the first enabled option when no value is given', async() => {
      expect(create().getValue()).toBe('eq');
    });

    it('reads back a value set from code and does not run onChange for it', async() => {
      const select = create();
      const callback = jest.fn();

      select.onChange(callback);
      select.setValue('neq');

      expect(select.getValue()).toBe('neq');
      expect(callback).not.toHaveBeenCalled();
    });

    it('has no value after setValue() with a value no option holds', async() => {
      const select = create();

      select.setValue('missing');

      expect(select.getValue()).toBe('');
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

    it('keeps the value when the user chooses a disabled option', async() => {
      const select = create();
      const callback = jest.fn();

      select.onChange(callback);
      variant.chooseAsUser(select, 'empty');

      expect(select.getValue()).toBe('eq');
      expect(callback).not.toHaveBeenCalled();
    });

    it('keeps the value when the new options still hold it', async() => {
      const select = create({ value: 'neq' });

      select.setOptions([{ value: 'gt', label: 'Greater than' }, { value: 'neq', label: 'Is not equal to' }]);

      expect(select.getValue()).toBe('neq');
    });

    it('moves to the first enabled option without onChange when the new options drop the value', async() => {
      const select = create({ value: 'neq' });
      const callback = jest.fn();

      select.onChange(callback);
      select.setOptions([
        { value: 'off', label: 'Off', disabled: true },
        { value: 'gt', label: 'Greater than' },
        { value: 'lt', label: 'Less than' },
      ]);

      expect(select.getValue()).toBe('gt');
      expect(callback).not.toHaveBeenCalled();
    });

    it('enables and disables the control', async() => {
      const select = create({ disabled: true });

      const isDisabled = variant.isDisabled ?? ((control: HTMLElement) => (control as HTMLSelectElement).disabled);

      expect(isDisabled(select.control)).toBe(true);

      select.setDisabled(false);

      expect(isDisabled(select.control)).toBe(false);
    });

    it('moves the focus to the control', async() => {
      const select = create();

      document.body.appendChild(select.element);
      select.focus();

      expect(document.activeElement).toBe(select.control);

      select.element.remove();
    });

    it('writes no role and no ARIA state on the control with ariaTags off', async() => {
      context = createTestContext({ ariaTags: false });

      const select = create();

      expect(select.control.hasAttribute('role')).toBe(false);
      expect(Array.from(select.control.attributes).filter(({ name }) => name.startsWith('aria-'))).toEqual([]);
      expect(select.element.querySelector('label')!.textContent).toBe('Condition');
    });

    it('removes its listeners and its element on destroy()', async() => {
      const select = create();
      const callback = jest.fn();
      const host = document.createElement('div');

      host.appendChild(select.element);
      select.onChange(callback);

      expect(countListeners(context.eventManager, select.control)).toBeGreaterThan(0);

      select.destroy();

      expect(countListeners(context.eventManager, select.control)).toBe(0);
      expect(host.childElementCount).toBe(0);
    });
  });
}
