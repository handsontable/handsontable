import Handsontable from 'handsontable/base';
import { registerPlugin, PendingChanges } from 'handsontable/plugins';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';
import { announce } from '../../../utils/a11yAnnouncer';
import plPL from '../../../i18n/languages/pl-PL';

// The announcer writes into its live region 100 ms after the call; the call is what the plugin owns.
jest.mock('../../../utils/a11yAnnouncer', () => {
  const actual = jest.requireActual('../../../utils/a11yAnnouncer');

  return { ...actual, announce: jest.fn(actual.announce) };
});

registerPlugin(PendingChanges);

describe('PendingChanges announcements', () => {
  let container;
  let hot;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    announce.mockClear();
  });

  afterEach(() => {
    hot?.destroy();
    hot = null;
    container.remove();
  });

  function createGrid(settings = {}) {
    hot = new Handsontable(container, {
      data: [['a', 'b'], ['c', 'd']],
      pendingChanges: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });

    return hot;
  }

  it('announces one saved change politely, once', () => {
    createGrid();

    hot.setDataAtCell(0, 0, 'x');
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('1 change saved', 'polite');
  });

  it('announces the number of saved changes', () => {
    createGrid();

    hot.setDataAtCell([[0, 0, 'x'], [1, 1, 'y']]);
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('2 changes saved', 'polite');
  });

  it('announces a discard', () => {
    createGrid();

    hot.setDataAtCell(0, 0, 'x');
    announce.mockClear();
    hot.getPlugin('pendingChanges').discard();

    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Changes discarded', 'polite');
  });

  it('announces before afterChange runs, so an app announcing its own result comes later', () => {
    const order = [];

    createGrid({ afterChange: (changes, source) => source === 'pendingChanges.commit' && order.push('afterChange') });
    announce.mockImplementation(() => {
      order.push('announce');

      return null;
    });

    hot.setDataAtCell(0, 0, 'x');
    hot.getPlugin('pendingChanges').commit();
    announce.mockImplementation(jest.requireActual('../../../utils/a11yAnnouncer').announce);

    expect(order).toEqual(['announce', 'afterChange']);
  });

  it('announces nothing when nothing is pending', () => {
    createGrid();

    const plugin = hot.getPlugin('pendingChanges');

    expect(plugin.commit()).toBe(false);
    expect(plugin.discard()).toBe(false);
    expect(announce).not.toHaveBeenCalled();
  });

  it('announces nothing when a hook blocks the call', () => {
    createGrid({ beforeCommitChanges: () => false, beforeDiscardChanges: () => false });

    const plugin = hot.getPlugin('pendingChanges');

    hot.setDataAtCell(0, 0, 'x');
    announce.mockClear();

    expect(plugin.commit()).toBe(false);
    expect(plugin.discard()).toBe(false);
    expect(announce).not.toHaveBeenCalled();
  });

  it('announces nothing with ariaTags off', () => {
    createGrid({ ariaTags: false });

    hot.setDataAtCell(0, 0, 'x');
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();
    hot.setDataAtCell(0, 0, 'y');
    hot.getPlugin('pendingChanges').discard();

    expect(announce).not.toHaveBeenCalled();
  });

  it('announces in the grid language', () => {
    Handsontable.languages.registerLanguageDictionary(plPL);
    createGrid({ language: 'pl-PL' });

    hot.setDataAtCell([[0, 0, 'x'], [1, 1, 'y']]);
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).toHaveBeenCalledWith('Zapisane zmiany: 2', 'polite');
  });

  function createValidatedGrid(settings = {}) {
    return createGrid({
      columns: [{ validator: (value, callback) => callback(typeof value === 'number') }, {}],
      data: [[1, 'b'], [2, 'd']],
      ...settings,
    });
  }

  // The validator answers in a microtask; one task later the value is in the store.
  const nextTask = () => new Promise(resolve => setTimeout(resolve, 0));

  it('announces a commit the gate refuses, politely, once', async() => {
    createValidatedGrid();

    hot.setDataAtCell(0, 0, 'x');
    await nextTask();
    announce.mockClear();

    expect(hot.getPlugin('pendingChanges').commit()).toBe(false);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Changes not saved: 1 cell is invalid', 'polite');
  });

  it('announces the number of invalid cells', async() => {
    createValidatedGrid();

    hot.setDataAtCell([[0, 0, 'x'], [1, 0, 'y'], [1, 1, 'z']]);
    await nextTask();
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Changes not saved: 2 cells are invalid', 'polite');
  });

  it('announces nothing for a refused commit with ariaTags off', async() => {
    createValidatedGrid({ ariaTags: false });

    hot.setDataAtCell(0, 0, 'x');
    await nextTask();
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).not.toHaveBeenCalled();
  });

  it('announces a refused commit in the grid language', async() => {
    Handsontable.languages.registerLanguageDictionary(plPL);
    createValidatedGrid({ language: 'pl-PL' });

    hot.setDataAtCell([[0, 0, 'x'], [1, 0, 'y']]);
    await nextTask();
    announce.mockClear();
    hot.getPlugin('pendingChanges').commit();

    expect(announce).toHaveBeenCalledWith('Nie zapisano zmian. Nieprawidłowe komórki: 2', 'polite');
  });
});
