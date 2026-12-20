"use client";

import { BaseEdge, EdgeLabelRenderer, getBezierPath, useInternalNode, type EdgeProps } from "@xyflow/react";
import type { FlowFlowEdge } from "@/lib/graph/flow";
import { cn } from "@/lib/utils";
import { floatingEnds } from "./geometry";

export function FlowEdgeView({ id, source, target, data, selected, markerEnd }: EdgeProps<FlowFlowEdge>) {
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  if (!sourceNode || !targetNode) return null;
  const e = floatingEnds(sourceNode, targetNode);
  const [path, labelX, labelY] = getBezierPath({ sourceX: e.sx, sourceY: e.sy, sourcePosition: e.sourcePosition, targetX: e.tx, targetY: e.ty, targetPosition: e.targetPosition });
  return (
    <>
      <BaseEdge id={id} path={path} {...(markerEnd && { markerEnd })} style={{ stroke: selected ? "#1c64d9" : "#566270", strokeWidth: selected ? 2.5 : 1.75 }} interactionWidth={18} />
      {data?.label && (
        <EdgeLabelRenderer>
          <span
            className={cn("nodrag nopan pointer-events-auto absolute rounded px-1.5 py-0.5 text-[11px] font-medium", selected ? "bg-peer-2 text-white" : "bg-board text-ink")}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          >
            {data.label}
          </span>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
