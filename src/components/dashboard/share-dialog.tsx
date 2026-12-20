"use client";

import { Check, Link2, LoaderCircle, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { listCollaboratorsAction, removeCollaboratorAction, setAccessAction, setCollaboratorRoleAction } from "@/app/dashboard/actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormMessage, Select } from "@/components/ui/field";
import { ACCESS_INFO, ROLE_LABEL } from "@/lib/access";
import type { Collaborator } from "@/lib/boards";
import type { AccessMode, CollaboratorRole } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import { ACCESS_MODES } from "@/lib/validation";

/** Who may open the board, the link to send, and the people who already joined. Owner only. */
export function ShareDialog({ boardId, title, accessMode, onClose }: { boardId: string; title: string; accessMode: AccessMode; onClose: () => void }) {
  const router = useRouter();
  const [mode, setMode] = useState(accessMode);
  const [people, setPeople] = useState<Collaborator[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    listCollaboratorsAction(boardId).then((result) => {
      if (!live) return;
      if (result.ok) setPeople(result.data);
      else setError(result.message);
    });
    return () => { live = false; };
  }, [boardId]);

  const run = (work: () => Promise<{ ok: true } | { ok: false; message: string }>, after?: () => void) => start(async () => {
    const result = await work();
    if (!result.ok) return setError(result.message);
    setError(null);
    after?.();
    router.refresh();
  });

  const changeMode = (next: AccessMode) => {
    const previous = mode;
    setMode(next);
    run(async () => {
      const result = await setAccessAction({ id: boardId, accessMode: next });
      if (!result.ok) setMode(previous);
      return result.ok ? { ok: true } : result;
    });
  };
  const changeRole = (userId: string, role: CollaboratorRole) =>
    run(async () => {
      const result = await setCollaboratorRoleAction({ boardId, userId, role });
      return result.ok ? { ok: true } : result;
    }, () => setPeople((list) => list?.map((p) => (p.userId === userId ? { ...p, role } : p)) ?? null));
  const remove = (userId: string) =>
    run(async () => {
      const result = await removeCollaboratorAction({ boardId, userId });
      return result.ok ? { ok: true } : result;
    }, () => setPeople((list) => list?.filter((p) => p.userId !== userId) ?? null));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/board/${boardId}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Tautan tidak bisa disalin otomatis. Salin dari alamat board di browser.");
    }
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()} title={`Bagikan ${title}`}>
      <fieldset disabled={pending}>
        <legend className="font-medium">Siapa yang boleh membuka</legend>
        <div className="mt-2 grid gap-2">
          {ACCESS_MODES.map((m) => (
            <label key={m} className="flex cursor-pointer gap-3 rounded-lg border p-3.5 has-[:checked]:border-marker has-[:checked]:bg-marker-soft/50">
              <input type="radio" name="access" value={m} checked={mode === m} onChange={() => changeMode(m)} className="mt-1 accent-marker" />
              <span>
                <span className="block font-medium">{ACCESS_INFO[m].label}</span>
                <span className="block text-sm text-muted">{ACCESS_INFO[m].summary}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Button variant="outline" className="mt-4 w-full" onClick={copy}>
        {copied ? <><Check aria-hidden />Tautan disalin</> : <><Link2 aria-hidden />Salin tautan board</>}
      </Button>
      {mode !== "PRIVATE" && <p className="mt-2 text-sm text-muted">Orang yang membuka tautan saat sudah masuk akan muncul di daftar di bawah.</p>}

      <h3 className="mt-6 font-medium">Orang di board ini</h3>
      {people === null && !error && <p className="mt-2 flex items-center gap-2 text-sm text-muted"><LoaderCircle className="size-4 animate-spin" aria-hidden />Memuat daftar</p>}
      {people && (
        <ul className="mt-2 divide-y rounded-lg border">
          {people.map((p) => (
            <li key={p.userId} className="flex items-center gap-3 px-3.5 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{p.name}</span>
                {p.email && <span className="block truncate text-sm text-muted">{p.email}</span>}
              </span>
              {p.role === "OWNER" ? (
                <span className="text-sm text-muted">{ROLE_LABEL.OWNER}</span>
              ) : (
                <>
                  <Select aria-label={`Peran ${p.name}`} value={p.role} onChange={(e) => changeRole(p.userId, e.target.value as CollaboratorRole)} className={cn("h-9 w-auto text-sm")} disabled={pending}>
                    <option value="EDITOR">{ROLE_LABEL.EDITOR}</option>
                    <option value="VIEWER">{ROLE_LABEL.VIEWER}</option>
                  </Select>
                  <Button variant="ghost" size="icon" aria-label={`Hapus ${p.name} dari board`} onClick={() => remove(p.userId)} disabled={pending}><X aria-hidden /></Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {people?.length === 1 && <p className="mt-2 text-sm text-muted">Belum ada orang lain. Bagikan tautannya untuk mengundang.</p>}
      {mode !== "PRIVATE" && people && people.length > 1 && <p className="mt-2 text-sm text-muted">Mengubah akses tautan tidak mengeluarkan orang yang sudah bergabung. Hapus mereka dari daftar kalau perlu.</p>}
      {error && <div className="mt-4"><FormMessage>{error}</FormMessage></div>}
    </Dialog>
  );
}
