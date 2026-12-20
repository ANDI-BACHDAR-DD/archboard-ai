import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { BoardPreview } from "@/components/board-preview";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { ACCESS_INFO, ROLE_LABEL } from "@/lib/access";
import { currentUser, ensureProfile } from "@/lib/auth";
import { openBoard, type OpenedBoard } from "@/lib/boards";
import { AppError } from "@/lib/errors";
import { graphStats } from "@/lib/graph/geometry";
import { KIND_STYLE } from "@/lib/graph/kinds";
import { formatAgo } from "@/lib/utils";
import { boardId } from "@/lib/validation";

/** Shared by the page and its metadata, so the board is opened (and joined) once per request. */
const load = cache(async (id: string): Promise<{ board: OpenedBoard | null; signedIn: boolean }> => {
  if (!boardId.safeParse(id).success) return { board: null, signedIn: false };
  const user = await currentUser();
  if (user) await ensureProfile(user);
  try {
    return { board: await openBoard(user?.id ?? null, id), signedIn: !!user };
  } catch (error) {
    if (error instanceof AppError && error.status === 404) return { board: null, signedIn: !!user };
    throw error;
  }
});

export async function generateMetadata({ params }: PageProps<"/board/[id]">): Promise<Metadata> {
  const { board } = await load((await params).id);
  return { title: board?.title ?? "Board tidak ditemukan", robots: { index: false } };
}

export default async function BoardPage({ params }: PageProps<"/board/[id]">) {
  const { id } = await params;
  const { board, signedIn } = await load(id);
  // A signed-out visitor might simply need to sign in. Same answer whether or not the board exists.
  if (!board && !signedIn) redirect(`/login?next=${encodeURIComponent(`/board/${id}`)}`);
  if (!board) notFound();

  const stats = graphStats(board.graph);
  const components = board.graph.nodes.filter((n) => n.type === "architecture");
  const tables = board.graph.nodes.filter((n) => n.type === "erdTable");
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b bg-paper">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3">
          <Logo href={signedIn ? "/dashboard" : "/"} className="text-lg" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-semibold">{board.title}</h1>
            <p className="text-sm text-muted">
              Milik {board.ownerName}. {ACCESS_INFO[board.accessMode].label}. Kamu: {ROLE_LABEL[board.role]}. Diubah {formatAgo(board.updatedAt)}.
            </p>
          </div>
          {signedIn
            ? <Button asChild size="sm" variant="outline"><Link href="/dashboard"><ArrowLeft aria-hidden />Dashboard</Link></Button>
            : <Button asChild size="sm"><Link href={`/login?next=${encodeURIComponent(`/board/${board.id}`)}`}>Masuk untuk ikut mengedit</Link></Button>}
        </div>
      </header>

      <main className="grid flex-1 lg:grid-cols-[1fr_22rem]">
        <section aria-label="Diagram" className="relative min-h-[60vh] border-b lg:border-r lg:border-b-0">
          <BoardPreview graph={board.graph} title={board.title} detail className="absolute inset-0 h-full w-full" />
          {!board.graphValid && (
            <p role="alert" className="absolute top-4 left-4 rounded-md bg-fail-soft px-3 py-2 text-sm text-fail">Isi board ini rusak dan tidak bisa ditampilkan.</p>
          )}
        </section>

        <aside className="space-y-6 overflow-y-auto bg-paper p-5 lg:max-h-[calc(100dvh-4.5rem)]">
          {board.description && <p className="text-muted">{board.description}</p>}
          <dl className="grid grid-cols-2 gap-3">
            {[["Komponen", stats.components], ["Tabel", stats.tables], ["Garis", stats.connections], ["Catatan", stats.notes]].map(([label, value]) => (
              <div key={label} className="rounded-lg border px-3 py-2">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className="num text-2xl font-semibold">{value}</dd>
              </div>
            ))}
          </dl>

          {components.length > 0 && (
            <section>
              <h2 className="font-semibold">Komponen arsitektur</h2>
              <ul className="mt-2 space-y-1.5">
                {components.map((n) => (
                  <li key={n.id} className="flex items-baseline gap-2 text-sm">
                    <span className="size-2.5 shrink-0 translate-y-[-1px] rounded-sm" style={{ background: KIND_STYLE[n.data.kind].color }} aria-hidden />
                    <span><span className="font-medium">{n.data.label}</span> <span className="text-muted">({KIND_STYLE[n.data.kind].label})</span></span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {tables.length > 0 && (
            <section>
              <h2 className="font-semibold">Tabel</h2>
              <div className="mt-2 space-y-3">
                {tables.map((t) => (
                  <details key={t.id} className="rounded-lg border">
                    <summary className="px-3 py-2 font-code text-sm font-semibold">{t.data.name} <span className="font-sans font-normal text-muted">({t.data.columns.length} kolom)</span></summary>
                    <table className="w-full border-t text-sm">
                      <tbody>
                        {t.data.columns.map((c) => (
                          <tr key={c.id} className="border-b last:border-0">
                            <td className="px-3 py-1.5 font-code">{c.name}</td>
                            <td className="px-3 py-1.5 font-code text-muted">{c.type}</td>
                            <td className="px-3 py-1.5 text-right text-xs text-muted">{[c.pk && "PK", c.fk && "FK", c.unique && !c.pk && "UNIQUE", c.notNull && !c.pk && "NOT NULL"].filter(Boolean).join(" ")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </details>
                ))}
              </div>
            </section>
          )}
        </aside>
      </main>
    </div>
  );
}
