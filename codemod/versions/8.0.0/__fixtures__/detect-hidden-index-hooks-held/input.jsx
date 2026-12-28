import React from 'react';
import { HotTable } from '@handsontable/react';

export class Grid extends React.Component {
  state = { settings: { data: [], colHeaders: true, hiddenRow: row => row === 1 } };

  render() {
    return <HotTable settings={this.state.settings} />;
  }
}
