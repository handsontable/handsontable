# 0055. Sync overlay tables to the master table scroll with separate scroll containers

- Status: Accepted (reconstructed from history)
- Date: 2015-03-02
- Evidence:
  - cb8d158cc0 (2015-02-25; overlay refactor, adds `overlays.js`)
  - db1094116b "[ WIP ] Change the scroll/rendering algorithm" (adds `WalkontableLeftOverlay` and `WalkontableTopOverlay`)
  - 47f7a589ed, f8c13a920e
  - 5d9d15763b "Added requestAnimationFrame to the scrolling mechanism, fixed iPad implementation"
  - 99935f7902, 1dc06f80f5, 38d361924d
  - 7dce0437bb merge of `feature/separate-scroll-containers-merged` (2015-04-07)
  - 7dcf68bd4e
  - First contained in tag 0.14.0

## Context

Clone overlays for frozen rows and columns were positioned over the master table (see the CSS transform record).
The history does not say what went wrong with this arrangement.
The commit titles show only a scroll and rendering rewrite.

## Decision

Give each overlay its own scroll container.
Keep the scroll positions of the master table and the clones in step through one object, `overlays.js`, which updates them inside `requestAnimationFrame`.

## How it works (as built then)

- At tag 0.14.0, `overlays.js` syncs scroll positions between the master table and the top and left clones.
- It keeps an `overlayScrollPositions` record and uses a function, `translateMouseWheelToScroll`, to forward the mouse wheel to the right container.
- The classes `WalkontableTopOverlay` and `WalkontableLeftOverlay` own the logic that was in the older native scrollbar classes.

## Alternatives considered

- Not recorded in the history. The WIP commit title says only "Change the scroll/rendering algorithm".

## Consequences

- The old `scrollbarNative*` classes still exist at 0.14.0 and use the transform helper.
- iPad scrolling was fixed in the same series (commit subject of 5d9d15763b).
- Wheel events need explicit forwarding. Inferred from the function name.

## Open questions / not recorded

- The problem that triggered the change. Not recorded in the history.
- Benchmarks. Not recorded.
