import * as Y from "yjs";
import type { Graph, GraphEdge, GraphNode } from "@/lib/graph/schema";

/**
 * The diagram as a Yjs CRDT document. Shared by the browser (live editing) and the server (merging saves).
 *
 *   doc.getMap("nodes")  id -> Y.Map { id, type, position, width?, height?, data: Y.Map }
 *   doc.getMap("edges")  id -> Y.Map { id, type, source, target, data: Y.Map }
 *
 * Each node is a nested map rather than one JSON value. That is what lets two people change the same node at once
 * without losing either change: one moves a table (position) while the other renames it (data.name), and both
 * edits survive because they touch different keys. Table columns are a Y.Array of Y.Maps for the same reason.
 * A single key (a label, a position) is still last-writer-wins, which is what people expect there.
 */

/** Transaction origins. Only "local" changes are tracked by the undo manager and only non-remote ones are sent. */
export const ORIGIN = { local: "archboard-local", remote: "archboard-remote", server: "archboard-server" } as const;

type YNode = Y.Map<unknown>;
export const nodesMap = (doc: Y.Doc) => doc.getMap<YNode>("nodes");
export const edgesMap = (doc: Y.Doc) => doc.getMap<YNode>("edges");

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
function put(map: Y.Map<unknown>, key: string, value: unknown) {
  if (value === undefined) {
    if (map.has(key)) map.delete(key);
  } else if (!same(map.get(key), value)) {
    map.set(key, value);
  }
}

function columnMap(column: Record<string, unknown>): Y.Map<unknown> {
  const m = new Y.Map<unknown>();
  for (const [k, v] of Object.entries(column)) m.set(k, v);
  return m;
}

function dataMap(data: Record<string, unknown>): Y.Map<unknown> {
  const m = new Y.Map<unknown>();
  for (const [k, v] of Object.entries(data)) {
    if (k === "columns" && Array.isArray(v)) {
      const arr = new Y.Array<Y.Map<unknown>>();
      arr.push(v.map((c) => columnMap(c as Record<string, unknown>)));
      m.set(k, arr);
    } else {
      m.set(k, v);
    }
  }
  return m;
}

function elementMap(element: GraphNode | GraphEdge): YNode {
  const m = new Y.Map<unknown>();
  for (const [k, v] of Object.entries(element)) m.set(k, k === "data" ? dataMap(v as Record<string, unknown>) : v);
  return m;
}

/** Brings a column list up to date, keeping the Y.Map of every column that still exists. */
function syncColumns(arr: Y.Array<Y.Map<unknown>>, next: Record<string, unknown>[]) {
  const wanted = new Set(next.map((c) => c.id));
  for (let i = arr.length - 1; i >= 0; i--) if (!wanted.has(arr.get(i).get("id"))) arr.delete(i, 1);
  next.forEach((column, i) => {
    const at = arr.toArray().findIndex((c) => c.get("id") === column.id);
    if (at === -1) {
      arr.insert(Math.min(i, arr.length), [columnMap(column)]);
      return;
    }
    let target = arr.get(at);
    if (at !== i) {
      // Reordered: move by delete and insert. The UI never reorders columns, so this only repairs odd states.
      arr.delete(at, 1);
      target = columnMap(column);
      arr.insert(Math.min(i, arr.length), [target]);
    }
    for (const [k, v] of Object.entries(column)) put(target, k, v);
  });
}

function syncData(map: Y.Map<unknown>, data: Record<string, unknown>) {
  for (const key of [...map.keys()]) if (!(key in data)) map.delete(key);
  for (const [k, v] of Object.entries(data)) {
    const current = map.get(k);
    if (k === "columns" && Array.isArray(v) && current instanceof Y.Array) syncColumns(current as Y.Array<Y.Map<unknown>>, v as Record<string, unknown>[]);
    else if (k === "columns" && Array.isArray(v)) map.set(k, dataMap({ columns: v }).get("columns"));
    else put(map, k, v);
  }
}

function syncCollection(collection: Y.Map<YNode>, items: (GraphNode | GraphEdge)[]) {
  const wanted = new Set(items.map((i) => i.id));
  for (const id of [...collection.keys()]) if (!wanted.has(id)) collection.delete(id);
  for (const item of items) {
    const existing = collection.get(item.id);
    if (!existing || existing.get("type") !== item.type || !(existing.get("data") instanceof Y.Map)) {
      collection.set(item.id, elementMap(item));
      continue;
    }
    for (const [k, v] of Object.entries(item)) {
      if (k === "data") syncData(existing.get("data") as Y.Map<unknown>, v as Record<string, unknown>);
      else put(existing, k, v);
    }
    // Keys the item no longer has, such as a size that was removed.
    for (const key of [...existing.keys()]) if (!(key in item)) existing.delete(key);
  }
}

/**
 * Makes the document equal to `graph` with the fewest possible changes. Unchanged keys are not written, so a call
 * with an identical graph produces no update at all, and a drag only rewrites one node's position.
 * Call it inside doc.transact() with an origin, so the whole change is one update and one undo step.
 */
export function syncGraphIntoDoc(doc: Y.Doc, graph: Graph) {
  syncCollection(nodesMap(doc), graph.nodes);
  syncCollection(edgesMap(doc), graph.edges);
}

/** The document as plain JSON in the stored graph shape. Not validated: callers check it with graphSchema. */
export function readGraph(doc: Y.Doc): Graph {
  return {
    nodes: [...nodesMap(doc).values()].map((n) => n.toJSON() as GraphNode),
    edges: [...edgesMap(doc).values()].map((e) => e.toJSON() as GraphEdge),
  };
}

/** Bytes to base64 and back, in the browser and in Node, for state sent over the wire and stored in PostgreSQL. */
export function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("base64");
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function fromBase64(value: string): Uint8Array {
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(value, "base64"));
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** A complete document for a graph, encoded for storage. Used when a board is created, copied or reset. */
export function stateFromGraph(graph: Graph): string {
  const doc = new Y.Doc();
  doc.transact(() => syncGraphIntoDoc(doc, graph), ORIGIN.server);
  const state = toBase64(Y.encodeStateAsUpdate(doc));
  doc.destroy();
  return state;
}

/**
 * The server side of a save: what is stored plus what the client sent, merged as CRDT updates. Nothing another
 * client saved in the meantime is lost, whatever order the saves arrive in.
 */
export function mergeStates(stored: string | null, incoming: string): { state: string; graph: Graph } {
  const doc = new Y.Doc();
  if (stored) Y.applyUpdate(doc, fromBase64(stored), ORIGIN.server);
  Y.applyUpdate(doc, fromBase64(incoming), ORIGIN.server);
  const result = { state: toBase64(Y.encodeStateAsUpdate(doc)), graph: readGraph(doc) };
  doc.destroy();
  return result;
}
