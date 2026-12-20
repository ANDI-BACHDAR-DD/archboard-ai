import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createBoard, deleteBoard, saveGraph, duplicateBoard, listBoards, listCollaborators, openBoard, removeCollaborator, renameBoard, setAccessMode, setCollaboratorRole } from "@/lib/boards";
import { asServer } from "@/lib/db/client";
import { boards } from "@/lib/db/schema";
import { AppError } from "@/lib/errors";
import { graphStats } from "@/lib/graph/geometry";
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

  it("saves a diagram for the owner and editors, never for viewers", async () => {
    const owner = await signUp();
    const editor = await signUp();
    const viewer = await signUp();
    const id = await createBoard(owner.id, { title: "Simpan", templateType: "BLANK" });
    const graph = { nodes: [{ id: "n1", type: "sticky" as const, position: { x: 1, y: 2 }, data: { text: "hai", color: "yellow" as const } }], edges: [] };

    await setAccessMode(owner.id, id, "PUBLIC_VIEW");
    await openBoard(viewer.id, id);
    expect(await status(saveGraph(viewer.id, id, graph))).toBe(403);
    await setAccessMode(owner.id, id, "PUBLIC_EDIT");
    await openBoard(editor.id, id);
    await saveGraph(editor.id, id, graph);
    expect((await openBoard(owner.id, id)).graph).toEqual(graph);
    await saveGraph(owner.id, id, { nodes: [], edges: [] });
    expect((await openBoard(owner.id, id)).graph.nodes).toEqual([]);
  });
});
