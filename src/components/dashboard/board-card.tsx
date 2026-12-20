import { Globe, Lock, Users } from "lucide-react";
import Link from "next/link";
import { BoardPreview } from "@/components/board-preview";
import { ACCESS_INFO, ROLE_LABEL } from "@/lib/access";
import type { BoardSummary } from "@/lib/boards";
import { graphStats } from "@/lib/graph/geometry";
import { formatAgo } from "@/lib/utils";
import { BoardMenu } from "./board-menu";

export function BoardCard({ board }: { board: BoardSummary }) {
  const stats = graphStats(board.graph);
  const counts = [stats.components && `${stats.components} komponen`, stats.tables && `${stats.tables} tabel`].filter(Boolean).join(", ") || "Kosong";
  const AccessIcon = board.accessMode === "PRIVATE" ? Lock : board.accessMode === "PUBLIC_EDIT" ? Users : Globe;
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border bg-paper transition-colors hover:border-[#9aa6b2]">
      <Link href={`/board/${board.id}`} className="block border-b focus-visible:outline-offset-[-3px]" aria-label={`Buka ${board.title}`}>
        <BoardPreview graph={board.graph} title={board.title} className="aspect-[16/9] w-full" />
      </Link>
      <div className="flex items-start gap-2 p-4">
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold"><Link href={`/board/${board.id}`} className="hover:underline">{board.title}</Link></h3>
          <p className="mt-1 text-sm text-muted">{counts}. Diubah {formatAgo(board.updatedAt)}.</p>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-muted">
            <AccessIcon className="size-3.5" aria-hidden />
            {board.role === "OWNER" ? ACCESS_INFO[board.accessMode].label : `${ROLE_LABEL[board.role]}, milik ${board.ownerName}`}
          </p>
        </div>
        <BoardMenu board={board} />
      </div>
    </article>
  );
}
