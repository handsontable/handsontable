// TODO(handsontable-codemod 14.0.0/type-custom-borders-range): RangeType: Declare the type in your own code.
import type { RangeType, CustomBorders } from 'handsontable/plugins/customBorders';
// TODO(handsontable-codemod 14.0.0/type-filters-condition-name): _ConditionName: Use ConditionName from the same module.
import type { _ConditionName } from 'handsontable/plugins/filters';

export type Names = _ConditionName[];
export type Ranges = RangeType[];
export type Borders = CustomBorders;
