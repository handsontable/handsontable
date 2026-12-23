---
type: reference
title: Keyboard shortcuts
metaTitle: Keyboard shortcuts | Handsontable DataGrid for JavaScript
description: Access all Handsontable DataGrid features using just your keyboard. Use shortcuts you know from Google Sheets or Microsoft Excel.
permalink: /keyboard-shortcuts
canonicalUrl: /keyboard-shortcuts
tags:
  - key bindings
  - keymap
  - key mapping
  - keyboard navigation
  - hotkey
  - accessibility
  - function key
  - commands
  - shortcut keys
react:
  metaTitle: Keyboard shortcuts | Handsontable DataGrid for React
angular:
  metaTitle: Keyboard shortcuts | Handsontable DataGrid for Angular
vue:
  metaTitle: Keyboard shortcuts | Handsontable DataGrid for Vue
searchCategory: Guides
category: Navigation
---
Access all Handsontable DataGrid features using just your keyboard. Use shortcuts you know from Google Sheets or Microsoft Excel.

## Overview

[[toc]]

This page lists all of Handsontable's default keyboard shortcuts.

To register these keys with [`addShortcut()`](@/api/shortcutContext.md#addshortcut), use key-name strings instead of display glyphs. For example, use `control/meta` for <kbd>⌘</kbd> and `ArrowLeft` for <kbd>←</kbd>. For the full naming convention, see [custom shortcuts](@/guides/navigation/custom-shortcuts/custom-shortcuts.md#addshortcut-parameters).

## Navigation keyboard shortcuts

These keyboard shortcuts work when you navigate the grid. They come from Handsontable's [`Core`](@/api/core.md), so they work out of the box, with no need for additional plugins.

By default, <kbd>Tab</kbd> moves the active cell one column to the right and <kbd>Shift</kbd>+<kbd>Tab</kbd> moves it one column to the left - matching standard spreadsheet navigation in Excel and Google Sheets. This behavior is controlled by the [`tabMoves`](@/api/options.md#tabmoves) option (default: `{ row: 0, col: 1 }`) and can be customized. In a right-to-left layout, <kbd>Tab</kbd> moves the active cell to the next column, which is one cell to the left. For more details, see [Keyboard navigation in RTL mode](@/guides/internationalization/layout-direction/layout-direction.md#keyboard-navigation-in-rtl-mode).

| Windows                                      | macOS                                       | Action                                                                                          |  Excel  | Sheets  |
| -------------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------- | :-----: | :-----: |
| Arrow keys                                   | Arrow keys                                  | Move one cell up, down, left, or right                                                          | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Backspace**</kbd> | <kbd>⌘</kbd>+<kbd>**Backspace**</kbd> | Scroll the viewport to show the focused cell or header                                          | &cross; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**↑**</kbd>         | <kbd>⌘</kbd>+<kbd>**↑**</kbd>         | Move to the first cell of the current column                                                    | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**↓**</kbd>         | <kbd>⌘</kbd>+<kbd>**↓**</kbd>         | Move to the last cell of the current column                                                     | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**←**</kbd>         | <kbd>⌘</kbd>+<kbd>**←**</kbd>         | Move to the leftmost cell of the current row<sup>\*\*</sup>                                    | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**→**</kbd>         | <kbd>⌘</kbd>+<kbd>**→**</kbd>         | Move to the rightmost cell of the current row<sup>\*\*</sup>                                   | &check; | &check; |
| <kbd>**F2**</kbd>                            | <kbd>**F2**</kbd>                           | Enter the editing mode of the active cell                                                       | &check; | &check; |
| <kbd>**Enter**</kbd>                         | <kbd>**Enter**</kbd>                        | Enter the editing mode of the active cell                                                       | &cross; | &check; |
| <kbd>**Shift**</kbd>+<kbd>**Enter**</kbd>    | <kbd>⇧</kbd>+<kbd>**Enter**</kbd>   | Enter the editing mode of the active cell                                                       | &cross; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+<kbd>**Enter**</kbd> | <kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>**Enter**</kbd> | Save and close editor                                         | &check; | &check; |
| Alphanumeric keys                            | Alphanumeric keys                           | Enter the editing mode of the active cell and enter the pressed key's value into the cell      | &check; | &check; |
| <kbd>**Tab**</kbd>                           | <kbd>**Tab**</kbd>                          | Move to the next cell to the right by default<sup>\*</sup> (in RTL layout, the next cell is to the left; if there's only one column available, move one cell down) — direction set by [`tabMoves`](@/api/options.md#tabmoves); at the grid's edge, move the focus out of the grid   | &check; | &check; |
| <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd>      | <kbd>⇧</kbd>+<kbd>**Tab**</kbd>     | Move to the previous cell to the left by default<sup>\*</sup> (in RTL layout, the previous cell is to the right; if there's only one column available, move one cell up) — direction set by [`tabMoves`](@/api/options.md#tabmoves); at the grid's edge, move the focus out of the grid | &check; | &check; |
| <kbd>**Home**</kbd>                          | <kbd>**Home**</kbd>                         | Move to the first non-frozen cell of the current row<sup>\*</sup>                               | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Home**</kbd>      | <kbd>⌘</kbd>+<kbd>**Home**</kbd>      | Move to the first non-frozen cell of the grid<sup>\*</sup>                                      | &cross; | &check; |
| <kbd>**End**</kbd>                           | <kbd>**End**</kbd>                          | Move to the last non-frozen cell of the current row<sup>\*</sup>                                | &cross; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**End**</kbd>       | <kbd>⌘</kbd>+<kbd>**End**</kbd>       | Move to the last non-frozen cell of the grid<sup>\*</sup>                                       | &cross; | &check; |
| <kbd>**Page Up**</kbd>                       | <kbd>**Page Up**</kbd>                      | Move one screen up                                                                              | &check; | &check; |
| <kbd>**Page Down**</kbd>                     | <kbd>**Page Down**</kbd>                    | Move one screen down                                                                            | &check; | &check; |
| <kbd>**Alt**</kbd>+<kbd>**Enter**</kbd>      | <kbd>⌥</kbd>+<kbd>**Enter**</kbd>     | Open the link of the selected cell (when the cell renders a link, for example through `autoLink` or `formulas.hyperlinks`) | &cross; | &cross; |

<sup>\*</sup> This action depends on your layout direction.<br>
<sup>\*\*</sup> On a row header of a grid with [row groups](#row-parent-child-keyboard-shortcuts), this shortcut works as a row group key instead.

## Selection keyboard shortcuts

These keyboard shortcuts help you select cells. They come from Handsontable's [`Core`](@/api/core.md), so they work out of the box, with no need for additional plugins.

| Windows                                                                                               | macOS                                                                                               | Action                                                                            |  Excel  | Sheets  |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | :-----: | :-----: |
| <kbd>**Ctrl**</kbd>+<kbd>**A**</kbd> | <kbd>⌘</kbd>+<kbd>**A**</kbd>  | Select all cells                                                      | &check; | &check; |
|<kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+<kbd>**Space**</kbd> |<kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>**Space**</kbd> | Select all cells and headers                                                      | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Space**</kbd>                                                              | <kbd>⌃</kbd>+<kbd>**Space**</kbd>                                                            | Select the entire column<sup>\*</sup>                                             | &check; | &check; |
| <kbd>**Shift**</kbd>+<kbd>**Space**</kbd>                                                             | <kbd>⇧</kbd>+<kbd>**Space**</kbd>                                                           | Select the entire row                                                             | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+<kbd>**↑**</kbd>                                             | <kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>**↑**</kbd>                                            | Extend the selection to the first cell of the current column<sup>\*\*</sup>       | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+<kbd>**↓**</kbd>                                             | <kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>**↓**</kbd>                                            | Extend the selection to the last cell of the current column<sup>\*\*</sup>        | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+<kbd>**←**</kbd>                                             | <kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>**←**</kbd>                                            | Extend the selection to the leftmost cell of the current row<sup>\*\*</sup>       | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+<kbd>**→**</kbd>                                             | <kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>**→**</kbd>                                            | Extend the selection to the rightmost cell of the current row<sup>\*\*</sup>      | &check; | &check; |
| <kbd>**Shift**</kbd> + Arrow keys                                                                     | <kbd>⇧</kbd> + Arrow keys                                                                   | Extend the selection by one cell                                                  | &check; | &check; |
| <kbd>**Shift**</kbd>+<kbd>**Home**</kbd>                                                              | <kbd>⇧</kbd>+<kbd>**Home**</kbd>                                                            | Extend the selection to the first non-frozen cell of the current row<sup>\*\*\*</sup> | &check; | &cross; |
| <kbd>**Shift**</kbd>+<kbd>**End**</kbd>                                                               | <kbd>⇧</kbd>+<kbd>**End**</kbd>                                                             | Extend the selection to the last non-frozen cell of the current row<sup>\*\*\*</sup>  | &cross; | &cross; |
| <kbd>**Shift**</kbd>+<kbd>**Page Up**</kbd>                                                           | <kbd>⇧</kbd>+<kbd>**Page Up**</kbd>                                                         | Extend the selection by one screen up                                             | &check; | &check; |
| <kbd>**Shift**</kbd>+<kbd>**Page Down**</kbd>                                                         | <kbd>⇧</kbd>+<kbd>**Page Down**</kbd>                                                       | Extend the selection by one screen down                                           | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Enter**</kbd>                                                              | <kbd>⌘</kbd>+<kbd>**Enter**</kbd>                                                             | Fill all the selected cells with the value of the active cell<sup>\*\*\*\*</sup> | &cross; | &check; |
| <kbd>**Delete**</kbd>                                                                                 | <kbd>**Delete**</kbd>                                                                               | Clear the contents of the selected cells                                          | &check; | &check; |
| <kbd>**Backspace**</kbd>                                                                              | <kbd>**Backspace**</kbd>                                                                            | Clear the contents of the selected cells                                          | &check; | &check; |

<sup>*</sup> Does not work on macOS with multiple keyboard layouts. To work around this issue, add <kbd>Fn</kbd> to the key combination.<br>
<sup>\*\*</sup> In case of multiple selection layers, only the last selection layer gets extended.<br>
<sup>\*\*\*</sup> This action depends on your layout direction.<br> 
<sup>\*\*\*\*</sup> This action works only when your selection holds at least one other cell you can edit, across any selection layer. The active highlight must be on a cell, not on a row header, column header, or corner.<br>

To cancel a pointer drag in progress, press <kbd>**Escape**</kbd>. This works for range selection, the fill handle, column and row resize, column and row move, moving cells, the selection handles, the freeze bar, and reordering sheet tabs. A cancel stops the drag and keeps the current state. A window blur, the browser's context menu, and a data load also cancel a drag. After <kbd>**Escape**</kbd>, a window blur, or a data load during a drag, the grid ignores the click that the button release produces. For moving cells and the freeze bar, <kbd>**Escape**</kbd> also cancels a press before the pointer moves.

## Edition keyboard shortcuts

These keyboard shortcuts work when you're editing a cell's contents. They come from Handsontable's [`Core`](@/api/core.md), so they work out of the box, with no need for additional plugins.

| Windows                                               | macOS                                                       | Action                                                             |  Excel  | Sheets  |
| ----------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------ | :-----: | :-----: |
| Arrow keys                                            | Arrow keys                                                  | Move the cursor through the text                                   | &check; | &check; |
| Alphanumeric keys                                     | Alphanumeric keys                                           | Enter the pressed key's value into the cell                        | &check; | &check; |
| <kbd>**Enter**</kbd>                                  | <kbd>**Enter**</kbd>                                        | Complete the cell entry and move to the cell below                 | &check; | &check; |
| <kbd>**Shift**</kbd>+<kbd>**Enter**</kbd>             | <kbd>⇧</kbd>+<kbd>**Enter**</kbd>                   | Complete the cell entry and move to the cell above                 | &check; | &check; |
| <kbd>**Tab**</kbd>                                    | <kbd>**Tab**</kbd>                                          | Complete the cell entry and move to the next cell (right by default, left in RTL layout)<sup>\*</sup> — direction set by [`tabMoves`](@/api/options.md#tabmoves)     | &check; | &check; |
| <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd>               | <kbd>⇧</kbd>+<kbd>**Tab**</kbd>                     | Complete the cell entry and move to the previous cell (left by default, right in RTL layout)<sup>\*</sup> — direction set by [`tabMoves`](@/api/options.md#tabmoves) | &check; | &check; |
| <kbd>**Delete**</kbd>                                 | <kbd>**Delete**</kbd>                                       | Delete one character after the cursor<sup>\*</sup>                 | &check; | &check; |
| <kbd>**Backspace**</kbd>                              | <kbd>**Backspace**</kbd>                                    | Delete one character before the cursor<sup>\*</sup>                | &check; | &check; |
| <kbd>**Home**</kbd>                                   | <kbd>**Home**</kbd>                                         | Move the cursor to the beginning of the text<sup>\*</sup>          | &check; | &check; |
| <kbd>**End**</kbd>                                    | <kbd>**End**</kbd>                                          | Move the cursor to the end of the text<sup>\*</sup>                | &check; | &check; |
| <kbd>**Ctrl**</kbd> + Arrow keys                      | <kbd>⌘</kbd> + Arrow keys                             | Move the cursor to the beginning or to the end of the text         | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd> + Arrow keys | <kbd>⌘</kbd>+<kbd>⇧</kbd> + Arrow keys        | Extend the selection to the beginning or to the end of the text    | &check; | &check; |
| <kbd>**Page Up**</kbd>                                | <kbd>**Page Up**</kbd>                                      | Complete the cell entry and move one screen up                     | &check; | &check; |
| <kbd>**Page Down**</kbd>                              | <kbd>**Page Down**</kbd>                                    | Complete the cell entry and move one screen down                   | &check; | &check; |
| <kbd>**Alt**</kbd>+<kbd>**Enter**</kbd>               | <kbd>⌥</kbd>+<kbd>**Enter**</kbd>                  | Insert a line break<sup>\*\*\*</sup>                             | &cross; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Enter**</kbd>              | <kbd>⌃</kbd>/<kbd>⌘</kbd>+<kbd>**Enter**</kbd> | Insert a line break<sup>\*\*, \*\*\*</sup>                        | &cross; | &check; |
| <kbd>**Escape**</kbd>                                 | <kbd>**Escape**</kbd>                                       | Cancel the cell entry and exit the editing mode                    | &check; | &check; |

<sup>\*</sup> This action depends on your layout direction.<br>
<sup>\*\*</sup> This action inserts a line break only when the shortcut has no other cell to write to. If your selection holds any other cell you can edit, across any selection layer, this shortcut saves the edited value into all of those cells instead.<br>
<sup>\*\*\*</sup> The [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md), [`dropdown`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md), and [`handsontable`](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md) editors hold a single line of text, so this shortcut inserts no line break there. The editor stays open.

### Checkbox editor keyboard shortcuts

These keyboard shortcuts work in the [`checkbox`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md) cell editor.

| Windows                  | macOS                    | Action                        |  Excel  | Sheets  |
| ------------------------ | ------------------------ | ----------------------------- | :-----: | :-----: |
| <kbd>**Space**</kbd>     | <kbd>**Space**</kbd>     | Check or uncheck the checkbox | &cross; | &check; |
| <kbd>**Enter**</kbd>     | <kbd>**Enter**</kbd>     | Check or uncheck the checkbox | &cross; | &check; |
| <kbd>**Delete**</kbd>    | <kbd>**Delete**</kbd>    | Uncheck the checkbox          | &cross; | &check; |
| <kbd>**Backspace**</kbd> | <kbd>**Backspace**</kbd> | Uncheck the checkbox          | &cross; | &check; |

### `handsontable` editor keyboard shortcuts

These keyboard shortcuts work in the [`handsontable`](@/guides/cell-types/handsontable-cell-type/handsontable-cell-type.md) cell editor.

| Windows          | macOS            | Action                                                                                                                         |  Excel  | Sheets  |
| ---------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------ | :-----: | :-----: |
| <kbd>**↑**</kbd> | <kbd>**↑**</kbd> | Move to the cell above the active cell                                                                                         | &cross; | &cross; |
| <kbd>**↓**</kbd> | <kbd>**↓**</kbd> | Move to the cell below the active cell                                                                                         | &cross; | &cross; |
| <kbd>**←**</kbd> | <kbd>**←**</kbd> | With a row highlighted in a list of more than one column, move to the previous column (the next column in RTL)<sup>\*</sup> | &cross; | &cross; |
| <kbd>**→**</kbd> | <kbd>**→**</kbd> | With a row highlighted in a list of more than one column, move to the next column (the previous column in RTL)<sup>\*</sup> | &cross; | &cross; |

<sup>\*</sup> With no row highlighted, or in a list of one column, <kbd>**←**</kbd> and <kbd>**→**</kbd> move the caret in the editor, as in a [`text`](@/guides/cell-types/text-cell-type/text-cell-type.md) cell. The focus stays in the editor's input while you move through the list.

### Select editor keyboard shortcuts

These keyboard shortcuts work in the [`select`](@/guides/cell-types/select-cell-type/select-cell-type.md) cell editor.

| Windows          | macOS            | Action                          |  Excel  | Sheets  |
| ---------------- | ---------------- | ------------------------------- | :-----: | :-----: |
| <kbd>**↑**</kbd> | <kbd>**↑**</kbd> | Select the previous option      | &cross; | &cross; |
| <kbd>**↓**</kbd> | <kbd>**↓**</kbd> | Select the next option          | &cross; | &cross; |

### Autocomplete editor keyboard shortcuts

The [`autocomplete`](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md) cell editor uses the same keyboard shortcuts as the [`handsontable` editor](#handsontable-editor-keyboard-shortcuts), except <kbd>**←**</kbd> and <kbd>**→**</kbd>, which always move the caret: its list has one column. In strict mode, a few of these shortcuts behave differently -- see [Autocomplete strict mode](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md#autocomplete-strict-mode).

### Dropdown editor keyboard shortcuts

The [`dropdown`](@/guides/cell-types/dropdown-cell-type/dropdown-cell-type.md) cell editor is an [autocomplete editor](#autocomplete-editor-keyboard-shortcuts) with strict mode always on, so it uses the same keyboard shortcuts as [Autocomplete strict mode](@/guides/cell-types/autocomplete-cell-type/autocomplete-cell-type.md#autocomplete-strict-mode).

### MultiSelect editor keyboard shortcuts

These keyboard shortcuts work in the [`multiselect`](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md) cell editor.

| Windows                             | macOS                               | Action                                                                                                                                          |  Excel  | Sheets  |
| ------------------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | :-----: | :-----: |
| <kbd>**↑**</kbd> / <kbd>**↓**</kbd>  | <kbd>**↑**</kbd> / <kbd>**↓**</kbd>  | Move the focus between items in the dropdown list                                                                                                | &cross; | &cross; |
| <kbd>**Space**</kbd>                 | <kbd>**Space**</kbd>                 | Toggle the selection of the focused item                                                                                                         | &cross; | &cross; |
| <kbd>**Enter**</kbd>                 | <kbd>**Enter**</kbd>                 | Toggle the focused item's selection, or close the editor and commit the selection, depending on the [`enterCommits`](@/api/options.md#entercommits) option | &cross; | &cross; |

For the full behavior, including how [`searchInput`](@/api/options.md#searchinput) affects initial focus, see [Keyboard navigation](@/guides/cell-types/multiselect-cell-type/multiselect-cell-type.md#keyboard-navigation).

### Numeric editor keyboard shortcuts

The [`numeric`](@/guides/cell-types/numeric-cell-type/numeric-cell-type.md) cell editor is a text editor, so it uses the standard [edition keyboard shortcuts](#edition-keyboard-shortcuts) above. It has no numeric-specific key bindings.

### Date editor keyboard shortcuts

The [`intl-date`/`date`](@/guides/cell-types/date-cell-type/date-cell-type.md) cell editor opens the browser's native date picker. Keyboard navigation inside the picker comes from the browser, so it varies between browsers and operating systems.

### Time editor keyboard shortcuts

The [`intl-time`/`time`](@/guides/cell-types/time-cell-type/time-cell-type.md) cell editor opens the browser's native time picker. Keyboard navigation inside the picker comes from the browser, so it varies between browsers and operating systems.

### Password editor keyboard shortcuts

The [`password`](@/guides/cell-types/password-cell-type/password-cell-type.md) cell editor is a text editor, so it uses the standard [edition keyboard shortcuts](#edition-keyboard-shortcuts) above. It has no password-specific key bindings.

## Plugin keyboard shortcuts

These keyboard shortcuts work with particular plugins.

### Clipboard keyboard shortcuts

These keyboard shortcuts work when the [`CopyPaste`](@/api/copyPaste.md) plugin is enabled.

| Windows                              | macOS                               | Action                                                          |  Excel  | Sheets  |
| ------------------------------------ | ----------------------------------- | --------------------------------------------------------------- | :-----: | :-----: |
| <kbd>**Ctrl**</kbd>+<kbd>**X**</kbd> | <kbd>⌘</kbd>+<kbd>**X**</kbd> | Cut the contents of the selected cells to the system clipboard  | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**C**</kbd> | <kbd>⌘</kbd>+<kbd>**C**</kbd> | Copy the contents of the selected cells to the system clipboard | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**V**</kbd> | <kbd>⌘</kbd>+<kbd>**V**</kbd> | Paste from the system clipboard                                 | &check; | &check; |

To turn off these keyboard shortcuts, see [Remove the copy, cut, and paste shortcuts](@/guides/navigation/custom-shortcuts/custom-shortcuts.md#remove-the-copy-cut-and-paste-shortcuts).

### Cell merging keyboard shortcuts

These keyboard shortcuts work when the [`MergeCells`](@/api/mergeCells.md) plugin is enabled.

| Windows                              | macOS                                | Action                              |  Excel  | Sheets  |
| ------------------------------------ | ------------------------------------ | ----------------------------------- | :-----: | :-----: |
| <kbd>**Ctrl**</kbd>+<kbd>**M**</kbd> | <kbd>⌃</kbd>+<kbd>**M**</kbd> | Merge or unmerge the selected cells (does nothing while several ranges are selected) | &cross; | &cross; |

### Undo and redo keyboard shortcuts

These keyboard shortcuts work when the [`UndoRedo`](@/api/undoRedo.md) plugin is enabled.

| Windows                                                   | macOS                                                    | Action               |  Excel  | Sheets  |
| --------------------------------------------------------- | -------------------------------------------------------- | -------------------- | :-----: | :-----: |
| <kbd>**Ctrl**</kbd>+<kbd>**Z**</kbd>                      | <kbd>⌘</kbd>+<kbd>**Z**</kbd>                      | Undo the last action | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Y**</kbd>                      | <kbd>⌘</kbd>+<kbd>**Y**</kbd>                      | Redo the last action | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+<kbd>**Z**</kbd> | <kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>**Z**</kbd> | Redo the last action | &check; | &check; |

### Context menu keyboard shortcuts

These keyboard shortcuts work in context menus. To activate them, enable the [`ContextMenu`](@/api/contextMenu.md) plugin.

| Windows                                                                                               | macOS                                                                                                | Action                                                        |  Excel  | Sheets  |
| ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | :-----: | :-----: |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+<kbd>**\\**</kbd> or <kbd>**Shift**</kbd>+<kbd>**F10**</kbd> | <kbd>⌘</kbd>+<kbd>⇧</kbd>+<kbd>**\\**</kbd> or <kbd>⇧</kbd>+<kbd>**F10**</kbd> | Open the context menu                                         | &cross; | &check; |
| Arrow keys                                                                                            | Arrow keys                                                                                           | Move one available menu item up, down, left, or right         | &check; | &check; |
| <kbd>**Page Up**</kbd>                                                                                | <kbd>**Page Up**</kbd>                                                                               | Move to the first visible item of the context menu or submenu | &check; | &cross; |
| <kbd>**Page Down**</kbd>                                                                              | <kbd>**Page Down**</kbd>                                                                             | Move to the last visible item of the context menu or submenu  | &check; | &cross; |
| <kbd>**Escape**</kbd>                                                                                 | <kbd>**Escape**</kbd>                                                                                | Close the context menu or submenu                             | &check; | &check; |
| <kbd>**Enter**</kbd>                                                                                  | <kbd>**Enter**</kbd>                                                                                 | Run the action of the selected menu item                      | &check; | &cross; |

### Column groups keyboard shortcuts

These keyboard shortcuts work in [column groups](@/guides/columns/column-groups/column-groups.md), also known as "nested headers". To activate them, enable the [`NestedHeaders`](@/api/nestedHeaders.md) plugin.

The <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**↑**</kbd> shortcut works from a data cell or a focused column header, with or without `navigableHeaders`. The <kbd>**Enter**</kbd> shortcut works only when a collapsible column group header is focused. Enable [`navigableHeaders: true`](@/api/options.md#navigableheaders) to move focus onto headers with the arrow keys. For more details, see [Keyboard navigation](@/guides/accessibility/accessibility/accessibility.md#keyboard-navigation).

| Windows              | macOS                | Action                              |  Excel  | Sheets  |
| -------------------- | -------------------- | ----------------------------------- | :-----: | :-----: |
| <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**↑**</kbd> | <kbd>⇧</kbd>+<kbd>⌥</kbd>+<kbd>**↑**</kbd> | Collapse or expand the collapsible column group closest to the data, over the current column. From a focused column header, toggle that header's group | &cross; | &cross; |
| <kbd>**Enter**</kbd> | <kbd>**Enter**</kbd> | Collapse or expand the column group | &cross; | &cross; |

### Row parent-child keyboard shortcuts

These keyboard shortcuts work in [row groups](@/guides/rows/row-parent-child/row-parent-child.md), also known as "nested rows". To activate them, enable the [`NestedRows`](@/api/nestedRows.md) plugin.

The <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**→**</kbd> and <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**←**</kbd> shortcuts work from any data cell of the row or from its row header, with or without `navigableHeaders`. The other shortcuts work only when a row header is focused. Enable [`navigableHeaders: true`](@/api/options.md#navigableheaders) to move focus onto headers with the arrow keys. For more details, see [Keyboard navigation](@/guides/accessibility/accessibility/accessibility.md#keyboard-navigation).

| Windows              | macOS                | Action                                                                                                 |
| -------------------- | -------------------- | ------------------------------------------------------------------------------------------------------ |
| <kbd>**Enter**</kbd> | <kbd>**Enter**</kbd> | Collapse or expand the row group                                                                       |
| <kbd>**Ctrl**</kbd>+<kbd>**→**</kbd> | <kbd>⌘</kbd>+<kbd>**→**</kbd> | Expand a collapsed parent row                                                                 |
| <kbd>**Ctrl**</kbd>+<kbd>**←**</kbd> | <kbd>⌘</kbd>+<kbd>**←**</kbd> | Collapse an expanded parent row. Otherwise, move the focus to the header of the parent row, if any |
| <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**→**</kbd> | <kbd>⇧</kbd>+<kbd>⌥</kbd>+<kbd>**→**</kbd> | Expand the current row, if it is a collapsed parent row |
| <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**←**</kbd> | <kbd>⇧</kbd>+<kbd>⌥</kbd>+<kbd>**←**</kbd> | Collapse the current row, if it is an expanded parent row. Otherwise, move the selection to the parent row, in the same column |

In a right-to-left layout ([`layoutDirection: 'rtl'`](@/api/options.md#layoutdirection)), the <kbd>**←**</kbd> and <kbd>**→**</kbd> keys swap their actions. The arrow keys without a modifier move the selection, as they do in every grid. On a row header, <kbd>**Ctrl**</kbd>/<kbd>⌘</kbd>+<kbd>**←**</kbd> and <kbd>**→**</kbd> don't jump to the first or last cell of the row. To move along the row from a row header, use <kbd>**→**</kbd> or <kbd>**End**</kbd>.

### Rows sorting keyboard shortcuts

These keyboard shortcuts work with [rows sorting](@/guides/rows/rows-sorting/rows-sorting.md). To activate them, enable the [`ColumnSorting`](@/api/columnSorting.md), or the [`MultiColumnSorting`](@/api/multiColumnSorting.md) plugin.

These header-focused shortcuts work only when a column header is focused. Enable [`navigableHeaders: true`](@/api/options.md#navigableheaders) to move focus onto headers with the arrow keys. For more details, see [Keyboard navigation](@/guides/accessibility/accessibility/accessibility.md#keyboard-navigation).

| Windows                                  | macOS                                   | Action                                                                                                                                                   |  Excel  | Sheets  |
| ---------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | :-----: | :-----: |
| <kbd>**Enter**</kbd>                     | <kbd>**Enter**</kbd>                    | Sort by the focused column, cycling through ascending, descending, and original order                                                                    | &cross; | &cross; |
| <kbd>**Shift**</kbd>+<kbd>**Enter**</kbd> | <kbd>⇧</kbd>+<kbd>**Enter**</kbd> | Append the focused column to the active sort criteria. Requires the [`MultiColumnSorting`](@/api/multiColumnSorting.md) plugin.                         | &cross; | &cross; |

### Column menu keyboard shortcuts

These keyboard shortcuts work with the [column menu](@/guides/accessories-and-menus/column-menu/column-menu.md). To activate them, enable the [`DropdownMenu`](@/api/dropdownMenu.md) plugin.

The <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**↓**</kbd> shortcut works from a data cell. The <kbd>**Ctrl**</kbd>/<kbd>⌘</kbd>+<kbd>**Enter**</kbd> shortcut works only when a column header is focused. Enable [`navigableHeaders: true`](@/api/options.md#navigableheaders) to move focus onto headers with the arrow keys. For more details, see [Keyboard navigation](@/guides/accessibility/accessibility/accessibility.md#keyboard-navigation).

| Windows                                                  | macOS                                                       | Action                                                                                                       |  Excel  | Sheets  |
| -------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | :-----: | :-----: |
| <kbd>**Shift**</kbd>+<kbd>**Alt**</kbd>+<kbd>**↓**</kbd> | <kbd>⇧</kbd>+<kbd>⌥</kbd>+<kbd>**↓**</kbd> | Open the column menu. Works in any cell, if the respective column header displays the menu button.           | &cross; | &cross; |
| <kbd>**Ctrl**</kbd>+<kbd>**Enter**</kbd>                | <kbd>⌘</kbd>+<kbd>**Enter**</kbd>                   | Open the column menu. Works only when a column header with the column menu button is focused.                | &cross; | &cross; |
| Arrow keys                                               | Arrow keys                                                  | Move one available menu item up, down, left, or right.                                                       | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**↑**</kbd> or <kbd>**Home**</kbd> | <kbd>⌘</kbd>+<kbd>**↑**</kbd> or <kbd>**Home**</kbd> | Move to the first available menu item.                                                                       | &check; | &cross; |
| <kbd>**Ctrl**</kbd>+<kbd>**↓**</kbd> or <kbd>**End**</kbd> | <kbd>⌘</kbd>+<kbd>**↓**</kbd> or <kbd>**End**</kbd>  | Move to the last available menu item.                                                                        | &check; | &cross; |
| <kbd>**Page Up**</kbd>                                  | <kbd>**Page Up**</kbd>                              | Move one visible menu page up.                                                                               | &check; | &cross; |
| <kbd>**Page Down**</kbd>                                | <kbd>**Page Down**</kbd>                            | Move one visible menu page down.                                                                             | &check; | &cross; |
| <kbd>**Escape**</kbd>                                   | <kbd>**Escape**</kbd>                               | Close the column menu or submenu.                                                                            | &check; | &check; |
| <kbd>**Enter**</kbd> or <kbd>**Space**</kbd>             | <kbd>**Enter**</kbd> or <kbd>**Space**</kbd>         | Run the action of the selected menu item, or open its submenu.                                               | &check; | &cross; |
| <kbd>**Tab**</kbd> | <kbd>**Tab**</kbd> | In a menu with the filter panel or other [sections](@/guides/accessories-and-menus/column-menu/column-menu.md#add-your-own-controls-to-the-column-menu): move from the menu items to the first control of the sections, then through the controls. On the last control, and in a menu without sections: close the menu and move the selection to the next column. | &cross; | &cross; |
| <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd> | <kbd>⇧</kbd>+<kbd>**Tab**</kbd> | In a menu with the filter panel or other sections: move backward through the controls, and from the first control back to the menu item you left. On a menu item: move to the last control of the sections. In a menu without sections: close the menu and move the selection to the previous column. | &cross; | &cross; |

### Column filter keyboard shortcuts

These keyboard shortcuts work with the [column filter](@/guides/columns/column-filter/column-filter.md). To activate them, enable the [`Filters`](@/api/filters.md) plugin and the [`DropdownMenu`](@/api/dropdownMenu.md) plugin.

| Windows                             | macOS                                  | Action            |  Excel  | Sheets  |
| ----------------------------------- | -------------------------------------- | ----------------- | :-----: | :-----: |
| <kbd>**Alt**</kbd>+<kbd>**A**</kbd> | <kbd>⌥</kbd>+<kbd>**A**</kbd> | Clear all filters | &cross; | &cross; |
| <kbd>**Tab**</kbd> | <kbd>**Tab**</kbd> | Move focus to the next filtering component in the open filter menu. | &cross; | &cross; |
| <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd> | <kbd>⇧</kbd>+<kbd>**Tab**</kbd> | Move focus to the previous filtering component in the open filter menu. | &cross; | &cross; |
| <kbd>**↑**</kbd> / <kbd>**↓**</kbd> | <kbd>**↑**</kbd> / <kbd>**↓**</kbd> | Move through the **Filter by value** list. <kbd>**↓**</kbd> in the filter search input moves the focus to the first value, and <kbd>**↑**</kbd> on the first value moves it back to the search input. | &cross; | &cross; |
| <kbd>**Home**</kbd> / <kbd>**End**</kbd> | <kbd>**Home**</kbd> / <kbd>**End**</kbd> | In the **Filter by value** list, move to the first or the last value. | &cross; | &cross; |
| <kbd>**Page Up**</kbd> / <kbd>**Page Down**</kbd> | <kbd>**Page Up**</kbd> / <kbd>**Page Down**</kbd> | In the **Filter by value** list, move up or down by the number of values the list shows. | &cross; | &cross; |
| <kbd>**Enter**</kbd> / <kbd>**Space**</kbd> | <kbd>**Enter**</kbd> / <kbd>**Space**</kbd> | When **Select all** or **Select none** is focused, run the action. | &cross; | &cross; |

### Comments keyboard shortcuts

These keyboard shortcuts work with [comments](@/guides/cell-features/comments/comments.md). To activate them, enable the [`Comments`](@/api/comments.md) plugin.

| Windows                                                 | macOS                                                      | Action                                                                     |  Excel  | Sheets  |
|---------------------------------------------------------|------------------------------------------------------------|----------------------------------------------------------------------------| :-----: | :-----: |
| <kbd>**Ctrl**</kbd>+<kbd>**Alt**</kbd>+<kbd>**M**</kbd> | <kbd>⌃</kbd>+<kbd>⌥</kbd>+<kbd>**M**</kbd> | Add or edit a comment                                                      | &cross; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Alt**</kbd>+<kbd>**R**</kbd> | <kbd>⌘</kbd>+<kbd>⌥</kbd>+<kbd>**R**</kbd> | Resize the comment box with the arrow keys (<kbd>**Enter**</kbd> keeps the size, <kbd>**Escape**</kbd> cancels), while the comment has the focus | &cross; | &cross; |
| <kbd>**Ctrl**</kbd>+<kbd>**Enter**</kbd>                | <kbd>⌘</kbd>+<kbd>**Enter**</kbd>                    | Save and exit the current comment, and return the focus to the cell     | &cross; | &check; |
| <kbd>**Escape**</kbd>                                   | <kbd>**Escape**</kbd>                                      | Exit the current comment without saving and return the focus to the cell. Also hides a comment shown on hover, wherever the focus is. The page still receives the key | &cross; | &cross; |
| <kbd>**Tab**</kbd>                                      | <kbd>**Tab**</kbd>                                         | Save and exit the current comment, move the selection to the next cell     | &cross; | &cross; |
| <kbd>**Shift + Tab**</kbd>                              | <kbd>**Shift + Tab**</kbd>                                 | Save and exit the current comment, move the selection to the previous cell | &cross; | &cross; |

### Row selection keyboard shortcuts

These keyboard shortcuts work with [row selection](@/guides/rows/row-selection/row-selection.md). To activate them, enable the [`RowSelection`](@/api/rowSelection.md) plugin.

The shortcuts on a row checkbox and on the "select all" checkbox work only when that header or cell is focused. Enable [`navigableHeaders: true`](@/api/options.md#navigableheaders) to move focus onto headers with the arrow keys. For more details, see [Keyboard navigation](@/guides/accessibility/accessibility/accessibility.md#keyboard-navigation).

| Windows              | macOS                | Action                                                                                                                                       |  Excel  | Sheets  |
| -------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | :-----: | :-----: |
| <kbd>**Space**</kbd> | <kbd>**Space**</kbd> | On a data cell, toggle the cell's row instead of opening the editor. With a range of cells selected, select every row of the range, or deselect them when all are already selected. | &cross; | &cross; |
| <kbd>**Space**</kbd> | <kbd>**Space**</kbd> | On a row checkbox, toggle the row                                                                                                            | &cross; | &cross; |
| <kbd>**Space**</kbd> | <kbd>**Space**</kbd> | On the "select all" checkbox, select every row in scope, or deselect them when all are already selected                                     | &cross; | &cross; |

On a [`checkbox`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md) cell, <kbd>**Space**</kbd> keeps checking the cell. To edit a cell while row selection is enabled, use <kbd>**Enter**</kbd> or <kbd>**F2**</kbd>.

### Column header checkbox keyboard shortcuts

These keyboard shortcuts work with the "check all" checkbox in the header of a [`checkbox`](@/guides/cell-types/checkbox-cell-type/checkbox-cell-type.md#check-all-in-the-column-header) column. To activate them, enable the [`CheckboxHeader`](@/api/checkboxHeader.md) plugin with the [`headerCheckbox`](@/api/options.md#headercheckbox) option.

These shortcuts work only when a column header is focused. Enable [`navigableHeaders: true`](@/api/options.md#navigableheaders) to move focus onto headers with the arrow keys. For more details, see [Keyboard navigation](@/guides/accessibility/accessibility/accessibility.md#keyboard-navigation).

| Windows              | macOS                | Action                                                                                         |  Excel  | Sheets  |
| -------------------- | -------------------- | ---------------------------------------------------------------------------------------------- | :-----: | :-----: |
| <kbd>**Space**</kbd> | <kbd>**Space**</kbd> | Check every checkbox in the column, or uncheck them when all of them are already checked      | &cross; | &cross; |

### Editable headers keyboard shortcuts

These keyboard shortcuts work when you rename a column header or a row header in the grid. To activate them, enable the [`EditableHeaders`](@/api/editableHeaders.md) plugin with the [`editableHeaders`](@/api/options.md#editableheaders) option.

<kbd>**F2**</kbd> and <kbd>**Enter**</kbd> start renaming only when a header is focused. Enable [`navigableHeaders: true`](@/api/options.md#navigableheaders) to move focus onto headers with the arrow keys. On a header whose <kbd>**Enter**</kbd> sorts the column, <kbd>**Enter**</kbd> keeps sorting it; use <kbd>**F2**</kbd> instead.

| Windows              | macOS                | Action                                                          |  Excel  | Sheets  |
| -------------------- | -------------------- | --------------------------------------------------------------- | :-----: | :-----: |
| <kbd>**F2**</kbd>    | <kbd>**F2**</kbd>    | Start renaming the focused header                               | &cross; | &cross; |
| <kbd>**Enter**</kbd> | <kbd>**Enter**</kbd> | Start renaming the focused header                               | &cross; | &cross; |
| <kbd>**Enter**</kbd> | <kbd>**Enter**</kbd> | Save the new header name                                        | &cross; | &cross; |
| <kbd>**Escape**</kbd> | <kbd>**Escape**</kbd> | Cancel renaming the header                                     | &cross; | &cross; |
| <kbd>**Tab**</kbd>   | <kbd>**Tab**</kbd>   | Save the new header name, and move to the next header or cell   | &cross; | &cross; |
| <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd> | <kbd>⇧</kbd>+<kbd>**Tab**</kbd> | Save the new header name, and move to the previous header or cell | &cross; | &cross; |

### Formulas keyboard shortcuts

These keyboard shortcuts work when the [`Formulas`](@/api/formulas.md) plugin is enabled.

| Windows                              | macOS                          | Action                                              |  Excel  | Sheets  |
| ------------------------------------- | ------------------------------ | ---------------------------------------------------- | :-----: | :-----: |
| <kbd>**Ctrl**</kbd>+<kbd>**`**</kbd> | <kbd>⌃</kbd>+<kbd>**`**</kbd> | Toggle between showing formulas and showing values | &check; | &check; |

### Formula builder keyboard shortcuts

These keyboard shortcuts work in the formula editor of the [`FormulaBuilder`](@/api/formulaBuilder.md) plugin, while you edit a cell in place or in the formula bar. For details, see [Formula builder](@/guides/formulas/formula-builder/formula-builder.md#keyboard-shortcuts).

| Windows                                                                    | macOS                                                                | Action                                                                                                                  |  Excel  | Sheets  |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | :-----: | :-----: |
| <kbd>**Enter**</kbd>                                                       | <kbd>**Enter**</kbd>                                                 | Commit the edit and move the selection down, or as set by [`enterMoves`](@/api/options.md#entermoves). With the autocomplete popup open, insert the highlighted suggestion. | &check; | &check; |
| <kbd>**Shift**</kbd>+<kbd>**Enter**</kbd>                                  | <kbd>⇧</kbd>+<kbd>**Enter**</kbd>                                    | Commit the edit and move the selection up, or the opposite way of [`enterMoves`](@/api/options.md#entermoves)          | &check; | &check; |
| <kbd>**Tab**</kbd>                                                         | <kbd>**Tab**</kbd>                                                   | Commit the edit and move the selection to the next cell (right by default, left in RTL), as set by [`tabMoves`](@/api/options.md#tabmoves). With the autocomplete popup open, insert the highlighted suggestion. | &check; | &check; |
| <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd>                                    | <kbd>⇧</kbd>+<kbd>**Tab**</kbd>                                      | Commit the edit and move the selection to the previous cell (left by default, right in RTL)                             | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Enter**</kbd>                                   | <kbd>⌃</kbd>/<kbd>⌘</kbd>+<kbd>**Enter**</kbd>                       | Commit the edit to every selected cell, as in the grid's other editors                                                  | &check; | &check; |
| <kbd>**Alt**</kbd>+<kbd>**Enter**</kbd>                                    | <kbd>⌥</kbd>+<kbd>**Enter**</kbd>                                    | Insert a line break in the formula                                                                                      | &check; | &check; |
| <kbd>**Escape**</kbd>                                                      | <kbd>**Escape**</kbd>                                                | Close the open popup. With no popup open, leave point mode, or cancel the edit.                                        | &check; | &check; |
| <kbd>**↑**</kbd> / <kbd>**↓**</kbd>                                        | <kbd>**↑**</kbd> / <kbd>**↓**</kbd>                                  | With the autocomplete popup open, move through the suggestions                                                          | &check; | &check; |
| Arrow keys                                                                 | Arrow keys                                                           | In point mode, move the reference cursor one cell                                                                       | &check; | &check; |
| <kbd>**Shift**</kbd>+Arrow keys                                            | <kbd>⇧</kbd>+Arrow keys                                              | In point mode, extend the reference into a range                                                                        | &check; | &check; |
| <kbd>**Ctrl**</kbd>+Arrow keys                                             | <kbd>⌃</kbd>/<kbd>⌘</kbd>+Arrow keys                                 | In point mode, jump the reference cursor to the edge of the data block                                                  | &check; | &check; |
| <kbd>**Ctrl**</kbd>+<kbd>**Shift**</kbd>+Arrow keys                        | <kbd>⌃</kbd>/<kbd>⌘</kbd>+<kbd>⇧</kbd>+Arrow keys                    | In point mode, extend the reference to the edge of the data block                                                       | &check; | &check; |
| <kbd>**F2**</kbd> or <kbd>**Ctrl**</kbd>+<kbd>**E**</kbd>                  | <kbd>**F2**</kbd> or <kbd>⌃</kbd>/<kbd>⌘</kbd>+<kbd>**E**</kbd>      | Switch point mode on or off                                                                                             | &check; | &cross; |
| <kbd>**F4**</kbd>                                                          | <kbd>**F4**</kbd>                                                    | Cycle the reference at the caret between relative and absolute forms                                                   | &check; | &check; |
| <kbd>**F6**</kbd> / <kbd>**Shift**</kbd>+<kbd>**F6**</kbd>                 | <kbd>**F6**</kbd> / <kbd>⇧</kbd>+<kbd>**F6**</kbd>                   | While you edit a cell, move the editor between the formula bar and the cell. With the function help popup open, move the focus into it. | &cross; | &cross; |
| <kbd>**Shift**</kbd>+<kbd>**Tab**</kbd>                                    | <kbd>⇧</kbd>+<kbd>**Tab**</kbd>                                      | From the first column (from the first cell with `autoWrapRow` on), leave the grid through the formula bar (the formula area first, then the address box) | &cross; | &cross; |
| <kbd>**Enter**</kbd>                                                       | <kbd>**Enter**</kbd>                                                 | In the formula bar's address box, go to the typed address or range                                                      | &check; | &check; |
| <kbd>**Escape**</kbd>                                                      | <kbd>**Escape**</kbd>                                                | In the formula bar's address box, put back the address of the active cell or the selected range                        | &check; | &check; |

Point mode is on in a formula when a reference is valid at the caret, for example right after `=`, an operator, an argument separator, or an opening parenthesis.


### Column and row resize keyboard shortcuts

These keyboard shortcuts resize a column or a row without dragging. To activate them, enable the [`ManualColumnResize`](@/api/manualColumnResize.md) plugin, the [`ManualRowResize`](@/api/manualRowResize.md) plugin, or both.

<kbd>**Ctrl**</kbd>/<kbd>⌘</kbd>+<kbd>**Alt**</kbd>+<kbd>**R**</kbd> starts the resize. The handle and the guide show the new size, and the arrow keys, <kbd>**Enter**</kbd>, and <kbd>**Escape**</kbd> work until you end the resize. Any other key cancels the resize and does what it normally does. The shortcut resizes the column of the selected cell or the focused column header. To resize a row, select the whole row or focus its row header first. When you select whole columns or rows, the resize applies to all of them.

| Windows                                                                           | macOS                                                                     | Action                                                                                                      |  Excel  | Sheets  |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | :-----: | :-----: |
| <kbd>**Ctrl**</kbd>+<kbd>**Alt**</kbd>+<kbd>**R**</kbd>                           | <kbd>⌘</kbd>+<kbd>⌥</kbd>+<kbd>**R**</kbd>                                | Start resizing the column of the selected cell or header, or the selected row                               | &cross; | &cross; |
| <kbd>**←**</kbd> / <kbd>**→**</kbd>                                               | <kbd>**←**</kbd> / <kbd>**→**</kbd>                                       | While you resize a column, change the width by 10 pixels                                                    | &cross; | &cross; |
| <kbd>**↑**</kbd> / <kbd>**↓**</kbd>                                               | <kbd>**↑**</kbd> / <kbd>**↓**</kbd>                                       | While you resize a row, change the height by 10 pixels                                                      | &cross; | &cross; |
| <kbd>**Shift**</kbd>+<kbd>**arrow**</kbd>                                         | <kbd>⇧</kbd>+<kbd>**arrow**</kbd>                                         | Change the size by 1 pixel                                                                                  | &cross; | &cross; |
| <kbd>**Enter**</kbd>                                                              | <kbd>**Enter**</kbd>                                                      | Keep the new size. The resize is one undo step, and the resize hooks run as they do after a drag.          | &cross; | &cross; |
| <kbd>**Escape**</kbd>                                                             | <kbd>**Escape**</kbd>                                                     | Cancel the resize and keep the old size                                                                     | &cross; | &cross; |

In a right-to-left layout, the horizontal arrows swap. A screen reader announces the size at each key press, in pixels.

### Column and row move keyboard shortcuts

These keyboard shortcuts move columns or rows without dragging. To activate them, enable the [`ManualColumnMove`](@/api/manualColumnMove.md) plugin, the [`ManualRowMove`](@/api/manualRowMove.md) plugin, or both.

<kbd>**Ctrl**</kbd>/<kbd>⌘</kbd>+<kbd>**Alt**</kbd>+<kbd>**G**</kbd> starts the move. Each arrow key press moves the columns or rows one place, and the selection moves with them. The arrow keys, <kbd>**Enter**</kbd>, and <kbd>**Escape**</kbd> work until you end the move. Any other key, including these keys pressed with a modifier, ends the move and keeps the columns or rows where they are. Selecting another cell, clearing the selection, moving the focus out of the grid, or a change your application makes to the grid, such as [`setDataAtCell()`](@/api/core.md#setdataatcell), does the same. The shortcut moves the columns of the selected cells. To move rows, select whole rows or focus a row header first. A move doesn't start while you select several ranges.

| Windows                                                                           | macOS                                                                     | Action                                                                                                      |  Excel  | Sheets  |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | :-----: | :-----: |
| <kbd>**Ctrl**</kbd>+<kbd>**Alt**</kbd>+<kbd>**G**</kbd>                           | <kbd>⌘</kbd>+<kbd>⌥</kbd>+<kbd>**G**</kbd>                                | Start moving the columns of the selected cells, or the selected rows                                        | &cross; | &cross; |
| <kbd>**←**</kbd> / <kbd>**→**</kbd>                                               | <kbd>**←**</kbd> / <kbd>**→**</kbd>                                       | While you move columns, move them one place to the left or to the right. The move hooks run as they do after a drag. | &cross; | &cross; |
| <kbd>**↑**</kbd> / <kbd>**↓**</kbd>                                               | <kbd>**↑**</kbd> / <kbd>**↓**</kbd>                                       | While you move rows, move them one place up or down                                                         | &cross; | &cross; |
| <kbd>**Enter**</kbd>                                                              | <kbd>**Enter**</kbd>                                                      | End the move. The whole move is one undo step.                                                              | &cross; | &cross; |
| <kbd>**Escape**</kbd>                                                             | <kbd>**Escape**</kbd>                                                     | Put the columns or rows back where the move started. Nothing is recorded for undo.                          | &cross; | &cross; |

A move steps over hidden columns and rows. While the move runs, the headers of the moving columns or rows show an outline in the color of their text. A screen reader announces the start, the new position at each key press (or that the columns or rows can't move further, or that a move hook refused the move), and the end of the move. With the [`NestedRows`](@/api/nestedRows.md) plugin, the move follows the tree: see [Moving rows](@/guides/rows/row-parent-child/row-parent-child.md#moving-rows). You can also move columns and rows with the **Move column left**, **Move column right**, **Move row up**, and **Move row down** items of the context menu, and move columns with the column menu when you list `move_column_left` and `move_column_right` in it.

With the [`CustomBorders`](@/api/customBorders.md) plugin enabled, a move you cancel with <kbd>**Escape**</kbd> adds an undo step that changes nothing. With the [`NestedRows`](@/api/nestedRows.md) plugin enabled, a canceled row move does too.

### Freeze bar keyboard shortcuts

These keyboard shortcuts work when the [`FreezeBar`](@/api/freezeBar.md) plugin is enabled. The first two work in the grid. The rest work on a freeze bar that has the focus.

| Windows                                                  | macOS                                                  | Action                                                                                                           |  Excel  | Sheets  |
| -------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | :-----: | :-----: |
| <kbd>**F6**</kbd>                                        | <kbd>**F6**</kbd>                                      | Move the focus to the first freeze bar. When a bar has the focus, move to the next bar.                          | &cross; | &cross; |
| <kbd>**Shift**</kbd>+<kbd>**F6**</kbd>                   | <kbd>⇧</kbd>+<kbd>**F6**</kbd>                         | Move the focus to the last freeze bar. When a bar has the focus, move to the previous bar.                       | &cross; | &cross; |
| <kbd>**→**</kbd> / <kbd>**↓**</kbd>                      | <kbd>**→**</kbd> / <kbd>**↓**</kbd>                    | Freeze one more column or row on the start and top edges, and one fewer on the end and bottom edges.             | &cross; | &cross; |
| <kbd>**←**</kbd> / <kbd>**↑**</kbd>                      | <kbd>**←**</kbd> / <kbd>**↑**</kbd>                    | Freeze one fewer column or row on the start and top edges, and one more on the end and bottom edges.             | &cross; | &cross; |
| <kbd>**Home**</kbd>                                      | <kbd>**Home**</kbd>                                    | Unfreeze all the columns or rows on the edge.                                                                    | &cross; | &cross; |
| <kbd>**End**</kbd>                                       | <kbd>**End**</kbd>                                     | Freeze as many columns or rows as fit in the grid, and leave room to scroll.                                     | &cross; | &cross; |
| <kbd>**Escape**</kbd>                                    | <kbd>**Escape**</kbd>                                  | Move the focus back to the selected cell.                                                                        | &cross; | &cross; |

In a right-to-left layout, the horizontal arrows swap. <kbd>**Escape**</kbd> also cancels a drag of a freeze bar, and a click on a freeze bar or a selection handle that waits for the click that finishes it.


## API reference

For the list of [options](@/guides/configuration/configuration-options/configuration-options.md), methods, and [Handsontable hooks](@/guides/getting-started/events-and-hooks/events-and-hooks.md) related to keyboard navigation, see the following API reference pages:

**APIs**

<div class="boxes-list">

- [ShortcutContext](@/api/shortcutContext.md)
- [ShortcutManager](@/api/shortcutManager.md)

</div>

**Configuration options**

<div class="boxes-list">

- [enterBeginsEditing](@/api/options.md#enterbeginsediting)
- [enterMoves](@/api/options.md#entermoves)
- [tabMoves](@/api/options.md#tabmoves)

</div>

**Core methods**

<div class="boxes-list">

- [getShortcutManager()](@/api/core.md#getshortcutmanager)
- [isListening()](@/api/core.md#islistening)
- [listen()](@/api/core.md#listen)
- [unlisten()](@/api/core.md#unlisten)

</div>

**Hooks**

<div class="boxes-list">

- [afterDocumentKeyDown](@/api/hooks.md#afterdocumentkeydown)
- [beforeKeyDown](@/api/hooks.md#beforekeydown)

</div>

## Related blog articles

<div class="boxes-list gray">

- [Handsontable 14.3.0: Enhanced navigation and bug fixes](https://handsontable.com/blog/handsontable-14.3.0-enhanced-navigation-and-bug-fixes)
- [Handsontable 12.0.0: RTL support, and a new keyboard shortcuts API](https://handsontable.com/blog/handsontable-12.0.0-data-grid-rtl-support-and-a-new-keyboard-shortcuts-api)

</div>

## Troubleshooting

Didn't find what you need? Try this:

<div class="boxes-list">

- [View related topics](https://github.com/handsontable/handsontable/issues) on GitHub
- [Report an issue](https://github.com/handsontable/handsontable/issues/new/choose) on GitHub
- [Start a discussion](https://forum.handsontable.com/c/questions/12) on Handsontable's forum
- [Contact our technical support](https://handsontable.com/contact?category=technical_support) to get help

</div>
