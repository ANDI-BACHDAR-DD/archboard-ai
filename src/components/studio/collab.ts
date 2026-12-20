"use client";

import type { OnEdgesChange, OnNodesChange } from "@xyflow/react";
import { applyEdgeChanges, applyNodeChanges } from "@xyflow/system";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type SetStateAction } from "react";
import { IndexeddbPersistence } from "y-indexeddb";
import * as Y from "yjs";
import { saveBoardAction } from "@/app/board/[id]/actions";
import { edgesMap, fromBase64, nodesMap, ORIGIN, readGraph, syncGraphIntoDoc, toBase64 } from "@/lib/collab/doc";
import { BoardRoom, colorFor, type Peer } from "@/lib/collab/room";
import { SupabaseYjsProvider, type ConnectionState } from "@/lib/collab/supabase-provider";
import { fromFlow, toFlow, type AppEdge, type AppNode } from "@/lib/graph/flow";
import type { Graph } from "@/lib/graph/schema";
import { browserSupabase } from "@/lib/supabase/browser";

/** How long after the last change the document is saved to PostgreSQL. */
export const SAVE_DELAY_MS = 2500;

/** Builds the board's Y.Doc once, from the server's stored CRDT state (or from the graph for a read-only fallback). */
export function useBoardDoc(state: string | null, graph: Graph): Y.Doc {
  const [doc] = useState(() => {
    const d = new Y.Doc();
    if (state) Y.applyUpdate(d, fromBase64(state), ORIGIN.server);
    else d.transact(() => syncGraphIntoDoc(d, graph), ORIGIN.server);
    return d;
  });
  useEffect(() => () => doc.destroy(), [doc]);
  return doc;
}

/** Keeps React Flow's runtime fields (selection, measured size) when a node is rebuilt from the document. */
function keepRuntime<T extends AppNode | AppEdge>(next: T[], previous: T[]): T[] {
  const byId = new Map(previous.map((item) => [item.id, item]));
  return next.map((item) => {
    const old = byId.get(item.id) as { selected?: boolean; measured?: unknown; dragging?: boolean } | undefined;
    if (!old) return item;
    const runtime: Record<string, unknown> = {};
    if (old.selected !== undefined) runtime.selected = old.selected;
    if (old.measured) runtime.measured = old.measured;
    if (old.dragging) runtime.dragging = old.dragging;
    return { ...item, ...runtime };
  });
}

/**
 * React Flow state that is backed by the Y.Doc.
 *
 * Every local change goes into the document synchronously, inside the same call that updates React state, as the
 * smallest possible diff (a drag rewrites one position). Changes that arrive from elsewhere (peers, undo, the
 * offline cache) rebuild React state from the document. Because local writes never wait for a render, a remote
 * update can never overwrite a keystroke that React has not rendered yet.
 */
export function useCollaborativeGraph(doc: Y.Doc, editable: boolean) {
  const initial = useMemo(() => toFlow(readGraph(doc)), [doc]);
  const [nodes, setNodesState] = useState<AppNode[]>(initial.nodes);
  const [edges, setEdgesState] = useState<AppEdge[]>(initial.edges);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);

  const commit = useCallback((nextNodes: AppNode[], nextEdges: AppEdge[]) => {
    nodesRef.current = nextNodes;
    edgesRef.current = nextEdges;
    // Unchanged keys are not written, so selecting or hovering produces no update and nothing is sent.
    if (editable) doc.transact(() => syncGraphIntoDoc(doc, fromFlow(nextNodes, nextEdges)), ORIGIN.local);
    setNodesState(nextNodes);
    setEdgesState(nextEdges);
  }, [doc, editable]);

  const setNodes: Dispatch<SetStateAction<AppNode[]>> = useCallback(
    (update) => commit(typeof update === "function" ? update(nodesRef.current) : update, edgesRef.current), [commit]);
  const setEdges: Dispatch<SetStateAction<AppEdge[]>> = useCallback(
    (update) => commit(nodesRef.current, typeof update === "function" ? update(edgesRef.current) : update), [commit]);
  const onNodesChange: OnNodesChange<AppNode> = useCallback((changes) => setNodes((list) => applyNodeChanges(list, changes)), [setNodes]);
  const onEdgesChange: OnEdgesChange<AppEdge> = useCallback((changes) => setEdges((list) => applyEdgeChanges(list, changes)), [setEdges]);

  useEffect(() => {
    let frame = 0;
    const rebuild = () => {
      frame = 0;
      const flow = toFlow(readGraph(doc));
      nodesRef.current = keepRuntime(flow.nodes, nodesRef.current);
      edgesRef.current = keepRuntime(flow.edges, edgesRef.current);
      setNodesState(nodesRef.current);
      setEdgesState(edgesRef.current);
    };
    const onUpdate = (_update: Uint8Array, origin: unknown) => {
      if (origin === ORIGIN.local) return;
      // Several remote updates in one frame become one re-render.
      frame ||= requestAnimationFrame(rebuild);
    };
    doc.on("update", onUpdate);
    return () => {
      doc.off("update", onUpdate);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [doc]);

  return { nodes, edges, setNodes, setEdges, onNodesChange, onEdgesChange };
}

/**
 * Undo and redo for this tab's own changes only. The manager tracks transactions with the "local" origin, so
 * Ctrl+Z never reverts what a collaborator did. Changes within 600 ms (a drag, a word) are one step.
 */
export function useLocalUndo(doc: Y.Doc, enabled: boolean) {
  const manager = useMemo(() => new Y.UndoManager([nodesMap(doc), edgesMap(doc)], { trackedOrigins: new Set([ORIGIN.local]), captureTimeout: 600 }), [doc]);
  const [stacks, setStacks] = useState({ undo: 0, redo: 0 });

  useEffect(() => {
    const refresh = () => setStacks({ undo: manager.undoStack.length, redo: manager.redoStack.length });
    manager.on("stack-item-added", refresh);
    manager.on("stack-item-popped", refresh);
    manager.on("stack-cleared", refresh);
    return () => manager.destroy();
  }, [manager]);

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const target = e.target as HTMLElement | null;
      // Inside a text field, Ctrl+Z belongs to the field.
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) { e.preventDefault(); manager.undo(); }
      else if (key === "y" || (key === "z" && e.shiftKey)) { e.preventDefault(); manager.redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, manager]);

  return { undo: () => manager.undo(), redo: () => manager.redo(), canUndo: stacks.undo > 0, canRedo: stacks.redo > 0 };
}

export type SyncStatus =
  | { state: "saved"; problem: string | null }
  | { state: "syncing" }
  | { state: "offline" }
  | { state: "error"; message: string };

/**
 * Realtime sync, the offline copy and the cloud save, for an editor. Viewers and guests only listen.
 *
 *  - IndexedDB keeps the document in this browser, per board and epoch, so edits survive a reload or a dropped
 *    connection, and are merged back (and sent and saved) once the browser is online again.
 *  - Every change made here marks the document dirty; 2.5 s after the last one, the whole state is sent to the
 *    server, which merges it into the stored one.
 */
export function useBoardSync({ doc, boardId, epoch, editable, live }: { doc: Y.Doc; boardId: string; epoch: string; editable: boolean; live: boolean }) {
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [save, setSave] = useState<{ state: "idle" | "pending" | "saving" | "error"; message?: string; problem: string | null }>({ state: "idle", problem: null });
  const [online, setOnline] = useState(true);
  const dirty = useRef(0);
  const [dirtyTick, setDirtyTick] = useState(0);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  // Realtime: everyone who may see the board listens; only editors send.
  useEffect(() => {
    if (!live) return;
    let provider: SupabaseYjsProvider | null = null;
    let cancelled = false;
    const supabase = browserSupabase();
    void supabase.auth.getSession().then(async ({ data }) => {
      await supabase.realtime.setAuth(data.session?.access_token ?? null);
      if (cancelled) return;
      provider = new SupabaseYjsProvider(doc, supabase, boardId, editable);
      provider.onStateChange(setConnection);
    });
    return () => { cancelled = true; provider?.destroy(); };
  }, [doc, boardId, editable, live]);

  // Offline copy, and the dirty flag that drives the cloud save.
  useEffect(() => {
    if (!editable) return;
    const cache = new IndexeddbPersistence(`archboard:${boardId}:${epoch}`, doc);
    const onUpdate = (_update: Uint8Array, origin: unknown) => {
      // Peers save their own changes; the server's starting state is already stored.
      if (origin === ORIGIN.remote || origin === ORIGIN.server) return;
      dirty.current++;
      setSave((current) => (current.state === "saving" ? current : { ...current, state: "pending" }));
      setDirtyTick((n) => n + 1);
    };
    doc.on("update", onUpdate);
    return () => { doc.off("update", onUpdate); void cache.destroy(); };
  }, [doc, boardId, epoch, editable]);

  useEffect(() => {
    // Offline, the changes wait in IndexedDB and the badge says so; the "online" event runs this again.
    if (!editable || !online || dirty.current === 0) return;
    const timer = setTimeout(async () => {
      const version = dirty.current;
      setSave((s) => ({ ...s, state: "saving" }));
      try {
        const result = await saveBoardAction({ id: boardId, epoch, state: toBase64(Y.encodeStateAsUpdate(doc)) });
        if (!result.ok) return setSave((s) => ({ ...s, state: "error", message: result.message }));
        // Changes made while the request was out are saved by the next round.
        if (dirty.current === version) {
          dirty.current = 0;
          setSave({ state: "idle", problem: result.data.graphProblem });
        } else {
          setSave({ state: "pending", problem: result.data.graphProblem });
          setDirtyTick((n) => n + 1);
        }
      } catch {
        setSave((s) => ({ ...s, state: "error", message: "Koneksi ke server terputus. Perubahan aman di browser ini." }));
      }
    }, retry && save.state === "error" ? 0 : SAVE_DELAY_MS);
    return () => clearTimeout(timer);
    // save.state is read only to decide the delay of a manual retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, boardId, epoch, editable, online, dirtyTick, retry]);

  // Closing the tab before the cloud has the latest version asks first (the browser copy still has it).
  const unsaved = editable && save.state !== "idle";
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const status: SyncStatus =
    !online || (live && connection === "offline") ? { state: "offline" }
    : save.state === "error" ? { state: "error", message: save.message ?? "Gagal menyimpan." }
    : save.state === "pending" || save.state === "saving" || (live && connection === "connecting") ? { state: "syncing" }
    : { state: "saved", problem: save.problem };

  return { status, retry: () => { setRetry((n) => n + 1); setDirtyTick((n) => n + 1); } };
}

/** Presence and cursors for signed-in visitors. Null for guests, who cannot join the private room channel. */
export function useBoardRoom({ boardId, name, editor, enabled }: { boardId: string; name: string; editor: boolean; enabled: boolean }) {
  const [room, setRoom] = useState<BoardRoom | null>(null);
  const [me] = useState(() => {
    const key = crypto.randomUUID();
    return { key, name, color: colorFor(key), editor } satisfies Peer;
  });

  useEffect(() => {
    if (!enabled) return;
    let current: BoardRoom | null = null;
    let cancelled = false;
    const supabase = browserSupabase();
    void supabase.auth.getSession().then(async ({ data }) => {
      await supabase.realtime.setAuth(data.session?.access_token ?? null);
      if (cancelled) return;
      current = new BoardRoom(supabase, boardId, me);
      setRoom(current);
    });
    return () => { cancelled = true; current?.destroy(); setRoom(null); };
  }, [boardId, enabled, me]);

  const empty = useMemo(() => ({ peers: [] as Peer[], cursors: new Map<string, { x: number; y: number; selected: string[]; at: number }>() }), []);
  const snapshotRef = useRef(empty);
  const snapshot = useSyncExternalStore(
    useCallback((listener: () => void) => {
      if (!room) return () => {};
      return room.subscribe(() => {
        const next = room.snapshot();
        // A new object each time, so React sees the change even though BoardRoom mutates its cursor map.
        snapshotRef.current = { peers: next.peers, cursors: new Map(next.cursors) };
        listener();
      });
    }, [room]),
    () => snapshotRef.current,
    () => empty,
  );

  return { me, room, peers: snapshot.peers, cursors: snapshot.cursors };
}
