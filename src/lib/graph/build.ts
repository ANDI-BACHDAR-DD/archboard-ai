import type { ArchitectureKind, ArchitectureNode, Cardinality, Column, ColumnType, ErdTableNode, FlowEdge, GraphNode, RelationEdge, SectionNode, StickyNode } from "./schema";

/**
 * Small constructors for writing diagrams in code: the templates, the demo boards and the tests.
 * The editor builds the same objects from what the user draws.
 */

export const arch = (id: string, kind: ArchitectureKind, label: string, x: number, y: number, description = "", tech: string[] = []): ArchitectureNode => ({
  id, type: "architecture", position: { x, y }, data: { kind, label, description, tech },
});

/**
 * One column per string, written the way you would say it: "id uuid pk", "email varchar unique notnull",
 * "user_id uuid fk notnull". A primary key is always NOT NULL.
 */
export function column(tableId: string, spec: string): Column {
  const [name, type, ...flags] = spec.trim().split(/\s+/);
  if (!name || !type) throw new Error(`Column spec "${spec}" needs a name and a type`);
  const has = (flag: string) => flags.includes(flag);
  const pk = has("pk");
  return { id: `${tableId}-${name}`, name, type: type as ColumnType, pk, fk: has("fk"), unique: has("unique"), notNull: pk || has("notnull") };
}

export const table = (id: string, name: string, x: number, y: number, columns: string[]): ErdTableNode => ({
  id, type: "erdTable", position: { x, y }, data: { name, columns: columns.map((spec) => column(id, spec)) },
});

export const sticky = (id: string, text: string, x: number, y: number, color: StickyNode["data"]["color"] = "yellow"): StickyNode => ({
  id, type: "sticky", position: { x, y }, data: { text, color },
});

export const section = (id: string, title: string, tone: SectionNode["data"]["tone"], x: number, y: number, width: number, height: number): SectionNode => ({
  id, type: "section", position: { x, y }, width, height, data: { title, tone },
});

export const flow = (source: string, target: string, label = ""): FlowEdge => ({
  id: `${source}--${target}`, type: "flow", source, target, data: { label },
});

/** `from` and `to` are "table.column", e.g. relation("users.id", "orders.user_id", "1:N"). */
export function relation(nodes: GraphNode[], from: string, to: string, cardinality: Cardinality): RelationEdge {
  const find = (ref: string) => {
    const [tableName, columnName] = ref.split(".");
    const node = nodes.find((n): n is ErdTableNode => n.type === "erdTable" && n.data.name === tableName);
    const col = node?.data.columns.find((c) => c.name === columnName);
    if (!node || !col) throw new Error(`Unknown column ${ref}`);
    return { node, col };
  };
  const source = find(from);
  const target = find(to);
  return {
    id: `${source.col.id}--${target.col.id}`, type: "relation", source: source.node.id, target: target.node.id,
    data: { cardinality, sourceColumn: source.col.id, targetColumn: target.col.id },
  };
}
