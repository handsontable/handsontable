// A module that only re-exports the language file of the package is a use of Handsontable.
export * from 'handsontable/languages/sr-Latn-RS';
export { default } from 'handsontable/languages/sr-Latn-RS.js';
export { default as sr } from 'handsontable/i18n/languages/sr-Latn-RS.mjs';
export * as serbian from 'handsontable/dist/languages/sr-Latn-RS.min.js';

// The new language file, another language, and a module of the project stay.
export * from 'handsontable/languages/sr-Latn-RS';
export { default as pl } from 'handsontable/languages/pl-PL';
export * from './languages/sr-SP';
