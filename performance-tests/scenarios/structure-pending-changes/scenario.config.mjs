// Grid: 100000 rows x 100 cols with PendingChanges and 1000 pending edits -- the grid of the two sorting
// scenarios. One window holds 100 row inserts and 100 row removals, each through `alter()` with its own
// render. In a session an insert flags its row and moves the store's 1000 entries below it, and a removal
// is a mark: the row stays in the data and its cells turn read-only. The scenario guards the cost of both
// paths per structural change: the store remap, the read of the flag maps, and the meta refresh of a mark.
export default {
  name: 'structure-pending-changes',
  warmupRuns: 1,
  // Three: the window is seconds long (200 `alter()` calls with a render each), so one GC pause is a
  // small part of it, unlike in the 100-150 ms windows that run five.
  iterations: 3,
  // Bump when this spec changes what the marked window contains, or when `iterations` changes.
  measurementVersion: 1,
};
