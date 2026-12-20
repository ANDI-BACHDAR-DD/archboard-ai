"use client";

import { AlertTriangle, Check, Copy, Download, LoaderCircle, RefreshCw, Sparkles, X } from "lucide-react";
import { Dialog, Tabs } from "radix-ui";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CompileResult, CompileTarget, Review } from "@/lib/ai/compile";
import { CATEGORY_LABEL, reviewToMarkdown, SEVERITY_LABEL, TARGET_FILE } from "@/lib/ai/labels";
import { extractSemantic } from "@/lib/ai/semantic";
import { fromFlow, type AppEdge, type AppNode } from "@/lib/graph/flow";
import type { ApiResult } from "@/lib/http";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { CodeView } from "./code-view";

type TabSpec = { target: CompileTarget; label: string; needs: "tables" | "components" | "any"; intro: string; empty: string; action: string };

const TABS: TabSpec[] = [
  { target: "POSTGRES_SQL", label: "PostgreSQL", needs: "tables", action: "Buat schema.sql", intro: "Mengubah tabel ERD di board jadi CREATE TABLE lengkap dengan primary key, foreign key, dan indeks.", empty: "Board ini belum punya tabel ERD. Tambahkan tabel dari palet dulu." },
  { target: "DRIZZLE_TS", label: "Drizzle", needs: "tables", action: "Buat schema.ts", intro: "Mengubah tabel ERD jadi definisi Drizzle ORM bertipe aman, beserta relasinya.", empty: "Board ini belum punya tabel ERD. Tambahkan tabel dari palet dulu." },
  { target: "DOCKER_COMPOSE", label: "Docker", needs: "components", action: "Buat docker-compose.yml", intro: "Mengubah komponen arsitektur dan garis alirnya jadi service, jaringan, volume, dan urutan start.", empty: "Board ini belum punya komponen arsitektur. Tambahkan komponen dari palet dulu." },
  { target: "ARCH_REVIEW", label: "Tinjauan", needs: "any", action: "Tinjau arsitektur", intro: "Mencari titik gagal tunggal, cache atau antrean yang belum ada, dan indeks yang kurang.", empty: "Board masih kosong, belum ada yang bisa ditinjau." },
];

type Stored = { result: CompileResult; fingerprint: string };

async function requestCompile(boardId: string, target: CompileTarget, graph: ReturnType<typeof fromFlow>): Promise<CompileResult> {
  let response: Response;
  try {
    response = await fetch("/api/ai/compile", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ boardId, target, graph }), signal: AbortSignal.timeout(58_000),
    });
  } catch {
    throw new Error("Tidak ada koneksi, atau AI terlalu lama menjawab. Periksa jaringanmu lalu coba lagi.");
  }
  const body = (await response.json().catch(() => null)) as ApiResult<CompileResult> | null;
  if (!body) throw new Error("Jawaban server tidak bisa dibaca. Coba lagi.");
  if (body.ok) return body.data;
  const detail = body.error.fields ? Object.values(body.error.fields)[0] : undefined;
  throw new Error(detail ? `${body.error.message} ${detail}` : body.error.message);
}

export function CompilerDrawer({ boardId, boardTitle, nodes, edges }: { boardId: string; boardTitle: string; nodes: AppNode[]; edges: AppEdge[] }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<CompileTarget>("POSTGRES_SQL");
  const [stored, setStored] = useState<Partial<Record<CompileTarget, Stored>>>({});
  const [running, setRunning] = useState<CompileTarget | null>(null);
  const [errors, setErrors] = useState<Partial<Record<CompileTarget, string>>>({});
  const alive = useRef(true);
  // Reset on mount too: React's dev mode mounts, unmounts and mounts again, and the flag must end up true.
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  // Only worked out while the drawer is open: dragging a box on a closed drawer should cost nothing.
  const current = useMemo(() => {
    if (!open) return null;
    const graph = fromFlow(nodes, edges);
    const semantic = extractSemantic(graph);
    return { graph, tables: semantic.database.tables.length, components: semantic.architecture.components.length, fingerprint: JSON.stringify(semantic) };
  }, [open, nodes, edges]);

  async function generate(target: CompileTarget) {
    if (!current || running) return;
    const { graph, fingerprint } = current;
    setRunning(target);
    setErrors((e) => ({ ...e, [target]: undefined }));
    try {
      const result = await requestCompile(boardId, target, graph);
      if (alive.current) setStored((s) => ({ ...s, [target]: { result, fingerprint } }));
    } catch (error) {
      if (alive.current) setErrors((e) => ({ ...e, [target]: error instanceof Error ? error.message : "Gagal membuat hasil. Coba lagi." }));
    } finally {
      if (alive.current) setRunning(null);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen} modal={false}>
      <Dialog.Trigger asChild>
        <Button variant="outline" size="sm" title="Ubah diagram jadi SQL, Drizzle, atau Docker Compose dengan AI">
          <Sparkles aria-hidden /><span className="hidden md:inline">Kompilasi AI</span>
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Content
          // Not modal: the canvas stays usable beside the drawer, so a change on the board can be compiled again right away.
          onInteractOutside={(e) => e.preventDefault()}
          className="fixed inset-y-0 right-0 z-40 flex w-[min(42rem,100vw)] flex-col border-l bg-paper shadow-2xl"
        >
          <header className="flex items-start gap-3 border-b px-5 py-4">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-xl font-semibold">Kompilasi AI</Dialog.Title>
              <Dialog.Description className="mt-0.5 text-sm text-muted">Diagram dikirim ke Gemini tanpa koordinatnya. Hasilnya diperiksa dulu terhadap diagram sebelum ditampilkan.</Dialog.Description>
            </div>
            <Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Tutup"><X aria-hidden /></Button></Dialog.Close>
          </header>

          <Tabs.Root value={tab} onValueChange={(v) => setTab(v as CompileTarget)} className="flex min-h-0 flex-1 flex-col">
            <Tabs.List aria-label="Hasil kompilasi" className="flex gap-1 overflow-x-auto border-b px-3">
              {TABS.map((t) => (
                <Tabs.Trigger key={t.target} value={t.target}
                  className="relative flex shrink-0 items-center gap-1.5 px-3 py-3 text-sm font-semibold text-muted outline-offset-[-3px] data-[state=active]:text-ink data-[state=active]:after:absolute data-[state=active]:after:inset-x-2 data-[state=active]:after:bottom-0 data-[state=active]:after:h-0.5 data-[state=active]:after:bg-marker">
                  {t.label}
                  {stored[t.target] && <Check className="size-3.5 text-marker" aria-label="Sudah dibuat" />}
                </Tabs.Trigger>
              ))}
            </Tabs.List>

            {TABS.map((t) => {
              const entry = stored[t.target];
              const count = t.needs === "tables" ? current?.tables : t.needs === "components" ? current?.components : (current?.tables ?? 0) + (current?.components ?? 0);
              const stale = !!entry && !!current && entry.fingerprint !== current.fingerprint;
              const busy = running === t.target;
              const error = errors[t.target];
              return (
                <Tabs.Content key={t.target} value={t.target} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
                  {count === 0 ? (
                    <p className="rounded-lg bg-board px-4 py-3 text-sm">{t.empty}</p>
                  ) : (
                    <>
                      {!entry && <p className="text-muted">{t.intro}</p>}
                      {stale && (
                        <p role="status" className="flex items-start gap-2 rounded-lg bg-note px-4 py-3 text-sm">
                          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                          <span>Diagram sudah berubah sejak hasil ini dibuat. Buat ulang supaya sesuai.</span>
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" variant={entry ? "outline" : "default"} disabled={!!running} onClick={() => void generate(t.target)}>
                          {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : entry ? <RefreshCw aria-hidden /> : <Sparkles aria-hidden />}
                          {busy ? "AI sedang bekerja" : entry ? "Buat ulang" : t.action}
                        </Button>
                        {entry && <Exports result={entry.result} title={boardTitle} />}
                      </div>
                      {busy && <p role="status" className="text-sm text-muted">Biasanya 5 sampai 25 detik. Kamu tetap bisa mengedit board selama menunggu.</p>}
                      {error && <p role="alert" className="rounded-lg bg-fail-soft px-4 py-3 text-sm text-fail">{error}</p>}
                      {entry && <Output result={entry.result} />}
                    </>
                  )}
                </Tabs.Content>
              );
            })}
          </Tabs.Root>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Exports({ result, title }: { result: CompileResult; title: string }) {
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  const text = result.target === "ARCH_REVIEW" ? reviewToMarkdown(title, result.review) : result.code;
  const filename = TARGET_FILE[result.target];
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: filename });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => void copy()}>{copied === "ok" ? <Check aria-hidden /> : <Copy aria-hidden />}{copied === "ok" ? "Tersalin" : "Salin"}</Button>
      <Button size="sm" variant="outline" onClick={download}><Download aria-hidden />Unduh {filename}</Button>
      <span role="status" className="text-sm text-fail">{copied === "fail" ? "Browser menolak menyalin. Pilih teksnya lalu salin manual." : ""}</span>
    </>
  );
}

function Output({ result }: { result: CompileResult }) {
  return (
    <div className="space-y-4">
      {result.warnings.length > 0 && (
        <div role="alert" className="rounded-lg border border-[#b26a00] bg-note/60 px-4 py-3 text-sm">
          <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4" aria-hidden />AI belum sepenuhnya sesuai dengan diagram</p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5">{result.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
          <p className="mt-1.5">Periksa bagian itu sebelum memakai hasilnya, atau buat ulang.</p>
        </div>
      )}
      {result.target === "ARCH_REVIEW" ? <ReviewView review={result.review} /> : (
        <>
          <CodeView code={result.code} language={result.language} label={`Isi ${result.filename}`} />
          {result.notes.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold">Catatan dari AI</h3>
              <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-muted">{result.notes.map((n) => <li key={n}>{n}</li>)}</ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

const SEVERITY_STYLE = { HIGH: "bg-fail-soft text-fail", MEDIUM: "bg-note text-[#6b4200]", LOW: "bg-board text-ink" } as const;

function ReviewView({ review }: { review: Review }) {
  return (
    <div className="space-y-5">
      <p>{review.summary}</p>
      {review.findings.length === 0 ? <p className="rounded-lg bg-marker-soft px-4 py-3 text-sm text-marker-dark">Tidak ada temuan. Diagram ini tidak menunjukkan masalah yang jelas.</p> : (
        <ol className="space-y-3">
          {review.findings.map((f) => (
            <li key={f.title} className="rounded-lg border p-4">
              <p className="flex flex-wrap items-center gap-2">
                <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", SEVERITY_STYLE[f.severity])}>{SEVERITY_LABEL[f.severity]}</span>
                <span className="text-sm text-muted">{CATEGORY_LABEL[f.category]}</span>
              </p>
              <h3 className="mt-1.5 font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm">{f.detail}</p>
              <p className="mt-2 text-sm"><span className="font-semibold">Saran: </span>{f.recommendation}</p>
              {f.components.length > 0 && (
                <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Komponen terkait">
                  {f.components.map((c) => <li key={c} className="font-code rounded bg-board px-2 py-0.5 text-xs">{c}</li>)}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
      {review.strengths.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold">Yang sudah baik</h3>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-muted">{review.strengths.map((s) => <li key={s}>{s}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
