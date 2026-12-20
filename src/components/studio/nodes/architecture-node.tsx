"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import { useState } from "react";
import type { ArchitectureFlowNode } from "@/lib/graph/flow";
import { KIND_STYLE } from "@/lib/graph/kinds";
import { cn } from "@/lib/utils";
import { useNodeData, useStudio } from "../context";
import { KIND_ICON } from "../kinds";

const SIDES = [
  { id: "top", position: Position.Top },
  { id: "right", position: Position.Right },
  { id: "bottom", position: Position.Bottom },
  { id: "left", position: Position.Left },
] as const;

export function ArchitectureNodeView({ id, data, selected }: NodeProps<ArchitectureFlowNode>) {
  const { editable } = useStudio();
  const update = useNodeData<ArchitectureFlowNode>(id);
  const [editing, setEditing] = useState(false);
  const style = KIND_STYLE[data.kind];
  const Icon = KIND_ICON[data.kind];
  return (
    <div
      className={cn("relative w-[220px] min-h-[88px] rounded-[10px] border bg-paper py-3 pr-3 pl-5 shadow-[0_1px_2px_rgb(23_33_43/0.08)]", selected ? "border-peer-2 ring-2 ring-peer-2/30" : "border-[#9aa6b2]")}
      onDoubleClick={() => editable && setEditing(true)}
    >
      <span className="absolute inset-y-0 left-0 w-2 rounded-l-[10px]" style={{ background: style.color }} aria-hidden />
      <p className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: style.color }}>
        <Icon className="size-3.5" aria-hidden />{style.label}
      </p>
      {editing ? (
        <input
          autoFocus
          aria-label="Nama komponen"
          className="nodrag mt-1 w-full rounded border border-peer-2 px-1 text-[15px] font-semibold outline-none"
          defaultValue={data.label}
          maxLength={60}
          onBlur={(e) => { const label = e.target.value.trim(); if (label) update((d) => ({ ...d, label })); setEditing(false); }}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur(); }}
        />
      ) : (
        <p className="mt-1 text-[15px] leading-snug font-semibold text-ink">{data.label}</p>
      )}
      {data.tech.length > 0 && (
        <ul className="mt-1.5 flex flex-wrap gap-1">
          {data.tech.map((t) => <li key={t} className="rounded bg-board px-1.5 py-0.5 text-[11px] text-muted">{t}</li>)}
        </ul>
      )}
      {SIDES.map((side) => (
        <Handle key={side.id} id={side.id} type="source" position={side.position} isConnectable={editable} className="arch-handle" />
      ))}
    </div>
  );
}
