// Grid: 10000 rows x 20 cols -- the menu's cost does not grow with the grid, so a mid-size grid keeps
// the fixture load short. Measures the default context menu from open() to its first paint.
export default {
  name: 'context-menu-open',
  warmupRuns: 1,
  // Five, not three: the open runs in a 10-20 ms window, where one GC pause moves a mean of three
  // by more than the gate's line.
  iterations: 5,
  // Bump when this spec changes what the marked window contains, or when `iterations` changes.
  measurementVersion: 1,
};
