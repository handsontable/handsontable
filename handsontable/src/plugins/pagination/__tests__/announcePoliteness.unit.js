import Handsontable from 'handsontable/base';
import { registerPlugin, Pagination } from 'handsontable/plugins';
import { announce } from '../../../utils/a11yAnnouncer';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

// The UI receives the announcer as an injected closure, so `ui.unit.js` cannot see which live region the
// plugin picks. These tests read the call to the real module instead.
jest.mock('../../../utils/a11yAnnouncer', () => {
  const actual = jest.requireActual('../../../utils/a11yAnnouncer');

  return { ...actual, announce: jest.fn(actual.announce) };
});

registerPlugin(Pagination);

/**
 * A page change is a status message, so the plugin writes it into the polite live region, never into the
 * assertive one that `announce()` uses by default.
 */
describe('Pagination announcement politeness', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    hot = new Handsontable(container, {
      data: Array.from({ length: 20 }, (_, row) => [`A${row + 1}`]),
      pagination: { pageSize: 5 },
      licenseKey: TEST_LICENSE_KEY,
    });
    announce.mockClear();
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  it('should announce a page change in the polite live region', () => {
    hot.getPlugin('pagination').nextPage();

    expect(announce.mock.calls).toEqual([['Page 2 of 4', 'polite']]);
  });

  it('should announce a change of the page count in the polite live region', () => {
    hot.getPlugin('pagination').setPageSize(10);

    expect(announce.mock.calls).toEqual([['Page 1 of 2', 'polite']]);
  });
});
