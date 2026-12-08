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
});
