import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { BoardStudioLoader } from "@/components/studio/board-studio-loader";
import { currentUser, ensureProfile } from "@/lib/auth";
import { openBoard, type OpenedBoard } from "@/lib/boards";
import { AppError } from "@/lib/errors";
import { boardId } from "@/lib/validation";

/** Shared by the page and its metadata, so the board is opened (and joined) once per request. */
const load = cache(async (id: string): Promise<{ board: OpenedBoard | null; signedIn: boolean; viewerName: string }> => {
  if (!boardId.safeParse(id).success) return { board: null, signedIn: false, viewerName: "" };
  const user = await currentUser();
  if (user) await ensureProfile(user);
  // Shown next to this visitor's cursor on everyone else's screen.
  const viewerName = user ? (user.name || user.email.split("@")[0] || "Tanpa nama") : "";
  try {
    return { board: await openBoard(user?.id ?? null, id), signedIn: !!user, viewerName };
  } catch (error) {
    if (error instanceof AppError && error.status === 404) return { board: null, signedIn: !!user, viewerName };
    throw error;
  }
});

export async function generateMetadata({ params }: PageProps<"/board/[id]">): Promise<Metadata> {
  const { board } = await load((await params).id);
  return { title: board?.title ?? "Board tidak ditemukan", robots: { index: false } };
}

export default async function BoardPage({ params }: PageProps<"/board/[id]">) {
  const { id } = await params;
  const { board, signedIn, viewerName } = await load(id);
  // A signed-out visitor might simply need to sign in. Same answer whether or not the board exists.
  if (!board && !signedIn) redirect(`/login?next=${encodeURIComponent(`/board/${id}`)}`);
  if (!board) notFound();
  const { id: boardKey, title, ownerName, accessMode, role, graph, graphValid, yjsState, epoch } = board;
  return <BoardStudioLoader board={{ id: boardKey, title, ownerName, accessMode, role, graph, graphValid, yjsState, epoch }} signedIn={signedIn} viewerName={viewerName} />;
}
