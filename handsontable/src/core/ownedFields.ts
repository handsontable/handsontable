import { A11Y_HIDDEN, giveOwnedField, takeOwnedField } from '../helpers/a11y';
import { createControlId } from '../utils/ui/controls/ids';
import { getExposedCopy } from '../3rdparty/walkontable/src/overlay/ariaCells';

const [HIDDEN, HIDDEN_VALUE] = A11Y_HIDDEN();

/**
 * What a source reports while its editor is open: the cell or header being edited, as the grid draws it now
 * (`null` while it is not drawn), and the field the user types in.
 */
export interface OwnedField {
  cell: HTMLElement | null;
  field: HTMLElement | null;
}

/**
 * Answers for one editor: its cell and field while it is open, `null` while it is closed.
 */
export type OwnedFieldSource = () => OwnedField | null;

/**
 * What the owned fields need from the grid.
 */
export interface OwnedFieldsHost {
  rootElement: HTMLElement;
  guid: string;
  getSettings(): { ariaTags?: boolean };
}

/**
 * Makes the cell an open editor edits the owner of the editor's field in the accessibility tree.
 *
 * The grid root is a table (`role="treegrid"` or `grid`) whose rows hold or own every cell. An editor's field
 * is a descendant of the root but of no row, and WebKit leaves such an element out of the table's
 * accessibility children: VoiceOver then says nothing for a change of the text selection in the open editor.
 * While an editor is open, its cell lists the field in `aria-owns`, so the field is the cell's child in the
 * tree; the reference goes when the editor closes.
 *
 * Each editor is a source (`add()`): the cell editors through the `EditorManager`, the header input through the
 * EditableHeaders plugin. `sync()` asks every source and brings the DOM to its answer. `TableView` runs it
 * after every draw that rendered cells, because the renderers recycle cell elements: the element that drew
 * the edited cell can draw another cell after a scroll. A source runs it when its editor opens or closes.
 *
 * A field is owned only when it lies inside the grid root and outside its cell. A field in the portal (a
 * custom editor with `position: 'portal'`) is outside the table and needs no owner. The owner is the copy of
 * the cell the tree exposes (`getExposedCopy()`), and never a copy hidden from the tree, which would hide the
 * field with it. Nothing is written when the `ariaTags` option is `false`.
 */
export class OwnedFields {
  /**
   * The grid.
   */
  #hot: OwnedFieldsHost;
  /**
   * The sources, each with the element that owns its field now (`null` when none does).
   */
  #owners = new Map<OwnedFieldSource, HTMLElement | null>();

  /**
   * @param {OwnedFieldsHost} hot The Handsontable instance.
   */
  constructor(hot: OwnedFieldsHost) {
    this.#hot = hot;
  }

  /**
   * Adds a source. Adding a source that is already there changes nothing.
   *
   * @param {OwnedFieldSource} source The source.
   */
  add(source: OwnedFieldSource): void {
    if (!this.#owners.has(source)) {
      this.#owners.set(source, null);
    }
  }

  /**
   * Removes a source and takes its field back from the cell that owns it.
   *
   * @param {OwnedFieldSource} source The source.
   */
  remove(source: OwnedFieldSource): void {
    this.#release(this.#owners.get(source) ?? null);
    this.#owners.delete(source);
  }

  /**
   * Brings the DOM to what the sources report: the cell of each open editor owns the editor's field, and
   * no other element does.
   */
  sync(): void {
    this.#owners.forEach((previousOwner, source) => {
      const owned = source();
      const field = owned?.field ?? null;
      const owner = this.#resolveOwner(owned?.cell ?? null, field);

      if (previousOwner !== owner) {
        this.#release(previousOwner);
      }

      if (owner !== null && field !== null) {
        const probe = (globalThis as { htProbe?: Record<string, boolean> }).htProbe;
        const owned = probe?.ownHolder && field.parentElement ? field.parentElement : field;

        if (probe?.fieldRole) {
          field.setAttribute('role', 'textbox');
        }
        if (!probe?.noOwn) {
          giveOwnedField(owner, this.#getFieldId(owned));
        }
      }

      this.#owners.set(source, owner);
    });
  }

  /**
   * Takes every field back and removes the sources.
   */
  destroy(): void {
    this.#owners.forEach(owner => this.#release(owner));
    this.#owners.clear();
  }

  /**
   * Returns the element that owns the field: the exposed copy of the cell, or `null` when the field needs
   * no owner or can have none.
   *
   * @param {HTMLElement|null} cell The edited cell or header, `null` while it is not drawn.
   * @param {HTMLElement|null} field The editor's field.
   * @returns {HTMLElement|null}
   */
  #resolveOwner(cell: HTMLElement | null, field: HTMLElement | null): HTMLElement | null {
    if (cell === null || field === null || !this.#hot.getSettings().ariaTags) {
      return null;
    }

    if (!this.#hot.rootElement.contains(field) || cell.contains(field)) {
      return null;
    }

    const owner = getExposedCopy(cell) as HTMLElement;

    return owner.getAttribute(HIDDEN) === HIDDEN_VALUE ? null : owner;
  }

  /**
   * Returns the id of a field, giving it one of the grid's when it has none.
   *
   * @param {HTMLElement} field The field.
   * @returns {string}
   */
  #getFieldId(field: HTMLElement): string {
    if (field.id === '') {
      field.id = createControlId(this.#hot, 'editor-field');
    }

    return field.id;
  }

  /**
   * Takes the field back from an element that owned it.
   *
   * @param {HTMLElement|null} owner The element, `null` when none owned the field.
   */
  #release(owner: HTMLElement | null): void {
    if (owner !== null) {
      takeOwnedField(owner);
    }
  }
}
