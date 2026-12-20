import type { Metadata } from "next";
import { AppHeader } from "@/components/app-header";
import { BoardCard } from "@/components/dashboard/board-card";
import { NewBoardDialog } from "@/components/dashboard/new-board-dialog";
import { requireMember } from "@/lib/auth";
import { listBoards } from "@/lib/boards";

export const metadata: Metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const { user, profile } = await requireMember();
  const { own, shared } = await listBoards(user.id);
  return (
    <>
      <AppHeader user={user} name={profile.fullName} />
      <main className="mx-auto max-w-6xl px-5 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Board milikmu</h1>
            <p className="mt-1 text-muted">{own.length ? `${own.length} board, yang terakhir diubah di depan.` : "Belum ada board."}</p>
          </div>
          <NewBoardDialog />
        </div>

        {own.length ? (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{own.map((b) => <BoardCard key={b.id} board={b} />)}</div>
        ) : (
          <div className="mt-6 rounded-xl border border-dashed bg-paper p-8 text-center">
            <p className="font-medium">Buat board pertamamu.</p>
            <p className="mt-1 text-muted">Pilih template arsitektur atau ERD supaya kanvasnya tidak mulai dari kosong.</p>
          </div>
        )}

        <h2 className="mt-12 text-2xl font-semibold tracking-tight">Dibagikan kepadamu</h2>
        {shared.length ? (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{shared.map((b) => <BoardCard key={b.id} board={b} />)}</div>
        ) : (
          <p className="mt-2 text-muted">Board dari orang lain muncul di sini setelah kamu membuka tautannya sambil masuk.</p>
        )}
      </main>
    </>
  );
}
