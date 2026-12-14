// Grid: 50000 rows x 5 cols -- column A holds 50000 distinct values, so the Filters value list opens
// with 50000 items. Measures the column menu with Filters from open() to its first paint.
//
// A re-open: the value list's nested grid is built once per plugin, and the discarded warm-up run
// builds it, so the measured runs do not include that build.
//
// The window is about 143 ms in CI, mostly scripting (135 ms against 7 ms of rendering), likely the
// value list's data preparation (not profiled). A change in list rendering alone can move the total by
// less than the gate's 10%.
export default {
  name: 'column-menu-open-50k',
  warmupRuns: 1,
  // Five, not three: one GC pause moves a mean of three by more than the gate's line.
  iterations: 5,
  // Bump when this spec changes what the marked window contains, or when `iterations` changes.
  measurementVersion: 1,
};
