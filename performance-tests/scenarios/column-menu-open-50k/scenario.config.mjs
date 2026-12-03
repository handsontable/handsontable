// Grid: 50000 rows x 5 cols -- column A holds 50000 distinct values, so the Filters value list opens
// with 50000 items. Measures the column menu with Filters from open() to its first paint.
export default {
  name: 'column-menu-open-50k',
  warmupRuns: 1,
  // Five, not three: the open runs in a window of tens of milliseconds, where one GC pause moves a
  // mean of three by more than the gate's line.
  iterations: 5,
  // Bump when this spec changes what the marked window contains, or when `iterations` changes.
  measurementVersion: 1,
};
