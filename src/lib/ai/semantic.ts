import type { ArchitectureKind, ColumnType, ErdTableNode, Graph } from "@/lib/graph/schema";

/**
 * What the AI gets to see: the meaning of the diagram without its pixels. Coordinates, sizes, colours and edge ids
 * say nothing about what to build, so they are dropped, which keeps the prompt small and the answer stable when
 * someone only drags boxes around. Components get short ids (c1, c2, ...) so a review can point at them cheaply.
 */

export type SemanticColumn = {
  name: string;
  type: ColumnType;
  primaryKey?: true;
  unique?: true;
  notNull?: true;
  /** Set when a 1:1 or 1:N relation points at this column from the table it references. */
  references?: { table: string; column: string };
};

export type SemanticTable = { name: string; columns: SemanticColumn[] };

export type SemanticComponent = { id: string; kind: ArchitectureKind; name: string; description?: string; tech?: string[] };

export type SemanticModel = {
  architecture: {
    components: SemanticComponent[];
    connections: { from: string; to: string; label?: string }[];
  };
  database: {
    tables: SemanticTable[];
    /** Many-to-many links have no column of their own: the compiler has to add a junction table. */
    manyToMany: { tableA: string; tableB: string }[];
  };
  /** Titles of sections and text of sticky notes: context the author wrote for humans. */
  notes: string[];
};

export function extractSemantic(graph: Graph): SemanticModel {
  const components: SemanticComponent[] = [];
  const componentIds = new Map<string, string>();
  const tables = new Map<string, SemanticTable>();
  const tableByNode = new Map<string, SemanticTable>();
  const erdNodes = new Map<string, ErdTableNode>();
  const notes: string[] = [];

  for (const node of graph.nodes) {
    if (node.type === "architecture") {
      const id = `c${components.length + 1}`;
      componentIds.set(node.id, id);
      components.push({
        id, kind: node.data.kind, name: node.data.label,
        ...(node.data.description && { description: node.data.description }),
        ...(node.data.tech.length > 0 && { tech: node.data.tech }),
      });
    } else if (node.type === "erdTable") {
      const table: SemanticTable = {
        name: node.data.name,
        columns: node.data.columns.map((c) => ({
          name: c.name, type: c.type,
          ...(c.pk && { primaryKey: true as const }),
          ...(c.unique && { unique: true as const }),
          // A primary key is never null, so saying so twice only costs tokens.
          ...(c.notNull && !c.pk && { notNull: true as const }),
        })),
      };
      tables.set(table.name, table);
      tableByNode.set(node.id, table);
      erdNodes.set(node.id, node);
    } else if (node.type === "section") notes.push(`Bagian: ${node.data.title}`);
    else if (node.data.text.trim()) notes.push(node.data.text.trim());
  }

  const connections: SemanticModel["architecture"]["connections"] = [];
  const manyToMany: SemanticModel["database"]["manyToMany"] = [];
  for (const edge of graph.edges) {
    if (edge.type === "flow") {
      const from = componentIds.get(edge.source);
      const to = componentIds.get(edge.target);
      if (from && to) connections.push({ from, to, ...(edge.data.label && { label: edge.data.label }) });
      continue;
    }
    const referenced = tableByNode.get(edge.source);
    const referencing = tableByNode.get(edge.target);
    const referencedNode = erdNodes.get(edge.source);
    const referencingNode = erdNodes.get(edge.target);
    if (!referenced || !referencing || !referencedNode || !referencingNode) continue;
    if (edge.data.cardinality === "N:M") {
      manyToMany.push({ tableA: referenced.name, tableB: referencing.name });
      continue;
    }
    const from = referencedNode.data.columns.find((c) => c.id === edge.data.sourceColumn);
    const to = referencingNode.data.columns.find((c) => c.id === edge.data.targetColumn);
    const column = referencing.columns.find((c) => c.name === to?.name);
    if (from && column) column.references = { table: referenced.name, column: from.name };
  }

  return {
    architecture: { components, connections },
    database: { tables: [...tables.values()], manyToMany },
    notes: notes.slice(0, 30).map((n) => n.slice(0, 280)),
  };
}

/** Longest prompt body the compiler accepts, in characters of JSON. A board of 400 nodes is far past it. */
export const MAX_SEMANTIC_CHARS = 90_000;

export const RUNNABLE_KINDS: readonly ArchitectureKind[] = ["API_GATEWAY", "MICROSERVICE", "POSTGRES_DB", "REDIS_CACHE", "MESSAGE_QUEUE", "WORKER"];
