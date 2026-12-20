import { MarkerType, type Connection, type Edge, type Node } from "@xyflow/react";
import { nodeBox } from "./geometry";
import type { ArchitectureNode, Cardinality, ErdTableNode, FlowEdge, Graph, GraphEdge, GraphNode, RelationEdge, SectionNode, StickyNode } from "./schema";

/**
 * The bridge between the stored diagram (src/lib/graph/schema.ts) and React Flow's runtime objects.
 * React Flow adds its own fields to nodes and edges (selected, measured, dragging…); fromFlow drops them again,
 * so only the diagram itself is saved.
 */

export type ArchitectureFlowNode = Node<ArchitectureNode["data"], "architecture">;
export type TableFlowNode = Node<ErdTableNode["data"], "erdTable">;
export type StickyFlowNode = Node<StickyNode["data"], "sticky">;
export type SectionFlowNode = Node<SectionNode["data"], "section">;
export type AppNode = ArchitectureFlowNode | TableFlowNode | StickyFlowNode | SectionFlowNode;

export type FlowFlowEdge = Edge<FlowEdge["data"], "flow">;
export type RelationFlowEdge = Edge<RelationEdge["data"], "relation">;
export type AppEdge = FlowFlowEdge | RelationFlowEdge;

/** A table column has a handle on each side, so a relation can leave from whichever side faces the other table. */
export const columnHandle = (columnId: string, side: "l" | "r") => `${columnId}:${side}`;
export const columnOfHandle = (handle: string | null | undefined) => (handle ? handle.replace(/:[lr]$/, "") : null);
export const ARCHITECTURE_HANDLES = ["top", "right", "bottom", "left"] as const;
/** Arrowhead on flow edges. Relations show their cardinality instead. */
export const FLOW_ARROW = { type: MarkerType.ArrowClosed, color: "#566270", width: 18, height: 18 } as const;

export function toFlowNode(node: GraphNode): AppNode {
  switch (node.type) {
    case "section":
      // Behind everything else, and only draggable by its title bar, so it does not steal clicks meant for the canvas.
      return { id: node.id, type: "section", position: node.position, width: node.width, height: node.height, data: node.data, zIndex: -1, dragHandle: ".section-handle" };
    case "architecture":
      return { id: node.id, type: "architecture", position: node.position, data: node.data };
    case "erdTable":
      return { id: node.id, type: "erdTable", position: node.position, data: node.data };
    case "sticky":
      return { id: node.id, type: "sticky", position: node.position, data: node.data };
  }
}

export function toFlowEdge(edge: GraphEdge): AppEdge {
  if (edge.type === "relation") {
    return {
      id: edge.id, type: "relation", source: edge.source, target: edge.target, data: edge.data,
      sourceHandle: columnHandle(edge.data.sourceColumn, "r"), targetHandle: columnHandle(edge.data.targetColumn, "l"),
    };
  }
  return { id: edge.id, type: "flow", source: edge.source, target: edge.target, data: edge.data, markerEnd: FLOW_ARROW };
}

export const toFlow = (graph: Graph) => ({ nodes: graph.nodes.map(toFlowNode), edges: graph.edges.map(toFlowEdge) });

const round = (n: number) => Math.round(n);

/** Back to the stored shape. Positions are rounded: sub-pixel drags are noise in a saved diagram. */
export function fromFlow(nodes: AppNode[], edges: AppEdge[]): Graph {
  return {
    nodes: nodes.map((n): GraphNode => {
      const position = { x: round(n.position.x), y: round(n.position.y) };
      switch (n.type) {
        case "section":
          return { id: n.id, type: "section", position, width: round(n.width ?? n.measured?.width ?? 600), height: round(n.height ?? n.measured?.height ?? 400), data: n.data };
        case "architecture":
          return { id: n.id, type: "architecture", position, data: n.data };
        case "erdTable":
          return { id: n.id, type: "erdTable", position, data: n.data };
        case "sticky":
          return { id: n.id, type: "sticky", position, data: n.data };
      }
    }),
    // React Flow types an edge's `type` as optional, so the union does not narrow on it; the casts follow the check.
    edges: edges.map((e): GraphEdge => (e.type === "relation"
      ? { id: e.id, type: "relation", source: e.source, target: e.target, data: (e as RelationFlowEdge).data! }
      : { id: e.id, type: "flow", source: e.source, target: e.target, data: { label: (e as FlowFlowEdge).data?.label ?? "" } })),
  };
}

export type PlannedConnection =
  | { kind: "flow"; edge: FlowFlowEdge }
  | { kind: "relation"; edge: RelationFlowEdge; foreignKey: { tableId: string; columnId: string } };

/**
 * What a drag from one handle to another means. Two components make a flow; two table columns make a foreign key,
 * pointing from the referenced column (a primary key, when one end is) to the column that holds the reference.
 * Anything else (a note, a section, a table to a service) is not a connection. Null means "refuse".
 */
export function planConnection(connection: Connection, nodes: AppNode[], edges: AppEdge[]): PlannedConnection | null {
  const source = nodes.find((n) => n.id === connection.source);
  const target = nodes.find((n) => n.id === connection.target);
  if (!source || !target) return null;

  if (source.type === "architecture" && target.type === "architecture") {
    if (source.id === target.id) return null;
    const id = `${source.id}--${target.id}`;
    if (edges.some((e) => e.id === id)) return null;
    return { kind: "flow", edge: { id, type: "flow", source: source.id, target: target.id, data: { label: "" }, markerEnd: FLOW_ARROW } };
  }

  if (source.type === "erdTable" && target.type === "erdTable") {
    let from = { table: source, column: source.data.columns.find((c) => c.id === columnOfHandle(connection.sourceHandle)) };
    let to = { table: target, column: target.data.columns.find((c) => c.id === columnOfHandle(connection.targetHandle)) };
    if (!from.column || !to.column || from.column.id === to.column.id) return null;
    // People drag from the new foreign key to the primary key as often as the other way round.
    if (to.column.pk && !from.column.pk) [from, to] = [to, from];
    const fromColumn = from.column!;
    const toColumn = to.column!;
    const id = `${fromColumn.id}--${toColumn.id}`;
    if (edges.some((e) => e.id === id || e.id === `${toColumn.id}--${fromColumn.id}`)) return null;
    const cardinality: Cardinality = toColumn.pk || toColumn.unique ? "1:1" : "1:N";
    return {
      kind: "relation",
      edge: {
        id, type: "relation", source: from.table.id, target: to.table.id,
        sourceHandle: columnHandle(fromColumn.id, "r"), targetHandle: columnHandle(toColumn.id, "l"),
        data: { cardinality, sourceColumn: fromColumn.id, targetColumn: toColumn.id },
      },
      foreignKey: { tableId: to.table.id, columnId: toColumn.id },
    };
  }
  return null;
}

export const CARDINALITY_ORDER: Cardinality[] = ["1:1", "1:N", "N:M"];
export const nextCardinality = (c: Cardinality): Cardinality => CARDINALITY_ORDER[(CARDINALITY_ORDER.indexOf(c) + 1) % CARDINALITY_ORDER.length]!;

export type AlignMode = "left" | "centerX" | "right" | "top" | "centerY" | "bottom" | "distributeX" | "distributeY";

/** The size React Flow measured, or the size the node is drawn at when it has not been measured yet. */
function size(node: AppNode) {
  const fallback = nodeBox(fromFlow([node], []).nodes[0]!);
  return { width: node.measured?.width ?? node.width ?? fallback.width, height: node.measured?.height ?? node.height ?? fallback.height };
}

/** New positions for the selected nodes. Nodes that do not move are left out. */
export function alignNodes(nodes: AppNode[], mode: AlignMode): Map<string, { x: number; y: number }> {
  const boxes = nodes.map((n) => ({ id: n.id, x: n.position.x, y: n.position.y, ...size(n) }));
  const moved = new Map<string, { x: number; y: number }>();
  if (boxes.length < 2) return moved;
  const minX = Math.min(...boxes.map((b) => b.x));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxY = Math.max(...boxes.map((b) => b.y + b.height));

  if (mode === "distributeX" || mode === "distributeY") {
    const horizontal = mode === "distributeX";
    const sorted = [...boxes].sort((a, b) => (horizontal ? a.x - b.x : a.y - b.y));
    const total = sorted.reduce((sum, b) => sum + (horizontal ? b.width : b.height), 0);
    const gap = ((horizontal ? maxX - minX : maxY - minY) - total) / (sorted.length - 1);
    let cursor = horizontal ? minX : minY;
    for (const b of sorted) {
      moved.set(b.id, horizontal ? { x: round(cursor), y: b.y } : { x: b.x, y: round(cursor) });
      cursor += (horizontal ? b.width : b.height) + gap;
    }
    return moved;
  }

  for (const b of boxes) {
    const x = mode === "left" ? minX : mode === "right" ? maxX - b.width : mode === "centerX" ? (minX + maxX) / 2 - b.width / 2 : b.x;
    const y = mode === "top" ? minY : mode === "bottom" ? maxY - b.height : mode === "centerY" ? (minY + maxY) / 2 - b.height / 2 : b.y;
    moved.set(b.id, { x: round(x), y: round(y) });
  }
  return moved;
}

/** Turns what someone types into a valid unquoted PostgreSQL identifier, as they type it. */
export function toIdentifier(value: string): string {
  const cleaned = value.toLowerCase().replace(/[\s-]+/g, "_").replace(/[^a-z0-9_]/g, "").slice(0, 63);
  return /^[0-9]/.test(cleaned) ? `_${cleaned}`.slice(0, 63) : cleaned;
}
