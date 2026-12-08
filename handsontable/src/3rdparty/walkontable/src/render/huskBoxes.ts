import { addClass, setAttribute } from '../../../../helpers/dom/element';
import { A11Y_PRESENTATION } from '../../../../helpers/a11y';
import { noteAttached } from '../utils/attachedRows';

/**
 * The most husk rows one chunk box holds. A chunk is the unit the browser lays out when a husk enters
 * or leaves it, so the cost of a band step is bounded by this number and not by the husks of the hold.
 */
export const HUSK_CHUNK_ROWS = 500;

/**
 * The most chunk boxes one group box holds. A chunk that changes its height moves the chunks after it
 * in its group, and a group that changes its height moves the groups after it, so both lists stay
 * short whatever the number of husks.
 */
export const HUSK_GROUP_CHUNKS = 50;

/**
 * The sizes of the husk boxes of one grid.
 */
export interface HuskBoxSizes {
  /**
   * The most husk rows one chunk box holds.
   */
  chunkRows: number;
  /**
   * The most chunk boxes one group box holds.
   */
  groupChunks: number;
}

/**
 * The sizes every grid uses. Only a test gives a grid other sizes (`RowBandHold#huskBoxSizes`), to
 * reach the edge of a chunk and of a group with a few rows.
 */
export const HUSK_BOX_SIZES: Readonly<HuskBoxSizes> = Object.freeze({
  chunkRows: HUSK_CHUNK_ROWS,
  groupChunks: HUSK_GROUP_CHUNKS,
});

/**
 * The class of the row that carries the husk boxes of one run of husks in the TBODY. It is no row of
 * the grid: it holds one cell, and the cell holds the group boxes.
 */
export const HUSK_RUN_CLASSNAME = 'htHuskRun';

/**
 * The class of a group box.
 */
export const HUSK_GROUP_CLASSNAME = 'htHuskGroup';

/**
 * The class of a chunk box.
 */
export const HUSK_CHUNK_CLASSNAME = 'htHuskChunk';

/**
 * The class of the table inside a chunk box, which holds the husk rows.
 */
export const HUSK_TABLE_CLASSNAME = 'htHuskTable';

/**
 * The rows one chunk box holds, as an inclusive range of source rows.
 */
export interface HuskChunkPlan {
  /**
   * The index of the chunk: `floor(row / chunkRows)` for each of its rows.
   */
  chunk: number;
  /**
   * The first source row.
   */
  from: number;
  /**
   * The last source row.
   */
  to: number;
}

/**
 * The chunk boxes one group box holds.
 */
export interface HuskGroupPlan {
  /**
   * The index of the group: `floor(chunk / groupChunks)` for each of its chunks.
   */
  group: number;
  /**
   * The chunks, in row order.
   */
  chunks: HuskChunkPlan[];
}

/**
 * The heights of the boxes of a plan.
 */
export interface HuskGroupHeights {
  /**
   * The height of the group box: the sum of its chunk boxes.
   */
  height: number;
  /**
   * The height of each chunk box: the sum of its rows.
   */
  chunks: number[];
}

/**
 * Returns the index of the chunk a source row belongs to. The index follows from the row alone, so a
 * husk goes to the same chunk whatever the order the rows became husks in.
 *
 * @param {number} sourceRow The source row.
 * @param {number} [chunkRows] The most husk rows one chunk holds.
 * @returns {number}
 */
export function huskChunkOf(sourceRow: number, chunkRows: number = HUSK_CHUNK_ROWS): number {
  return Math.floor(sourceRow / chunkRows);
}

/**
 * Returns the index of the group a chunk belongs to.
 *
 * @param {number} chunk The index of the chunk.
 * @param {number} [groupChunks] The most chunks one group holds.
 * @returns {number}
 */
export function huskGroupOf(chunk: number, groupChunks: number = HUSK_GROUP_CHUNKS): number {
  return Math.floor(chunk / groupChunks);
}

/**
 * Plans the boxes of one run of husks: the consecutive source rows `from` to `to`. The rows are cut
 * at the chunk boundaries and the chunks at the group boundaries, so the first and the last chunk of
 * a run can hold fewer rows than a full one.
 *
 * @param {number} from The first source row of the run.
 * @param {number} to The last source row of the run.
 * @param {HuskBoxSizes} [sizes] The sizes of the boxes.
 * @returns {HuskGroupPlan[]} The groups in row order; empty when `to < from`.
 */
export function planHuskBoxes(from: number, to: number, sizes: HuskBoxSizes = HUSK_BOX_SIZES): HuskGroupPlan[] {
  const groups: HuskGroupPlan[] = [];

  for (let row = from; row <= to;) {
    const chunk = huskChunkOf(row, sizes.chunkRows);
    const group = huskGroupOf(chunk, sizes.groupChunks);
    const chunkEnd = Math.min(to, ((chunk + 1) * sizes.chunkRows) - 1);
    const last = groups[groups.length - 1];
    const plan = { chunk, from: row, to: chunkEnd };

    if (last !== undefined && last.group === group) {
      last.chunks.push(plan);
    } else {
      groups.push({ group, chunks: [plan] });
    }

    row = chunkEnd + 1;
  }

  return groups;
}

/**
 * Sums the heights of the boxes of a plan. A box carries its height itself: the table of rows that
 * hold no cell has no height in every engine, and a box with a fixed size is what lets the browser
 * skip its rows.
 *
 * @param {HuskGroupPlan[]} plan The plan of a run.
 * @param {function(number): number} heightOf Answers the height of a source row.
 * @returns {HuskGroupHeights[]} The heights, one entry for each group of the plan.
 */
export function sumHuskBoxHeights(plan: HuskGroupPlan[], heightOf: (sourceRow: number) => number): HuskGroupHeights[] {
  return plan.map(({ chunks }) => {
    const heights = chunks.map(({ from, to }) => {
      let height = 0;

      for (let row = from; row <= to; row++) {
        height += heightOf(row);
      }

      return height;
    });

    return { height: heights.reduce((sum, height) => sum + height, 0), chunks: heights };
  });
}

/**
 * What the boxes remember of a group or a chunk box.
 */
interface BoxRecord {
  /**
   * The index of the group or the chunk.
   */
  index: number;
  /**
   * The height written on the box.
   */
  height: number;
}

/**
 * Keeps the husk rows of a row hold in boxes, so the cost of a band step does not grow with the
 * number of husks.
 *
 *   <tbody> (root node)
 *     ├ <tr class="htHuskRun">                 one for each run of consecutive husks
 *     │   └ <td>
 *     │       └ <div class="htHuskGroup">      up to `groupChunks` chunks, fixed height
 *     │           └ <div class="htHuskChunk">  up to `chunkRows` rows, fixed height
 *     │               └ <table><tbody>
 *     │                   ├ <tr>               a husk
 *     │                   └ <tr>
 *     ├ <tr>                                   a row of the band
 *     └ <tr>.
 *
 * A husk stays the same element, in row order among the rows of the TBODY. A run stands in the TBODY
 * where its husks stood, so a row that keeps its cells (a band row, the row that holds the focus)
 * never moves: a run ends before such a row and another one starts after it. Every wrapper is
 * presentational, so a husk is still a row of the TBODY's row group for assistive technology.
 */
export class HuskBoxes {
  /**
   * The TBODY the runs stand in.
   */
  #rootNode: HTMLElement;
  /**
   * Whether the wrappers get the presentation role.
   */
  #isAriaEnabled: () => boolean;
  /**
   * Answers the sizes of the boxes. They must not change while a box stands in the TBODY.
   */
  #getSizes: () => HuskBoxSizes;
  /**
   * The runs in the TBODY.
   */
  #runs = new Set<HTMLElement>();
  /**
   * The index and the height of each group and chunk box.
   */
  #records = new WeakMap<Element, BoxRecord>();
  /**
   * The height of each boxed husk.
   */
  #heights = new WeakMap<Element, number>();

  /**
   * @param {HTMLElement} rootNode The TBODY the runs stand in.
   * @param {function(): boolean} isAriaEnabled Answers whether the table writes ARIA attributes.
   * @param {function(): HuskBoxSizes} [getSizes] Answers the sizes of the boxes.
   */
  constructor(
    rootNode: HTMLElement,
    isAriaEnabled: () => boolean,
    getSizes: () => HuskBoxSizes = () => HUSK_BOX_SIZES,
  ) {
    this.#rootNode = rootNode;
    this.#isAriaEnabled = isAriaEnabled;
    this.#getSizes = getSizes;
  }

  /**
   * The number of runs in the TBODY.
   *
   * @returns {number}
   */
  get runsCount(): number {
    return this.#runs.size;
  }

  /**
   * Tells whether a row element is in a box.
   *
   * @param {Element} TR The row element.
   * @returns {boolean}
   */
  isBoxed(TR: Element): boolean {
    return this.#heights.has(TR);
  }

  /**
   * Returns the child of the TBODY that stands for a row element in the order of the TBODY: the run
   * of a boxed husk, the element itself otherwise.
   *
   * @param {HTMLElement} TR The row element.
   * @returns {HTMLElement}
   */
  slotOf(TR: HTMLElement): HTMLElement {
    return this.isBoxed(TR) ? this.#runOf(this.#chunkOf(TR)) : TR;
  }

  /**
   * Tells whether a boxed husk is the last row of its run.
   *
   * @param {HTMLElement} TR The row element.
   * @returns {boolean}
   */
  isLastOfRun(TR: HTMLElement): boolean {
    if (!this.isBoxed(TR) || TR.nextElementSibling !== null) {
      return false;
    }

    const chunk = this.#chunkOf(TR);

    return chunk.nextElementSibling === null && chunk.parentElement!.nextElementSibling === null;
  }

  /**
   * Moves a husk from the TBODY into a box. The husk joins the run that ends before it, else the run
   * that starts after it, else a new run that takes its place. The caller empties the row of its
   * cells first: only a row without cells may move.
   *
   * @param {HTMLElement} TR The row element, a child of the TBODY.
   * @param {number} sourceRow The source row the element shows.
   * @param {number} height The height of the row.
   */
  box(TR: HTMLElement, sourceRow: number, height: number) {
    const previous = TR.previousElementSibling as HTMLElement | null;
    const next = TR.nextElementSibling as HTMLElement | null;
    let run: HTMLElement;
    let atEnd = true;

    if (previous !== null && this.#runs.has(previous)) {
      run = previous;

    } else if (next !== null && this.#runs.has(next)) {
      run = next;
      atEnd = false;

    } else {
      run = this.#createRun(TR);
    }

    const cell = run.firstElementChild as HTMLElement;
    const sizes = this.#getSizes();
    const chunkIndex = huskChunkOf(sourceRow, sizes.chunkRows);
    const groupIndex = huskGroupOf(chunkIndex, sizes.groupChunks);
    const edgeGroup = (atEnd ? cell.lastElementChild : cell.firstElementChild) as HTMLElement | null;
    const edgeChunk = (atEnd ? edgeGroup?.lastElementChild : edgeGroup?.firstElementChild) as HTMLElement | null;
    let chunk = edgeChunk ?? null;

    if (chunk === null || this.#records.get(chunk)!.index !== chunkIndex) {
      let group = edgeGroup;

      if (group === null || this.#records.get(group)!.index !== groupIndex) {
        group = this.#createBox(HUSK_GROUP_CLASSNAME, groupIndex);
        cell.insertBefore(group, atEnd ? null : cell.firstChild);
      }

      chunk = this.#createChunk(chunkIndex);
      group.insertBefore(chunk, atEnd ? null : group.firstChild);
    }

    const rows = this.#rowsOf(chunk);

    noteAttached(rows.insertBefore(TR, atEnd ? null : rows.firstChild));
    this.#heights.set(TR, height);
    this.#resize(chunk, height);
  }

  /**
   * Moves a boxed husk back into the TBODY, to the place it has in row order: after its run when it
   * is the run's last row, before the run when it is the first one. A husk inside a run splits the
   * run first, so the rows after it stand in a run of their own. The caller gives the row its cells
   * after this.
   *
   * @param {HTMLElement} TR The row element.
   */
  unbox(TR: HTMLElement) {
    if (!this.isBoxed(TR)) {
      return;
    }

    const chunk = this.#chunkOf(TR);
    const run = this.#runOf(chunk);
    const isFirst = TR.previousElementSibling === null && chunk.previousElementSibling === null &&
      chunk.parentElement!.previousElementSibling === null;

    if (!isFirst && !this.isLastOfRun(TR)) {
      this.#splitAfter(TR);
    }

    const height = this.#heights.get(TR)!;

    this.#heights.delete(TR);
    noteAttached(this.#rootNode.insertBefore(TR, isFirst ? run : run.nextSibling));
    this.#resize(chunk, -height);
    this.#dropEmpty(chunk);
  }

  /**
   * Removes a boxed husk from the document.
   *
   * @param {HTMLElement} TR The row element.
   */
  remove(TR: HTMLElement) {
    if (!this.isBoxed(TR)) {
      return;
    }

    const chunk = this.#chunkOf(TR);
    const height = this.#heights.get(TR)!;

    this.#heights.delete(TR);
    this.#rowsOf(chunk).removeChild(TR);
    this.#resize(chunk, -height);
    this.#dropEmpty(chunk);
  }

  /**
   * Removes every run from the TBODY, with the husks they hold. The work is one removal for each
   * run, whatever the number of husks.
   */
  clear() {
    this.#runs.forEach((run) => {
      if (run.parentNode === this.#rootNode) {
        this.#rootNode.removeChild(run);
      }
    });
    this.#runs.clear();
    this.#heights = new WeakMap();
  }

  /**
   * Creates a run in the TBODY, before the given row.
   *
   * @param {HTMLElement} before The child of the TBODY the run goes before.
   * @returns {HTMLElement}
   */
  #createRun(before: HTMLElement): HTMLElement {
    const rootDocument = this.#rootNode.ownerDocument;
    const run = rootDocument.createElement('tr');
    const cell = rootDocument.createElement('td');

    addClass(run, HUSK_RUN_CLASSNAME);
    this.#makePresentational(run);
    this.#makePresentational(cell);
    run.appendChild(cell);
    this.#rootNode.insertBefore(run, before);
    this.#runs.add(run);

    return run;
  }

  /**
   * Creates a group or a chunk box.
   *
   * @param {string} className The class of the box.
   * @param {number} index The index of the group or the chunk.
   * @returns {HTMLElement}
   */
  #createBox(className: string, index: number): HTMLElement {
    const box = this.#rootNode.ownerDocument.createElement('div');

    addClass(box, className);
    this.#makePresentational(box);
    box.style.height = '0px';
    this.#records.set(box, { index, height: 0 });

    return box;
  }

  /**
   * Creates a chunk box with its table.
   *
   * @param {number} index The index of the chunk.
   * @returns {HTMLElement}
   */
  #createChunk(index: number): HTMLElement {
    const rootDocument = this.#rootNode.ownerDocument;
    const chunk = this.#createBox(HUSK_CHUNK_CLASSNAME, index);
    const table = rootDocument.createElement('table');
    const rows = rootDocument.createElement('tbody');

    addClass(table, HUSK_TABLE_CLASSNAME);
    this.#makePresentational(table);
    this.#makePresentational(rows);
    table.appendChild(rows);
    chunk.appendChild(table);

    return chunk;
  }

  /**
   * Gives a wrapper the presentation role, so the rows it holds stay rows of the grid's row group.
   *
   * @param {HTMLElement} element The wrapper.
   */
  #makePresentational(element: HTMLElement) {
    if (this.#isAriaEnabled()) {
      setAttribute(element, [A11Y_PRESENTATION()]);
    }
  }

  /**
   * Returns the chunk box of a boxed husk.
   *
   * @param {Element} TR The row element.
   * @returns {HTMLElement}
   */
  #chunkOf(TR: Element): HTMLElement {
    return TR.parentElement!.parentElement!.parentElement!;
  }

  /**
   * Returns the element of a chunk box that holds the husk rows.
   *
   * @param {HTMLElement} chunk The chunk box.
   * @returns {HTMLElement}
   */
  #rowsOf(chunk: HTMLElement): HTMLElement {
    return chunk.firstElementChild!.firstElementChild as HTMLElement;
  }

  /**
   * Returns the run of a chunk box.
   *
   * @param {HTMLElement} chunk The chunk box.
   * @returns {HTMLElement}
   */
  #runOf(chunk: HTMLElement): HTMLElement {
    return chunk.parentElement!.parentElement!.parentElement!;
  }

  /**
   * Changes the height of a chunk box and of its group box.
   *
   * @param {HTMLElement} chunk The chunk box.
   * @param {number} delta The change of the height.
   */
  #resize(chunk: HTMLElement, delta: number) {
    this.#resizeBox(chunk, delta);
    this.#resizeBox(chunk.parentElement!, delta);
  }

  /**
   * Changes the height of one box.
   *
   * @param {HTMLElement} box The group or chunk box.
   * @param {number} delta The change of the height.
   */
  #resizeBox(box: HTMLElement, delta: number) {
    const record = this.#records.get(box)!;

    record.height += delta;
    box.style.height = `${Math.max(0, record.height)}px`;
  }

  /**
   * Removes a chunk box that holds no row, then its group box and its run when they are empty too.
   *
   * @param {HTMLElement} chunk The chunk box.
   */
  #dropEmpty(chunk: HTMLElement) {
    if (this.#rowsOf(chunk).firstElementChild !== null) {
      return;
    }

    const group = chunk.parentElement!;

    group.removeChild(chunk);

    if (group.firstElementChild !== null) {
      return;
    }

    const cell = group.parentElement!;

    cell.removeChild(group);

    if (cell.firstElementChild === null) {
      const run = cell.parentElement!;

      this.#runs.delete(run);
      run.parentNode?.removeChild(run);
    }
  }

  /**
   * Splits a run after a husk: the rows after it move to a new run that follows the old one, so the
   * husk becomes the last row of its run. The rows after it in its chunk move one by one (fewer than
   * the rows of one chunk); the chunks after that chunk and the groups after its group move as whole
   * boxes.
   *
   * @param {HTMLElement} TR The row element.
   */
  #splitAfter(TR: HTMLElement) {
    const chunk = this.#chunkOf(TR);
    const group = chunk.parentElement!;
    const run = this.#runOf(chunk);
    const tailRun = this.#createRun(run);
    const tailCell = tailRun.firstElementChild as HTMLElement;

    this.#rootNode.insertBefore(tailRun, run.nextSibling);

    if (TR.nextElementSibling !== null || chunk.nextElementSibling !== null) {
      const tailGroup = this.#createBox(HUSK_GROUP_CLASSNAME, this.#records.get(group)!.index);

      tailCell.appendChild(tailGroup);
      this.#moveRowsAfter(TR, chunk, tailGroup);

      while (chunk.nextElementSibling !== null) {
        const moved = chunk.nextElementSibling as HTMLElement;
        const { height } = this.#records.get(moved)!;

        tailGroup.appendChild(moved);
        this.#resizeBox(group, -height);
        this.#resizeBox(tailGroup, height);
      }
    }

    while (group.nextElementSibling !== null) {
      tailCell.appendChild(group.nextElementSibling);
    }
  }

  /**
   * Moves the rows after a husk in its chunk to a new chunk of the same index, in another group.
   *
   * @param {HTMLElement} TR The row element.
   * @param {HTMLElement} chunk The chunk box of the row.
   * @param {HTMLElement} tailGroup The group box the new chunk goes to.
   */
  #moveRowsAfter(TR: HTMLElement, chunk: HTMLElement, tailGroup: HTMLElement) {
    if (TR.nextElementSibling === null) {
      return;
    }

    const tailChunk = this.#createChunk(this.#records.get(chunk)!.index);
    const tailRows = this.#rowsOf(tailChunk);
    let height = 0;

    tailGroup.appendChild(tailChunk);

    while (TR.nextElementSibling !== null) {
      height += this.#heights.get(TR.nextElementSibling)!;
      tailRows.appendChild(TR.nextElementSibling);
    }

    this.#resize(chunk, -height);
    this.#resize(tailChunk, height);
  }
}
