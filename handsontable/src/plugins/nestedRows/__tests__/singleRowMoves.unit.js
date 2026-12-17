import { getSingleRowMoves } from '../utils/singleRowMoves';

describe('getSingleRowMoves', () => {
  const apply = (rows, moves) => moves.reduce((result, { from, to }) => {
    const next = result.slice();

    next.splice(to, 0, ...next.splice(from, 1));

    return next;
  }, rows);

  it('moves one row down and up', () => {
    expect(getSingleRowMoves([{ from: 1, to: 4 }])).toEqual([{ from: 1, to: 4, finalRow: 4 }]);
    expect(getSingleRowMoves([{ from: 4, to: 1 }])).toEqual([{ from: 4, to: 1, finalRow: 1 }]);
  });

  it('leaves out a row that is in its place already', () => {
    expect(getSingleRowMoves([{ from: 2, to: 2 }])).toEqual([]);
    expect(getSingleRowMoves([])).toEqual([]);
  });

  it('gives the order of the whole move for every choice of rows and places', () => {
    const rows = [0, 1, 2, 3, 4, 5];
    const choices = rows.reduce((sets, row) => sets.concat(sets.map(set => [...set, row])), [[]]);

    choices.forEach((moved) => {
      choices.filter(places => places.length === moved.length).forEach((places) => {
        const rest = rows.filter(row => !moved.includes(row));
        const expected = rows.map(index => (places.includes(index) ? moved[places.indexOf(index)] : rest.shift()));
        const moves = getSingleRowMoves(moved.map((from, order) => ({ from, to: places[order] })));

        expect(apply(rows, moves)).toEqual(expected);
      });
    });
  });

  it('gives the order of the whole move when the rows change their order too', () => {
    const permutations = rows => (rows.length < 2 ? [rows] : rows.flatMap(
      (row, index) => permutations(rows.filter((_, other) => other !== index)).map(rest => [row, ...rest])));
    const rows = [0, 1, 2, 3, 4];

    permutations(rows).forEach((order) => {
      const moves = getSingleRowMoves(rows.map(from => ({ from, to: order.indexOf(from) })));

      expect(apply(rows, moves)).toEqual(order);
    });
  });

  it('tells where each moved row ends, also a row that moves and comes back to its index', () => {
    const moves = getSingleRowMoves([{ from: 0, to: 2 }, { from: 1, to: 1 }, { from: 2, to: 0 }]);

    expect(apply([0, 1, 2], moves)).toEqual([2, 1, 0]);
    expect(moves.map(({ finalRow }) => finalRow)).toEqual([0, 1]);
  });
});
