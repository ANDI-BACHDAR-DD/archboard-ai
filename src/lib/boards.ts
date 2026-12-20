import "server-only";
import { and, desc, eq, isNull, ne, or, sql } from "drizzle-orm";
import { asServer, asUser } from "./db/client";
import { boardCollaborators, boards, profiles, type AccessMode, type BoardRole, type CollaboratorRole } from "./db/schema";
import { AppError, notFound } from "./errors";
import { mergeStates, stateFromGraph } from "./collab/doc";
import { graphSchema, parseGraph, type Graph } from "./graph/schema";
import { templateGraph } from "./graph/templates";
import type { CreateBoardInput, RenameBoardInput } from "./validation";

export type BoardSummary = {
  id: string;
  title: string;
  description: string | null;
  accessMode: AccessMode;
  role: BoardRole;
  ownerName: string;
  graph: Graph;
  updatedAt: Date;
};

const MAX_LISTED = 100;

/** Boards the user owns, then boards shared with them, most recently changed first. */
export async function listBoards(userId: string): Promise<{ own: BoardSummary[]; shared: BoardSummary[] }> {
  return asUser(userId, async (tx) => {
    const rows = await tx
      .select({ board: boards, ownerName: profiles.fullName, collaboratorRole: boardCollaborators.role })
      .from(boards)
      .innerJoin(profiles, eq(profiles.id, boards.ownerId))
      .leftJoin(boardCollaborators, and(eq(boardCollaborators.boardId, boards.id), eq(boardCollaborators.userId, userId)))
      // Row-level security already limits this to boards the user may see. The filter says which of those to list.
      .where(or(eq(boards.ownerId, userId), eq(boardCollaborators.userId, userId)))
      .orderBy(desc(boards.updatedAt))
      .limit(MAX_LISTED * 2);
    const summaries = rows.map(({ board, ownerName, collaboratorRole }): BoardSummary => ({
      id: board.id,
      title: board.title,
      description: board.description,
      accessMode: board.accessMode,
      role: board.ownerId === userId ? "OWNER" : (collaboratorRole ?? "VIEWER"),
      ownerName,
      graph: parseGraph(board.graphData).graph,
      updatedAt: board.updatedAt,
    }));
    return {
      own: summaries.filter((b) => b.role === "OWNER").slice(0, MAX_LISTED),
      shared: summaries.filter((b) => b.role !== "OWNER").slice(0, MAX_LISTED),
    };
  });
}

export async function createBoard(userId: string, input: CreateBoardInput): Promise<string> {
  const graph = graphSchema.parse(templateGraph(input.templateType));
  return asUser(userId, async (tx) => {
    const [row] = await tx.insert(boards).values({ ownerId: userId, title: input.title, templateType: input.templateType, graphData: graph, yjsStateBase64: stateFromGraph(graph) }).returning({ id: boards.id });
    return row!.id;
  });
}

export async function renameBoard(userId: string, input: RenameBoardInput): Promise<void> {
  await asUser(userId, async (tx) => {
    const updated = await tx.update(boards).set({ title: input.title, description: input.description })
      .where(and(eq(boards.id, input.id), eq(boards.ownerId, userId))).returning({ id: boards.id });
    if (!updated.length) throw notFound("Board");
  });
}

/** Anyone who can see a board may copy it. The copy is theirs, private, and starts without the CRDT history. */
export async function duplicateBoard(userId: string, id: string): Promise<string> {
  return asUser(userId, async (tx) => {
    const [source] = await tx.select().from(boards).where(eq(boards.id, id));
    if (!source) throw notFound("Board");
    const title = `Salinan ${source.title}`.slice(0, 120);
    const graph = parseGraph(source.graphData).graph;
    const [row] = await tx.insert(boards).values({
      ownerId: userId, title, description: source.description, templateType: source.templateType, graphData: graph, yjsStateBase64: stateFromGraph(graph),
    }).returning({ id: boards.id });
    return row!.id;
  });
}

export async function deleteBoard(userId: string, id: string): Promise<void> {
  await asUser(userId, async (tx) => {
    const deleted = await tx.delete(boards).where(eq(boards.id, id)).returning({ id: boards.id });
    if (!deleted.length) throw notFound("Board");
  });
}

export async function setAccessMode(userId: string, id: string, accessMode: AccessMode): Promise<void> {
  await asUser(userId, async (tx) => {
    const updated = await tx.update(boards).set({ accessMode }).where(and(eq(boards.id, id), eq(boards.ownerId, userId))).returning({ id: boards.id });
    if (!updated.length) throw notFound("Board");
  });
}

export type Collaborator = { userId: string; name: string; email: string; role: BoardRole };

/** The owner first, then everyone on the list. Emails are shown only to the owner. */
export async function listCollaborators(userId: string, id: string): Promise<Collaborator[]> {
  return asUser(userId, async (tx) => {
    const [board] = await tx.select({ ownerId: boards.ownerId }).from(boards).where(eq(boards.id, id));
    if (!board) throw notFound("Board");
    const isOwner = board.ownerId === userId;
    const people = await tx
      .select({ userId: boardCollaborators.userId, role: boardCollaborators.role, name: profiles.fullName, email: profiles.email })
      .from(boardCollaborators).innerJoin(profiles, eq(profiles.id, boardCollaborators.userId))
      .where(eq(boardCollaborators.boardId, id)).orderBy(boardCollaborators.createdAt);
    const [owner] = await tx.select({ name: profiles.fullName, email: profiles.email }).from(profiles).where(eq(profiles.id, board.ownerId));
    const list: Collaborator[] = [
      { userId: board.ownerId, name: owner?.name ?? "Pemilik", email: owner?.email ?? "", role: "OWNER" },
      ...people.map((p) => ({ ...p, role: p.role as BoardRole })),
    ];
    return isOwner ? list : list.map((p) => ({ ...p, email: "" }));
  });
}

export async function setCollaboratorRole(userId: string, id: string, collaboratorId: string, role: CollaboratorRole): Promise<void> {
  await asUser(userId, async (tx) => {
    const updated = await tx.update(boardCollaborators).set({ role })
      .where(and(eq(boardCollaborators.boardId, id), eq(boardCollaborators.userId, collaboratorId))).returning({ id: boardCollaborators.id });
    if (!updated.length) throw new AppError(404, "NOT_FOUND", "Orang ini tidak ada di daftar, atau kamu bukan pemilik board.");
  });
}

/** The owner removes someone, or someone removes themselves (leaves the board). */
export async function removeCollaborator(userId: string, id: string, collaboratorId: string): Promise<void> {
  await asUser(userId, async (tx) => {
    const deleted = await tx.delete(boardCollaborators)
      .where(and(eq(boardCollaborators.boardId, id), eq(boardCollaborators.userId, collaboratorId))).returning({ id: boardCollaborators.id });
    if (!deleted.length) throw new AppError(404, "NOT_FOUND", "Orang ini tidak ada di daftar, atau kamu bukan pemilik board.");
  });
}

export type ViewerRole = BoardRole | "GUEST_VIEW" | "GUEST_EDIT";
export type OpenedBoard = {
  id: string;
  title: string;
  description: string | null;
  accessMode: AccessMode;
  ownerId: string;
  ownerName: string;
  graph: Graph;
  graphValid: boolean;
  isDemo: boolean;
  updatedAt: Date;
  role: ViewerRole;
  /** The CRDT document the editor starts from (base64 Yjs update). */
  yjsState: string | null;
  /**
   * Changes whenever the board is rebuilt from scratch (the demo reset deletes and re-inserts it). Browsers keep
   * their offline copy per epoch, and the server refuses saves from an older one, so a rebuilt board never gets the
   * old diagram merged back into it.
   */
  epoch: string;
};

/**
 * Opens /board/[id]. A signed-in visitor joins the collaborator list if the link is public, then reads the board
 * through row-level security. A signed-out visitor can only read a public board, as a guest.
 * Private boards the visitor is not on answer exactly like boards that do not exist.
 */
export async function openBoard(userId: string | null, id: string): Promise<OpenedBoard> {
  const toOpened = (board: typeof boards.$inferSelect, ownerName: string, role: ViewerRole): OpenedBoard => {
    const { graph, valid } = parseGraph(board.graphData);
    return {
      id: board.id, title: board.title, description: board.description, accessMode: board.accessMode, ownerId: board.ownerId,
      ownerName, graph, graphValid: valid, isDemo: board.isDemo, updatedAt: board.updatedAt, role,
      yjsState: board.yjsStateBase64, epoch: board.createdAt.toISOString(),
    };
  };
  // Boards saved before the realtime editor existed get their CRDT document once, on the server. If each browser
  // built its own from graph_data, two first visitors would create competing copies of every node.
  const withState = async (opened: OpenedBoard): Promise<OpenedBoard> => {
    if (opened.yjsState || !opened.graphValid) return opened;
    const state = stateFromGraph(opened.graph);
    const stored = await asServer(async (tx) => {
      await tx.update(boards).set({ yjsStateBase64: state }).where(and(eq(boards.id, opened.id), isNull(boards.yjsStateBase64)));
      const [row] = await tx.select({ state: boards.yjsStateBase64 }).from(boards).where(eq(boards.id, opened.id));
      return row?.state ?? state;
    });
    return { ...opened, yjsState: stored };
  };

  if (userId) {
    const role = await asServer(async (tx) => {
      const rows = await tx.execute<{ role: BoardRole | null }>(sql`select archboard_private.join_board(${id}, ${userId}) as role`);
      return rows[0]?.role ?? null;
    });
    if (!role) throw notFound("Board");
    return asUser(userId, async (tx) => {
      const [row] = await tx.select({ board: boards, ownerName: profiles.fullName }).from(boards)
        .innerJoin(profiles, eq(profiles.id, boards.ownerId)).where(eq(boards.id, id));
      if (!row) throw notFound("Board");
      return toOpened(row.board, row.ownerName, role);
    }).then(withState);
  }

  return asServer(async (tx) => {
    const [row] = await tx.select({ board: boards, ownerName: profiles.fullName }).from(boards)
      .innerJoin(profiles, eq(profiles.id, boards.ownerId))
      .where(and(eq(boards.id, id), ne(boards.accessMode, "PRIVATE")));
    if (!row) throw notFound("Board");
    return toOpened(row.board, row.ownerName, row.board.accessMode === "PUBLIC_EDIT" ? "GUEST_EDIT" : "GUEST_VIEW");
  }).then(withState);
}

export type SaveResult = { savedAt: Date; graphProblem: string | null };

/**
 * Saves an editor's CRDT document. The stored document and the incoming one are merged, never replaced, so two
 * editors saving at once both keep their work. graph_data (the readable copy used by the dashboard and the AI
 * compiler) is rewritten from the merged document when it passes validation; when it does not (two people created
 * tables with the same name at the same moment, say), the document is still saved and the problem is reported.
 * Row-level security decides who may save: for a viewer the locking select finds no row.
 */
export async function saveBoardState(userId: string, id: string, epoch: string, state: string): Promise<SaveResult> {
  return asUser(userId, async (tx) => {
    const [row] = await tx.select({ state: boards.yjsStateBase64, createdAt: boards.createdAt }).from(boards).where(eq(boards.id, id)).for("update");
    if (!row) throw new AppError(403, "READ_ONLY", "Kamu tidak punya izin mengedit board ini.");
    if (row.createdAt.toISOString() !== epoch) throw new AppError(409, "STALE_BOARD", "Board ini baru saja dibuat ulang. Muat ulang halaman untuk membuka versi terbaru.");
    let merged: { state: string; graph: Graph };
    try {
      merged = mergeStates(row.state, state);
    } catch {
      throw new AppError(422, "INVALID_STATE", "Data diagram rusak dan tidak bisa disimpan.");
    }
    if (merged.state.length > 4_000_000) throw new AppError(413, "TOO_LARGE", "Board ini terlalu besar untuk disimpan. Pisahkan sebagian diagram ke board lain.");
    const parsed = graphSchema.safeParse(merged.graph);
    const [saved] = await tx.update(boards)
      .set(parsed.success ? { yjsStateBase64: merged.state, graphData: parsed.data } : { yjsStateBase64: merged.state })
      .where(eq(boards.id, id)).returning({ updatedAt: boards.updatedAt });
    return { savedAt: saved!.updatedAt, graphProblem: parsed.success ? null : (parsed.error.issues[0]?.message ?? "Diagram belum valid.") };
  });
}
