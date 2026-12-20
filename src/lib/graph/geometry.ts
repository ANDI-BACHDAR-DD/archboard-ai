import type { Graph, GraphNode } from "./schema";

export type Box = { x: number; y: number; width: number; height: number };

/** Sizes the editor will draw nodes at. Shared, so previews and the editor agree on where things sit. */
export const NODE_SIZE = {
  architecture: { width: 220, height: 88 },
  sticky: { width: 210, height: 120 },
  tableWidth: 300,
  tableHeader: 40,
  tableRow: 28,
} as const;

export function nodeBox(node: GraphNode): Box {
  const { x, y } = node.position;
  switch (node.type) {
    case "architecture": return { x, y, ...NODE_SIZE.architecture };
    case "sticky": return { x, y, ...NODE_SIZE.sticky };
    case "section": return { x, y, width: node.width, height: node.height };
    case "erdTable": return { x, y, width: NODE_SIZE.tableWidth, height: NODE_SIZE.tableHeader + node.data.columns.length * NODE_SIZE.tableRow };
  }
}

/** The smallest box around every node, with room to breathe. Null for an empty board. */
export function graphBounds(graph: Graph, padding = 40): Box | null {
  if (!graph.nodes.length) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const node of graph.nodes) {
    const b = nodeBox(node);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  return { x: minX - padding, y: minY - padding, width: maxX - minX + padding * 2, height: maxY - minY + padding * 2 };
}

export const center = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

/** Where a straight line from the centre of `from` towards `to` leaves the edge of `from`. */
export function borderPoint(from: Box, to: { x: number; y: number }) {
  const c = center(from);
  const dx = to.x - c.x;
  const dy = to.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const scale = Math.min(Math.abs(from.width / 2 / (dx || Number.EPSILON)), Math.abs(from.height / 2 / (dy || Number.EPSILON)));
  return { x: c.x + dx * scale, y: c.y + dy * scale };
}

/** Counts for the dashboard card and the board header. */
export function graphStats(graph: Graph) {
  let components = 0, tables = 0, notes = 0;
  for (const node of graph.nodes) {
    if (node.type === "architecture") components++;
    else if (node.type === "erdTable") tables++;
    else if (node.type === "sticky") notes++;
  }
  return { components, tables, notes, connections: graph.edges.length };
}
