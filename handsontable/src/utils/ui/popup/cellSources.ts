/**
 * A cell a hover popup is opened for, by visual coordinates. The grid reuses its cell elements, so a popup
 * never keeps one.
 */
export interface PopupCell {
  /**
   * Visual row index.
   */
  row: number;
  /**
   * Visual column index.
   */
  col: number;
}

/**
 * Checks whether two cells are the same cell.
 *
 * @param {PopupCell|null} a A cell.
 * @param {PopupCell|null} b Another cell.
 * @returns {boolean}
 */
export function isSamePopupCell(a: PopupCell | null, b: PopupCell | null): boolean {
  return !!a && !!b && a.row === b.row && a.col === b.col;
}

/**
 * The two sources that hold a hover popup open, tracked apart, as hyperformula-ui's `ErrorPopup` tracks them:
 * the cell under the pointer and the cell that holds the focus, plus the cell Escape closed the popup of. The
 * Comments editor and the ValidationMessages popup both keep their sources here, so a cell is held, left, and
 * suppressed by the same rules for both.
 */
export class PopupCellSources {
  /**
   * The cell under the pointer.
   */
  pointer: PopupCell | null = null;
  /**
   * The cell that holds the focus.
   */
  focus: PopupCell | null = null;
  /**
   * The cell Escape closed the popup of. It stays closed until the pointer and the focus have both left it.
   */
  suppressed: PopupCell | null = null;

  /**
   * Returns the cell a source still holds after the other one left: the pointer's first, then the focus's.
   *
   * @returns {PopupCell|null}
   */
  remaining(): PopupCell | null {
    return this.pointer ?? this.focus;
  }

  /**
   * Checks whether Escape closed the popup of a cell.
   *
   * @param {PopupCell|null} cell The cell.
   * @returns {boolean}
   */
  isSuppressed(cell: PopupCell | null): boolean {
    return isSamePopupCell(cell, this.suppressed);
  }

  /**
   * Checks whether the pointer or the focus still holds the suppressed cell.
   *
   * @returns {boolean}
   */
  isSuppressionHeld(): boolean {
    return this.isSuppressed(this.pointer) || this.isSuppressed(this.focus);
  }

  /**
   * Ends the suppression unless the pointer or the focus still holds its cell, or the owner says it is held
   * another way.
   *
   * @param {boolean} [heldElsewhere=false] Whether the owner holds the cell another way.
   */
  releaseSuppression(heldElsewhere: boolean = false): void {
    if (!heldElsewhere && !this.isSuppressionHeld()) {
      this.suppressed = null;
    }
  }

  /**
   * Forgets every cell.
   */
  reset(): void {
    this.pointer = null;
    this.focus = null;
    this.suppressed = null;
  }
}
