import { HotTable } from '@handsontable/react';

// TODO(handsontable-codemod 9.0.0/formulas-without-engine): Pass a HyperFormula engine to the formulas option. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#plugin-initialization
export const Short = () => <HotTable data={rows} formulas />;
// TODO(handsontable-codemod 9.0.0/formulas-without-engine): Pass a HyperFormula engine to the formulas option. See https://handsontable.com/docs/javascript-data-grid/migration-from-8.4-to-9.0#plugin-initialization
export const Long = () => <HotTable data={rows} formulas={true} />;
