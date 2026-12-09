import { getGridBoxElement, isGridReplaced } from '../gridBox';
import { registerAsRootInstance } from '../../../utils/rootInstance';

describe('the grid box of the overlays layer', () => {
  /**
   * Builds the slice of a grid instance the helpers read.
   *
   * @param {object} options The stub options.
   * @param {string|null} options.replacement The key of the grid replacement that is shown.
   * @param {boolean} options.root Whether the instance is a root instance.
   * @returns {object}
   */
  function stubInstance({ replacement = null, root = true } = {}) {
    const instance = {
      rootElement: document.createElement('div'),
      rootGridElement: document.createElement('div'),
      getLayoutManager: () => {
        if (!root) {
          throw new Error('not a root instance');
        }

        return { getActiveGridReplacement: () => replacement };
      },
    };

    if (root) {
      registerAsRootInstance(instance);
    }

    return instance;
  }

  it('is the root element of the table while the table is shown', () => {
    const instance = stubInstance();

    expect(isGridReplaced(instance)).toBe(false);
    expect(getGridBoxElement(instance)).toBe(instance.rootElement);
  });

  it('is the grid area while a grid replacement is shown in place of the table', () => {
    const instance = stubInstance({ replacement: 'pivot' });

    expect(isGridReplaced(instance)).toBe(true);
    expect(getGridBoxElement(instance)).toBe(instance.rootGridElement);
  });

  it('is the root element of a nested grid, which has no layout manager', () => {
    const instance = stubInstance({ root: false });

    expect(isGridReplaced(instance)).toBe(false);
    expect(getGridBoxElement(instance)).toBe(instance.rootElement);
  });
});
