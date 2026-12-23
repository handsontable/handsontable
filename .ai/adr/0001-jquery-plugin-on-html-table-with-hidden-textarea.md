# 0001. Build the grid as a jQuery plugin on an HTML table, with a hidden textarea for keyboard and clipboard input

- Status: Accepted (reconstructed from history)
- Date: 2011-05-24
- Evidence:
  - 46b9c29ff0 "initial commit just not to loose the code. not usable yet" (2011-05-24; `handsontable.js`, `index.html`, `lib/jquery.min.js`)
  - 85fdf33945 "allow more than 1 instance" (2011-05-25)
  - a26bfe0c76 "keyboard navigation" (2011-05-30)
  - a796b44878 "add public method loadData" (2011-05-31)
  - df800e7465 "paste fixes, now supporting copy!" (2011-11-06)
  - 600cff47ed "bugfix: copy from Excel with a quote-sign causes text to be cut (issue #205)" (2012-10-24; adds SheetClip for clipboard parsing)
  - README at 46b9c29ff0: "Handsontable is a minimalistic approach to Excel-like table editor in HTML & jQuery"

## Context

The repository starts on 2011-05-24 with an empty `README`. The same day, the first usable code arrives in one file. Its header comment says: "Handsontable is a simple jQuery plugin for editable tables with basic copy-paste compatibility with Excel and Google Docs". The goal visible in the first commit is an editable table that accepts data pasted from a spreadsheet.

## Decision

Implement the grid as a jQuery plugin, `$(selector).handsontable(settings)`. Render the grid as a plain HTML `<table>` and keep a hidden `<textarea>` (called the "edit proxy" in the code) that holds focus. The textarea receives key presses and the browser's cut, copy, and paste events. The code reads and writes the clipboard through it.

## How it works (as built then)

- `handsontable.js` (renamed to `jquery.handsontable.js` in 37d342dd81, 2011-05-25) is one closure with private objects `priv`, `grid`, `selection`, `keyboard`, `editproxy`, `highlight`, and `interaction`.
- `methods.init` builds `rows × cols` `<td>` elements. The first version found cells with `$("#dataTable").find('tr:eq(..) td:eq(..)')`, so it supported one grid per page. 85fdf33945 changed it to one instance per container.
- The textarea sits off screen (`left: -10000px`) and moves over the selected cell when editing starts. By April 2012, paste reads `editProxy.val()` after a 100 ms timeout and splits it on tabs and newlines (`keyboard.parsePasteInput`). Copy was added on 2011-11-06 (df800e7465).
- Public methods in the first weeks: `loadData`, `getData` (2011-05-31) and the `onChange` callback.

## Alternatives considered

Not recorded in the history. The commit messages of May 2011 do not discuss other approaches such as a canvas grid or a plugin for a different library.

## Consequences

- Every cell is a DOM node and the DOM is the first data store. Commit e00fdb4f2e (2012-05-13) later moved the data to an array (see the record on the data array).
- Clipboard parsing started as hand-written tab and newline splitting. Quoted fields from Excel broke it (issue #205), and the code moved to the SheetClip library in 600cff47ed.
- jQuery became a hard dependency; later records on namespace and browser support follow from that.

## Open questions / not recorded

- Why an HTML table, and why a textarea as the input proxy, are not recorded in the history. The textarea approach is inferred from the code.
- Why jQuery (as opposed to a standalone library) is not recorded.
