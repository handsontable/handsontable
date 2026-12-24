// Grid: 100000 rows x 100 cols with PendingChanges and one pending edit -- the sorting scenario's grid, so
// the two compare directly. The sort gather reads committed values through `_runOnCommittedValues()`,
// which suspends the value overlay and so keeps the bulk fast path of the gather.
export default {
  name: 'sorting-pending-changes',
  warmupRuns: 1,
  // Five, as in `sorting`: the sort runs in a 100-150 ms window on a 350 MB heap, where one GC pause
  // moves a mean of three by 10-20%.
  iterations: 5,
  // Bump when this spec changes what the marked window contains, or when `iterations` changes.
  measurementVersion: 1,
};
