"use client";

import type { NodeProps } from "@xyflow/react";
import type { StickyFlowNode } from "@/lib/graph/flow";
import { NOTE_FILL } from "@/lib/graph/kinds";
import { cn } from "@/lib/utils";
import { useNodeData, useStudio } from "../context";

export function StickyNodeView({ id, data, selected }: NodeProps<StickyFlowNode>) {
  const { editable } = useStudio();
  const update = useNodeData<StickyFlowNode>(id);
  return (
    <div className={cn("h-[120px] w-[210px] p-3 shadow-[0_2px_6px_rgb(23_33_43/0.12)]", selected && "ring-2 ring-peer-2")} style={{ background: NOTE_FILL[data.color] }}>
      {editable ? (
        <textarea
          aria-label="Isi catatan"
          className="nodrag nowheel h-full w-full resize-none bg-transparent text-[13px] leading-snug outline-none placeholder:text-ink/50"
          value={data.text}
          maxLength={500}
          placeholder="Tulis catatan"
          onChange={(e) => { const text = e.target.value; update((d) => ({ ...d, text })); }}
        />
      ) : (
        <p className="h-full overflow-hidden text-[13px] leading-snug whitespace-pre-wrap">{data.text}</p>
      )}
    </div>
  );
}
