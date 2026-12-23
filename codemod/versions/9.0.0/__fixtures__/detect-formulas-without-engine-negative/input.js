import Handsontable from 'handsontable';
import { HyperFormula } from 'hyperformula';

new Handsontable(first, { data, formulas: { engine: HyperFormula } });
new Handsontable(second, { data, formulas: false });
