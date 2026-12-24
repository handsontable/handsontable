// Grid: 100000 rows x 100 cols with PendingChanges -- the grid of `undo-edit` and of the other PendingChanges
// scenarios. A session holds 1000 pending cells, each edited by a `setDataAtCell()` call of its own, so its
// step group holds 1000 undo steps. One window holds `commit()`, the undo of the commit and its redo. The
// commit flushes the 1000 cells and merges the group into its own step (one pass over the 1000 journals,
// the overlay deltas left out); the undo and the redo replay that one step's 1000 source writes. The
// scenario guards the step-group merge and the size of the step it leaves: neither may grow with the grid,
// and the merge must stay one pass over the session's journal entries.
export default {
  name: 'commit-undo-pending-changes',
  warmupRuns: 1,
  // Five, as in `undo-edit`: the three operations run in a short window on a 300-350 MB heap, where one GC
  // pause moves a mean of three by 10-20%.
  iterations: 5,
  // Bump when this spec changes what the marked window contains, or when `iterations` changes.
  measurementVersion: 1,
};
