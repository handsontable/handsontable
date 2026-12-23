import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  ganttChart: { firstWeekDay: 'monday' },
});

hot.getPlugin('ganttChart').setYear(2019);
