import Handsontable from 'handsontable';

const hot = new Handsontable(el, {
  data,
  headerTooltips: { rows: true },
});

hot.getPlugin('headerTooltips').disablePlugin();
