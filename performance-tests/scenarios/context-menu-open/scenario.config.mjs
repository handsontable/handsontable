// Grid: 10000 rows x 20 cols -- the menu's cost does not grow with the grid, so a mid-size grid keeps
// the fixture load short. Measures the default context menu from open() to its first paint. The menu
// builds its nested grid on every open, so each iteration includes that build.
//
// The window is about 6 ms in CI. The gate fails a change above 10% AND above 2 ms, so here it fails
// only above about +33%: in practice this scenario reports and does not gate.
export default {
  name: 'context-menu-open',
  warmupRuns: 1,
  // Five, not three: in a window of a few milliseconds one GC pause moves a mean of three by more
  // than the gate's line.
  iterations: 5,
  // Bump when this spec changes what the marked window contains, or when `iterations` changes.
  measurementVersion: 1,
};
