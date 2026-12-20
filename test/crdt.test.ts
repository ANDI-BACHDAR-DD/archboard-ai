import "fake-indexeddb/auto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { IndexeddbPersistence } from "y-indexeddb";
import * as Y from "yjs";
import { mergeStates, ORIGIN, readGraph, stateFromGraph, syncGraphIntoDoc, fromBase64 } from "@/lib/collab/doc";
import { SupabaseYjsProvider } from "@/lib/collab/supabase-provider";
import { demoBoards } from "@/lib/demo/data";
import { arch, table } from "@/lib/graph/build";
import { fromFlow, toFlow } from "@/lib/graph/flow";
import type { Graph, GraphNode } from "@/lib/graph/schema";

/** Two browsers that opened the same stored board. */
function twoPeers(graph: Graph) {
  const state = fromBase64(stateFromGraph(graph));
  const a = new Y.Doc();
  const b = new Y.Doc();
  Y.applyUpdate(a, state, ORIGIN.server);
  Y.applyUpdate(b, state, ORIGIN.server);
  return { a, b };
}

/** Each side sends the other what it is missing, as the sync steps do. */
function exchange(a: Y.Doc, b: Y.Doc) {
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)), ORIGIN.remote);
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b, Y.encodeStateVector(a)), ORIGIN.remote);
}

const edit = (doc: Y.Doc, change: (graph: Graph) => Graph) => doc.transact(() => syncGraphIntoDoc(doc, change(readGraph(doc))), ORIGIN.local);
const mapNode = (graph: Graph, id: string, change: (n: GraphNode) => GraphNode): Graph => ({ ...graph, nodes: graph.nodes.map((n) => (n.id === id ? change(n) : n)) });
const node = (doc: Y.Doc, id: string) => readGraph(doc).nodes.find((n) => n.id === id);
/** Content, ignoring order: peers may iterate a Y.Map in different orders, which does not change the diagram. */
const content = (doc: Y.Doc) => { const g = readGraph(doc); const by = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id); return { nodes: [...g.nodes].sort(by), edges: [...g.edges].sort(by) }; };

describe("CRDT convergence", () => {
  const base: Graph = {
    nodes: [arch("svc", "MICROSERVICE", "Order Service", 0, 0), table("t", "orders", 400, 0, ["id uuid pk", "total bigint notnull", "status text"])],
    edges: [],
  };

  it("keeps both edits when one person moves a node while another renames it", () => {
    const { a, b } = twoPeers(base);
    edit(a, (g) => mapNode(g, "svc", (n) => ({ ...n, position: { x: 500, y: 300 } })));
    edit(b, (g) => mapNode(g, "svc", (n) => (n.type === "architecture" ? { ...n, data: { ...n.data, label: "Checkout Service" } } : n)));
    exchange(a, b);
    expect(node(a, "svc")).toMatchObject({ position: { x: 500, y: 300 }, data: { label: "Checkout Service" } });
    expect(content(a)).toEqual(content(b));
  });

  it("merges edits to different columns of the same table, and a column added on each side", () => {
    const { a, b } = twoPeers(base);
    edit(a, (g) => mapNode(g, "t", (n) => (n.type === "erdTable" ? { ...n, data: { ...n.data, columns: n.data.columns.map((c) => (c.name === "total" ? { ...c, name: "total_idr" } : c)) } } : n)));
    edit(b, (g) => mapNode(g, "t", (n) => (n.type === "erdTable" ? { ...n, data: { ...n.data, columns: n.data.columns.map((c) => (c.name === "status" ? { ...c, notNull: true } : c)) } } : n)));
    edit(a, (g) => mapNode(g, "t", (n) => (n.type === "erdTable" ? { ...n, data: { ...n.data, columns: [...n.data.columns, { id: "t-a", name: "paid_at", type: "timestamptz", pk: false, fk: false, unique: false, notNull: false }] } } : n)));
    edit(b, (g) => mapNode(g, "t", (n) => (n.type === "erdTable" ? { ...n, data: { ...n.data, columns: [...n.data.columns, { id: "t-b", name: "note", type: "text", pk: false, fk: false, unique: false, notNull: false }] } } : n)));
    exchange(a, b);
    const columns = (doc: Y.Doc) => { const t = node(doc, "t"); return t?.type === "erdTable" ? t.data.columns : []; };
    expect(columns(a).map((c) => c.name).sort()).toEqual(["id", "note", "paid_at", "status", "total_idr"]);
    expect(columns(a).find((c) => c.name === "status")?.notNull).toBe(true);
    expect(content(a)).toEqual(content(b));
  });

  it("ends in the same state whatever order updates arrive in", () => {
    const { a, b } = twoPeers(base);
    const c = new Y.Doc();
    Y.applyUpdate(c, Y.encodeStateAsUpdate(a));
    const updates: Uint8Array[] = [];
    for (const doc of [a, b, c]) doc.on("update", (u: Uint8Array, origin: unknown) => { if (origin === ORIGIN.local) updates.push(u); });
    edit(a, (g) => ({ ...g, nodes: g.nodes.filter((n) => n.id !== "svc") }));
    edit(b, (g) => mapNode(g, "svc", (n) => ({ ...n, position: { x: 1, y: 1 } })));
    edit(c, (g) => ({ ...g, nodes: [...g.nodes, arch("new", "REDIS_CACHE", "Redis", 0, 300)] }));
    const forward = new Y.Doc();
    const backward = new Y.Doc();
    Y.applyUpdate(forward, Y.encodeStateAsUpdate(new Y.Doc()));
    for (const doc of [forward, backward]) Y.applyUpdate(doc, fromBase64(stateFromGraph({ nodes: [], edges: [] })));
    Y.applyUpdate(forward, Y.encodeStateAsUpdate(a));
    Y.applyUpdate(backward, Y.encodeStateAsUpdate(a));
    for (const u of updates) Y.applyUpdate(forward, u);
    for (const u of [...updates].reverse()) Y.applyUpdate(backward, u);
    expect(content(forward)).toEqual(content(backward));
    // A delete wins over a concurrent move of the same node; the new node survives.
    expect(readGraph(forward).nodes.map((n) => n.id).sort()).toEqual(["new", "t"]);
  });

  it("writes nothing when the graph has not changed, so selecting a node sends no update", () => {
    const { a } = twoPeers(base);
    let updates = 0;
    a.on("update", () => updates++);
    edit(a, (g) => g);
    const flow = toFlow(readGraph(a));
    a.transact(() => syncGraphIntoDoc(a, fromFlow(flow.nodes.map((n) => ({ ...n, selected: true })), flow.edges)), ORIGIN.local);
    expect(updates).toBe(0);
  });

  it("round-trips every demo board through the document", () => {
    for (const board of demoBoards()) {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, fromBase64(stateFromGraph(board.graph)));
      expect(readGraph(doc)).toEqual(board.graph);
    }
  });

  it("merges two saves on the server without losing either", () => {
    const { a, b } = twoPeers(base);
    edit(a, (g) => ({ ...g, nodes: [...g.nodes, arch("x", "WORKER", "Worker", 0, 500)] }));
    edit(b, (g) => ({ ...g, nodes: [...g.nodes, arch("y", "CLIENT", "Web", 0, 700)] }));
    const first = mergeStates(stateFromGraph(base), Buffer.from(Y.encodeStateAsUpdate(a)).toString("base64"));
    const second = mergeStates(first.state, Buffer.from(Y.encodeStateAsUpdate(b)).toString("base64"));
    expect(second.graph.nodes.map((n) => n.id).sort()).toEqual(["svc", "t", "x", "y"]);
  });
});

describe("local undo", () => {
  it("undoes only this tab's changes, never a collaborator's", () => {
    const { a, b } = twoPeers({ nodes: [arch("svc", "MICROSERVICE", "API", 0, 0)], edges: [] });
    const undo = new Y.UndoManager([a.getMap("nodes"), a.getMap("edges")], { trackedOrigins: new Set([ORIGIN.local]), captureTimeout: 0 });
    edit(a, (g) => mapNode(g, "svc", (n) => ({ ...n, position: { x: 100, y: 100 } })));
    edit(b, (g) => ({ ...g, nodes: [...g.nodes, arch("peer", "CLIENT", "Dari teman", 0, 400)] }));
    exchange(a, b);
    undo.undo();
    expect(node(a, "svc")?.position).toEqual({ x: 0, y: 0 });
    expect(node(a, "peer")).toBeDefined();
    undo.redo();
    expect(node(a, "svc")?.position).toEqual({ x: 100, y: 100 });
    undo.destroy();
  });
});

/** An in-memory stand-in for Supabase Realtime broadcast: every message reaches every other subscriber. */
function fakeRealtime() {
  type Handler = { event: string; fn: (m: { payload: unknown }) => void };
  const channels: { handlers: Handler[]; connected: boolean }[] = [];
  const client = {
    channel() {
      const ch = { handlers: [] as Handler[], connected: false };
      channels.push(ch);
      const api = {
        on(_type: string, filter: { event: string }, fn: Handler["fn"]) { ch.handlers.push({ event: filter.event, fn }); return api; },
        subscribe(cb: (status: string) => void) { (api as unknown as { status: typeof cb }).status = cb; return api; },
        async send(message: { event: string; payload: unknown }) {
          if (!ch.connected) return "error";
          for (const other of channels) if (other !== ch && other.connected) for (const h of other.handlers) if (h.event === message.event) h.fn({ payload: structuredClone(message.payload) });
          return "ok";
        },
        async unsubscribe() { ch.connected = false; return "ok"; },
      };
      const connect = (on: boolean) => { ch.connected = on; (api as unknown as { status: (s: string) => void }).status(on ? "SUBSCRIBED" : "CLOSED"); };
      Object.assign(api, { connect });
      return api;
    },
  };
  return { client: client as unknown as SupabaseClient, channels };
}

const tick = (ms = 80) => new Promise((r) => setTimeout(r, ms));

describe("SupabaseYjsProvider", () => {
  beforeAll(() => {
    (globalThis as unknown as { window: Pick<Window, "addEventListener" | "removeEventListener"> }).window = { addEventListener() {}, removeEventListener() {} };
  });
  afterAll(() => { delete (globalThis as { window?: unknown }).window; });

  it("sends live changes, and hands edits made offline to a peer after reconnecting", async () => {
    const { client } = fakeRealtime();
    const { a, b } = twoPeers({ nodes: [arch("svc", "MICROSERVICE", "API", 0, 0)], edges: [] });
    const pa = new SupabaseYjsProvider(a, client, "board", true);
    const pb = new SupabaseYjsProvider(b, client, "board", true);
    const conn = (p: SupabaseYjsProvider) => (p as unknown as { channel: { connect: (on: boolean) => void } }).channel.connect;
    conn(pa)(true);
    conn(pb)(true);

    edit(a, (g) => mapNode(g, "svc", (n) => ({ ...n, position: { x: 10, y: 20 } })));
    await tick();
    expect(node(b, "svc")?.position).toEqual({ x: 10, y: 20 });

    // B drops off, both keep editing, then B comes back.
    conn(pb)(false);
    edit(b, (g) => ({ ...g, nodes: [...g.nodes, arch("offline", "WORKER", "Dibuat offline", 0, 300)] }));
    edit(a, (g) => ({ ...g, nodes: [...g.nodes, arch("online", "CLIENT", "Dibuat online", 0, 500)] }));
    await tick();
    expect(node(a, "offline")).toBeUndefined();
    conn(pb)(true);
    await tick();
    expect(content(a)).toEqual(content(b));
    expect(readGraph(a).nodes.map((n) => n.id).sort()).toEqual(["offline", "online", "svc"]);
    pa.destroy();
    pb.destroy();
  });

  it("never sends from a viewer, even after a local change", async () => {
    const { client } = fakeRealtime();
    const { a, b } = twoPeers({ nodes: [], edges: [] });
    const viewer = new SupabaseYjsProvider(a, client, "board", false);
    const editor = new SupabaseYjsProvider(b, client, "board", true);
    for (const p of [viewer, editor]) (p as unknown as { channel: { connect: (on: boolean) => void } }).channel.connect(true);
    edit(a, (g) => ({ ...g, nodes: [arch("v", "CLIENT", "Dari pelihat", 0, 0)] }));
    edit(b, (g) => ({ ...g, nodes: [...g.nodes, arch("e", "CLIENT", "Dari editor", 0, 0)] }));
    await tick();
    expect(node(b, "v")).toBeUndefined();
    expect(node(a, "e")).toBeDefined();
    viewer.destroy();
    editor.destroy();
  });
});

describe("offline copy", () => {
  it("keeps the document in IndexedDB across a reload", async () => {
    const name = `archboard:test:${crypto.randomUUID()}`;
    const first = new Y.Doc();
    const cache = new IndexeddbPersistence(name, first);
    await cache.whenSynced;
    first.transact(() => syncGraphIntoDoc(first, { nodes: [arch("kept", "CLIENT", "Tersimpan lokal", 0, 0)], edges: [] }), ORIGIN.local);
    await tick(50);
    await cache.destroy();

    const reloaded = new Y.Doc();
    const again = new IndexeddbPersistence(name, reloaded);
    await again.whenSynced;
    expect(node(reloaded, "kept")).toMatchObject({ data: { label: "Tersimpan lokal" } });
    await again.clearData();
  });
});
