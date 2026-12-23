# 0067. ColumnSorting uses a stable merge sort instead of Array.sort

- Status: Accepted (reconstructed from history)
- Date: 2017-02-07
- Evidence: 0aafca2476 "Deployed LinkedList & megeSort (implemented by Minko Gechev from https://github.com/mgechev/javascript-algorithms, refactored for purposes of Handsontable) #3606" (2017-02-07); a16c7259c1 "Extra property (sortEmptyCells) for columnSorting option #3764" (2017-02-08); c27c403edd "Add a possibility to define a custom sorting function (sortFunction parameter) #3308" (2016-03-10); b70da897c1 "Add the numeric sorting algorithm #3318" (2016-03-11); issues #3606, #3764; GitHub release 0.31.0 (the changelog CHANGELOG.md points to)

## Context

- ColumnSorting sorted row indexes with the native `Array.sort`.
- Issue #3606 explains the problem in a comment: the ECMAScript specification does not require `Array.sort` to be stable. V8 used insertion sort for arrays below 10 elements and quicksort above, so equal values could change order depending on size.
- In March 2016 the plugin gained a custom `sortFunction` (#3308) and a numeric comparison (#3318). Those changes did not address stability.

## Decision

- The plugin sorts with its own merge sort, which is stable.
- The default algorithm changes from `Array.sort` to merge sort. The 0.31.0 notes say: "Changed the default sorting algorithm from Array.sort to merge sort, as the former was unstable."

## How it works (as built then)

- 0aafca2476 adds `src/utils/dataStructures/linkedList.js` and `src/utils/sort/mergeSort.js`. The commit subject says the algorithm comes from an open source JavaScript algorithms repository and was refactored for Handsontable.
- A helper in `src/helpers/array.js` is removed in the same commit.
- Empty cells are handled by a separate option, `sortEmptyCells` (a16c7259c1, #3764), added the next day. 0.31.0 lists it as new.
- `mergeSort.js` imports `LinkedList` and keeps the left and right halves in two linked lists while it merges.

## Alternatives considered

- Rely on engines to make `Array.sort` stable. Not recorded in the history. The comment on #3606 says the engine used at the time was not stable.
- Other stable sort libraries. Not recorded in the history.

## Consequences

- Results of repeated sorts on equal keys are the same in every browser.
- The plugin carries its own sort code and data structure to maintain.
- Speed compared with `Array.sort` is not recorded.

## Open questions / not recorded

- Benchmarks for large tables.
- Why a linked list was chosen over arrays for merging.
