// A test helper that never names the grid package.
// TODO(handsontable-codemod 20.0.0/comment-textarea-field): Update this selector for the new markup of the comment editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-comment-editors-textarea-sits-in-a-field-named-by-a-hidden-label
export const COMMENT = '.htComments > .htCommentTextArea';
// TODO(handsontable-codemod 20.0.0/comment-textarea-field): Update this selector for the new markup of the comment editor. See https://handsontable.com/docs/javascript-data-grid/migration-from-19.0-to-20.0#the-comment-editors-textarea-sits-in-a-field-named-by-a-hidden-label
export const NAMED = 'textarea.htCommentTextArea[aria-label="Comment for A, row 1"]';

// A descendant selector, and unrelated queries.
export const COMMENT_OK = '.htComments .htCommentTextArea';
export const BOX = '.htCommentsContainer > .htComments';
export const UNRELATED = '.my-comments > textarea';
export const TWO_QUERIES = ['.htComments', '> textarea'];
