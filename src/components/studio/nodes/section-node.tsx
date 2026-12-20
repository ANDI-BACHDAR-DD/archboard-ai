"use client";

import { NodeResizer, type NodeProps } from "@xyflow/react";
import type { SectionFlowNode } from "@/lib/graph/flow";
import { SECTION_FILL } from "@/lib/graph/kinds";
import { cn } from "@/lib/utils";
import { useNodeData, useStudio } from "../context";

/** A labelled area. Only its title bar drags it, so the empty space inside still pans the canvas. */
export function SectionNodeView({ id, data, selected }: NodeProps<SectionFlowNode>) {
  const { editable } = useStudio();
  const update = useNodeData<SectionFlowNode>(id);
  return (
    <>
      <NodeResizer isVisible={editable && selected} minWidth={120} minHeight={80} lineClassName="!border-peer-2" handleClassName="!size-2.5 !border-peer-2 !bg-paper" />
      <div className={cn("h-full w-full rounded-[14px] border-2 border-dashed", selected ? "border-peer-2" : "border-[#b9c3cc]")} style={{ background: SECTION_FILL[data.tone] }}>
        <div className="section-handle flex cursor-grab items-center px-4 pt-3 active:cursor-grabbing">
          {editable ? (
            <input
              aria-label="Judul area"
              className="nodrag w-full max-w-[28rem] rounded bg-transparent px-1 text-xl font-semibold text-muted outline-none focus:bg-paper"
              value={data.title}
              maxLength={80}
              onChange={(e) => { const title = e.target.value; update((d) => ({ ...d, title })); }}
              onBlur={(e) => { if (!e.target.value.trim()) update((d) => ({ ...d, title: "Area" })); }}
            />
          ) : (
            <p className="px-1 text-xl font-semibold text-muted">{data.title}</p>
          )}
        </div>
      </div>
    </>
  );
}
