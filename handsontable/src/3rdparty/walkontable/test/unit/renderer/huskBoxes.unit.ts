import {
  HUSK_BOX_SIZES,
  HUSK_CHUNK_ROWS,
  HUSK_GROUP_CHUNKS,
  HuskBoxes,
  huskChunkOf,
  huskGroupOf,
  planHuskBoxes,
  sumHuskBoxHeights,
} from 'walkontable/render/huskBoxes';

const GROUP_ROWS = HUSK_CHUNK_ROWS * HUSK_GROUP_CHUNKS;

describe('planHuskBoxes', () => {
  it('should plan nothing for an empty run', () => {
    expect(planHuskBoxes(5, 4)).toEqual([]);
  });

  it('should keep a run inside one chunk in one box', () => {
    expect(planHuskBoxes(3, 40)).toEqual([{ group: 0, chunks: [{ chunk: 0, from: 3, to: 40 }] }]);
  });

  it('should cut a run at the chunk boundaries', () => {
    expect(planHuskBoxes(HUSK_CHUNK_ROWS - 2, (HUSK_CHUNK_ROWS * 2) + 1)).toEqual([{
      group: 0,
      chunks: [
        { chunk: 0, from: HUSK_CHUNK_ROWS - 2, to: HUSK_CHUNK_ROWS - 1 },
        { chunk: 1, from: HUSK_CHUNK_ROWS, to: (HUSK_CHUNK_ROWS * 2) - 1 },
        { chunk: 2, from: HUSK_CHUNK_ROWS * 2, to: (HUSK_CHUNK_ROWS * 2) + 1 },
      ],
    }]);
  });

  it('should cut the chunks at the group boundaries', () => {
    const plan = planHuskBoxes(GROUP_ROWS - 1, GROUP_ROWS);

    expect(plan).toEqual([
      { group: 0, chunks: [{ chunk: HUSK_GROUP_CHUNKS - 1, from: GROUP_ROWS - 1, to: GROUP_ROWS - 1 }] },
      { group: 1, chunks: [{ chunk: HUSK_GROUP_CHUNKS, from: GROUP_ROWS, to: GROUP_ROWS }] },
    ]);
  });

  it('should never plan a chunk above the row limit or a group above the chunk limit', () => {
    const plan = planHuskBoxes(137, (GROUP_ROWS * 2) + 911);
    let rows = 0;

    plan.forEach(({ group, chunks }) => {
      expect(chunks.length).toBeLessThanOrEqual(HUSK_GROUP_CHUNKS);

      chunks.forEach(({ chunk, from, to }) => {
        expect(to - from + 1).toBeLessThanOrEqual(HUSK_CHUNK_ROWS);
        expect(huskChunkOf(from)).toBe(chunk);
        expect(huskChunkOf(to)).toBe(chunk);
        expect(huskGroupOf(chunk)).toBe(group);
        rows += to - from + 1;
      });
    });

    expect(rows).toBe((GROUP_ROWS * 2) + 911 - 137 + 1);
    expect(plan.length).toBe(3);
  });
});

describe('the sizes of the husk boxes', () => {
  it('should keep 500 rows in a chunk and 50 chunks in a group by default', () => {
    expect(HUSK_BOX_SIZES).toEqual({ chunkRows: 500, groupChunks: 50 });
    expect(Object.isFrozen(HUSK_BOX_SIZES)).toBe(true);
    expect(planHuskBoxes(0, 15)).toEqual([{ group: 0, chunks: [{ chunk: 0, from: 0, to: 15 }] }]);
  });

  it('should cut the rows at the chunks and the chunks at the groups of the given sizes', () => {
    expect(planHuskBoxes(0, 15, { chunkRows: 4, groupChunks: 2 })).toEqual([
      { group: 0, chunks: [{ chunk: 0, from: 0, to: 3 }, { chunk: 1, from: 4, to: 7 }] },
      { group: 1, chunks: [{ chunk: 2, from: 8, to: 11 }, { chunk: 3, from: 12, to: 15 }] },
    ]);
    expect(planHuskBoxes(3, 9, { chunkRows: 2, groupChunks: 3 })).toEqual([
      { group: 0, chunks: [{ chunk: 1, from: 3, to: 3 }, { chunk: 2, from: 4, to: 5 }] },
      { group: 1, chunks: [{ chunk: 3, from: 6, to: 7 }, { chunk: 4, from: 8, to: 9 }] },
    ]);
    expect(huskChunkOf(9, 4)).toBe(2);
    expect(huskGroupOf(5, 2)).toBe(2);
  });
});

describe('sumHuskBoxHeights', () => {
  it('should give each chunk the sum of its rows and each group the sum of its chunks', () => {
    const plan = planHuskBoxes(HUSK_CHUNK_ROWS - 2, HUSK_CHUNK_ROWS + 1);
    const heightOf = (row: number) => (row % 2 === 0 ? 23 : 40.5);

    expect(sumHuskBoxHeights(plan, heightOf)).toEqual([{ height: 127, chunks: [63.5, 63.5] }]);
  });
});

describe('HuskBoxes', () => {
  const ROW_HEIGHT = 23;
  let rootNode: HTMLElement;
  let boxes: HuskBoxes;
  let rows: HTMLElement[];

  /**
   * Builds a TBODY with one row element for each source row from `first`.
   *
   * @param {number} first The first source row.
   * @param {number} count The number of rows.
   */
  function build(first: number, count: number) {
    const table = document.createElement('table');

    rootNode = document.createElement('tbody');
    table.appendChild(rootNode);
    document.body.appendChild(table);
    boxes = new HuskBoxes(rootNode, () => true);
    rows = [];

    for (let index = 0; index < count; index++) {
      const tr = document.createElement('tr');

      tr.dataset.source = `${first + index}`;
      rootNode.appendChild(tr);
      rows.push(tr);
    }
  }

  /**
   * The source rows of the row elements, in document order.
   *
   * @returns {number[]}
   */
  function order(): number[] {
    return Array.from(rootNode.querySelectorAll('tr[data-source]'))
      .map(tr => Number((tr as HTMLElement).dataset.source));
  }

  /**
   * The boxes of every run: for each run its groups, for each group its chunks as `[rows, height]`.
   *
   * @returns {Array}
   */
  function shape() {
    return Array.from(rootNode.querySelectorAll('tr.htHuskRun')).map(run => (
      Array.from(run.querySelectorAll('.htHuskGroup')).map(group => ({
        height: (group as HTMLElement).style.height,
        chunks: Array.from(group.querySelectorAll('.htHuskChunk')).map(chunk => [
          chunk.querySelectorAll('tr').length,
          (chunk as HTMLElement).style.height,
        ]),
      }))
    ));
  }

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('should box a run of husks to the boxes of the plan, with the heights of the plan', () => {
    const first = HUSK_CHUNK_ROWS - 3;

    build(first, 8);
    rows.slice(0, 6).forEach((tr, index) => boxes.box(tr, first + index, ROW_HEIGHT + index));

    const plan = planHuskBoxes(first, first + 5);
    const heights = sumHuskBoxHeights(plan, row => ROW_HEIGHT + row - first);

    expect(boxes.runsCount).toBe(1);
    expect(shape()).toEqual([plan.map(({ chunks }, group) => ({
      height: `${heights[group].height}px`,
      chunks: chunks.map(({ from, to }, chunk) => [to - from + 1, `${heights[group].chunks[chunk]}px`]),
    }))]);
    expect(order()).toEqual(rows.map((tr, index) => first + index));
    expect(Array.from(rootNode.children)).toEqual([boxes.slotOf(rows[0]), rows[6], rows[7]]);
  });

  it('should build the same boxes when the rows become husks from the last one to the first one', () => {
    const first = HUSK_CHUNK_ROWS - 3;

    build(first, 8);
    rows.slice(2).reverse().forEach((tr, index) => boxes.box(tr, first + 7 - index, ROW_HEIGHT));

    expect(boxes.runsCount).toBe(1);
    expect(shape()).toEqual([[{
      height: `${ROW_HEIGHT * 6}px`,
      chunks: [[1, `${ROW_HEIGHT}px`], [5, `${ROW_HEIGHT * 5}px`]],
    }]]);
    expect(order()).toEqual(rows.map((tr, index) => first + index));
    expect(Array.from(rootNode.children)).toEqual([rows[0], rows[1], boxes.slotOf(rows[2])]);
  });

  it('should give every wrapper the presentation role and leave the husk as it is', () => {
    build(0, 3);
    rows[0].setAttribute('role', 'row');
    boxes.box(rows[0], 0, ROW_HEIGHT);

    const run = boxes.slotOf(rows[0]);
    const wrappers = [run, ...Array.from(run.querySelectorAll('td, div, table, tbody'))];

    expect(wrappers.length).toBe(6);
    wrappers.forEach(wrapper => expect(wrapper.getAttribute('role')).toBe('presentation'));
    expect(rows[0].getAttribute('role')).toBe('row');
    expect(boxes.isBoxed(rows[0])).toBe(true);
    expect(boxes.isBoxed(rows[1])).toBe(false);
    expect(boxes.slotOf(rows[1])).toBe(rows[1]);
  });

  it('should start a second run after a row that stays in the TBODY', () => {
    build(0, 7);
    [0, 1, 3, 4].forEach(index => boxes.box(rows[index], index, ROW_HEIGHT));

    expect(boxes.runsCount).toBe(2);
    expect(Array.from(rootNode.children)).toEqual([
      boxes.slotOf(rows[0]), rows[2], boxes.slotOf(rows[3]), rows[5], rows[6],
    ]);
    expect(order()).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it('should move the last husk of a run back after the run, and the first one before it', () => {
    build(0, 6);
    rows.slice(0, 5).forEach((tr, index) => boxes.box(tr, index, ROW_HEIGHT));

    expect(boxes.isLastOfRun(rows[4])).toBe(true);
    expect(boxes.isLastOfRun(rows[3])).toBe(false);

    boxes.unbox(rows[4]);
    boxes.unbox(rows[0]);

    expect(Array.from(rootNode.children)).toEqual([rows[0], boxes.slotOf(rows[1]), rows[4], rows[5]]);
    expect(order()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(shape()).toEqual([[{ height: `${ROW_HEIGHT * 3}px`, chunks: [[3, `${ROW_HEIGHT * 3}px`]] }]]);
    expect(boxes.isBoxed(rows[4])).toBe(false);
  });

  it('should split a run around a husk that goes back from the middle of it', () => {
    const first = HUSK_CHUNK_ROWS - 4;

    build(first, 10);
    rows.forEach((tr, index) => boxes.box(tr, first + index, ROW_HEIGHT));
    boxes.unbox(rows[2]);

    expect(boxes.runsCount).toBe(2);
    expect(Array.from(rootNode.children)).toEqual([boxes.slotOf(rows[0]), rows[2], boxes.slotOf(rows[3])]);
    expect(order()).toEqual(rows.map((tr, index) => first + index));
    expect(shape()).toEqual([
      [{ height: `${ROW_HEIGHT * 2}px`, chunks: [[2, `${ROW_HEIGHT * 2}px`]] }],
      [{ height: `${ROW_HEIGHT * 7}px`, chunks: [[1, `${ROW_HEIGHT}px`], [6, `${ROW_HEIGHT * 6}px`]] }],
    ]);
  });

  it('should join the neighbor runs again when the row between them becomes a husk', () => {
    build(0, 6);
    rows.forEach((tr, index) => boxes.box(tr, index, ROW_HEIGHT));
    boxes.unbox(rows[2]);
    boxes.box(rows[2], 2, ROW_HEIGHT);

    expect(order()).toEqual([0, 1, 2, 3, 4, 5]);
    expect(rootNode.querySelectorAll('tr[data-source]').length).toBe(6);
    expect(Array.from(rootNode.children).every(child => child.classList.contains('htHuskRun'))).toBe(true);
  });

  it('should drop a run when its last husk leaves it', () => {
    build(0, 3);
    boxes.box(rows[1], 1, ROW_HEIGHT);
    boxes.unbox(rows[1]);

    expect(boxes.runsCount).toBe(0);
    expect(Array.from(rootNode.children)).toEqual(rows);
  });

  it('should remove a boxed husk from the document and take its height off the boxes', () => {
    build(0, 4);
    rows.slice(0, 3).forEach((tr, index) => boxes.box(tr, index, ROW_HEIGHT));
    boxes.remove(rows[1]);

    expect(rows[1].isConnected).toBe(false);
    expect(order()).toEqual([0, 2, 3]);
    expect(shape()).toEqual([[{ height: `${ROW_HEIGHT * 2}px`, chunks: [[2, `${ROW_HEIGHT * 2}px`]] }]]);
  });

  it('should box the husks to the boxes of the sizes the table gives, and take them back across the edges', () => {
    const sizes = { chunkRows: 4, groupChunks: 2 };
    const table = document.createElement('table');
    const body = document.createElement('tbody');
    const small = new HuskBoxes(body, () => true, () => sizes);
    const trs: HTMLElement[] = [];
    const smallShape = () => Array.from(body.querySelectorAll('.htHuskGroup')).map(group => (
      Array.from(group.querySelectorAll('.htHuskChunk')).map(chunk => chunk.querySelectorAll('tr').length)));
    const smallOrder = () => Array.from(body.querySelectorAll('tr[data-source]'))
      .map(tr => Number((tr as HTMLElement).dataset.source));

    table.appendChild(body);
    document.body.appendChild(table);

    for (let index = 0; index < 18; index++) {
      const tr = document.createElement('tr');

      tr.dataset.source = `${index}`;
      body.appendChild(tr);
      trs.push(tr);
    }

    trs.slice(0, 16).forEach((tr, index) => small.box(tr, index, ROW_HEIGHT));

    expect(small.runsCount).toBe(1);
    expect(smallShape()).toEqual([[4, 4], [4, 4]]);
    expect(Array.from(body.querySelectorAll<HTMLElement>('.htHuskGroup')).map(group => group.style.height))
      .toEqual([`${ROW_HEIGHT * 8}px`, `${ROW_HEIGHT * 8}px`]);
    expect(smallOrder()).toEqual(trs.map((tr, index) => index));

    [15, 14, 13, 12, 11, 10, 9, 8, 7].forEach(index => small.unbox(trs[index]));

    expect(smallShape()).toEqual([[4, 3]]);
    expect(smallOrder()).toEqual(trs.map((tr, index) => index));
    expect(Array.from(body.children).slice(1)).toEqual(trs.slice(7));

    [7, 8, 9].forEach(index => small.box(trs[index], index, ROW_HEIGHT));

    expect(smallShape()).toEqual([[4, 4], [2]]);
    expect(smallOrder()).toEqual(trs.map((tr, index) => index));
  });

  it('should remove every run with one removal for each run', () => {
    build(0, 8);
    [0, 1, 2, 4, 5, 6].forEach(index => boxes.box(rows[index], index, ROW_HEIGHT));

    const removeChild = jest.spyOn(rootNode, 'removeChild');

    boxes.clear();

    expect(removeChild).toHaveBeenCalledTimes(2);
    expect(Array.from(rootNode.children)).toEqual([rows[3], rows[7]]);
    expect(boxes.runsCount).toBe(0);
    expect(boxes.isBoxed(rows[0])).toBe(false);

    removeChild.mockRestore();
  });
});
