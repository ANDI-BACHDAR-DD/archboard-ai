import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createBoard, deleteBoard, saveBoardState, duplicateBoard, listBoards, listCollaborators, openBoard, removeCollaborator, renameBoard, setAccessMode, setCollaboratorRole } from "@/lib/boards";
import { asServer } from "@/lib/db/client";
import { boards } from "@/lib/db/schema";
import { AppError } from "@/lib/errors";
import { graphStats } from "@/lib/graph/geometry";
import * as Y from "yjs";
import { fromBase64, readGraph, syncGraphIntoDoc, toBase64 } from "@/lib/collab/doc";
import { signUp } from "./support/fixtures";

const status = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return 200;
  } catch (error) {
    if (error instanceof AppError) return error.status;
    throw error;
  }
};

describe("boards", () => {
  it("creates a board from a template and lists it first", async () => {
    const user = await signUp();
    await createBoard(user.id, { title: "Lama", templateType: "BLANK" });
    const id = await createBoard(user.id, { title: "Skema blog", templateType: "ERD" });
    const { own, shared } = await listBoards(user.id);
    expect(own.map((b) => b.title)).toEqual(["Skema blog", "Lama"]);
    expect(own[0]).toMatchObject({ id, role: "OWNER", accessMode: "PRIVATE" });
    expect(graphStats(own[0]!.graph)).toMatchObject({ tables: 2, connections: 1 });
    expect(shared).toEqual([]);
  });

  it("renames, duplicates and deletes, and only the owner may rename or delete", async () => {
    const owner = await signUp();
    const other = await signUp();
    const id = await createBoard(owner.id, { title: "Asli", templateType: "ARCHITECTURE" });
    await renameBoard(owner.id, { id, title: "Arsitektur v2", description: "Setelah review" });

    expect(await status(renameBoard(other.id, { id, title: "Diretas", description: null }))).toBe(404);
    expect(await status(deleteBoard(other.id, id))).toBe(404);
    expect(await status(duplicateBoard(other.id, id))).toBe(404);

    const copy = await duplicateBoard(owner.id, id);
    const { own } = await listBoards(owner.id);
    expect(own.find((b) => b.id === copy)).toMatchObject({ title: "Salinan Arsitektur v2", accessMode: "PRIVATE", description: "Setelah review" });

    await deleteBoard(owner.id, id);
    expect((await listBoards(owner.id)).own.map((b) => b.id)).toEqual([copy]);
  });

  it("opens a shared link: signed-in visitors join the list, guests only read public boards", async () => {
    const owner = await signUp("Pemilik");
    const visitor = await signUp("Pengunjung");
    const id = await createBoard(owner.id, { title: "Dibagikan", templateType: "ARCHITECTURE" });

    expect(await status(openBoard(visitor.id, id))).toBe(404);
    expect(await status(openBoard(null, id))).toBe(404);

    await setAccessMode(owner.id, id, "PUBLIC_VIEW");
    expect((await openBoard(null, id)).role).toBe("GUEST_VIEW");
    const opened = await openBoard(visitor.id, id);
    expect(opened).toMatchObject({ role: "VIEWER", ownerName: "Pemilik", graphValid: true });
    expect((await listBoards(visitor.id)).shared.map((b) => b.id)).toEqual([id]);

    await setAccessMode(owner.id, id, "PUBLIC_EDIT");
    expect((await openBoard(null, id)).role).toBe("GUEST_EDIT");
    expect((await openBoard(visitor.id, id)).role).toBe("EDITOR");
  });

  it("answers a board that does not exist exactly like a private one", async () => {
    const user = await signUp();
    expect(await status(openBoard(user.id, crypto.randomUUID()))).toBe(404);
    expect(await status(openBoard(null, crypto.randomUUID()))).toBe(404);
  });

  it("lists collaborators with emails for the owner only, and lets people be managed", async () => {
    const owner = await signUp("Pemilik");
    const editor = await signUp("Editor");
    const id = await createBoard(owner.id, { title: "Tim", templateType: "BLANK" });
    await setAccessMode(owner.id, id, "PUBLIC_EDIT");
    await openBoard(editor.id, id);

    const forOwner = await listCollaborators(owner.id, id);
    expect(forOwner.map((p) => [p.name, p.role])).toEqual([["Pemilik", "OWNER"], ["Editor", "EDITOR"]]);
    expect(forOwner[1]!.email).toBe(editor.email);
    const forEditor = await listCollaborators(editor.id, id);
    expect(forEditor.every((p) => p.email === "")).toBe(true);

    expect(await status(setCollaboratorRole(editor.id, id, editor.id, "VIEWER"))).toBe(404);
    await setCollaboratorRole(owner.id, id, editor.id, "VIEWER");
    expect((await openBoard(editor.id, id)).role).toBe("EDITOR"); // the link still says PUBLIC_EDIT
    await setAccessMode(owner.id, id, "PUBLIC_VIEW");
    await setCollaboratorRole(owner.id, id, editor.id, "VIEWER");
    expect((await openBoard(editor.id, id)).role).toBe("VIEWER");

    await removeCollaborator(editor.id, id, editor.id);
    expect((await listBoards(editor.id)).shared).toEqual([]);
  });

  it("shows a board with a corrupted diagram as empty instead of failing", async () => {
    const owner = await signUp();
    const id = await createBoard(owner.id, { title: "Rusak", templateType: "BLANK" });
    await asServer((tx) => tx.update(boards).set({ graphData: { nodes: [{ id: "x", type: "unknown" }], edges: [] } }).where(eq(boards.id, id)));
    expect(await openBoard(owner.id, id)).toMatchObject({ graphValid: false, graph: { nodes: [], edges: [] } });
  });

  it("saves CRDT state for the owner and editors, never for viewers, and merges instead of overwriting", async () => {
    const owner = await signUp();
    const editor = await signUp();
    const viewer = await signUp();
    const id = await createBoard(owner.id, { title: "Simpan", templateType: "BLANK" });
    const opened = await openBoard(owner.id, id);
    expect(opened.yjsState).toBeTruthy();

    // Two editors start from the stored document and each adds a note, without seeing the other's.
    const edit = (text: string) => {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, fromBase64(opened.yjsState!));
      doc.transact(() => syncGraphIntoDoc(doc, { nodes: [...readGraph(doc).nodes, { id: text, type: "sticky", position: { x: 0, y: 0 }, data: { text, color: "yellow" } }], edges: [] }));
      return toBase64(Y.encodeStateAsUpdate(doc));
    };
    await setAccessMode(owner.id, id, "PUBLIC_VIEW");
    await openBoard(viewer.id, id);
    expect(await status(saveBoardState(viewer.id, id, opened.epoch, edit("viewer")))).toBe(403);
    await setAccessMode(owner.id, id, "PUBLIC_EDIT");
    await openBoard(editor.id, id);
    await saveBoardState(editor.id, id, opened.epoch, edit("editor"));
    await saveBoardState(owner.id, id, opened.epoch, edit("owner"));
    const after = await openBoard(owner.id, id);
    expect(after.graph.nodes.map((n) => n.id).sort()).toEqual(["editor", "owner"]);

    // A save from before the board was rebuilt (another epoch) is refused, not merged.
    expect(await status(saveBoardState(owner.id, id, new Date(0).toISOString(), edit("stale")))).toBe(409);
    expect(await status(saveBoardState(owner.id, id, opened.epoch, "bm90IHlqcw=="))).toBe(422);
  });

  it("saves the document but keeps the last valid graph_data when the merged diagram is invalid", async () => {
    const owner = await signUp();
    const id = await createBoard(owner.id, { title: "Bentrok", templateType: "ERD" });
    const opened = await openBoard(owner.id, id);
    const doc = new Y.Doc();
    Y.applyUpdate(doc, fromBase64(opened.yjsState!));
    const graph = readGraph(doc);
    // A second table named "users", as two people might create at the same moment.
    const copy = { ...graph.nodes[0]!, id: "dup", position: { x: 900, y: 0 } };
    doc.transact(() => syncGraphIntoDoc(doc, { ...graph, nodes: [...graph.nodes, copy] }));
    const result = await saveBoardState(owner.id, id, opened.epoch, toBase64(Y.encodeStateAsUpdate(doc)));
    expect(result.graphProblem).toMatch(/Tabel users ada dua kali/);
    const reopened = await openBoard(owner.id, id);
    expect(reopened.graph.nodes).toHaveLength(2);
    const stored = new Y.Doc();
    Y.applyUpdate(stored, fromBase64(reopened.yjsState!));
    expect(readGraph(stored).nodes).toHaveLength(3);
  });

  it("gives boards from before the realtime editor a CRDT document on first open", async () => {
    const owner = await signUp();
    const id = await createBoard(owner.id, { title: "Lama", templateType: "ARCHITECTURE" });
    await asServer((tx) => tx.update(boards).set({ yjsStateBase64: null }).where(eq(boards.id, id)));
    const first = await openBoard(owner.id, id);
    const second = await openBoard(owner.id, id);
    expect(first.yjsState).toBeTruthy();
    expect(second.yjsState).toBe(first.yjsState);
  });
});
