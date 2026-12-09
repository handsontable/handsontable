/**
 * A rectangle in viewport coordinates.
 */
export interface SlotRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * One drop zone's transform-neutral geometry.
 */
export interface SlotZone<Z> {
  /**
   * What the host calls the zone.
   */
  zone: Z;
  /**
   * The zone's own rectangle.
   */
  rect: SlotRect;
  /**
   * The zone's chips in DOM order, excluding the dragged one, with in-flight slide offsets already subtracted.
   */
  chips: SlotRect[];
  /**
   * How the zone lays out its chips: `'row'` (the default) in wrapped lines, read by line then X
   * midpoint; `'column'` stacked one per line (the toolbar's zones), read by the Y midpoint alone.
   */
  direction?: 'row' | 'column';
  /**
   * `true` when the zone's chips run right to left (a `'row'` zone in an RTL layout): the first chip of a
   * line is the rightmost one, so the X midpoint rule is mirrored. A `'column'` zone ignores it.
   */
  rtl?: boolean;
}

/**
 * A drop position: the zone and the insertion index among its chips (the dragged one excluded).
 */
export interface DropSlot<Z> {
  zone: Z;
  index: number;
}

/**
 * Tells whether a point is inside a rectangle, edges included.
 *
 * @param {SlotRect} rect The rectangle.
 * @param {number} x The point's X.
 * @param {number} y The point's Y.
 * @returns {boolean}
 */
function contains(rect: SlotRect, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

/**
 * Returns the indices of the chips on the wrapped line nearest to `y`. Chips share a line when their
 * vertical ranges overlap the line's first chip.
 *
 * @param {SlotRect[]} chips The chips of a zone, in DOM order.
 * @param {number} y The pointer's Y.
 * @returns {number[]}
 */
function lineAt(chips: SlotRect[], y: number): number[] {
  const lines: number[][] = [];

  chips.forEach((chip, i) => {
    const current = lines[lines.length - 1];
    const first = current ? chips[current[0]] : null;

    if (current && first && chip.top < first.bottom && chip.bottom > first.top) {
      current.push(i);
    } else {
      lines.push([i]);
    }
  });

  let best: number[] = [];
  let bestDistance = Infinity;

  lines.forEach((line) => {
    const top = Math.min(...line.map(i => chips[i].top));
    const bottom = Math.max(...line.map(i => chips[i].bottom));
    // The distance from `y` to the line's vertical band; 0 inside it.
    const distance = Math.max(top - y, 0, y - bottom);

    if (distance < bestDistance) {
      best = line;
      bestDistance = distance;
    }
  });

  return best;
}

/**
 * Walks chips along one axis and returns the slot for a pointer at `position`: before the first chip whose
 * midpoint is past it, else `end`. On a midpoint exactly, `previous` keeps its slot when it is one of the
 * two around that chip.
 *
 * @param {object} target The zone under the pointer.
 * @param {number[]} indices The chips to walk, as indices into the zone's chips, in DOM order.
 * @param {Function} isBefore Tells whether the pointer is before a chip, from the chip's rectangle; `null`
 * means it is exactly on the chip's midpoint.
 * @param {object|null} previous The slot of the last call.
 * @param {number} end The slot when no chip is past the pointer.
 * @returns {object}
 */
function slotAmong<Z>(
  target: SlotZone<Z>,
  indices: number[],
  isBefore: (chip: SlotRect) => boolean | null,
  previous: DropSlot<Z> | null,
  end: number,
): DropSlot<Z> {
  for (let n = 0; n < indices.length; n += 1) {
    const i = indices[n];
    const before = isBefore(target.chips[i]);
    const keepsPrevious = before === null && previous !== null && previous.zone === target.zone &&
      (previous.index === i || previous.index === i + 1);

    if (keepsPrevious) {
      return { zone: target.zone, index: (previous as DropSlot<Z>).index };
    }

    if (before === true) {
      return { zone: target.zone, index: i };
    }
  }

  return { zone: target.zone, index: end };
}

/**
 * Compares a pointer coordinate with a chip's midpoint on one axis.
 *
 * @param {number} position The pointer's coordinate.
 * @param {number} middle The chip's midpoint.
 * @param {boolean} reversed `true` when the chips run toward smaller coordinates (RTL).
 * @returns {boolean|null} Whether the pointer is before the chip; `null` on the midpoint exactly.
 */
function beforeMiddle(position: number, middle: number, reversed: boolean): boolean | null {
  if (position === middle) {
    return null;
  }

  return reversed ? position > middle : position < middle;
}

/**
 * Zone under the point, then wrapped line by Y, then midpoint on X; in a `direction: 'column'` zone,
 * the Y midpoint alone. `previous` keeps hysteresis. Returns `null` outside every zone.
 *
 * A pointer exactly on a chip's midpoint sits on the boundary between the slots before and after that
 * chip; it keeps `previous` when that is one of the two, so the swap point and the swap-back point
 * are the same coordinate and a still pointer never flickers.
 *
 * In a zone marked `rtl` the chips of a line run right to left, so the pointer is before a chip when it
 * is to the right of the chip's midpoint.
 *
 * @param {object[]} zones The geometry of every zone that takes the drag.
 * @param {number} x The pointer's X, in viewport coordinates.
 * @param {number} y The pointer's Y, in viewport coordinates.
 * @param {object|null} previous The slot the last call returned.
 * @returns {object|null}
 */
export function computeDropSlot<Z>(
  zones: SlotZone<Z>[], x: number, y: number, previous: DropSlot<Z> | null,
): DropSlot<Z> | null {
  const target = zones.find(zone => contains(zone.rect, x, y));

  if (!target) {
    return null;
  }

  if (target.direction === 'column') {
    return slotAmong(
      target,
      target.chips.map((_, i) => i),
      chip => beforeMiddle(y, (chip.top + chip.bottom) / 2, false),
      previous,
      target.chips.length,
    );
  }

  const line = lineAt(target.chips, y);

  if (line.length === 0) {
    return { zone: target.zone, index: 0 };
  }

  return slotAmong(
    target,
    line,
    chip => beforeMiddle(x, (chip.left + chip.right) / 2, target.rtl === true),
    previous,
    line[line.length - 1] + 1,
  );
}
