/**
 * Creates a cell value overlay keyed the way the PendingChanges store keys it: by physical row, then by
 * the property itself (identity, so `1` and `'1'` are two cells). A write of the committed value drops
 * the cell, as the store does. Every offered write is recorded as `[physicalRow, prop, value, committed]`,
 * and its change source in `sources`.
 *
 * @param {object} [options] The options.
 * @param {boolean} [options.holdChanges=false] Whether the overlay holds `afterChange` back.
 * @param {Function} [options.readsCommitted] Answers `readsCommitted(purpose)`. Defaults to `true` for every
 * purpose.
 * @param {boolean} [options.reportsEmpty=false] Whether the overlay implements `isEmpty()`. Left out by default,
 * so an overlay counts as holding cells and the bulk reads ask it per cell.
 * @returns {object}
 */
export function createMapOverlay({ holdChanges = false, readsCommitted = () => true, reportsEmpty = false } = {}) {
  const rows = new Map();
  const held = [];
  const writes = [];
  const sources = [];
  const set = (physicalRow, prop, value) => {
    if (!rows.has(physicalRow)) {
      rows.set(physicalRow, new Map());
    }

    rows.get(physicalRow).set(prop, value);
  };
  const remove = (physicalRow, prop) => {
    rows.get(physicalRow)?.delete(prop);
  };

  const overlay = {
    held,
    writes,
    sources,
    set,
    has: (physicalRow, prop) => rows.get(physicalRow)?.has(prop) === true,
    get: (physicalRow, prop) => rows.get(physicalRow)?.get(prop),
    entries: () => [...rows].flatMap(([physicalRow, props]) => [...props].map(
      ([prop, value]) => [physicalRow, prop, value]
    )),
    write(physicalRow, prop, value, committed, source) {
      writes.push([physicalRow, prop, value, committed]);
      sources.push(source);

      if (Object.is(value, committed)) {
        remove(physicalRow, prop);
      } else {
        set(physicalRow, prop, value);
      }

      return true;
    },
    holdChanges(changes, source) {
      if (holdChanges) {
        held.push([changes, source]);
      }

      return holdChanges;
    },
    readsCommitted: jest.fn(readsCommitted),
  };

  if (reportsEmpty) {
    overlay.isEmpty = () => [...rows.values()].every(props => props.size === 0);
  }

  return overlay;
}
