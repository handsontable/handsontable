// Grid: 1000 rows x 5 cols -- column A is an autocomplete column with 10000 choices, so the editor
// list opens with 10000 items. Measures the editor from beginEditing() to the list's first paint.
export default {
  name: 'autocomplete-open',
  warmupRuns: 1,
  // Five, not three: the open runs in a 10-20 ms window, where one GC pause moves a mean of three
  // by more than the gate's line.
  iterations: 5,
  // Bump when this spec changes what the marked window contains, or when `iterations` changes.
  measurementVersion: 1,
};
