"use client";

import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, useInternalNode, type EdgeProps } from "@xyflow/react";
import { nextCardinality, type RelationFlowEdge } from "@/lib/graph/flow";
import { cn } from "@/lib/utils";
import { useStudio } from "../context";
import { columnEnds } from "./geometry";

/** Ends of each cardinality, written next to the column they belong to. */
const ENDS = { "1:1": ["1", "1"], "1:N": ["1", "N"], "N:M": ["N", "M"] } as const;

export function RelationEdgeView({ id, source, target, data, selected }: EdgeProps<RelationFlowEdge>) {
  const { editable, setEdges } = useStudio();
  const sourceNode = useInternalNode(source);
  const targetNode = useInternalNode(target);
  if (!sourceNode || !targetNode || !data) return null;
  const e = columnEnds(sourceNode, targetNode, data.sourceColumn, data.targetColumn);
  const [path, labelX, labelY] = getSmoothStepPath({ sourceX: e.sx, sourceY: e.sy, sourcePosition: e.sourcePosition, targetX: e.tx, targetY: e.ty, targetPosition: e.targetPosition, borderRadius: 10, offset: 24 });
  const [fromEnd, toEnd] = ENDS[data.cardinality];
  const endLabel = (x: number, y: number, right: boolean, text: string) => (
    <span className="absolute font-code text-[11px] font-semibold text-muted" style={{ transform: `translate(${right ? "6px" : "calc(-100% - 6px)"}, -110%) translate(${x}px, ${y}px)` }}>{text}</span>
  );
  const cycle = () => setEdges((edges) => edges.map((edge) => (edge.id === id && edge.type === "relation" && edge.data ? { ...edge, data: { ...edge.data, cardinality: nextCardinality(edge.data.cardinality) } } : edge)));
  return (
    <>
      <BaseEdge id={id} path={path} style={{ stroke: selected ? "#1c64d9" : "#566270", strokeWidth: selected ? 2.5 : 1.75, strokeDasharray: "6 4" }} interactionWidth={18} />
      <EdgeLabelRenderer>
        {endLabel(e.sx, e.sy, e.sourcePosition === "right", fromEnd)}
        {endLabel(e.tx, e.ty, e.targetPosition === "right", toEnd)}
        <button
          type="button"
          disabled={!editable}
          onClick={cycle}
          title={editable ? "Klik untuk mengganti kardinalitas" : undefined}
          className={cn("nodrag nopan pointer-events-auto absolute rounded-full border px-2 py-0.5 font-code text-[11px] font-semibold disabled:cursor-default",
            selected ? "border-peer-2 bg-peer-2 text-white" : "border-line bg-paper text-ink enabled:hover:border-ink")}
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
        >
          {data.cardinality}
        </button>
      </EdgeLabelRenderer>
    </>
  );
}
