import { createTypeahead } from '../typeahead';

/**
 * Builds a typeahead over labels with a clock the test moves. A `null` label is a separator.
 *
 * @param {Array<string|null>} labels The labels.
 * @returns {object} The typeahead and a function that moves the clock.
 */
function typeaheadOf(labels: (string | null)[]) {
  let time = 1000;
  const typeahead = createTypeahead({
    getCount: () => labels.length,
    getLabel: index => labels[index] ?? '',
    isReachable: index => labels[index] !== null,
    now: () => time,
  });

  return {
    typeahead,
    wait: (ms: number) => {
      time += ms;
    },
  };
}

describe('createTypeahead', () => {
  it('finds the first item starting with the character, ignoring case', () => {
    const { typeahead } = typeaheadOf(['Apple', 'banana', 'Cherry']);

    expect(typeahead.search('c', -1)).toBe(2);
    expect(typeahead.reset()).toBeUndefined();
    expect(typeahead.search('B', -1)).toBe(1);
  });

  it('starts after the current item and wraps', () => {
    const { typeahead } = typeaheadOf(['Bee', 'Apple', 'Bear']);

    expect(typeahead.search('b', 2)).toBe(0);
  });

  it('builds one search from characters typed in quick succession', () => {
    const { typeahead, wait } = typeaheadOf(['Car', 'Cat', 'Cow']);

    expect(typeahead.search('c', -1)).toBe(0);
    wait(100);
    expect(typeahead.search('o', 0)).toBe(2);
  });

  it('keeps the current item while a longer search still matches it', () => {
    const { typeahead, wait } = typeaheadOf(['Ca', 'Cat', 'Catalog']);

    expect(typeahead.search('c', -1)).toBe(0);
    wait(100);
    expect(typeahead.search('a', 0)).toBe(0);
    wait(100);
    expect(typeahead.search('t', 0)).toBe(1);
  });

  it('cycles through the matches when the same character is repeated', () => {
    const { typeahead, wait } = typeaheadOf(['Ant', 'Bee', 'Ape', 'Asp']);

    expect(typeahead.search('a', -1)).toBe(0);
    wait(100);
    expect(typeahead.search('a', 0)).toBe(2);
    wait(100);
    expect(typeahead.search('a', 2)).toBe(3);
    wait(100);
    expect(typeahead.search('a', 3)).toBe(0);
  });

  it('counts a character of two code units as one keystroke', () => {
    const { typeahead, wait } = typeaheadOf(['😀 one', '😀 two', 'three']);

    // A first keystroke moves past the current item.
    expect(typeahead.search('😀', 0)).toBe(1);
    wait(100);
    // The same character again cycles.
    expect(typeahead.search('😀', 1)).toBe(0);
  });

  it('starts a new search after the timeout', () => {
    const { typeahead, wait } = typeaheadOf(['Car', 'Ant']);

    typeahead.search('c', -1);
    wait(501);

    expect(typeahead.search('a', 0)).toBe(1);
  });

  it('skips unreachable items even when their label matches', () => {
    const typeahead = createTypeahead({
      getCount: () => 2,
      getLabel: index => ['Archive', 'Alpha'][index],
      isReachable: index => index === 1,
    });

    expect(typeahead.search('a', -1)).toBe(1);
  });

  it('answers -1 when nothing matches or the list is empty', () => {
    expect(typeaheadOf(['Apple']).typeahead.search('z', -1)).toBe(-1);
    expect(typeaheadOf([]).typeahead.search('a', -1)).toBe(-1);
  });

  it('forgets the typed characters on reset', () => {
    const { typeahead } = typeaheadOf(['Car', 'Ant']);

    typeahead.search('c', -1);
    typeahead.reset();

    expect(typeahead.search('a', 0)).toBe(1);
  });
});
