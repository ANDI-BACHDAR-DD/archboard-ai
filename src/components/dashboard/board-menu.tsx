"use client";

import { Copy, LogOut, MoreHorizontal, Pencil, Share2, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { AlertDialog, DropdownMenu } from "radix-ui";
import { useState, useTransition } from "react";
import { deleteBoardAction, duplicateBoardAction, leaveBoardAction, renameBoardAction } from "@/app/dashboard/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/field";
import type { AccessMode, BoardRole } from "@/lib/db/schema";
import { ShareDialog } from "./share-dialog";

type Board = { id: string; title: string; description: string | null; accessMode: AccessMode; role: BoardRole };
type Open = "rename" | "share" | "delete" | "leave" | null;

const itemClass = "flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2 text-sm outline-none data-[highlighted]:bg-board [&_svg]:size-4";

export function BoardMenu({ board }: { board: Board }) {
  const router = useRouter();
  const [open, setOpen] = useState<Open>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const isOwner = board.role === "OWNER";

  const duplicate = () => start(async () => {
    const result = await duplicateBoardAction(board.id);
    if (result.ok) router.push(`/board/${result.data.id}`);
    else setProblem(result.message);
  });

  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button variant="ghost" size="icon" aria-label={`Menu untuk ${board.title}`} disabled={pending}><MoreHorizontal aria-hidden /></Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content align="end" sideOffset={4} className="z-30 min-w-48 rounded-lg border bg-paper p-1 shadow-lg">
            {isOwner && <DropdownMenu.Item className={itemClass} onSelect={() => setOpen("rename")}><Pencil aria-hidden />Ubah judul</DropdownMenu.Item>}
            {isOwner && <DropdownMenu.Item className={itemClass} onSelect={() => setOpen("share")}><Share2 aria-hidden />Bagikan</DropdownMenu.Item>}
            <DropdownMenu.Item className={itemClass} onSelect={duplicate}><Copy aria-hidden />Duplikat</DropdownMenu.Item>
            <DropdownMenu.Separator className="my-1 h-px bg-line" />
            {isOwner
              ? <DropdownMenu.Item className={`${itemClass} text-fail`} onSelect={() => setOpen("delete")}><Trash2 aria-hidden />Hapus</DropdownMenu.Item>
              : <DropdownMenu.Item className={`${itemClass} text-fail`} onSelect={() => setOpen("leave")}><LogOut aria-hidden />Keluar dari board</DropdownMenu.Item>}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      {problem && <p role="alert" className="mt-2 text-sm text-fail">{problem}</p>}
      {open === "rename" && <RenameDialog board={board} onClose={() => setOpen(null)} />}
      {open === "share" && <ShareDialog boardId={board.id} title={board.title} accessMode={board.accessMode} onClose={() => setOpen(null)} />}
      {(open === "delete" || open === "leave") && (
        <ConfirmDialog
          title={open === "delete" ? `Hapus ${board.title}?` : `Keluar dari ${board.title}?`}
          description={open === "delete"
            ? "Board, daftar kolaborator, dan hasil AI-nya ikut terhapus. Ini tidak bisa dibatalkan."
            : "Board ini hilang dari dashboard-mu. Kamu bisa bergabung lagi kalau pemiliknya membagikan tautannya."}
          action={open === "delete" ? "Hapus board" : "Keluar"}
          run={() => (open === "delete" ? deleteBoardAction(board.id) : leaveBoardAction(board.id))}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function RenameDialog({ board, onClose }: { board: Board; onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState(board.title);
  const [description, setDescription] = useState(board.description ?? "");
  const [error, setError] = useState<{ message: string; fields?: Record<string, string> } | null>(null);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    const result = await renameBoardAction({ id: board.id, title, description });
    if (!result.ok) return setError(result);
    onClose();
    router.refresh();
  });
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()} title="Ubah judul">
      <form className="space-y-4" noValidate onSubmit={(e) => { e.preventDefault(); if (!pending) save(); }}>
        <Field id="rename-title" label="Judul" error={error?.fields?.title}>{(p) => <Input value={title} onChange={(e) => setTitle(e.target.value)} {...p} />}</Field>
        <Field id="rename-description" label="Deskripsi" hint="Opsional. Tampil di bawah judul board." error={error?.fields?.description}>
          {(p) => <Textarea value={description} onChange={(e) => setDescription(e.target.value)} className="min-h-24" {...p} />}
        </Field>
        {error && !error.fields && <FormMessage>{error.message}</FormMessage>}
        <div className="flex justify-end gap-3">
          <DialogClose asChild><Button type="button" variant="outline">Batal</Button></DialogClose>
          <Button type="submit" disabled={pending}>Simpan</Button>
        </div>
      </form>
    </Dialog>
  );
}

function ConfirmDialog({ title, description, action, run, onClose }: {
  title: string; description: string; action: string; run: () => Promise<{ ok: boolean; message?: string }>; onClose: () => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const confirm = () => start(async () => {
    const result = await run();
    if (!result.ok) return setError(result.message ?? "Gagal. Coba lagi.");
    onClose();
    router.refresh();
  });
  return (
    <AlertDialog.Root open onOpenChange={(next) => !next && onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-40 bg-ink/50" />
        <AlertDialog.Content className="fixed top-1/2 left-1/2 z-50 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-lg bg-paper p-6">
          <AlertDialog.Title className="text-xl font-semibold">{title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-muted">{description}</AlertDialog.Description>
          {error && <div className="mt-4"><FormMessage>{error}</FormMessage></div>}
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <AlertDialog.Cancel asChild><Button variant="outline">Batal</Button></AlertDialog.Cancel>
            <Button variant="danger" disabled={pending} onClick={confirm}>{action}</Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
