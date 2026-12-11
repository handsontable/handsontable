import { OpeningText } from '../openingText';

describe('OpeningText', () => {
  it('should hold the text the editor was seeded with', () => {
    const openingText = new OpeningText();

    openingText.noteValue('Alice', 'Alice');
    openingText.capture('Alice');

    expect(openingText.isHeld('Alice')).toBe(true);
    expect(openingText.isHeldLossy('Alice')).toBe(false);
  });

  it('should not hold the text once the user changed it', () => {
    const openingText = new OpeningText();

    openingText.noteValue('Alice', 'Alice');
    openingText.capture('Alice');

    expect(openingText.isHeld('Alicia')).toBe(false);
    expect(openingText.isHeld('')).toBe(false);
  });

  it('should hold nothing before the opening text is captured', () => {
    const openingText = new OpeningText();

    expect(openingText.isHeld('')).toBe(false);
    expect(openingText.isHeld('Alice')).toBe(false);
    expect(openingText.isHeldLossy('')).toBe(false);
  });

  it('should not count an empty opening text as held, but count it as held when it is lossy', () => {
    const openingText = new OpeningText();

    // A value made of line breaks only opens as an empty single-line field.
    openingText.noteValue('\n\n', '');
    openingText.capture('');

    expect(openingText.isHeld('')).toBe(false);
    expect(openingText.isHeldLossy('')).toBe(true);
  });

  it('should hold a lossy opening text only while the input still has it', () => {
    const openingText = new OpeningText();

    openingText.noteValue('A\nB', 'AB');
    openingText.capture('AB');

    expect(openingText.isHeld('AB')).toBe(true);
    expect(openingText.isHeldLossy('AB')).toBe(true);
    expect(openingText.isHeldLossy('ABC')).toBe(false);
  });

  it('should compare the given value as a string when noting whether the input dropped part of it', () => {
    const openingText = new OpeningText();

    openingText.noteValue(42, '42');
    openingText.capture('42');

    expect(openingText.isHeldLossy('42')).toBe(false);

    openingText.noteValue(null, '');
    openingText.capture('');

    expect(openingText.isHeldLossy('')).toBe(false);
  });

  it('should take the text the input holds again on reseed', () => {
    const openingText = new OpeningText();

    openingText.noteValue('Alice', 'Alice');
    openingText.capture('Alice');
    openingText.noteValue('Bob', 'Bob');
    openingText.reseed('Bob');

    expect(openingText.isHeld('Alice')).toBe(false);
    expect(openingText.isHeld('Bob')).toBe(true);
  });

  it('should take the lossiness of the last value on reseed', () => {
    const openingText = new OpeningText();

    openingText.noteValue('Alice', 'Alice');
    openingText.capture('Alice');
    openingText.noteValue('A\nB', 'AB');
    openingText.reseed('AB');

    expect(openingText.isHeldLossy('AB')).toBe(true);
  });

  it('should do nothing on reseed when the editor opened with text of its own', () => {
    const openingText = new OpeningText();

    openingText.noteValue('Alice', 'Alice');
    openingText.reseed('Alice');

    expect(openingText.isHeld('Alice')).toBe(false);
    expect(openingText.isHeldLossy('Alice')).toBe(false);
  });

  it('should forget the opening text on reset', () => {
    const openingText = new OpeningText();

    openingText.noteValue('Alice', 'Alice');
    openingText.capture('Alice');
    openingText.reset();

    expect(openingText.isHeld('Alice')).toBe(false);

    openingText.reseed('Alice');

    expect(openingText.isHeld('Alice')).toBe(false);
  });

  it('should keep the lossiness flag across reset until the next capture', () => {
    const openingText = new OpeningText();

    openingText.noteValue('A\nB', 'AB');
    openingText.capture('AB');
    openingText.reset();
    openingText.noteValue('Alice', 'Alice');
    openingText.capture('Alice');

    expect(openingText.isHeldLossy('Alice')).toBe(false);
  });
});
