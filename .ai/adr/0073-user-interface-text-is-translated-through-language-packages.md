# 0073. User interface text is translated through language packages selected by the language setting

- Status: Accepted (reconstructed from history)
- Date: 2017-08-11
- Evidence: 985ad1a272 "First proposition for architecture #4457" (2017-08-11); 141e015093 "Change role of translation controller" (2017-08-28); 005a0d04e7 "Added locale property" (2017-09-01); 84d0f39384 "Locale change callback" (2017-09-05); d2b3aafcf6 "Updated locales & changed architecture #4457" (2017-10-05); 9d9a460ed1 "webpack config for generating language packages (as independent modules) #4457" (2017-10-06); 4834890b2d "registerDictionary function extension" (2017-10-26); 8e0efc7e20 "Minification #4457" (2017-11-03); db4ad238e2 "Extra hook" (2017-11-07); dfd48fb428 "Workaround for exposing globals" (2017-11-08); 4453826053 (TypeScript definitions, 2017-11-15); 4a3a384561 "Missing documentation changes connected with i18n" (2017-12-12); 98b61ded3a (German translations, 2017-12-12); issue #4457; GitHub release 0.35.0 (the changelog CHANGELOG.md points to)

## Context

- The context menu and other UI strings were English text written in the code.
- Issue #4457 lists requirements, all marked done at the end: changing the language at run time takes effect, messages handle variables and plurals, messages are documented in English, English is the default, and language packages are attached only when needed.

## Decision

- UI strings are looked up by key in a dictionary for the language set in the `language` option. The default is `en-US`.
- Each language is a separate file that registers its dictionary, so the base bundle does not carry all languages. A comment on the issue says to include a file from `dist/languages` and then set `language`.

## How it works (as built then)

- The first commit (985ad1a272) adds `src/i18n/` with `index.js`, `languages/en.js` and `pl.js`, `localeRegisterer.js`, `namespaces.js`, and `utils.js`. d2b3aafcf6 renames the registerer to a dictionary manager and adds `languages/all.js`.
- At the end of the year the folder has `constants.js`, `dictionariesManager.js`, `index.js`, `utils.js`, `languages/{en-US.js, pl-PL.js, index.js}`, and `phraseFormatters/{index.js, pluralize.js, substituteVariables.js}`.
- `getTranslatedPhrase(languageCode, dictionaryKey, args)` finds the phrase and runs the phrase formatters (plural forms and variable substitution). `registerPhraseFormatter` adds a formatter.
- `registerLanguage`, `getLanguage`, and `hasLanguage` use `staticRegister('languagesDictionaries')`. Dictionaries are deep-cloned, so callers cannot keep a reference to the stored object.
- `9d9a460ed1` adds `.config/languages.js`, which builds each language as an independent module. 8e0efc7e20 splits dev and prod configs and writes `dist/languages/*.js` and `*.min.js`.
- Two hooks, `beforeLanguageChange` and `afterLanguageChange`, were added on 2017-11-07.
- Context menu strings use the key constants in `src/i18n/constants.js`. The Pro filter UI uses the same mechanism (commits on the Pro side are in this history).
- 0.35.0 (2017-12-06) lists "multi-language support (#4457)". The `language` documentation in `defaultSettings.js` names `en-US` and `pl-PL`. German strings were added on 2017-12-12.

## Alternatives considered

Not recorded in the history.

## Consequences

- The `language` option takes the meaning of UI language. The numbro formatting `language` option had to move (see the record on `numericFormat`).
- A user must load a language file as a separate script or import before using it.
- The set of languages grows by adding files. Which languages ship is not recorded here beyond those named.

## Open questions / not recorded

- Why a custom i18n layer was built and not an existing library.
- The plural rules supported beyond the ones in `pluralize.js`.
- Why languages are named like `en-US` and not `en`.
