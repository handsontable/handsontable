// Grid: 1000 rows x 5 cols -- column A is an autocomplete column with 10000 choices and no values,
// so the editor opens with an empty query and lists every choice. Measures the editor from
// beginEditing() until its list of choices is drawn: the choices load in a deferred query, after
// beginEditing() returned.
//
// A re-open: the editor builds its list once, on the first cell it prepares, so the measured runs do
// not include that build.
export default {
  name: 'autocomplete-open',
  warmupRuns: 1,
  // Five, not three: in a short window one GC pause moves a mean of three by more than the gate's
  // line.
  iterations: 5,
  // Bump when this spec changes what the marked window contains, or when `iterations` changes.
  measurementVersion: 2,
};
