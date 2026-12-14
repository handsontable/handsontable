import {
  decideEditorListBlockSide,
  decideEditorListInlineSide,
  type EditorListPlacementInput,
} from '../editorList';

/**
 * Decides both sides of an editor's list from one input, for the tests. The engine has no such
 * function: an editor decides the vertical side before it caps the list's height and the
 * horizontal side after it, with the width read again, so `listWidth` here is the width a caller
 * read after the cap.
 *
 * @param {EditorListPlacementInput} input What the placement reads.
 * @param {number} [listWidth] The list's width after the cap; the input's own by default.
 * @returns {object} The side on each axis and the room each decision measured.
 */
export function decideSides(input: EditorListPlacementInput, listWidth = input.list.width) {
  const { cell, holder, block, viewportHeight, list, inline } = input;
  const vertical = decideEditorListBlockSide({ cell, holder, block, viewportHeight, listHeight: list.height });
  const horizontal = decideEditorListInlineSide({ listWidth, inline });

  return {
    flipsVertically: vertical.flips,
    spaceAbove: vertical.spaceAbove,
    spaceBelow: vertical.spaceBelow,
    flipsHorizontally: horizontal.flips,
    spaceInlineStart: horizontal.spaceInlineStart,
    spaceInlineEnd: horizontal.spaceInlineEnd,
  };
}
