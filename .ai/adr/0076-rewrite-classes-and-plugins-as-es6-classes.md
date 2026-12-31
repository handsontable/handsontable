# 0076. Rewrite core classes, editors, and plugins as ES6 classes based on BasePlugin

- Status: Accepted (reconstructed from history)
- Date: 2018-01-16
- Evidence:
  - 1ded5cfbdb "Rewrite PersistentState to ES6. (#4699)" (2018-01-16)
  - 734218e91d "Rewrite CustomBorders to ES6. (#4791)" (2018-03-16)
  - 964c091c54 "Rewrite plugin Search to es6. (#4892)" (2018-04-04)
  - b083df8a56 "Refactor BaseEditor to ES6 (#5628)" (2018-12-07)
  - 4a48f08780 "Refactor HandsontableEditor to ES6 (#5653)" (2018-12-12)
  - 9cef5acb24 "Refactor AutocompleteEditor to ES6 (#5650)" (2018-12-12)
  - eeb81e13ed "Refactor TextEditor to ES6 (#5646)" (2018-12-13)
  - 35340eae3e "Refactor Walkontable.Event to  ES6 (#5655)" (2018-12-13)
  - 6d03df9c85 "Refactor SelectEditor to ES6 (#5618)" (2018-12-19)
  - bc21538b2d "Refactor TableView to ES6 (#5690)" (2019-01-02)
  - 2093d85135 "Refactor dataMap to ES6 (#5699)" (2019-01-03)
  - c93d607f0e "Refactor editorManager to ES6 (#5683)" (2019-01-08)
  - Issues #4621, #4629, #5403 "Refactor ES5 to ES6 code"
  - Release notes 2.0.0 (breaking changes) and 7.0.0 (list of refactored classes)

## Context

In January 2018 several parts of the code base were still written as ES5 prototype functions, and some plugins were attached directly to the Handsontable instance instead of going through the plugin base class. Issue #5403 states the reason for the later wave of work: "Looks like some files are still in ES5. Quick refactor to ES6 will help us a lot." The history does not say what problem the first rewrites (PersistentState, CustomBorders, Search) were meant to solve beyond consistency with the other plugins.

## Decision

Rewrite the remaining ES5 code as ES6 classes, one pull request per class. Plugins extend `BasePlugin` (`src/plugins/_base.js`) and are reached through `hot.getPlugin('name')`. Editors, Walkontable's event class, `TableView`, `DataMap`, and `EditorManager` become classes as well. `Core` and `DefaultSettings` stayed as they were: issue #5403 crosses them out.

## How it works (as built then)

- Pull request #4892 says: "Search is now based on BasePlugin." Pull request #4791 says the same for CustomBorders and moves its context menu items into separate files.
- Release 2.0.0 lists the consequence as a breaking change: Search and Custom Borders "will no longer be available from the main Handsontable instance" and are reached as `hot.getPlugin('search')` and `hot.getPlugin('customBorders')`.
- The editors were converted in December 2018 in dependency order: `BaseEditor`, then `HandsontableEditor`, `AutocompleteEditor`, `SelectEditor`, `TextEditor`.
- Release 7.0.0 lists the converted classes: `BaseEditor`, `AutocompleteEditor`, `HandsontableEditor`, `SelectEditor`, `TextEditor`, `Walkontable -> Event`, `EditorManager`, `MultiMap` (removed), `TableView`, and `DataMap`.

## Alternatives considered

Not recorded in the history. Issue #5403 notes that the open item "Update docs for custom editor" was meant to address a user report about custom editors written against the old prototype style.

## Consequences

- Custom editors that extended the old prototype-based `BaseEditor` had to follow the class form. The issue links this to a wrapper issue (angular-handsontable #127), but the history does not show whether the migration was documented.
- The conversion removed direct instance properties for plugins, which is the breaking change of 2.0.0.
- Later records in this period (the index mapper, the cell meta manager) are written as classes in new modules, which follows from this decision. That is an inference from the file layout.

## Open questions / not recorded

- Why the first rewrites started in January 2018, and what was weighed against keeping ES5.
- Why `Core` and `DefaultSettings` were excluded.
