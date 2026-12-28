<script lang="ts">
// TODO(handsontable-codemod 7.0.0/typings-default-export): Write import Handsontable from 'handsontable' instead, because the typings have a default export... See https://handsontable.com/docs/javascript-data-grid/migration-from-6.2-to-7.0#typescript-typings-use-a-default-export
import * as Handsontable from 'handsontable';

export default { data: () => ({ version: Handsontable.version }) };
</script>
