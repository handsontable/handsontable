import { PendingStore } from '../pendingStore';

describe('PendingStore', () => {
  it('records the committed value of the first write and the latest pending value', () => {
    const store = new PendingStore();

    store.set(2, 'name', 'Ann', 'Anna');
    store.set(2, 'name', 'IGNORED', 'Annie');

    expect(store.has(2, 'name')).toBe(true);
    expect(store.get(2, 'name')).toBe('Annie');
    expect(store.getCommitted(2, 'name')).toBe('Ann');
    expect(store.size).toBe(1);
  });

  it('drops a cell whose pending value equals its committed value again', () => {
    const store = new PendingStore();

    store.set(0, 1, 10, 20);
    store.set(0, 1, 10, 10);

    expect(store.has(0, 1)).toBe(false);
    expect(store.size).toBe(0);
  });

  it('never records a write that changes nothing', () => {
    const store = new PendingStore();

    store.set(0, 0, 'a', 'a');

    expect(store.size).toBe(0);
  });

  it('treats NaN as equal to NaN', () => {
    const store = new PendingStore();

    store.set(0, 0, NaN, NaN);

    expect(store.size).toBe(0);
  });

  it('keys accessor functions by identity', () => {
    const store = new PendingStore();
    const accessorA = row => row.a;
    const accessorB = row => row.a;

    store.set(0, accessorA, 1, 2);

    expect(store.has(0, accessorA)).toBe(true);
    expect(store.has(0, accessorB)).toBe(false);
  });

  it('lists entries ordered by physical row, then by write order', () => {
    const store = new PendingStore();

    store.set(5, 'b', 1, 2);
    store.set(1, 'z', 1, 2);
    store.set(1, 'a', 1, 2);

    expect(store.entries().map(({ physicalRow, prop }) => [physicalRow, prop]))
      .toEqual([[1, 'z'], [1, 'a'], [5, 'b']]);
  });

  it('returns detached entries', () => {
    const store = new PendingStore();

    store.set(0, 'a', 1, 2);
    store.entries()[0].newValue = 99;

    expect(store.get(0, 'a')).toBe(2);
  });

  it('clears everything', () => {
    const store = new PendingStore();

    store.set(0, 'a', 1, 2);
    store.set(1, 'a', 1, 2);
    store.clear();

    expect(store.size).toBe(0);
    expect(store.entries()).toEqual([]);
  });

  it('returns undefined for a cell it does not hold', () => {
    const store = new PendingStore();

    expect(store.get(0, 'a')).toBeUndefined();
    expect(store.getCommitted(0, 'a')).toBeUndefined();
  });

  describe('the change check (takeChanged())', () => {
    it('reads a value written and written back as unchanged', () => {
      const store = new PendingStore();

      store.set(0, 0, 'a', 'b');
      store.takeChanged();
      store.set(0, 0, 'a', 'c');
      store.set(0, 0, 'a', 'b');

      expect(store.takeChanged()).toBe(false);
    });

    it('clears without visiting the cells, and reads the clear as a change', () => {
      const store = new PendingStore();

      store.set(0, 0, 'a', 'b');
      store.set(1, 0, 'c', 'd');
      store.takeChanged();

      const forEachAddress = jest.spyOn(store, 'forEachAddress');
      const onFirstChange = jest.fn();

      store.setFirstChangeListener(onFirstChange);
      store.clear();

      expect(forEachAddress).not.toHaveBeenCalled();
      expect(onFirstChange).toHaveBeenCalledTimes(1);
      expect(store.size).toBe(0);
      expect(store.takeChanged()).toBe(true);

      store.clear();

      expect(store.takeChanged()).toBe(false);
    });

    it('notes no write while nobody reads the check, and then reads the round as changed', () => {
      const store = new PendingStore();
      let isTracked = false;
      const onFirstChange = jest.fn();

      store.set(0, 0, 'a', 'b');
      store.takeChanged();
      store.setTracking(() => isTracked);
      store.setFirstChangeListener(onFirstChange);
      store.set(0, 0, 'a', 'c');
      store.set(0, 0, 'a', 'b');

      // Written and written back, but not noted, so the round cannot be told unchanged.
      expect(onFirstChange).toHaveBeenCalledTimes(1);
      expect(store.takeChanged()).toBe(true);
      expect(store.takeChanged()).toBe(false);

      isTracked = true;
      store.set(0, 0, 'a', 'c');
      store.set(0, 0, 'a', 'b');

      expect(store.takeChanged()).toBe(false);
    });
  });

  describe('rebase()', () => {
    it('replaces the committed value of a held cell and keeps its pending value', () => {
      const store = new PendingStore();

      store.set(0, 'a', 'old', 'user');
      store.rebase(0, 'a', 'server');

      expect(store.getCommitted(0, 'a')).toBe('server');
      expect(store.get(0, 'a')).toBe('user');
      expect(store.entries()).toEqual([{ physicalRow: 0, prop: 'a', oldValue: 'server', newValue: 'user' }]);
    });

    it('drops the cell when the new committed value equals the pending one', () => {
      const store = new PendingStore();

      store.set(0, 'a', 'old', 'user');
      store.set(1, 'a', 'x', 'y');
      store.rebase(0, 'a', 'user');

      expect(store.has(0, 'a')).toBe(false);
      expect(store.size).toBe(1);
    });

    it('does nothing for a cell it does not hold', () => {
      const store = new PendingStore();

      store.rebase(0, 'a', 'server');

      expect(store.size).toBe(0);
      expect(store.has(0, 'a')).toBe(false);
    });

    it('keeps the new committed value through a later edit of the cell', () => {
      const store = new PendingStore();

      store.set(0, 'a', 'old', 'user');
      store.rebase(0, 'a', 'server');
      store.set(0, 'a', 'ignored', 'user2');

      expect(store.getCommitted(0, 'a')).toBe('server');
      store.set(0, 'a', 'ignored', 'server');
      expect(store.has(0, 'a')).toBe(false);
    });
  });

  describe('structure', () => {
    function filled() {
      const store = new PendingStore();

      store.set(0, 'a', 'a0', 'A0');
      store.set(2, 'a', 'a2', 'A2');
      store.set(2, 1, 'b2', 'B2');
      store.set(5, 0, 'c5', 'C5');

      return store;
    }

    function addresses(store) {
      return store.entries().map(({ physicalRow, prop }) => [physicalRow, prop]);
    }

    it('insertRows() moves the rows at and after the first inserted row', () => {
      const store = filled();

      store.insertRows(2, 3);

      expect(addresses(store)).toEqual([[0, 'a'], [5, 'a'], [5, 1], [8, 0]]);
      expect(store.size).toBe(4);
    });

    it('removeRows() drops the removed rows and moves the later ones up', () => {
      const store = filled();

      store.removeRows([2, 3]);

      expect(addresses(store)).toEqual([[0, 'a'], [3, 0]]);
      expect(store.size).toBe(2);
    });

    it('removeRows() takes the removed rows in any order, listed once or twice', () => {
      const store = filled();

      store.removeRows([3, 0, 3]);

      expect(addresses(store)).toEqual([[1, 'a'], [1, 1], [3, 0]]);
      expect(store.size).toBe(3);
    });

    it('insertColumns() moves numeric props only', () => {
      const store = filled();

      store.insertColumns(0, 2);

      expect(addresses(store)).toEqual([[0, 'a'], [2, 'a'], [2, 3], [5, 2]]);
      expect(store.size).toBe(4);
    });

    it('insertColumns() leaves the numeric props before the first inserted column', () => {
      const store = filled();

      store.insertColumns(1, 1);

      expect(addresses(store)).toEqual([[0, 'a'], [2, 'a'], [2, 2], [5, 0]]);
    });

    it('removeColumns() drops the removed numeric props and moves the later ones', () => {
      const store = filled();

      store.removeColumns([0]);

      expect(addresses(store)).toEqual([[0, 'a'], [2, 'a'], [2, 0]]);
      expect(store.size).toBe(3);
      expect(store.has(5, 0)).toBe(false);
    });

    it('keeps the committed and pending values of a moved cell', () => {
      const store = filled();

      store.insertRows(0, 1);

      expect(store.getCommitted(3, 1)).toBe('b2');
      expect(store.get(3, 1)).toBe('B2');

      store.insertColumns(0, 1);

      expect(store.getCommitted(3, 2)).toBe('b2');
      expect(store.get(3, 2)).toBe('B2');
    });

    it('keeps taking writes at the new addresses after a move', () => {
      const store = filled();

      store.removeRows([0]);
      store.set(1, 'a', 'ignored', 'a2');

      expect(store.has(1, 'a')).toBe(false);
      expect(store.size).toBe(2);
    });

    it('does nothing on an empty store or a zero amount', () => {
      const store = new PendingStore();

      store.insertRows(0, 5);
      store.removeRows([0]);
      store.insertColumns(0, 5);
      store.removeColumns([0]);
      expect(store.size).toBe(0);

      const other = filled();

      other.insertRows(0, 0);
      other.insertColumns(0, 0);
      other.removeRows([]);
      other.removeColumns([]);
      expect(addresses(other)).toEqual([[0, 'a'], [2, 'a'], [2, 1], [5, 0]]);
      expect(other.size).toBe(4);
    });
  });
});
