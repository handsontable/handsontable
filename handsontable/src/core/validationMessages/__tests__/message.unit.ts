import {
  formatReaderText,
  readInvalidReason,
  readValidationMessage,
  resolveValidationMessage,
  writeInvalidReason,
} from '../message';

describe('validation message', () => {
  describe('readValidationMessage', () => {
    it('reads a string as the description', () => {
      expect(readValidationMessage('Enter a number')).toEqual({ description: 'Enter a number' });
    });

    it('reads an object with a description and a title', () => {
      expect(readValidationMessage({ title: 'Quantity', description: 'Enter a number' }))
        .toEqual({ title: 'Quantity', description: 'Enter a number' });
    });

    it('drops an empty or missing title, and a title that is not a string', () => {
      expect(readValidationMessage({ title: '', description: 'Enter a number' }))
        .toEqual({ description: 'Enter a number' });
      expect(readValidationMessage({ description: 'Enter a number' })).toEqual({ description: 'Enter a number' });
      expect(readValidationMessage({ title: 5, description: 'Enter a number' }))
        .toEqual({ description: 'Enter a number' });
    });

    it('reads no message from an empty string, an object without a description, or another value', () => {
      expect(readValidationMessage('')).toBeUndefined();
      expect(readValidationMessage({ title: 'Quantity' })).toBeUndefined();
      expect(readValidationMessage({ title: 'Quantity', description: '' })).toBeUndefined();
      expect(readValidationMessage({ description: 42 })).toBeUndefined();
      expect(readValidationMessage(null)).toBeUndefined();
      expect(readValidationMessage(undefined)).toBeUndefined();
      expect(readValidationMessage(42)).toBeUndefined();
      expect(readValidationMessage(true)).toBeUndefined();
    });
  });

  describe('resolveValidationMessage', () => {
    it('takes the message the validator passed to its callback first', () => {
      expect(resolveValidationMessage('From the validator', 5, { validationMessage: 'From the option' }))
        .toEqual({ description: 'From the validator' });
    });

    it('takes the `validationMessage` option when the validator passed none', () => {
      expect(resolveValidationMessage(undefined, 5, { validationMessage: 'From the option' }))
        .toEqual({ description: 'From the option' });
      expect(resolveValidationMessage(undefined, 5, { validationMessage: { title: 'T', description: 'D' } }))
        .toEqual({ title: 'T', description: 'D' });
    });

    it('takes the option when the validator\'s message is empty', () => {
      expect(resolveValidationMessage({ title: 'Quantity' }, 5, { validationMessage: 'From the option' }))
        .toEqual({ description: 'From the option' });
    });

    it('calls a function option with the value and the cell meta, and reads what it returns', () => {
      const cellProperties = { row: 2, col: 1, validationMessage: jest.fn(() => ({ description: 'Too big' })) };

      expect(resolveValidationMessage(undefined, 500, cellProperties)).toEqual({ description: 'Too big' });
      expect(cellProperties.validationMessage).toHaveBeenCalledWith(500, cellProperties);
    });

    it('does not call a function option when the validator passed a message', () => {
      const validationMessage = jest.fn(() => 'From the option');

      resolveValidationMessage('From the validator', 500, { validationMessage });

      expect(validationMessage).not.toHaveBeenCalled();
    });

    it('reports a function option that throws, and returns no message', () => {
      const failure = new Error('Broken message');
      const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

      try {
        expect(resolveValidationMessage(undefined, 500, {
          validationMessage: () => {
            throw failure;
          },
        })).toBeUndefined();
        expect(consoleError).toHaveBeenCalledTimes(1);
        expect(consoleError.mock.calls[0]).toContain(failure);
      } finally {
        consoleError.mockRestore();
      }
    });

    it('returns no message when neither source has one', () => {
      expect(resolveValidationMessage(undefined, 5, {})).toBeUndefined();
      expect(resolveValidationMessage(undefined, 5, { validationMessage: () => '' })).toBeUndefined();
    });
  });

  describe('writeInvalidReason and readInvalidReason', () => {
    it('writes the description as `invalidReason` and the title as `invalidReasonTitle`', () => {
      const meta: Record<string, unknown> = {};

      writeInvalidReason(meta, { title: 'Quantity', description: 'Enter a number' });

      expect(meta).toEqual({ invalidReason: 'Enter a number', invalidReasonTitle: 'Quantity' });
      expect(readInvalidReason(meta)).toEqual({ title: 'Quantity', description: 'Enter a number' });
    });

    it('removes the title when the next reason has none', () => {
      const meta: Record<string, unknown> = { invalidReason: 'Old', invalidReasonTitle: 'Old title' };

      writeInvalidReason(meta, { description: 'New' });

      expect(meta).toEqual({ invalidReason: 'New' });
    });

    it('removes both properties when there is no reason', () => {
      const meta: Record<string, unknown> = { invalidReason: 'Old', invalidReasonTitle: 'Old title', valid: false };

      writeInvalidReason(meta, undefined);

      expect(meta).toEqual({ valid: false });
      expect(readInvalidReason(meta)).toBeUndefined();
    });
  });

  describe('formatReaderText', () => {
    it('reads the title as its own sentence before the message', () => {
      expect(formatReaderText('Error', 'Qty must be 1 to 100')).toBe('Error. Qty must be 1 to 100');
    });

    it('adds no second period when the title already ends with punctuation', () => {
      expect(formatReaderText('Error.', 'Qty')).toBe('Error. Qty');
      expect(formatReaderText('Check this!', 'Qty')).toBe('Check this! Qty');
      expect(formatReaderText('Why?', 'Qty')).toBe('Why? Qty');
      expect(formatReaderText('Note:', 'Qty')).toBe('Note: Qty');
      expect(formatReaderText('エラー。', 'Qty')).toBe('エラー。 Qty');
    });

    it('reads the message alone when the title is empty', () => {
      expect(formatReaderText('', 'Qty must be 1 to 100')).toBe('Qty must be 1 to 100');
      expect(formatReaderText('  ', 'Qty must be 1 to 100')).toBe('Qty must be 1 to 100');
    });
  });
});
