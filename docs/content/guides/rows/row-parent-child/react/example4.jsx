import { HotTable } from '@handsontable/react-wrapper';
import { registerAllModules } from 'handsontable/registry';

// register Handsontable's modules
registerAllModules();

const data = [
  {
    task: 'Plan the release',
    owner: null,
    dueDate: null,
    status: null,
    __children: [
      {
        task: 'Scope',
        owner: null,
        dueDate: null,
        status: null,
        __children: [
          { task: 'Collect feature requests', owner: 'Ana García', dueDate: '2027-01-15', status: 'Done' },
          { task: 'Prioritize the backlog', owner: 'James Okafor', dueDate: '2027-01-22', status: 'Done' },
        ],
      },
      {
        task: 'Design',
        owner: null,
        dueDate: null,
        status: null,
        __children: [
          { task: 'Draft the API changes', owner: 'Li Wei', dueDate: '2027-02-05', status: 'In progress' },
          { task: 'Review the API changes', owner: 'Ana García', dueDate: '2027-02-12', status: 'Not started' },
        ],
      },
    ],
  },
  {
    task: 'Build',
    owner: null,
    dueDate: null,
    status: null,
    __children: [
      { task: 'Implement the API', owner: 'Li Wei', dueDate: '2027-03-05', status: 'Not started' },
      { task: 'Update API docs', owner: 'James Okafor', dueDate: '2027-03-12', status: 'Blocked' },
    ],
  },
];

// Outline numbers ("1", "1.2", "1.2.1") in the order the rows appear in the tree.
const outlineNumbers = (rows, prefix = '') =>
  rows.flatMap((row, index) => {
    const label = `${prefix}${index + 1}`;

    return [label, ...outlineNumbers(row.__children ?? [], `${label}.`)];
  });

const rowLabels = outlineNumbers(data);

const ExampleComponent = () => {
  return (
    <HotTable
      // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
      data={data}
      colHeaders={['Task', 'Owner', 'Due date', 'Status']}
      columns={[{ data: 'task' }, { data: 'owner' }, { data: 'dueDate' }, { data: 'status' }]}
      // Custom labels, kept with their rows when you collapse a parent.
      rowHeaders={rowLabels}
      bindRowsWithHeaders={true}
      // Wide enough for the label, the indentation, and the collapse button.
      rowHeaderWidth={110}
      nestedRows={true}
      contextMenu={true}
      navigableHeaders={true}
      autoWrapRow={true}
      autoWrapCol={true}
      height="auto"
    />
  );
};

export default ExampleComponent;
