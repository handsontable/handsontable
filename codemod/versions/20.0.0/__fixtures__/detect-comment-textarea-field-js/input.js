// A test helper that never names the grid package.
export const COMMENT = '.htComments > .htCommentTextArea';
export const NAMED = 'textarea.htCommentTextArea[aria-label="Comment for A, row 1"]';

// A descendant selector, and unrelated queries.
export const COMMENT_OK = '.htComments .htCommentTextArea';
export const BOX = '.htCommentsContainer > .htComments';
export const UNRELATED = '.my-comments > textarea';
export const TWO_QUERIES = ['.htComments', '> textarea'];
