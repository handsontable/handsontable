/**
 * Places the spreader - the box that holds the rendered rows and columns - at the offset of the
 * first rendered row and column inside the hider.
 *
 * The offset is written as a CSS transform, not as the `top`/`left` insets. The spreader is
 * repositioned on every scroll draw, and a change to an inset is a layout move that the browser
 * reports as a layout shift: it subtracts the scroll distance, but the spreader can only sit on a
 * row boundary, so a sub-row remainder is reported on every frame and the page's CLS grows without
 * bound (DEV-54). A transform moves pixels without moving layout and is exempt from that accounting.
 *
 * The consequence for readers: `offsetTop`/`offsetLeft` and the `offset()` helper walk the layout
 * chain, so they no longer see this movement. Read it back with `getSpreaderOffset()` and add it
 * wherever a cell's document position is compared against an element outside the spreader.
 * `getBoundingClientRect()` is unaffected.
 *
 * The last written offset is kept per element so each axis can be written by a different overlay
 * (the top overlay owns the vertical axis, the inline-start overlay the horizontal one) without
 * either reading the DOM back. The record also knows whether the transform is currently LIFTED:
 * during a native scrollbar drag the sticky-scroll strategy positions the element through the
 * insets instead, which the offset chain does see, so `getSpreaderOffset()` reports zero for as
 * long as that lasts - otherwise every reader would count the offset twice.
 */
interface SpreaderOffsetRecord {
  x: number;
  y: number;
  lifted: boolean;
}

const offsets = new WeakMap<HTMLElement, SpreaderOffsetRecord>();

/**
 * @param {HTMLElement} spreader The spreader element.
 * @returns {SpreaderOffsetRecord} The element's record, created on first use.
 */
function recordFor(spreader: HTMLElement): SpreaderOffsetRecord {
  let record = offsets.get(spreader);

  if (!record) {
    record = { x: 0, y: 0, lifted: false };
    offsets.set(spreader, record);
  }

  return record;
}

/**
 * Returns the offset the transform currently applies, in physical pixels. `x` is negative in RTL,
 * where the spreader moves away from the hider's right edge. Zero while the transform is lifted:
 * the insets position the element then, and the offset chain already accounts for those.
 *
 * @param {HTMLElement} spreader The spreader element.
 * @returns {{ x: number, y: number }}
 */
export function getSpreaderOffset(spreader: HTMLElement): { x: number; y: number } {
  const record = offsets.get(spreader);

  if (!record || record.lifted) {
    return { x: 0, y: 0 };
  }

  return { x: record.x, y: record.y };
}

/**
 * Records one axis of the spreader offset and, unless the write is suspended, applies the
 * resulting transform. A write that changes nothing is skipped: the master spreader's vertical
 * axis is written by the top AND the bottom overlay on every draw, with the same value.
 *
 * @param {HTMLElement} spreader The spreader element.
 * @param {'x' | 'y'} axis The axis to set.
 * @param {number} value The offset in physical pixels.
 * @param {boolean} [suspended=false] When `true` only the record is updated - the sticky-scroll
 * strategy owns the element's position for the duration of a scrollbar drag.
 */
export function setSpreaderOffset(
  spreader: HTMLElement, axis: 'x' | 'y', value: number, suspended: boolean = false
): void {
  const record = recordFor(spreader);

  if (record[axis] === value) {
    return;
  }

  record[axis] = value;

  if (!suspended) {
    applySpreaderTransform(spreader);
  }
}

/**
 * Writes the recorded offset to the element as a transform and marks it applied. A zero offset
 * clears the property so an unscrolled grid carries no transform at all.
 *
 * @param {HTMLElement} spreader The spreader element.
 */
export function applySpreaderTransform(spreader: HTMLElement): void {
  const record = recordFor(spreader);

  record.lifted = false;
  writeStickyCompensation(spreader, record.x, record.y);

  if (spreader.dataset.htSticky === '3') {
    writeRowGroupOffset(spreader, record.x, record.y);

    return;
  }

  if (spreader.dataset.htSticky === '2') {
    // SPIKE: the vertical offset is a filler row of the table, so only the horizontal one is a transform.
    writeVerticalFiller(spreader, record.y);
    spreader.style.transform = record.x === 0 ? '' : `translate(${record.x}px, 0px)`;

    return;
  }

  if (record.x === 0 && record.y === 0) {
    spreader.style.transform = '';

    return;
  }

  spreader.style.transform = `translate(${record.x}px, ${record.y}px)`;
}

/**
 * SPIKE: a sticky cell is placed by layout, and the transform that moves the spreader is not layout.
 * The cell's inset takes the offset back, so the cell lands on the scrollport's edge.
 *
 * @param {HTMLElement} spreader The spreader element.
 * @param {number} x The horizontal offset the transform applies.
 * @param {number} y The vertical offset the transform applies.
 */
function writeStickyCompensation(spreader: HTMLElement, x: number, y: number): void {
  if (!spreader.dataset.htSticky || spreader.dataset.htSticky === '3') {
    return;
  }

  spreader.style.setProperty('--ht-sticky-x', `${-Math.abs(x)}px`);
  spreader.style.setProperty('--ht-sticky-y', spreader.dataset.htSticky === '2' ? '0px' : `${-y}px`);
}

interface RowGroupState {
  body: HTMLElement;
  filler: HTMLElement;
  rule: CSSStyleRule | null;
  cellRule: CSSStyleRule | null;
  borderRule: CSSStyleRule | null;
  x: number;
  y: number;
  total: number;
}

const rowGroups = new WeakMap<HTMLElement, RowGroupState>();
let stickyIds = 0;

/**
 * SPIKE: the third layout. The header rows stay untransformed, so they need no compensation and stay on
 * the scrollport's edge at every scroll position: only the row group of the rendered rows is moved down, by
 * a transform (no layout, no repaint of the rows). A filler row after it, as tall as the scroll range and
 * resized only when that range changes, makes the table's box span the range. The horizontal offset stays a
 * transform of the spreader, and the row headers take it back through one stylesheet rule: a custom
 * property on the spreader would restyle every cell on each draw.
 *
 * @param {HTMLElement} spreader The spreader element.
 * @param {number} x The horizontal offset.
 * @param {number} y The vertical offset of the first rendered row.
 */
function writeRowGroupOffset(spreader: HTMLElement, offsetX: number, y: number): void {
  let x = offsetX;
  let state = rowGroups.get(spreader);

  if (!state) {
    const table = spreader.querySelector(':scope > table') as HTMLTableElement | null;
    const body = table?.tBodies[0] as HTMLElement | undefined;

    if (!table || !body) {
      return;
    }

    const doc = table.ownerDocument;
    const filler = doc.createElement('tbody');
    const style = doc.createElement('style');

    filler.className = 'htStickyFiller';
    filler.setAttribute('aria-hidden', 'true');
    filler.innerHTML = '<tr><td colspan="10000"></td></tr>';
    table.appendChild(filler);

    stickyIds += 1;
    spreader.dataset.htSid = `${stickyIds}`;
    style.textContent = `[data-ht-sid="${stickyIds}"] > table > tbody > tr > th,` +
      `[data-ht-sid="${stickyIds}"] > table > thead > tr > th:first-child{}` +
      `[data-ht-sid="${stickyIds}"] .htStickyStart{}` +
      `[data-ht-sid="${stickyIds}"] > .htBorders{position:absolute;top:0;inset-inline-start:0}`;
    spreader.parentElement?.appendChild(style);

    state = {
      body, filler, rule: (style.sheet?.cssRules[0] ?? null) as CSSStyleRule | null,
      cellRule: (style.sheet?.cssRules[1] ?? null) as CSSStyleRule | null,
      borderRule: (style.sheet?.cssRules[2] ?? null) as CSSStyleRule | null, x: 0, y: 0, total: -1,
    };
    rowGroups.set(spreader, state);
  }

  // The virtual band starts after the frozen columns the table renders itself.
  x = Math.sign(x) * Math.max(0, Math.abs(x) - (parseFloat(spreader.dataset.htFrozenWidth ?? '') || 0));

  const total = parseFloat(spreader.parentElement?.style.height ?? '') || 0;

  if (total !== state.total) {
    state.total = total;
    (state.filler.firstChild as HTMLElement).style.height = `${total}px`;
  }
  if (y !== state.y) {
    state.y = y;
    state.body.style.transform = y === 0 ? '' : `translateY(${y}px)`;
    // The selection borders are siblings of the table, so they follow the row group by the same offset.
    state.borderRule?.style.setProperty('transform', `translateY(${y}px)`);
  }
  if (x !== state.x) {
    state.x = x;
    spreader.style.transform = x === 0 ? '' : `translate(${x}px, 0px)`;
    state.rule?.style.setProperty('inset-inline-start', `${-Math.abs(x)}px`, 'important');
    state.cellRule?.style.setProperty('--ht-sx', `${-Math.abs(x)}px`);
  }
}

const fillers = new WeakMap<HTMLElement, { lead: HTMLElement; trail: HTMLElement }>();

/**
 * SPIKE: places the rendered rows with a filler row before them and one after them, both inside the
 * table. The table's box then spans the whole scroll range, so a sticky header stays on the scrollport's
 * edge at every scroll position, drawn or not. A transform leaves the table's box as tall as the rendered
 * rows, and the header leaves with it once the scroll runs past them.
 *
 * @param {HTMLElement} spreader The spreader element.
 * @param {number} y The vertical offset of the first rendered row.
 */
function writeVerticalFiller(spreader: HTMLElement, y: number): void {
  const table = spreader.querySelector(':scope > table') as HTMLTableElement | null;

  if (!table) {
    return;
  }

  let pair = fillers.get(spreader);

  if (!pair) {
    const create = () => {
      const group = table.ownerDocument.createElement('tbody');
      const row = table.ownerDocument.createElement('tr');
      const cell = table.ownerDocument.createElement('td');

      group.className = 'htStickyFiller';
      group.setAttribute('aria-hidden', 'true');
      cell.colSpan = 10000;
      row.appendChild(cell);
      group.appendChild(row);

      return group;
    };

    pair = { lead: create(), trail: create() };
    table.insertBefore(pair.lead, table.tBodies[0] ?? null);
    table.appendChild(pair.trail);
    fillers.set(spreader, pair);
  }

  const total = parseFloat(spreader.parentElement?.style.height ?? '') || 0;

  (pair.lead.firstChild as HTMLElement).style.height = `${y}px`;
  pair.lead.style.display = y > 0 ? '' : 'none';
  (pair.trail.firstChild as HTMLElement).style.height = `${Math.max(0, total - y)}px`;
}

/**
 * Removes the transform and marks it lifted, keeping the recorded offset so it can be re-applied.
 * While lifted, `getSpreaderOffset()` reports zero.
 *
 * @param {HTMLElement} spreader The spreader element.
 */
export function clearSpreaderTransform(spreader: HTMLElement): void {
  recordFor(spreader).lifted = true;
  spreader.style.transform = '';
  writeStickyCompensation(spreader, 0, 0);

  if (spreader.dataset.htSticky === '2') {
    writeVerticalFiller(spreader, 0);
  }
  if (spreader.dataset.htSticky === '3') {
    writeRowGroupOffset(spreader, 0, 0);
  }
}
