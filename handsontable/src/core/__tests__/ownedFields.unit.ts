import { OwnedFields } from '../ownedFields';
import type { OwnedField } from '../ownedFields';

/**
 * The owned fields give the cell an open editor edits the editor's field in the accessibility tree
 * (`aria-owns`), and take it back when the editor closes or the cell is drawn by another element.
 */
describe('OwnedFields', () => {
  let root: HTMLElement;
  let cells: HTMLTableCellElement[];
  let field: HTMLTextAreaElement;

  /**
   * Builds the owned fields of a grid whose root holds one row of three cells and an editor field
   * outside the row.
   *
   * @param {boolean} ariaTags The `ariaTags` setting.
   * @returns {OwnedFields}
   */
  function setup(ariaTags = true): OwnedFields {
    return new OwnedFields({ rootElement: root, guid: 'ht_test', getSettings: () => ({ ariaTags }) });
  }

  beforeEach(() => {
    root = document.createElement('div');
    root.innerHTML = [
      '<table><tbody><tr><td></td><td></td><td></td></tr></tbody></table>',
      '<div><textarea></textarea></div>',
    ].join('');
    cells = Array.from(root.querySelectorAll('td'));
    field = root.querySelector('textarea')!;
    document.body.appendChild(root);
  });

  afterEach(() => {
    root.remove();
  });

  it('gives the field an id of the grid and lists it on the cell', () => {
    const ownedFields = setup();

    ownedFields.add(() => ({ cell: cells[1], field }));
    ownedFields.sync();

    expect(field.id).toBe('ht_test-editor-field-1');
    expect(cells.map(cell => cell.getAttribute('aria-owns'))).toEqual([null, 'ht_test-editor-field-1', null]);
  });

  it('keeps an id the field already has', () => {
    const ownedFields = setup();

    field.id = 'my-field';
    ownedFields.add(() => ({ cell: cells[1], field }));
    ownedFields.sync();

    expect(field.id).toBe('my-field');
    expect(cells[1].getAttribute('aria-owns')).toBe('my-field');
  });

  it('takes the field back when the source reports no open editor', () => {
    const ownedFields = setup();
    let opened: OwnedField | null = { cell: cells[1], field };

    ownedFields.add(() => opened);
    ownedFields.sync();
    opened = null;
    ownedFields.sync();

    expect(cells.map(cell => cell.hasAttribute('aria-owns'))).toEqual([false, false, false]);
  });

  it('moves the field to the element that draws the cell now, and leaves none on the recycled one', () => {
    const ownedFields = setup();
    let cell = cells[1];

    ownedFields.add(() => ({ cell, field }));
    ownedFields.sync();
    cell = cells[2];
    ownedFields.sync();

    expect(cells.map(element => element.getAttribute('aria-owns'))).toEqual([null, null, field.id]);
  });

  it('takes the field back while the cell is not drawn, and gives it again when it is', () => {
    const ownedFields = setup();
    let cell: HTMLElement | null = cells[1];

    ownedFields.add(() => ({ cell, field }));
    ownedFields.sync();
    cell = null;
    ownedFields.sync();

    expect(cells[1].hasAttribute('aria-owns')).toBe(false);

    cell = cells[0];
    ownedFields.sync();

    expect(cells[0].getAttribute('aria-owns')).toBe(field.id);
  });

  it('writes the field again on a cell whose repaint removed the attribute', () => {
    const ownedFields = setup();

    ownedFields.add(() => ({ cell: cells[1], field }));
    ownedFields.sync();
    cells[1].removeAttribute('aria-owns');
    ownedFields.sync();

    expect(cells[1].getAttribute('aria-owns')).toBe(field.id);
  });

  it('keeps the other ids a cell lists, when it gives the field and when it takes it back', () => {
    const ownedFields = setup();
    let opened: OwnedField | null = { cell: cells[1], field };

    cells[1].setAttribute('aria-owns', 'note-1');
    ownedFields.add(() => opened);
    ownedFields.sync();

    expect(cells[1].getAttribute('aria-owns')).toBe(`note-1 ${field.id}`);

    opened = null;
    ownedFields.sync();

    expect(cells[1].getAttribute('aria-owns')).toBe('note-1');
  });

  it('does not own a field outside the grid root, such as one in the portal', () => {
    const ownedFields = setup();
    const portalField = document.createElement('input');

    document.body.appendChild(portalField);
    ownedFields.add(() => ({ cell: cells[1], field: portalField }));
    ownedFields.sync();

    expect(cells[1].hasAttribute('aria-owns')).toBe(false);
    expect(portalField.id).toBe('');

    portalField.remove();
  });

  it('does not own a field the cell itself holds', () => {
    const ownedFields = setup();
    const inner = document.createElement('input');

    cells[1].appendChild(inner);
    ownedFields.add(() => ({ cell: cells[1], field: inner }));
    ownedFields.sync();

    expect(cells[1].hasAttribute('aria-owns')).toBe(false);
  });

  it('does not own a field under a cell that is hidden from the accessibility tree', () => {
    const ownedFields = setup();

    cells[1].setAttribute('aria-hidden', 'true');
    ownedFields.add(() => ({ cell: cells[1], field }));
    ownedFields.sync();

    expect(cells[1].hasAttribute('aria-owns')).toBe(false);
  });

  it('writes nothing when the `ariaTags` option is off', () => {
    const ownedFields = setup(false);

    ownedFields.add(() => ({ cell: cells[1], field }));
    ownedFields.sync();

    expect(cells[1].hasAttribute('aria-owns')).toBe(false);
    expect(field.id).toBe('');
  });

  it('takes the field back from the cell of a removed source and keeps the field of the others', () => {
    const ownedFields = setup();
    const headerField = document.createElement('input');
    const cellSource = () => ({ cell: cells[0], field });
    const headerSource = () => ({ cell: cells[2], field: headerField });

    root.appendChild(headerField);
    ownedFields.add(cellSource);
    ownedFields.add(headerSource);
    ownedFields.sync();

    expect(headerField.id).toBe('ht_test-editor-field-2');

    ownedFields.remove(cellSource);

    expect(cells.map(cell => cell.getAttribute('aria-owns'))).toEqual([null, null, headerField.id]);
  });

  it('takes every field back when it is destroyed', () => {
    const ownedFields = setup();

    ownedFields.add(() => ({ cell: cells[1], field }));
    ownedFields.sync();
    ownedFields.destroy();
    ownedFields.sync();

    expect(cells[1].hasAttribute('aria-owns')).toBe(false);
  });
});
