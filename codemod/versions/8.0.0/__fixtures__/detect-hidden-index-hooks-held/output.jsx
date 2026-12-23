import React from 'react';
import { HotTable } from '@handsontable/react';

export class Grid extends React.Component {
  // TODO(handsontable-codemod 8.0.0/hidden-index-hooks): Replace this hook, because 8.0 removed it. See https://handsontable.com/docs/javascript-data-grid/migration-from-7.4-to-8.0#handsontables-hiddenrow-and-hiddencolumn-hooks
  state = { settings: { data: [], colHeaders: true, hiddenRow: row => row === 1 } };

  render() {
    return <HotTable settings={this.state.settings} />;
  }
}
