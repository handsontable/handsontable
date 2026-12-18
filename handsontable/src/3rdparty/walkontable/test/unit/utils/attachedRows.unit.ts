import { noteAttached, noteAttachedRows, takeAttached } from 'walkontable/utils/attachedRows';
import { OrderView } from 'walkontable/utils/orderView/view';
import { setBrowserMeta } from '../../../../../helpers/browser';

describe('the record of rows a renderer attached', () => {
  beforeEach(() => {
    setBrowserMeta({ userAgent: 'AppleWebKit/605.1.15 Version/26.5 Safari/605.1.15', vendor: 'Apple Computer, Inc' });
  });

  afterEach(() => {
    setBrowserMeta();
  });

  it('records nothing outside WebKit: a row, the row of a cell, and the rows of a moved element', () => {
    const table = document.createElement('table');
    const body = table.appendChild(document.createElement('tbody'));
    const row = document.createElement('tr');
    const other = body.appendChild(document.createElement('tr'));

    setBrowserMeta();
    noteAttached(body.appendChild(row));
    noteAttached(other.appendChild(document.createElement('td')));
    noteAttachedRows(table);

    expect(takeAttached(row)).toBe(false);
    expect(takeAttached(other)).toBe(false);
  });

  it('records a row that was inserted, once', () => {
    const body = document.createElement('tbody');
    const row = document.createElement('tr');

    expect(noteAttached(body.appendChild(row))).toBe(row);
    expect(takeAttached(row)).toBe(true);
    expect(takeAttached(row)).toBe(false);
  });

  it('records the row of a cell that was inserted', () => {
    const row = document.createElement('tr');
    const cell = document.createElement('td');

    noteAttached(row.appendChild(cell));

    expect(takeAttached(row)).toBe(true);
    expect(takeAttached(cell)).toBe(false);
  });

  it('records the row a cell is about to enter when the caller names it', () => {
    const row = document.createElement('tr');

    noteAttached(document.createElement('th'), row);

    expect(takeAttached(row)).toBe(true);
  });

  it('records nothing for a node that is no row and enters no row', () => {
    const body = document.createElement('tbody');
    const box = document.createElement('div');

    noteAttached(body.appendChild(box));

    expect(takeAttached(body)).toBe(false);
    expect(takeAttached(box)).toBe(false);
  });

  describe('fed by OrderView', () => {
    it('records each row it adds to a section, and nothing on a pass that adds none', () => {
      const body = document.createElement('tbody');
      const orderView = new OrderView(body, () => document.createElement('tr'), 'tr');

      orderView.setSize(2);
      orderView.start();

      const rows = Array.from(body.children);

      expect(rows.map(row => takeAttached(row))).toEqual([true, true]);

      orderView.start();

      expect(rows.map(row => takeAttached(row))).toEqual([false, false]);

      orderView.setSize(3);
      orderView.start();

      expect(Array.from(body.children).map(row => takeAttached(row))).toEqual([false, false, true]);
    });

    it('records the row it adds a cell to', () => {
      const row = document.createElement('tr');
      const orderView = new OrderView(row, () => document.createElement('td'), 'td');

      orderView.setSize(1);
      orderView.start();

      expect(takeAttached(row)).toBe(true);
    });

    it('records the row whose cell of the wrong kind it replaces', () => {
      const row = document.createElement('tr');
      const orderView = new OrderView(row, () => document.createElement('td'), 'td');

      row.appendChild(document.createElement('th'));
      orderView.setSize(1);
      orderView.start();
      takeAttached(row);
      orderView.render();

      expect(row.children[0].tagName).toBe('TD');
      expect(takeAttached(row)).toBe(true);
    });
  });
});
