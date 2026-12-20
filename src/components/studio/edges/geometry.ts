import { Position, type InternalNode } from "@xyflow/react";
import { borderPoint, center, NODE_SIZE, type Box } from "@/lib/graph/geometry";
import type { TableFlowNode } from "@/lib/graph/flow";

export const boxOf = (node: InternalNode): Box => ({
  x: node.internals.positionAbsolute.x,
  y: node.internals.positionAbsolute.y,
  width: node.measured.width ?? 0,
  height: node.measured.height ?? 0,
});

/** Which side of the box a point on its border lies on, so the curve leaves the box at a right angle. */
function sideOf(box: Box, point: { x: number; y: number }): Position {
  const distances: [Position, number][] = [
    [Position.Left, Math.abs(point.x - box.x)],
    [Position.Right, Math.abs(point.x - (box.x + box.width))],
    [Position.Top, Math.abs(point.y - box.y)],
    [Position.Bottom, Math.abs(point.y - (box.y + box.height))],
  ];
  return distances.sort((a, b) => a[1] - b[1])[0]![0];
}

/**
 * Floating ends: the edge leaves each box where the line between their centres crosses its border, so it stays
 * short and tidy wherever the boxes are dragged, instead of sticking to one fixed handle.
 */
export function floatingEnds(source: InternalNode, target: InternalNode) {
  const a = boxOf(source);
  const b = boxOf(target);
  const start = borderPoint(a, center(b));
  const end = borderPoint(b, center(a));
  return { sx: start.x, sy: start.y, sourcePosition: sideOf(a, start), tx: end.x, ty: end.y, targetPosition: sideOf(b, end) };
}

/** The middle of a column's row, on the side of the table that faces the other table. */
export function columnEnds(source: InternalNode, target: InternalNode, sourceColumn: string, targetColumn: string) {
  const a = boxOf(source);
  const b = boxOf(target);
  const rowY = (node: InternalNode, box: Box, columnId: string) => {
    const columns = (node as InternalNode<TableFlowNode>).data.columns;
    const index = Math.max(0, columns.findIndex((c) => c.id === columnId));
    return box.y + NODE_SIZE.tableHeader + index * NODE_SIZE.tableRow + NODE_SIZE.tableRow / 2;
  };
  const targetIsRight = center(b).x >= center(a).x;
  // Tables stacked roughly on top of each other: leave and enter on the same side, so the line loops around them.
  const stacked = Math.abs(center(b).x - center(a).x) < (a.width + b.width) / 4;
  const sourceRight = stacked ? true : targetIsRight;
  const targetRight = stacked ? true : !targetIsRight;
  return {
    sx: sourceRight ? a.x + a.width : a.x, sy: rowY(source, a, sourceColumn), sourcePosition: sourceRight ? Position.Right : Position.Left,
    tx: targetRight ? b.x + b.width : b.x, ty: rowY(target, b, targetColumn), targetPosition: targetRight ? Position.Right : Position.Left,
  };
}
