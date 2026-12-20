"use client";

import { LoaderCircle, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createBoardAction } from "@/app/dashboard/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose } from "@/components/ui/dialog";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { TEMPLATE_INFO, TEMPLATES, type TemplateType } from "@/lib/graph/templates";
import { cn } from "@/lib/utils";

export function NewBoardDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [template, setTemplate] = useState<TemplateType>("ARCHITECTURE");
  const [error, setError] = useState<{ message: string; fields?: Record<string, string> } | null>(null);
  const [pending, start] = useTransition();

  const submit = () => start(async () => {
    const result = await createBoardAction({ title, templateType: template });
    if (!result.ok) return setError(result);
    setOpen(false);
    router.push(`/board/${result.data.id}`);
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => { setOpen(next); if (next) { setTitle(""); setTemplate("ARCHITECTURE"); setError(null); } }}
      trigger={<Button><Plus aria-hidden />Board baru</Button>}
      title="Board baru"
    >
      <form className="space-y-5" noValidate onSubmit={(e) => { e.preventDefault(); if (!pending) submit(); }}>
        <Field id="board-title" label="Judul" error={error?.fields?.title}>
          {(p) => <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Misalnya: Arsitektur layanan pembayaran" autoFocus {...p} />}
        </Field>
        <fieldset>
          <legend className="font-medium">Mulai dari</legend>
          <div className="mt-2 grid gap-2">
            {TEMPLATES.map((t) => (
              <label key={t} className={cn("flex cursor-pointer gap-3 rounded-lg border p-3.5 has-[:checked]:border-marker has-[:checked]:bg-marker-soft/50 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-peer-2")}>
                <input type="radio" name="template" value={t} checked={template === t} onChange={() => setTemplate(t)} className="mt-1 accent-marker" />
                <span>
                  <span className="block font-medium">{TEMPLATE_INFO[t].label}</span>
                  <span className="block text-sm text-muted">{TEMPLATE_INFO[t].summary}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {error && !error.fields && <FormMessage>{error.message}</FormMessage>}
        <div className="flex justify-end gap-3">
          <DialogClose asChild><Button type="button" variant="outline">Batal</Button></DialogClose>
          <Button type="submit" disabled={pending}>{pending && <LoaderCircle className="animate-spin" aria-hidden />}Buat board</Button>
        </div>
      </form>
    </Dialog>
  );
}
