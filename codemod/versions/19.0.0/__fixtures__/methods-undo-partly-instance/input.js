import Handsontable from 'handsontable';

// A name that holds a grid on one path and something else on another is not confirmed, whatever it is called.
function reassigned() {
  let hot = new Handsontable(document.body, { undo: true });

  hot = { undo() { return 1; } };
  hot.undo();
}

function reassignedOtherName() {
  let board = new Handsontable(document.body, { undo: true });

  board = { undo() { return 1; } };
  board.undo();
}

function branch(flag, mock) {
  const sheet = flag ? new Handsontable(document.body, { undo: true }) : mock;

  sheet.redo();
}

// A name that never holds a grid stays silent, and so does one that holds only a mock.
function mockOnly(mock) {
  let helper = mock;

  helper = { undo() { return 1; } };
  helper.undo();
}
