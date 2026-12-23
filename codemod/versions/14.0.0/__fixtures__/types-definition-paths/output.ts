// TODO(handsontable-codemod 14.0.0/type-definition-paths): Import from the module and not from its .d.ts file, because 14.0 no longer exports the .d.ts paths.
import { Filters } from 'handsontable/plugins/filters/index.d.ts';
// TODO(handsontable-codemod 14.0.0/type-definition-paths): Import from the module and not from its .d.ts file, because 14.0 no longer exports the .d.ts paths.
import type { getPlugin } from 'handsontable/plugins/registry.d.ts';

// TODO(handsontable-codemod 14.0.0/type-definition-paths): Import from the module and not from its .d.ts file, because 14.0 no longer exports the .d.ts paths.
export type Language = typeof import('handsontable/i18n/languages/pl-PL.d.ts');
export { Filters };
export type { getPlugin };
