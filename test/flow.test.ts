import { describe, expect, it } from "vitest";
import { demoBoards } from "@/lib/demo/data";
import { arch, table } from "@/lib/graph/build";
import { alignNodes, columnHandle, fromFlow, nextCardinality, planConnection, toFlow, toFlowNode, toIdentifier, type AppEdge, type AppNode } from "@/lib/graph/flow";

const connect = (source: string, target: string, sourceHandle: string | null = null, targetHandle: string | null = null) => ({ source, target, sourceHandle, targetHandle });

describe("React Flow bridge", () => {
  it("round-trips every demo board without losing or adding anything", () => {
    for (const board of demoBoards()) {
      const { nodes, edges } = toFlow(board.graph);
      expect(fromFlow(nodes, edges)).toEqual(board.graph);
    }
  });

  it("drops React Flow's runtime fields and rounds positions", () => {
    const node = { ...toFlowNode(arch("a", "CLIENT", "Web", 10.4, 19.6)), selected: true, dragging: false, measured: { width: 220, height: 96 } } as AppNode;
    expect(fromFlow([node], []).nodes[0]).toEqual({ id: "a", type: "architecture", position: { x: 10, y: 20 }, data: { kind: "CLIENT", label: "Web", description: "", tech: [] } });
  });

  it("keeps a resized section's new size", () => {
    const { nodes } = toFlow(demoBoards()[0]!.graph);
    const section = nodes.find((n) => n.type === "section")!;
    const resized = { ...section, width: 1234.6, height: 777.2 } as AppNode;
    expect(fromFlow([resized], []).nodes[0]).toMatchObject({ width: 1235, height: 777 });
  });
});

describe("connections", () => {
  const users = toFlowNode(table("u", "users", 0, 0, ["id uuid pk", "email varchar unique notnull"]));
  const orders = toFlowNode(table("o", "orders", 400, 0, ["id uuid pk", "user_id uuid notnull", "invoice_id uuid unique"]));
  const web = toFlowNode(arch("web", "CLIENT", "Web", 0, 300));
  const api = toFlowNode(arch("api", "MICROSERVICE", "API", 300, 300));
  const nodes = [users, orders, web, api];

  it("connects two components with a flow, once", () => {
    const plan = planConnection(connect("web", "api", "right", "left"), nodes, []);
    expect(plan).toMatchObject({ kind: "flow", edge: { id: "web--api", source: "web", target: "api", data: { label: "" } } });
    expect(planConnection(connect("web", "api"), nodes, [plan!.edge as AppEdge])).toBeNull();
    expect(planConnection(connect("web", "web"), nodes, [])).toBeNull();
  });

  it("turns a drag from a new column to a primary key into a foreign key pointing at the key", () => {
    const plan = planConnection(connect("o", "u", columnHandle("o-user_id", "l"), columnHandle("u-id", "r")), nodes, []);
    expect(plan).toMatchObject({
      kind: "relation",
      edge: { source: "u", target: "o", data: { cardinality: "1:N", sourceColumn: "u-id", targetColumn: "o-user_id" } },
      foreignKey: { tableId: "o", columnId: "o-user_id" },
    });
  });

  it("makes a reference from a unique column one-to-one", () => {
    const plan = planConnection(connect("u", "o", columnHandle("u-id", "r"), columnHandle("o-invoice_id", "l")), nodes, []);
    expect(plan?.kind === "relation" && plan.edge.data?.cardinality).toBe("1:1");
  });

  it("refuses a table connected to a component, and a column connected to itself", () => {
    expect(planConnection(connect("u", "api", columnHandle("u-id", "r"), "left"), nodes, [])).toBeNull();
    expect(planConnection(connect("u", "u", columnHandle("u-id", "r"), columnHandle("u-id", "l")), nodes, [])).toBeNull();
  });

  it("cycles cardinality 1:1, 1:N, N:M and back", () => {
    expect([nextCardinality("1:1"), nextCardinality("1:N"), nextCardinality("N:M")]).toEqual(["1:N", "N:M", "1:1"]);
  });
});

describe("alignment", () => {
  const a = toFlowNode(arch("a", "CLIENT", "A", 0, 0));
  const b = toFlowNode(arch("b", "CLIENT", "B", 300, 50));
  const c = toFlowNode(arch("c", "CLIENT", "C", 1000, 120));

  it("aligns left edges and vertical centres", () => {
    expect(Object.fromEntries(alignNodes([a, b], "left"))).toEqual({ a: { x: 0, y: 0 }, b: { x: 0, y: 50 } });
    expect(alignNodes([a, b], "centerY").get("b")).toEqual({ x: 300, y: 25 });
  });

  it("spreads three nodes with equal gaps", () => {
    const moved = alignNodes([c, a, b], "distributeX");
    // Span 0..1220, three nodes of 220: gaps of (1220 - 660) / 2 = 280.
    expect([moved.get("a")!.x, moved.get("b")!.x, moved.get("c")!.x]).toEqual([0, 500, 1000]);
  });

  it("does nothing for a single node", () => {
    expect(alignNodes([a], "left").size).toBe(0);
  });
});

describe("identifiers", () => {
  it("turns typing into snake_case PostgreSQL names", () => {
    expect(toIdentifier("Order Items")).toBe("order_items");
    expect(toIdentifier("user-ID")).toBe("user_id");
    expect(toIdentifier("2fa_codes")).toBe("_2fa_codes");
    expect(toIdentifier("drop table;")).toBe("drop_table");
  });
});
