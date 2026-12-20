"use client";

import { SquareDashed, StickyNote, Table2 } from "lucide-react";
import type { DragEvent } from "react";
import { KIND_STYLE } from "@/lib/graph/kinds";
import { ARCHITECTURE_KINDS } from "@/lib/graph/schema";
import { DRAG_TYPE, type PaletteItem } from "./factory";
import { KIND_ICON } from "./kinds";

const OTHERS = [
  { item: { type: "erdTable" } as const, label: "Tabel ERD", Icon: Table2 },
  { item: { type: "sticky" } as const, label: "Catatan", Icon: StickyNote },
  { item: { type: "section" } as const, label: "Area", Icon: SquareDashed },
];

/** Click to add in the middle of the view, or drag onto the canvas to place it exactly. */
export function Palette({ onAdd }: { onAdd: (item: PaletteItem) => void }) {
  const drag = (item: PaletteItem) => (e: DragEvent) => {
    e.dataTransfer.setData(DRAG_TYPE, JSON.stringify(item));
    e.dataTransfer.effectAllowed = "copy";
  };
  const button = "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm hover:bg-board active:cursor-grabbing";
  return (
    <nav aria-label="Tambah elemen" className="space-y-5">
      <section>
        <h2 className="px-2.5 text-xs font-semibold text-muted">Komponen arsitektur</h2>
        <ul className="mt-1">
          {ARCHITECTURE_KINDS.map((kind) => {
            const Icon = KIND_ICON[kind];
            return (
              <li key={kind}>
                <button type="button" draggable onDragStart={drag({ type: "architecture", kind })} onClick={() => onAdd({ type: "architecture", kind })} className={button}>
                  <Icon className="size-4 shrink-0" style={{ color: KIND_STYLE[kind].color }} aria-hidden />{KIND_STYLE[kind].label}
                </button>
              </li>
            );
          })}
        </ul>
      </section>
      <section>
        <h2 className="px-2.5 text-xs font-semibold text-muted">Database dan catatan</h2>
        <ul className="mt-1">
          {OTHERS.map(({ item, label, Icon }) => (
            <li key={label}>
              <button type="button" draggable onDragStart={drag(item)} onClick={() => onAdd(item)} className={button}>
                <Icon className="size-4 shrink-0 text-muted" aria-hidden />{label}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <p className="px-2.5 text-xs leading-relaxed text-muted">
        Tarik dari titik di tepi komponen ke komponen lain untuk membuat alur. Tarik dari baris kolom ke kolom tabel lain untuk membuat relasi.
      </p>
    </nav>
  );
}
