import { describe, expect, it } from "vitest";
import { demoBoards } from "@/lib/demo/data";
import { arch, column, flow, relation, table } from "@/lib/graph/build";
import { graphBounds, graphStats } from "@/lib/graph/geometry";
import { graphSchema, parseGraph, type Graph } from "@/lib/graph/schema";
import { TEMPLATES, templateGraph } from "@/lib/graph/templates";

const issues = (graph: unknown) => {
  const result = graphSchema.safeParse(graph);
  return result.success ? [] : result.error.issues.map((i) => i.message);
};

describe("graph schema", () => {
  it("accepts every template and every demo board", () => {
    for (const t of TEMPLATES) expect(issues(templateGraph(t))).toEqual([]);
    for (const board of demoBoards()) expect(issues(board.graph), board.title).toEqual([]);
  });

  it("gives the flash-sale demo both an architecture part and a 6-table ERD", () => {
    const flashSale = demoBoards()[0]!;
    const stats = graphStats(flashSale.graph);
    expect(stats.tables).toBe(6);
    expect(stats.components).toBeGreaterThanOrEqual(10);
    expect(flashSale.graph.nodes.filter((n) => n.type === "section").map((n) => n.type === "section" && n.data.tone)).toEqual(["architecture", "erd"]);
    // Every column marked FK is the target of a relation, so the compiler can emit its REFERENCES clause.
    const targets = new Set(flashSale.graph.edges.flatMap((e) => (e.type === "relation" ? [e.data.targetColumn] : [])));
    for (const node of flashSale.graph.nodes) {
      if (node.type !== "erdTable") continue;
      for (const c of node.data.columns) if (c.fk) expect(targets.has(c.id), `${node.data.name}.${c.name}`).toBe(true);
    }
  });

  it("rejects edges that point at nodes or columns that do not exist", () => {
    const users = table("u", "users", 0, 0, ["id uuid pk"]);
    const posts = table("p", "posts", 300, 0, ["id uuid pk", "author_id uuid fk"]);
    const good = relation([users, posts], "users.id", "posts.author_id", "1:N");
    expect(issues({ nodes: [users, posts], edges: [good] })).toEqual([]);
    expect(issues({ nodes: [users], edges: [good] })).toContain(`Garis ${good.id} menunjuk node yang tidak ada.`);
    expect(issues({ nodes: [users, posts], edges: [{ ...good, data: { ...good.data, targetColumn: "p-missing" } }] }).join()).toMatch(/Kolom tujuan/);
  });

  it("rejects duplicate ids, duplicate table names and duplicate columns", () => {
    const a = arch("x", "CLIENT", "Web", 0, 0);
    expect(issues({ nodes: [a, { ...a }], edges: [] }).join()).toMatch(/dipakai dua kali/);
    const t1 = table("t1", "users", 0, 0, ["id uuid pk"]);
    const t2 = table("t2", "users", 0, 0, ["id uuid pk"]);
    expect(issues({ nodes: [t1, t2], edges: [] }).join()).toMatch(/Tabel users ada dua kali/);
    const t3 = table("t3", "orders", 0, 0, ["id uuid pk", "id bigint"]);
    expect(issues({ nodes: [t3], edges: [] }).join()).toMatch(/dipakai dua kali/);
  });

  it("keeps flows between components and relations between tables", () => {
    const service = arch("svc", "MICROSERVICE", "Service", 0, 0);
    const users = table("u", "users", 0, 0, ["id uuid pk"]);
    expect(issues({ nodes: [service, users], edges: [flow("svc", "u")] }).join()).toMatch(/hanya menghubungkan komponen/);
  });

  it("only allows identifiers the SQL compiler can emit unquoted", () => {
    expect(issues({ nodes: [table("t", "Order Items", 0, 0, ["id uuid pk"])], edges: [] }).join()).toMatch(/snake_case/);
    expect(issues({ nodes: [table("t", "orders", 0, 0, ["drop table; uuid pk"])], edges: [] }).length).toBeGreaterThan(0);
  });

  it("parses column specs, and a primary key is always NOT NULL", () => {
    expect(column("t", "id uuid pk")).toEqual({ id: "t-id", name: "id", type: "uuid", pk: true, fk: false, unique: false, notNull: true });
    expect(column("t", "user_id uuid fk notnull")).toMatchObject({ fk: true, notNull: true, pk: false });
  });

  it("reads a broken stored graph as an empty board instead of throwing", () => {
    expect(parseGraph({ nodes: "nope" })).toEqual({ graph: { nodes: [], edges: [] }, valid: false });
  });

  it("measures a board, and an empty one has no bounds", () => {
    expect(graphBounds({ nodes: [], edges: [] })).toBeNull();
    const g: Graph = { nodes: [arch("a", "CLIENT", "A", 100, 50)], edges: [] };
    expect(graphBounds(g, 0)).toEqual({ x: 100, y: 50, width: 220, height: 88 });
  });
});
