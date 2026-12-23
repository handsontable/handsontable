import Handsontable from 'handsontable';

const hot = new Handsontable(document.body, {
  beforeChange: changes => check(changes),
  // TODO(handsontable-codemod 13.0.0/set-data-hook-order): Check whether this hook relies on running before beforeChange. See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#the-beforechange-hook-is-now-fired-before-the-aftersetdataatcell-and-aftersetdataatrowprop-hooks
  afterSetDataAtCell: changes => log(changes),
});

// TODO(handsontable-codemod 13.0.0/set-data-hook-order): Check whether this hook relies on running before beforeChange. See https://handsontable.com/docs/javascript-data-grid/migration-from-12.4-to-13.0#the-beforechange-hook-is-now-fired-before-the-aftersetdataatcell-and-aftersetdataatrowprop-hooks
hot.addHook('afterSetDataAtRowProp', changes => log(changes));
