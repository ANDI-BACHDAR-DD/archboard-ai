"use client";

import { Handle, Position, useUpdateNodeInternals, type NodeProps } from "@xyflow/react";
import { KeyRound, Plus, X } from "lucide-react";
import { Popover } from "radix-ui";
import { useEffect } from "react";
import { columnHandle, toIdentifier, type TableFlowNode } from "@/lib/graph/flow";
import { NODE_SIZE } from "@/lib/graph/geometry";
import { COLUMN_TYPES, LIMITS, type Column } from "@/lib/graph/schema";
import { cn } from "@/lib/utils";
import { useNodeData, useStudio } from "../context";

const FLAGS = [
  { key: "pk", short: "PK", label: "Primary key" },
  { key: "fk", short: "FK", label: "Foreign key" },
  { key: "unique", short: "UQ", label: "Unique" },
  { key: "notNull", short: "NN", label: "Not null" },
] as const;

const flagText = (c: Column) => [c.pk && "PK", c.fk && "FK", c.unique && !c.pk && "UQ", c.notNull && !c.pk && "NN"].filter(Boolean).join(" ");

export function TableNodeView({ id, data, selected }: NodeProps<TableFlowNode>) {
  const { editable, setEdges } = useStudio();
  const update = useNodeData<TableFlowNode>(id);
  const updateInternals = useUpdateNodeInternals();
  // Adding or removing a row moves the handles below it; React Flow has to measure them again.
  const columnKey = data.columns.map((c) => c.id).join();
  useEffect(() => updateInternals(id), [columnKey, id, updateInternals]);

  const setColumn = (columnId: string, change: Partial<Column>) =>
    update((d) => ({
      ...d,
      columns: d.columns.map((c) => {
        if (c.id !== columnId) return c;
        const next = { ...c, ...change };
        return next.pk ? { ...next, notNull: true } : next;
      }),
    }));

  const addColumn = () =>
    update((d) => {
      const taken = new Set(d.columns.map((c) => c.name));
      let n = d.columns.length + 1;
      while (taken.has(`column_${n}`)) n++;
      return { ...d, columns: [...d.columns, { id: `${id}-${crypto.randomUUID().slice(0, 8)}`, name: `column_${n}`, type: "text", pk: false, fk: false, unique: false, notNull: false }] };
    });

  const removeColumn = (columnId: string) => {
    update((d) => ({ ...d, columns: d.columns.filter((c) => c.id !== columnId) }));
    // A relation without its column would point at nothing.
    setEdges((edges) => edges.filter((e) => !(e.type === "relation" && (e.data?.sourceColumn === columnId || e.data?.targetColumn === columnId))));
  };

  return (
    <div className={cn("overflow-visible rounded-lg border bg-paper shadow-[0_1px_2px_rgb(23_33_43/0.08)]", selected ? "border-peer-2 ring-2 ring-peer-2/30" : "border-[#9aa6b2]")} style={{ width: NODE_SIZE.tableWidth }}>
      <div className="flex items-center rounded-t-[7px] bg-ink px-3" style={{ height: NODE_SIZE.tableHeader }}>
        {editable ? (
          <input
            aria-label="Nama tabel"
            className="nodrag w-full rounded bg-transparent font-code text-[14px] font-semibold text-white outline-none focus:bg-white/10"
            value={data.name}
            maxLength={63}
            onChange={(e) => { const name = toIdentifier(e.target.value); update((d) => ({ ...d, name })); }}
          />
        ) : (
          <p className="font-code text-[14px] font-semibold text-white">{data.name}</p>
        )}
      </div>
      <ul>
        {data.columns.map((c, i) => (
          <li key={c.id} className={cn("group relative flex items-center gap-1.5 px-3", i > 0 && "border-t border-[#e3e8ec]")} style={{ height: NODE_SIZE.tableRow }}>
            <Handle id={columnHandle(c.id, "l")} type="source" position={Position.Left} isConnectable={editable} className="column-handle" />
            {c.pk && <KeyRound className="size-3 shrink-0 text-[#b26a00]" aria-label="Primary key" />}
            {editable ? (
              <>
                <input
                  aria-label={`Nama kolom ${i + 1}`}
                  className={cn("nodrag min-w-0 flex-1 rounded bg-transparent font-code text-[12px] outline-none focus:bg-board", c.pk && "font-bold")}
                  value={c.name}
                  maxLength={63}
                  onChange={(e) => setColumn(c.id, { name: toIdentifier(e.target.value) })}
                />
                <Popover.Root>
                  <Popover.Trigger className="nodrag min-w-7 rounded px-1 font-code text-[10px] text-muted hover:bg-board" aria-label={`Atur ${c.name}`}>
                    {flagText(c) || "···"}
                  </Popover.Trigger>
                  <Popover.Portal>
                    <Popover.Content side="right" sideOffset={8} className="z-50 w-52 rounded-lg border bg-paper p-2 shadow-lg">
                      <p className="px-1 pb-1.5 font-code text-xs font-semibold">{c.name}</p>
                      {FLAGS.map((flag) => (
                        <label key={flag.key} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-board">
                          <input type="checkbox" className="accent-marker" checked={c[flag.key]} disabled={flag.key === "notNull" && c.pk}
                            onChange={(e) => setColumn(c.id, { [flag.key]: e.target.checked })} />
                          {flag.label}
                        </label>
                      ))}
                      <button type="button" className="mt-1 flex w-full items-center gap-2 rounded px-1 py-1 text-sm text-fail hover:bg-fail-soft disabled:opacity-50"
                        disabled={data.columns.length === 1} onClick={() => removeColumn(c.id)}>
                        <X className="size-3.5" aria-hidden />Hapus kolom
                      </button>
                    </Popover.Content>
                  </Popover.Portal>
                </Popover.Root>
                <select
                  aria-label={`Tipe ${c.name}`}
                  className="nodrag w-[88px] shrink-0 cursor-pointer appearance-none rounded bg-transparent text-right font-code text-[11px] text-muted outline-none hover:bg-board"
                  value={c.type}
                  onChange={(e) => setColumn(c.id, { type: e.target.value as Column["type"] })}
                >
                  {COLUMN_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </>
            ) : (
              <>
                <span className={cn("min-w-0 flex-1 truncate font-code text-[12px]", c.pk && "font-bold")}>{c.name}</span>
                <span className="font-code text-[10px] text-muted">{flagText(c)}</span>
                <span className="w-[72px] text-right font-code text-[11px] text-muted">{c.type}</span>
              </>
            )}
            <Handle id={columnHandle(c.id, "r")} type="source" position={Position.Right} isConnectable={editable} className="column-handle" />
          </li>
        ))}
      </ul>
      {editable && (
        <button type="button" onClick={addColumn} disabled={data.columns.length >= LIMITS.columns}
          className="export-hide nodrag flex w-full items-center gap-1.5 rounded-b-lg border-t border-[#e3e8ec] px-3 py-1.5 text-[12px] text-muted hover:bg-board hover:text-ink disabled:opacity-50">
          <Plus className="size-3.5" aria-hidden />Tambah kolom
        </button>
      )}
    </div>
  );
}
