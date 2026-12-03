import * as geometry from '../../../utils/ui/popup/placement/geometry';
import * as visibleVerticalRange from '../visibleVerticalRange';
import * as windowScrollInlineMetrics from '../windowScrollInlineMetrics';

/**
 * The names a module exports, without the `__esModule` marker the CommonJS transform adds.
 *
 * @param {object} module The module namespace.
 * @returns {string[]}
 */
const exportedNames = (module: object) => Object.keys(module).filter(name => name !== '__esModule').sort();

describe('the legacy paths of the placement readers', () => {
  it('expose the same functions as `utils/ui/popup/placement/geometry`', async() => {
    expect(visibleVerticalRange.getVisibleVerticalRange).toBe(geometry.getVisibleVerticalRange);
    expect(visibleVerticalRange.getVerticalRoom).toBe(geometry.getVerticalRoom);
    expect(windowScrollInlineMetrics.getWindowScrollInlineMetrics).toBe(geometry.getWindowScrollInlineMetrics);
    expect(exportedNames(visibleVerticalRange)).toEqual(['getVerticalRoom', 'getVisibleVerticalRange']);
    expect(exportedNames(windowScrollInlineMetrics)).toEqual(['getWindowScrollInlineMetrics']);
  });
});
