import { createActiveItemModel } from '../activeItem';
import type { ActiveItemModelOptions } from '../types';

/**
 * Builds a model over a list described by a string: `i` is an item, `-` is a separator.
 *
 * @param {string} shape The list, for example `'-ii-i'`.
 * @param {object} [options] More model options.
 * @returns {object} The model and the `onChange` mock.
 */
function modelOf(shape: string, options: Partial<ActiveItemModelOptions> = {}) {
  const onChange = jest.fn();
  const model = createActiveItemModel({
    getCount: () => shape.length,
    isReachable: index => shape[index] === 'i',
    onChange,
    ...options,
  });

  return { model, onChange };
}

describe('createActiveItemModel', () => {
  it('starts with no current item', () => {
    const { model } = modelOf('iii');

    expect(model.getActive()).toBe(-1);
  });

  describe('toNext and toPrevious', () => {
    it('moves to the first reachable item from no current item', () => {
      const { model, onChange } = modelOf('-ii');

      expect(model.toNext()).toBe(true);
      expect(model.getActive()).toBe(1);
      expect(onChange).toHaveBeenCalledWith(1, -1);
    });

    it('moves to the last reachable item backward from no current item', () => {
      const { model } = modelOf('ii-');

      expect(model.toPrevious()).toBe(true);
      expect(model.getActive()).toBe(1);
    });

    it('skips separators in both directions', () => {
      const { model } = modelOf('i--i');

      model.setActive(0);

      expect(model.toNext()).toBe(true);
      expect(model.getActive()).toBe(3);
      expect(model.toPrevious()).toBe(true);
      expect(model.getActive()).toBe(0);
    });

    it('stops at the ends without wrap and reports no change', () => {
      const { model, onChange } = modelOf('ii-');

      model.setActive(1);
      onChange.mockClear();

      expect(model.toNext()).toBe(false);
      expect(model.getActive()).toBe(1);

      model.setActive(0);
      onChange.mockClear();

      expect(model.toPrevious()).toBe(false);
      expect(model.getActive()).toBe(0);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('wraps over separators at the ends with wrap', () => {
      const { model } = modelOf('-ii-', { wrap: true });

      model.setActive(2);

      expect(model.toNext()).toBe(true);
      expect(model.getActive()).toBe(1);
      expect(model.toPrevious()).toBe(true);
      expect(model.getActive()).toBe(2);
    });

    it('reports no change when the only reachable item wraps onto itself', () => {
      const { model } = modelOf('-i-', { wrap: true });

      model.setActive(1);

      expect(model.toNext()).toBe(false);
      expect(model.toPrevious()).toBe(false);
      expect(model.getActive()).toBe(1);
    });
  });

  describe('toFirst and toLast', () => {
    it('lands on the first and the last reachable item', () => {
      const { model } = modelOf('-i-i-');

      expect(model.toFirst()).toBe(true);
      expect(model.getActive()).toBe(1);
      expect(model.toLast()).toBe(true);
      expect(model.getActive()).toBe(3);
    });

    it('reports no change when already there', () => {
      const { model } = modelOf('ii');

      model.toFirst();

      expect(model.toFirst()).toBe(false);
    });
  });

  describe('page moves', () => {
    it('moves by the page size and never wraps', () => {
      const { model } = modelOf('iiiiiiiiii', { getPageSize: () => 4, wrap: true });

      model.setActive(1);

      expect(model.toNextPage()).toBe(true);
      expect(model.getActive()).toBe(5);
      expect(model.toNextPage()).toBe(true);
      expect(model.getActive()).toBe(9);
      expect(model.toNextPage()).toBe(false);
      expect(model.getActive()).toBe(9);
      expect(model.toPreviousPage()).toBe(true);
      expect(model.getActive()).toBe(5);
      expect(model.toPreviousPage()).toBe(true);
      expect(model.getActive()).toBe(1);
      expect(model.toPreviousPage()).toBe(true);
      expect(model.getActive()).toBe(0);
    });

    it('lands on the nearest reachable item when the page ends on a separator', () => {
      const { model } = modelOf('iiii-i', { getPageSize: () => 4 });

      model.setActive(0);

      expect(model.toNextPage()).toBe(true);
      expect(model.getActive()).toBe(3);
    });

    it('looks past the target when nothing before it is reachable', () => {
      const { model } = modelOf('i---i', { getPageSize: () => 2 });

      model.setActive(4);

      expect(model.toPreviousPage()).toBe(true);
      expect(model.getActive()).toBe(0);
    });

    it('reports no change at the first and the last item', () => {
      const { model, onChange } = modelOf('-iii-', { getPageSize: () => 2 });

      model.setActive(1);
      onChange.mockClear();

      expect(model.toPreviousPage()).toBe(false);

      model.setActive(3);
      onChange.mockClear();

      expect(model.toNextPage()).toBe(false);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('lands a page down from no current item on the last item of the first page', () => {
      const { model } = modelOf('iiiiii', { getPageSize: () => 3 });

      expect(model.toNextPage()).toBe(true);
      expect(model.getActive()).toBe(2);
    });

    it('uses a page of 10 by default', () => {
      const { model } = modelOf('i'.repeat(30));

      model.setActive(0);
      model.toNextPage();

      expect(model.getActive()).toBe(10);
    });
  });

  describe('setActive and clear', () => {
    it('refuses an unreachable or out-of-range index', () => {
      const { model, onChange } = modelOf('i-i');

      expect(model.setActive(1)).toBe(false);
      expect(model.setActive(-1)).toBe(false);
      expect(model.setActive(3)).toBe(false);
      expect(model.getActive()).toBe(-1);
      expect(onChange).not.toHaveBeenCalled();
    });

    it('clears the current item and reports it once', () => {
      const { model, onChange } = modelOf('ii');

      model.setActive(1);
      onChange.mockClear();
      model.clear();
      model.clear();

      expect(model.getActive()).toBe(-1);
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith(-1, 1);
    });
  });

  describe('a list that shrank under the current item', () => {
    it('starts over from the end a move heads for', () => {
      let shape = 'iiiii';
      const model = createActiveItemModel({
        getCount: () => shape.length,
        isReachable: index => shape[index] === 'i',
      });

      model.setActive(4);
      shape = 'iii';

      expect(model.toPrevious()).toBe(true);
      expect(model.getActive()).toBe(2);

      model.setActive(2);
      shape = 'i';

      expect(model.toNext()).toBe(true);
      expect(model.getActive()).toBe(0);
    });

    it('starts a page move from the start of the list', () => {
      let shape = 'iiiiii';
      const model = createActiveItemModel({
        getCount: () => shape.length,
        isReachable: index => shape[index] === 'i',
        getPageSize: () => 2,
      });

      model.setActive(5);
      shape = 'iii';

      expect(model.toNextPage()).toBe(true);
      expect(model.getActive()).toBe(1);
    });
  });

  describe('lists with nothing to reach', () => {
    it.each(['', '---'])('makes no move in %p', (shape) => {
      const { model, onChange } = modelOf(shape, { wrap: true });

      expect(model.toNext()).toBe(false);
      expect(model.toPrevious()).toBe(false);
      expect(model.toFirst()).toBe(false);
      expect(model.toLast()).toBe(false);
      expect(model.toNextPage()).toBe(false);
      expect(model.toPreviousPage()).toBe(false);
      expect(model.getActive()).toBe(-1);
      expect(onChange).not.toHaveBeenCalled();
    });
  });
});
