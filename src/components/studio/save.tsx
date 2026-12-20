"use client";

import { AlertCircle, CloudCheck, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveGraphAction } from "@/app/board/[id]/actions";
import { fromFlow, type AppEdge, type AppNode } from "@/lib/graph/flow";

/** How long the editor waits after the last change before saving, so a drag or a word is one save, not hundreds. */
export const SAVE_DELAY_MS = 2500;

export type SaveState = { state: "saved" | "pending" | "saving" } | { state: "error"; message: string };

/**
 * Saves the diagram 2.5 seconds after the last change. Only the stored shape is compared, so selecting, hovering or
 * React Flow measuring a node never triggers a save. Phase 3 replaces this with the Yjs document.
 */
export function useAutoSave(boardId: string, enabled: boolean, nodes: AppNode[], edges: AppEdge[]) {
  const serialized = useMemo(() => JSON.stringify(fromFlow(nodes, edges)), [nodes, edges]);
  const saved = useRef(serialized);
  const [status, setStatus] = useState<SaveState>({ state: "saved" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || serialized === saved.current) return;
    setStatus({ state: "pending" });
    const timer = setTimeout(async () => {
      setStatus({ state: "saving" });
      try {
        const result = await saveGraphAction(boardId, JSON.parse(serialized));
        if (result.ok) {
          saved.current = serialized;
          setStatus({ state: "saved" });
        } else {
          setStatus({ state: "error", message: result.message });
        }
      } catch {
        setStatus({ state: "error", message: "Koneksi terputus. Perubahan belum tersimpan." });
      }
    }, attempt ? 0 : SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [boardId, enabled, serialized, attempt]);

  // Closing the tab with unsaved changes asks first.
  const unsaved = status.state !== "saved";
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { status, retry };
}

export function SaveStatus({ status, onRetry }: { status: SaveState; onRetry: () => void }) {
  if (status.state === "error") {
    return (
      <p role="alert" className="flex max-w-md items-center gap-1.5 text-sm text-fail">
        <AlertCircle className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 truncate" title={status.message}>Belum tersimpan: {status.message}</span>
        <button type="button" onClick={onRetry} className="shrink-0 font-medium underline underline-offset-2">Coba lagi</button>
      </p>
    );
  }
  const saving = status.state !== "saved";
  return (
    <p role="status" className="flex items-center gap-1.5 text-sm text-muted">
      {saving ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <CloudCheck className="size-4 text-marker" aria-hidden />}
      {status.state === "saved" ? "Tersimpan" : status.state === "saving" ? "Menyimpan" : "Ada perubahan"}
    </p>
  );
}
