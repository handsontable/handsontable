import Handsontable from '../../../index';
import { TEST_LICENSE_KEY } from '../../../../test/helpers/licenseKey';

// An asynchronous value (the AsyncValues plugin) that resolves during a session is a pending change like a
// typed one: the data source keeps the committed value until the commit. AsyncValues learns from `afterChange`
// that its value landed and that the user edited a cell, and the session holds that hook back, so it hears the
// held changes instead (`BasePlugin#addHeldChangesListener()`).
describe('PendingChanges with AsyncValues', () => {
  let container;
  let hot;
  let data;

  const pending = () => hot.getPlugin('pendingChanges');
  const asyncValues = () => hot.getPlugin('asyncValues');
  const deferred = () => {
    let resolve;
    const promise = new Promise((done) => { resolve = done; });

    return { promise, resolve };
  };
  const createGrid = (settings = {}) => {
    data = [{ id: 1, name: 'a', price: 1 }, { id: 2, name: 'b', price: 2 }];
    hot = new Handsontable(container, {
      data,
      columns: [{ data: 'id' }, { data: 'name' }, { data: 'price' }],
      pendingChanges: true,
      asyncValues: true,
      undoRedo: true,
      licenseKey: TEST_LICENSE_KEY,
      ...settings,
    });
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    hot.destroy();
    container.remove();
  });

  it('holds a resolved value as a pending change, and writes it on commit', async() => {
    createGrid();

    const result = await asyncValues().setAsyncValue(0, 1, Promise.resolve('AI'));

    expect(result).toEqual({ status: 'resolved', value: 'AI' });
    expect(data[0].name).toBe('a');
    expect(hot.getDataAtCell(0, 1)).toBe('AI');
    expect(pending().getChanges().cells.map(({ prop, oldValue, newValue }) => [prop, oldValue, newValue]))
      .toEqual([['name', 'a', 'AI']]);

    pending().commit();

    expect(data[0].name).toBe('AI');
  });

  it('merges the meta of a request into the cell when its value lands in the session', async() => {
    createGrid();

    await asyncValues().setAsyncValue(0, 1, Promise.resolve('AI'), { meta: { aiGenerated: true } });

    expect(hot.getCellMeta(0, 1).aiGenerated).toBe(true);
  });

  it('cancels the request of a cell the user edits during the session, and keeps the typed value', async() => {
    createGrid();

    const request = deferred();
    const result = asyncValues().setAsyncValue(0, 1, () => request.promise);

    hot.setDataAtCell(0, 1, 'typed');
    request.resolve('AI');

    expect(await result).toEqual({ status: 'canceled', reason: 'edit' });
    expect(hot.getDataAtCell(0, 1)).toBe('typed');
    expect(asyncValues().countPending()).toBe(0);
  });

  it('cancels a request whose input the user edits during the session', async() => {
    createGrid();

    const request = deferred();
    const result = asyncValues().setAsyncValue(0, 2, () => request.promise, { dependsOn: ['name'] });

    hot.setDataAtCell(0, 1, 'typed');
    request.resolve(99);

    expect(await result).toEqual({ status: 'canceled', reason: 'dependency' });
    expect(hot.getDataAtCell(0, 2)).toBe(1);
  });

  it('records one undo step for a call with `undo: \'record\'`, and the undo takes the pending values back', async() => {
    createGrid();

    await asyncValues().setAsyncValues(0, 1, 1, 1, async({ row }) => `AI ${row}`, { undo: 'record' });

    expect(hot.getDataAtCol(1)).toEqual(['AI 0', 'AI 1']);
    expect(hot.getPlugin('undoRedo').isUndoAvailable()).toBe(true);

    hot.getPlugin('undoRedo').undo();

    expect(hot.getDataAtCol(1)).toEqual(['a', 'b']);
    expect(pending().hasChanges()).toBe(false);
    expect(data.map(row => row.name)).toEqual(['a', 'b']);
  });

  it('reverts one resolved value with discardCells() and keeps the others', async() => {
    createGrid();

    await asyncValues().setAsyncValues(0, 1, 1, 1, async({ row }) => `AI ${row}`);

    pending().discardCells([{ physicalRow: 0, prop: 'name' }]);

    expect(hot.getDataAtCol(1)).toEqual(['a', 'AI 1']);

    pending().commit();

    expect(data.map(row => row.name)).toEqual(['a', 'AI 1']);
  });

  it('holds a value that resolves after a discard as a change of the next session', async() => {
    createGrid();

    const request = deferred();
    const result = asyncValues().setAsyncValue(0, 1, () => request.promise);

    hot.setDataAtCell(1, 1, 'typed');
    pending().discard();
    request.resolve('AI');
    await result;

    expect(data[0].name).toBe('a');
    expect(pending().getChanges().cells.map(({ prop, newValue }) => [prop, newValue])).toEqual([['name', 'AI']]);
  });

  it.each([
    ['with no rows inserted or marked', () => {}],
    ['with an inserted row', () => hot.alter('insert_row_below', 1, 1)],
  ])('does not cancel the request of a discarded cell (%s): its value becomes a change of the next session',
    async(name, addStructure) => {
      createGrid();

      hot.setDataAtCell(0, 1, 'typed');

      const request = deferred();
      const result = asyncValues().setAsyncValue(0, 1, () => request.promise);

      addStructure();
      pending().discard();
      request.resolve('AI');

      expect(await result).toEqual({ status: 'resolved', value: 'AI' });
      expect(data[0].name).toBe('a');
      expect(pending().getChanges().cells.map(({ prop, newValue }) => [prop, newValue])).toEqual([['name', 'AI']]);
    });

  it('cancels the request of a cell a listener writes while a discard is told', async() => {
    createGrid();

    hot.setDataAtCell(0, 1, 'typed');

    const request = deferred();
    const result = asyncValues().setAsyncValue(1, 1, () => request.promise);
    let written = false;

    hot._addHeldChangesListener((changes, source) => {
      if (source === 'pendingChanges.discard' && !written) {
        written = true;
        hot.setDataAtCell(1, 1, 'listener');
      }
    });
    pending().discard();
    request.resolve('AI');

    expect(await result).toEqual({ status: 'canceled', reason: 'edit' });
    expect(hot.getDataAtCell(1, 1)).toBe('listener');
  });

  it('does not cancel the request of a cell discardCells() reverts', async() => {
    createGrid();

    hot.setDataAtCell(0, 1, 'typed');

    const request = deferred();
    const result = asyncValues().setAsyncValue(0, 1, () => request.promise);

    pending().discardCells([{ physicalRow: 0, prop: 'name' }]);
    request.resolve('AI');

    expect(await result).toEqual({ status: 'resolved', value: 'AI' });
  });

  it('does not wait for a request in commit(): its value becomes a change of the next session', async() => {
    createGrid();

    const request = deferred();
    const result = asyncValues().setAsyncValue(0, 1, () => request.promise);

    hot.setDataAtCell(1, 1, 'typed');

    expect(pending().commit()).toBe(true);

    request.resolve('AI');
    await result;

    expect(data.map(row => row.name)).toEqual(['a', 'typed']);
    expect(pending().getChanges().cells.map(({ prop, newValue }) => [prop, newValue])).toEqual([['name', 'AI']]);
  });

  it('keeps a request in flight through the commit of another value of its cell', async() => {
    createGrid();

    await asyncValues().setAsyncValue(0, 1, Promise.resolve('first'));

    const request = deferred();
    const result = asyncValues().setAsyncValue(0, 1, () => request.promise);

    pending().commit();
    request.resolve('second');

    expect(await result).toEqual({ status: 'resolved', value: 'second' });
    expect(data[0].name).toBe('first');
    expect(hot.getDataAtCell(0, 1)).toBe('second');
  });
});
