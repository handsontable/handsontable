import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

registerPlugin(PendingChanges);

const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

// The validator writes `valid` on the cell meta for the pending value. A discard puts the committed value
// back, so a cell whose pending value was invalid must not keep the invalid mark.
describe('PendingChanges discard and cell validity', () => {
  let container;
  let hot;
  let validator;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    validator = jest.fn((value, callback) => callback(typeof value === 'number'));
    hot = new Handsontable(container, {
      data: [[1, 'a'], [2, 'b']],
      columns: [{ validator }, {}],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
    });
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  it('takes the invalid mark off a cell whose invalid edit it discarded', async() => {
    hot.setDataAtCell(0, 0, 'x');
    await nextTask();

    expect(hot.getCellMeta(0, 0).valid).toBe(false);
    expect(hot.getCell(0, 0).classList.contains('htInvalid')).toBe(true);

    hot.getPlugin('pendingChanges').discard();
    await nextTask();

    expect(hot.getDataAtCell(0, 0)).toBe(1);
    expect(hot.getCellMeta(0, 0).valid).toBe(true);
    expect(hot.getCell(0, 0).classList.contains('htInvalid')).toBe(false);
    expect(hot.getCell(0, 0).hasAttribute('aria-invalid')).toBe(false);
  });

  it('validates again only the cells whose pending value was invalid', async() => {
    hot.setDataAtCell([[0, 0, 'x'], [1, 0, 7]]);
    await nextTask();
    validator.mockClear();

    hot.getPlugin('pendingChanges').discard();
    await nextTask();

    expect(validator).toHaveBeenCalledTimes(1);
    expect(validator.mock.calls[0][0]).toBe(1);
  });

  it('validates with its own source, so an app can tell the call apart', async() => {
    const sources = [];

    // A block body: an `afterValidate` listener's return value replaces the validator's answer.
    hot.addHook('afterValidate', (valid, value, row, prop, source) => {
      sources.push(source);
    });
    hot.setDataAtCell(0, 0, 'x');
    await nextTask();
    sources.length = 0;

    hot.getPlugin('pendingChanges').discard();
    await nextTask();

    expect(sources).toEqual(['pendingChanges.revalidate']);
  });
});
