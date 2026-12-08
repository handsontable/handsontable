import { describeColumnKey } from './columnKeys';
import type { ColumnLayout } from './columnLayout';
import { compareFieldKeys, fieldLabel } from './dateGroups';
import { BLANK, type LabelKey } from './labels';
import type { FieldDescriptor, PivotConfig, PivotRow } from './types';

/**
 * One position on an axis of the pivot: a row (or Grand total row), or a column group (leaf, total,
 * or Grand total column). Depth 0 is Grand total; depth `k` sits on the axis's `k`-th field.
 */
export interface AxisNode {
  /**
   * The node's key on its field, encoded so equal keys give equal tokens (`''` for Grand total).
   */
  token: string;
  depth: number;
  /**
   * The row index (row axis) or slot (column axis) of the node's cells.
   */
  index: number;
  parent: AxisNode | null;
  /**
   * The child nodes in the next field's label order.
   */
  children: AxisNode[];
  byToken: Map<string, AxisNode>;
  /**
   * The node's index among its parent's children.
   */
  position: number;
}

/**
 * The row or column axis as a tree of positions, with the fields of its levels.
 */
export interface Axis {
  root: AxisNode;
  /**
   * Every node, by `index`.
   */
  nodes: AxisNode[];
  /**
   * The field keys of the levels, outermost first (depth 1 is `fields[0]`).
   */
  fields: string[];
  /**
   * Encodes a base item key of `field` as the token of a node on this axis.
   */
  itemToken(key: LabelKey, field: string): string;
}

/**
 * Encodes a row key as the engine groups it: `2023` and `'2023'` differ, `BLANK` has its own token.
 */
function rowToken(key: LabelKey): string {
  if (key === BLANK) {
    return 'b';
  }

  return typeof key === 'number' ? `n${String(key)}` : `s${key}`;
}

/**
 * Creates an axis node and links it under its parent.
 */
function createNode(token: string, parent: AxisNode | null, index: number): AxisNode {
  const node: AxisNode = {
    token, depth: parent ? parent.depth + 1 : 0, index, parent, children: [], byToken: new Map(), position: 0
  };

  if (parent) {
    node.position = parent.children.length;
    parent.children.push(node);
    parent.byToken.set(token, node);
  }

  return node;
}

/**
 * Builds the row axis over the unsorted tree (Grand total row last) and returns it with the rows by
 * index. Siblings are put in label order (`compareFieldKeys`, `(blank)` last, a grouped date's blank
 * dates first), whatever the tree order.
 */
export function rowAxis(tree: PivotRow[], config: PivotConfig, fields: FieldDescriptor[]): {
  axis: Axis; rows: PivotRow[]
} {
  const rows: PivotRow[] = [tree[tree.length - 1] as PivotRow];
  const root = createNode('', null, 0);
  const nodes = [root];
  const comparators = config.rows.map(key => compareFieldKeys(fields.find(f => f.key === key)));

  const walk = (list: PivotRow[], parent: AxisNode) => {
    const compare = comparators[parent.depth] ?? compareFieldKeys(undefined);
    const sorted = list
      .map(row => ({ row, key: row.__path[parent.depth] as LabelKey }))
      .sort((a, b) => compare(a.key, b.key));

    for (const { row, key } of sorted) {
      const node = createNode(rowToken(key), parent, rows.length);

      rows.push(row);
      nodes.push(node);

      if (row.__children) {
        walk(row.__children, node);
      }
    }
  };

  walk(tree.slice(0, -1), root);

  return { axis: { root, nodes, fields: config.rows, itemToken: rowToken }, rows };
}

/**
 * Builds the column axis from the layout's column keys: one node per slot, nested by column path.
 * Slots come in label order (column values are always A–Z, `(blank)` last), so do the siblings.
 * Returns `null` when a key cannot be read.
 */
export function columnAxis(layout: ColumnLayout, config: PivotConfig, fields: FieldDescriptor[]): Axis | null {
  const span = layout.values.length;
  const root = createNode('', null, -1);
  // Custom subtotal slots come after the regular ones and stay off the axis: "Show values as" leaves
  // them empty.
  const nodes = new Array<AxisNode>(layout.baseSlotCount);

  for (let slot = 0; slot < layout.baseSlotCount; slot += 1) {
    const description = describeColumnKey(layout.columnKeys[1 + (slot * span)] as string, fields);

    if (!description) {
      return null;
    }

    let node = root;

    for (const label of description.path) {
      node = node.byToken.get(label) ?? createNode(label, node, -1);
    }

    node.index = slot;
    nodes[slot] = node;
  }

  return {
    root,
    nodes,
    fields: config.columns.filter(key => fields.some(f => f.key === key)),
    itemToken: (key, field) => fieldLabel(fields.find(f => f.key === field), key),
  };
}

/**
 * Returns the ancestor of `node` (or `node` itself) at `depth`.
 */
export function ancestorAt(node: AxisNode, depth: number): AxisNode {
  let current = node;

  while (current.depth > depth) {
    current = current.parent as AxisNode;
  }

  return current;
}

/**
 * Returns the tokens of the path from below the ancestor at `depth` down to `node`.
 */
export function tokensBelow(node: AxisNode, depth: number): string[] {
  const tokens: string[] = [];

  for (let current = node; current.depth > depth; current = current.parent as AxisNode) {
    tokens.push(current.token);
  }

  return tokens.reverse();
}

/**
 * Follows `tokens` down from `node`; `null` when a position does not exist.
 */
export function descend(node: AxisNode, tokens: string[]): AxisNode | null {
  let current: AxisNode | undefined = node;

  for (const token of tokens) {
    current = current.byToken.get(token);

    if (!current) {
      return null;
    }
  }

  return current;
}
