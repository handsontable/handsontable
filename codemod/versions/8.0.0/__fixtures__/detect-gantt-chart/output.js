import Handsontable from 'handsontable';

export const hot = new Handsontable(el, {
  data,
  // TODO(handsontable-codemod 8.0.0/gantt-chart): Remove the Gantt Chart, because 8.0 removed the ganttChart option and its plugin with no... See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#removals
  ganttChart: { firstWeekDay: 'monday' },
});

// TODO(handsontable-codemod 8.0.0/gantt-chart): Remove the Gantt Chart, because 8.0 removed the ganttChart option and its plugin with no... See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#removals
hot.getPlugin('ganttChart').setYear(2019);
