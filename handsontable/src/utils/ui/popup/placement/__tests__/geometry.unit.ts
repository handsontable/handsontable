import { getFixedContainingBlockRect as fromElementHelpers } from '../../../../../helpers/dom/element';
import { getFixedContainingBlockRect } from '../geometry';

describe('geometry', () => {
  it('re-exports the fixed containing block reader that `Handsontable.dom` exposes', async() => {
    expect(getFixedContainingBlockRect).toBe(fromElementHelpers);
  });
});
