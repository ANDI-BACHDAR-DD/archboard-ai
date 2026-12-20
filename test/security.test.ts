import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { asServer, asUser } from "@/lib/db/client";
import { aiGenerations, boardCollaborators, boards, profiles } from "@/lib/db/schema";
import { admin, failsWith, signUp } from "./support/fixtures";

/** A board straight through row-level security, as its owner would create it. */
async function boardOf(ownerId: string, accessMode: "PRIVATE" | "PUBLIC_VIEW" | "PUBLIC_EDIT" = "PRIVATE") {
  const [row] = await asUser(ownerId, (tx) => tx.insert(boards).values({ ownerId, title: "Board uji", accessMode, graphData: { nodes: [], edges: [] } }).returning());
  return row!;
}
const join = (boardId: string, userId: string) =>
  asServer(async (tx) => (await tx.execute<{ role: string | null }>(sql`select archboard_private.join_board(${boardId}, ${userId}) as role`))[0]?.role ?? null);
const visible = (userId: string, boardId: string) => asUser(userId, (tx) => tx.select().from(boards).where(eq(boards.id, boardId)));

describe("row-level security on boards", () => {
  it("keeps a private board invisible and untouchable for everyone else", async () => {
    const owner = await signUp();
    const stranger = await signUp();
    const board = await boardOf(owner.id);

    expect(await visible(owner.id, board.id)).toHaveLength(1);
    expect(await visible(stranger.id, board.id)).toHaveLength(0);
    const changed = await asUser(stranger.id, (tx) => tx.update(boards).set({ title: "Diretas" }).where(eq(boards.id, board.id)).returning());
    expect(changed).toHaveLength(0);
    const removed = await asUser(stranger.id, (tx) => tx.delete(boards).where(eq(boards.id, board.id)).returning());
    expect(removed).toHaveLength(0);
    expect(await join(board.id, stranger.id)).toBeNull();
  });

  it("does not let anyone create a board in someone else's name", async () => {
    const victim = await signUp();
    const attacker = await signUp();
    const code = await failsWith(asUser(attacker.id, (tx) => tx.insert(boards).values({ ownerId: victim.id, title: "Palsu", graphData: { nodes: [], edges: [] } })));
    expect(code).toBe("42501");
  });

  it("lets a view link join as VIEWER, who can read but not edit", async () => {
    const owner = await signUp();
    const viewer = await signUp();
    const board = await boardOf(owner.id, "PUBLIC_VIEW");

    expect(await join(board.id, viewer.id)).toBe("VIEWER");
    expect(await visible(viewer.id, board.id)).toHaveLength(1);
    const changed = await asUser(viewer.id, (tx) => tx.update(boards).set({ graphData: { nodes: [], edges: [] } }).where(eq(boards.id, board.id)).returning());
    expect(changed).toHaveLength(0);
    const generation = await failsWith(asUser(viewer.id, (tx) => tx.insert(aiGenerations).values({ boardId: board.id, targetFormat: "ARCH_REVIEW", generatedOutput: "x" })));
    expect(generation).toBe("42501");
  });

  it("lets an edit link join as EDITOR, who changes the diagram but not the board settings", async () => {
    const owner = await signUp();
    const editor = await signUp();
    const board = await boardOf(owner.id, "PUBLIC_EDIT");

    expect(await join(board.id, editor.id)).toBe("EDITOR");
    const graph = { nodes: [{ id: "n1", type: "sticky", position: { x: 0, y: 0 }, data: { text: "hai", color: "yellow" } }], edges: [] };
    const changed = await asUser(editor.id, (tx) => tx.update(boards).set({ graphData: graph }).where(eq(boards.id, board.id)).returning());
    expect(changed[0]?.graphData).toEqual(graph);
    expect(changed[0]!.updatedAt.getTime()).toBeGreaterThan(board.updatedAt.getTime() - 1);

    expect(await failsWith(asUser(editor.id, (tx) => tx.update(boards).set({ title: "Punyaku" }).where(eq(boards.id, board.id))))).toBe("42501");
    expect(await failsWith(asUser(editor.id, (tx) => tx.update(boards).set({ accessMode: "PRIVATE" }).where(eq(boards.id, board.id))))).toBe("42501");
    const removed = await asUser(editor.id, (tx) => tx.delete(boards).where(eq(boards.id, board.id)).returning());
    expect(removed).toHaveLength(0);
  });

  it("never downgrades someone who joined with more rights, and upgrades a viewer on an edit link", async () => {
    const owner = await signUp();
    const person = await signUp();
    const board = await boardOf(owner.id, "PUBLIC_EDIT");
    expect(await join(board.id, person.id)).toBe("EDITOR");
    await asUser(owner.id, (tx) => tx.update(boards).set({ accessMode: "PUBLIC_VIEW" }).where(eq(boards.id, board.id)));
    expect(await join(board.id, person.id)).toBe("EDITOR");

    const other = await boardOf(owner.id, "PUBLIC_VIEW");
    expect(await join(other.id, person.id)).toBe("VIEWER");
    await asUser(owner.id, (tx) => tx.update(boards).set({ accessMode: "PUBLIC_EDIT" }).where(eq(boards.id, other.id)));
    expect(await join(other.id, person.id)).toBe("EDITOR");
  });

  it("keeps people on the list after the link is made private, until the owner removes them", async () => {
    const owner = await signUp();
    const person = await signUp();
    const board = await boardOf(owner.id, "PUBLIC_VIEW");
    await join(board.id, person.id);
    await asUser(owner.id, (tx) => tx.update(boards).set({ accessMode: "PRIVATE" }).where(eq(boards.id, board.id)));
    expect(await visible(person.id, board.id)).toHaveLength(1);

    const removed = await asUser(owner.id, (tx) => tx.delete(boardCollaborators).where(eq(boardCollaborators.userId, person.id)).returning());
    expect(removed).toHaveLength(1);
    expect(await visible(person.id, board.id)).toHaveLength(0);
  });

  it("lets only the owner change roles, and anyone leave", async () => {
    const owner = await signUp();
    const a = await signUp();
    const b = await signUp();
    const board = await boardOf(owner.id, "PUBLIC_EDIT");
    await join(board.id, a.id);
    await join(board.id, b.id);

    const promoted = await asUser(a.id, (tx) => tx.update(boardCollaborators).set({ role: "VIEWER" }).where(eq(boardCollaborators.userId, b.id)).returning());
    expect(promoted).toHaveLength(0);
    const kicked = await asUser(a.id, (tx) => tx.delete(boardCollaborators).where(eq(boardCollaborators.userId, b.id)).returning());
    expect(kicked).toHaveLength(0);
    const left = await asUser(a.id, (tx) => tx.delete(boardCollaborators).where(eq(boardCollaborators.userId, a.id)).returning());
    expect(left).toHaveLength(1);
    const demoted = await asUser(owner.id, (tx) => tx.update(boardCollaborators).set({ role: "VIEWER" }).where(eq(boardCollaborators.userId, b.id)).returning());
    expect(demoted).toHaveLength(1);
  });

  it("shows collaborators each other's names, and nobody else's", async () => {
    const owner = await signUp("Pemilik");
    const friend = await signUp("Teman");
    const stranger = await signUp("Orang Asing");
    const board = await boardOf(owner.id, "PUBLIC_VIEW");
    await join(board.id, friend.id);

    const seenByFriend = await asUser(friend.id, (tx) => tx.select({ id: profiles.id }).from(profiles));
    expect(seenByFriend.map((p) => p.id).sort()).toEqual([owner.id, friend.id].sort());
    const seenByStranger = await asUser(stranger.id, (tx) => tx.select({ id: profiles.id }).from(profiles));
    expect(seenByStranger.map((p) => p.id)).toEqual([stranger.id]);
  });

  it("refuses graph data without node and edge arrays, and oversized boards", async () => {
    const owner = await signUp();
    expect(await failsWith(asUser(owner.id, (tx) => tx.insert(boards).values({ ownerId: owner.id, title: "Rusak", graphData: { nodes: {} } })))).toBe("23514");
    const huge = { nodes: Array.from({ length: 3000 }, (_, i) => ({ id: `n${i}`, padding: "x".repeat(1000) })), edges: [] };
    expect(await failsWith(asUser(owner.id, (tx) => tx.insert(boards).values({ ownerId: owner.id, title: "Besar", graphData: huge })))).toBe("23514");
  });
});

describe("the demo account", () => {
  it("cannot have its password or email changed", async () => {
    const demo = await signUp("Demo", { demo: true, app: "archboard" });
    await expect(admin`update auth.users set encrypted_password = 'x' where id = ${demo.id}`).rejects.toThrow(/demo account/);
    await expect(admin`update auth.users set email = 'lain@example.com' where id = ${demo.id}`).rejects.toThrow(/demo account/);
    const normal = await signUp();
    await admin`update auth.users set encrypted_password = 'x' where id = ${normal.id}`;
  });

  it("other apps' demo accounts are left alone", async () => {
    const otherDemo = await signUp("Demo lain", { demo: true, app: "hirepulse" });
    await admin`update auth.users set encrypted_password = 'x' where id = ${otherDemo.id}`;
  });
});

describe("the browser roles", () => {
  it("have no grants on either archboard schema", async () => {
    const grants = await admin`
      select grantee, privilege_type from information_schema.role_table_grants
      where table_schema in ('archboard', 'archboard_private') and grantee in ('anon', 'authenticated', 'public')`;
    expect(grants).toHaveLength(0);
  });
});
