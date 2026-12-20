import { z } from "zod";

/**
 * The diagram as it is stored in boards.graph_data and, later, in the Yjs document. Nodes and edges keep the
 * shape React Flow expects (id, type, position, data), so the editor can render them without a mapping layer, while
 * `data` carries the meaning the AI compiler needs: what kind of component a box is, what columns a table has.
 */

export const ARCHITECTURE_KINDS = ["CLIENT", "API_GATEWAY", "MICROSERVICE", "POSTGRES_DB", "REDIS_CACHE", "MESSAGE_QUEUE", "EXTERNAL_API", "WORKER"] as const;
export const COLUMN_TYPES = ["uuid", "text", "varchar", "int", "bigint", "boolean", "jsonb", "timestamptz"] as const;
export const CARDINALITIES = ["1:1", "1:N", "N:M"] as const;
export const NOTE_COLORS = ["yellow", "pink", "blue", "green"] as const;
export const SECTION_TONES = ["architecture", "erd", "neutral"] as const;

export type ArchitectureKind = (typeof ARCHITECTURE_KINDS)[number];
export type ColumnType = (typeof COLUMN_TYPES)[number];
export type Cardinality = (typeof CARDINALITIES)[number];

export const LIMITS = { nodes: 400, edges: 800, columns: 40, tech: 6 } as const;

const id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/, "Id hanya boleh huruf, angka, - dan _.");
const coordinate = z.number().finite().min(-1_000_000).max(1_000_000);
const position = z.object({ x: coordinate, y: coordinate });
/** A PostgreSQL identifier the compiler can emit without quoting. */
const identifier = z.string().regex(/^[a-z_][a-z0-9_]{0,62}$/, "Gunakan huruf kecil, angka, dan garis bawah (snake_case).");

export const columnSchema = z.object({
  id,
  name: identifier,
  type: z.enum(COLUMN_TYPES),
  pk: z.boolean(),
  fk: z.boolean(),
  unique: z.boolean(),
  notNull: z.boolean(),
});

export const architectureNodeSchema = z.object({
  id,
  type: z.literal("architecture"),
  position,
  data: z.object({
    kind: z.enum(ARCHITECTURE_KINDS),
    label: z.string().trim().min(1).max(60),
    description: z.string().max(280),
    tech: z.array(z.string().trim().min(1).max(30)).max(LIMITS.tech),
  }),
});

export const erdTableNodeSchema = z.object({
  id,
  type: z.literal("erdTable"),
  position,
  data: z.object({
    name: identifier,
    columns: z.array(columnSchema).min(1).max(LIMITS.columns),
  }),
});

export const stickyNodeSchema = z.object({
  id,
  type: z.literal("sticky"),
  position,
  data: z.object({ text: z.string().max(500), color: z.enum(NOTE_COLORS) }),
});

/** A labelled area behind other nodes, so one board can hold an architecture part and an ERD part side by side. */
export const sectionNodeSchema = z.object({
  id,
  type: z.literal("section"),
  position,
  width: z.number().min(120).max(20_000),
  height: z.number().min(80).max(20_000),
  data: z.object({ title: z.string().trim().min(1).max(80), tone: z.enum(SECTION_TONES) }),
});

export const nodeSchema = z.discriminatedUnion("type", [architectureNodeSchema, erdTableNodeSchema, stickyNodeSchema, sectionNodeSchema]);

/** A call or data flow between two architecture components: "HTTPS", "publish order.created". */
export const flowEdgeSchema = z.object({
  id,
  type: z.literal("flow"),
  source: id,
  target: id,
  data: z.object({ label: z.string().max(40) }),
});

/**
 * A foreign key. The source is the referenced table and column (usually its primary key), the target is the table
 * and column that holds the reference, so "1:N" reads: one source row, many target rows.
 */
export const relationEdgeSchema = z.object({
  id,
  type: z.literal("relation"),
  source: id,
  target: id,
  data: z.object({ cardinality: z.enum(CARDINALITIES), sourceColumn: id, targetColumn: id }),
});

export const edgeSchema = z.discriminatedUnion("type", [flowEdgeSchema, relationEdgeSchema]);

export type Column = z.infer<typeof columnSchema>;
export type ArchitectureNode = z.infer<typeof architectureNodeSchema>;
export type ErdTableNode = z.infer<typeof erdTableNodeSchema>;
export type StickyNode = z.infer<typeof stickyNodeSchema>;
export type SectionNode = z.infer<typeof sectionNodeSchema>;
export type GraphNode = z.infer<typeof nodeSchema>;
export type FlowEdge = z.infer<typeof flowEdgeSchema>;
export type RelationEdge = z.infer<typeof relationEdgeSchema>;
export type GraphEdge = z.infer<typeof edgeSchema>;
export type Graph = { nodes: GraphNode[]; edges: GraphEdge[] };

/** Shape plus the rules that span several items: unique ids, and edges that point at things that exist. */
export const graphSchema = z
  .object({ nodes: z.array(nodeSchema).max(LIMITS.nodes), edges: z.array(edgeSchema).max(LIMITS.edges) })
  .superRefine((graph, ctx) => {
    const nodes = new Map<string, GraphNode>();
    graph.nodes.forEach((node, i) => {
      if (nodes.has(node.id)) ctx.addIssue({ code: "custom", path: ["nodes", i, "id"], message: `Id node ${node.id} dipakai dua kali.` });
      nodes.set(node.id, node);
      if (node.type === "erdTable") {
        const ids = new Set<string>();
        const names = new Set<string>();
        node.data.columns.forEach((column, j) => {
          if (ids.has(column.id)) ctx.addIssue({ code: "custom", path: ["nodes", i, "data", "columns", j, "id"], message: `Id kolom ${column.id} dipakai dua kali.` });
          if (names.has(column.name)) ctx.addIssue({ code: "custom", path: ["nodes", i, "data", "columns", j, "name"], message: `Kolom ${column.name} ada dua kali di tabel ${node.data.name}.` });
          ids.add(column.id);
          names.add(column.name);
        });
      }
    });
    const tableNames = new Set<string>();
    graph.nodes.forEach((node, i) => {
      if (node.type !== "erdTable") return;
      if (tableNames.has(node.data.name)) ctx.addIssue({ code: "custom", path: ["nodes", i, "data", "name"], message: `Tabel ${node.data.name} ada dua kali.` });
      tableNames.add(node.data.name);
    });

    const edgeIds = new Set<string>();
    graph.edges.forEach((edge, i) => {
      if (edgeIds.has(edge.id)) ctx.addIssue({ code: "custom", path: ["edges", i, "id"], message: `Id garis ${edge.id} dipakai dua kali.` });
      edgeIds.add(edge.id);
      const source = nodes.get(edge.source);
      const target = nodes.get(edge.target);
      if (!source || !target) {
        ctx.addIssue({ code: "custom", path: ["edges", i], message: `Garis ${edge.id} menunjuk node yang tidak ada.` });
        return;
      }
      if (edge.type === "flow" && (source.type !== "architecture" || target.type !== "architecture")) {
        ctx.addIssue({ code: "custom", path: ["edges", i], message: `Garis alur ${edge.id} hanya menghubungkan komponen arsitektur.` });
      }
      if (edge.type === "relation") {
        if (source.type !== "erdTable" || target.type !== "erdTable") {
          ctx.addIssue({ code: "custom", path: ["edges", i], message: `Relasi ${edge.id} hanya menghubungkan tabel.` });
          return;
        }
        if (!source.data.columns.some((c) => c.id === edge.data.sourceColumn)) ctx.addIssue({ code: "custom", path: ["edges", i, "data", "sourceColumn"], message: `Kolom asal relasi ${edge.id} tidak ada.` });
        if (!target.data.columns.some((c) => c.id === edge.data.targetColumn)) ctx.addIssue({ code: "custom", path: ["edges", i, "data", "targetColumn"], message: `Kolom tujuan relasi ${edge.id} tidak ada.` });
      }
    });
  });

export const EMPTY_GRAPH: Graph = { nodes: [], edges: [] };

/** Reads graph_data from the database. A board that fails validation shows as empty rather than breaking the page. */
export function parseGraph(value: unknown): { graph: Graph; valid: boolean } {
  const result = graphSchema.safeParse(value);
  return result.success ? { graph: result.data, valid: true } : { graph: EMPTY_GRAPH, valid: false };
}
