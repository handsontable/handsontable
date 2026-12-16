import { getSingleRowMoves } from '../utils/singleRowMoves';

describe('getSingleRowMoves', () => {
  const apply = (rows, moves) => moves.reduce((result, { from, to }) => {
    const next = result.slice();

    next.splice(to, 0, ...next.splice(from, 1));

    return next;
  }, rows);

  it('moves one row down and up', () => {
    expect(getSingleRowMoves([{ from: 1, to: 4 }])).toEqual([{ from: 1, to: 4 }]);
    expect(getSingleRowMoves([{ from: 4, to: 1 }])).toEqual([{ from: 4, to: 1 }]);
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
});
