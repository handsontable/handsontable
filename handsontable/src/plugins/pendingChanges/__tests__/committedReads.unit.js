import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

describe('PendingChanges committed reads', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  it.each(['sort', 'filter', 'summary'])('reads the committed value for %s', (purpose) => {
    hot = new Handsontable(container, { data: [['a']], pendingChanges: true, licenseKey: TEST_LICENSE_KEY });
    hot.setDataAtCell(0, 0, 'pending');

    expect(hot._runOnCommittedValues(purpose, () => hot.getDataAtCell(0, 0))).toBe('a');
    expect(hot.getDataAtCell(0, 0)).toBe('pending');
  });

  it('writes past the store for a summary even with nothing pending', () => {
    const data = [['a']];

    hot = new Handsontable(container, { data, pendingChanges: true, licenseKey: TEST_LICENSE_KEY });
    hot._runOnCommittedValues('summary', () => hot.setDataAtCell(0, 0, 'total'));

    expect(data[0][0]).toBe('total');
    expect(hot.getPlugin('pendingChanges').hasChanges()).toBe(false);
  });

  it('reads the pending value again once the plugin is disabled', () => {
    hot = new Handsontable(container, { data: [['a']], pendingChanges: true, licenseKey: TEST_LICENSE_KEY });
    hot.setDataAtCell(0, 0, 'pending');
    hot.updateSettings({ pendingChanges: false });
    hot.setDataAtCell(0, 0, 'direct');

    expect(hot._runOnCommittedValues('sort', () => hot.getDataAtCell(0, 0))).toBe('direct');
  });
});
