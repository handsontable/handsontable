import Handsontable from 'handsontable';

const hot = new Handsontable(el, { data });

Handsontable.hooks.add('hiddenRow', row => row === 1, hot);
export const isHidden = row => hot.runHooks('hiddenRow', row);
hot.addHookOnce('hiddenColumn', column => column === 2);
