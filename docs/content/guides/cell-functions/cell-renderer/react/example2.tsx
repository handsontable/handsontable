import { useState, useContext, ChangeEvent, createContext } from 'react';
import { HotTable, HotColumn } from '@handsontable/react-wrapper';
import Handsontable from 'handsontable/base';
import { registerAllModules } from 'handsontable/registry';

// Register all Handsontable's modules.
registerAllModules();

type RendererProps = {
  TD?: HTMLTableCellElement;
  value?: string | number;
  row?: number;
  col?: number;
  cellProperties?: Handsontable.CellProperties;
};

// a context that the app component and the renderer component share
const HighlightContext = createContext(false);

// a renderer component that reads the context
function CustomRenderer(props: RendererProps) {
  const highlight = useContext(HighlightContext);

  // add or remove one class, so the classes Handsontable sets on the cell stay
  props.TD?.classList.toggle('highlighted', highlight);

  return <div>{props.value}</div>;
}

const data = [
  ['Ana García'],
  ['James Okafor'],
  ['Li Wei'],
  ['Priya Natarajan'],
  ['Mateo Rossi'],
  ['Hana Kobayashi'],
  ['Lucas Moreau'],
  ['Amara Nwosu'],
  ['Jonas Lindqvist'],
  ['Sofia Petrova'],
];

const ExampleComponent = () => {
  const [highlight, setHighlight] = useState(false);

  const toggleHighlight = (event: ChangeEvent<HTMLInputElement>) => {
    setHighlight(event.target.checked);
  };

  return (
    <HighlightContext.Provider value={highlight}>
      <div className="example-controls-container">
        <div className="controls">
          <label>
            <input type="checkbox" checked={highlight} onChange={toggleHighlight} /> Highlight cells
          </label>
        </div>
      </div>
      <HotTable
        // licenseKey="your-license-key" // get a key at https://handsontable.com/pricing/
        data={data}
        colHeaders={['Employee']}
        rowHeaders={true}
        autoRowSize={false}
        autoColumnSize={false}
        height="auto"
      >
        <HotColumn width={200} renderer={CustomRenderer} />
      </HotTable>
    </HighlightContext.Provider>
  );
};

export default ExampleComponent;
