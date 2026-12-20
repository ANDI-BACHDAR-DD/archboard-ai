import { borderPoint, center, graphBounds, nodeBox, NODE_SIZE } from "@/lib/graph/geometry";
import { KIND_STYLE, NOTE_FILL, SECTION_FILL } from "@/lib/graph/kinds";
import type { Graph, GraphNode } from "@/lib/graph/schema";
import { cn } from "@/lib/utils";

/**
 * A static drawing of a board, rendered on the server. `detail` adds labels and column names, for the large view;
 * without it the drawing reads as a thumbnail.
 */
export function BoardPreview({ graph, detail = false, className, title }: { graph: Graph; detail?: boolean; className?: string; title: string }) {
  const bounds = graphBounds(graph);
  if (!bounds) {
    return (
      <div className={cn("dot-grid grid place-items-center text-sm text-muted", className)} role="img" aria-label={`${title}: board masih kosong`}>
        Board masih kosong
      </div>
    );
  }
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  // Sections first, so everything else is drawn on top of them.
  const ordered = [...graph.nodes].sort((a, b) => Number(b.type === "section") - Number(a.type === "section"));
  return (
    <svg viewBox={`${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`} className={cn("dot-grid", className)} role="img" aria-label={`Diagram ${title}`} preserveAspectRatio="xMidYMid meet">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L10 5 L0 10 z" fill="#566270" />
        </marker>
      </defs>
      {ordered.filter((n) => n.type === "section").map((n) => <Node key={n.id} node={n} detail={detail} />)}
      {graph.edges.map((edge) => {
        const source = byId.get(edge.source);
        const target = byId.get(edge.target);
        if (!source || !target) return null;
        const a = nodeBox(source);
        const b = nodeBox(target);
        const start = borderPoint(a, center(b));
        const end = borderPoint(b, center(a));
        const isRelation = edge.type === "relation";
        const label = isRelation ? edge.data.cardinality : edge.data.label;
        return (
          <g key={edge.id}>
            <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke="#566270" strokeWidth={2} strokeDasharray={isRelation ? "6 5" : undefined} markerEnd={isRelation ? undefined : "url(#arrow)"} />
            {detail && label && (
              <text x={(start.x + end.x) / 2} y={(start.y + end.y) / 2 - 6} textAnchor="middle" fontSize={12} fill="#17212b" stroke="#e7ecef" strokeWidth={4} paintOrder="stroke" className={isRelation ? "font-code" : undefined}>{label}</text>
            )}
          </g>
        );
      })}
      {ordered.filter((n) => n.type !== "section").map((n) => <Node key={n.id} node={n} detail={detail} />)}
    </svg>
  );
}

function Node({ node, detail }: { node: GraphNode; detail: boolean }) {
  const b = nodeBox(node);
  switch (node.type) {
    case "section":
      return (
        <g>
          <rect x={b.x} y={b.y} width={b.width} height={b.height} rx={14} fill={SECTION_FILL[node.data.tone]} stroke="#b9c3cc" strokeWidth={2} strokeDasharray="10 8" />
          {detail && <text x={b.x + 20} y={b.y + 34} fontSize={20} fontWeight={600} fill="#566270">{node.data.title}</text>}
        </g>
      );
    case "architecture": {
      const style = KIND_STYLE[node.data.kind];
      return (
        <g>
          <rect x={b.x} y={b.y} width={b.width} height={b.height} rx={10} fill="#fff" stroke="#9aa6b2" strokeWidth={1.5} />
          <rect x={b.x} y={b.y} width={8} height={b.height} rx={4} fill={style.color} />
          {detail && (
            <>
              <text x={b.x + 22} y={b.y + 30} fontSize={12} fontWeight={600} fill={style.color}>{style.label}</text>
              <text x={b.x + 22} y={b.y + 54} fontSize={16} fontWeight={600} fill="#17212b">{node.data.label}</text>
              {node.data.tech.length > 0 && <text x={b.x + 22} y={b.y + 74} fontSize={11} fill="#566270">{node.data.tech.join(", ")}</text>}
            </>
          )}
        </g>
      );
    }
    case "erdTable":
      return (
        <g>
          <rect x={b.x} y={b.y} width={b.width} height={b.height} rx={8} fill="#fff" stroke="#9aa6b2" strokeWidth={1.5} />
          <path d={`M${b.x} ${b.y + 8} a8 8 0 0 1 8 -8 h${b.width - 16} a8 8 0 0 1 8 8 v${NODE_SIZE.tableHeader - 8} h-${b.width} z`} fill="#17212b" />
          {detail && <text x={b.x + 14} y={b.y + 26} fontSize={15} fontWeight={600} fill="#fff" className="font-code">{node.data.name}</text>}
          {node.data.columns.map((column, i) => {
            const y = b.y + NODE_SIZE.tableHeader + i * NODE_SIZE.tableRow;
            return (
              <g key={column.id}>
                {i > 0 && <line x1={b.x} x2={b.x + b.width} y1={y} y2={y} stroke="#e3e8ec" />}
                {detail ? (
                  <>
                    <text x={b.x + 14} y={y + 19} fontSize={12} fontWeight={column.pk ? 700 : 400} fill="#17212b" className="font-code">{column.name}</text>
                    <text x={b.x + b.width - 14} y={y + 19} fontSize={11} textAnchor="end" fill="#566270" className="font-code">
                      {[column.pk && "PK", column.fk && "FK", column.type].filter(Boolean).join(" ")}
                    </text>
                  </>
                ) : (
                  <rect x={b.x + 12} y={y + 11} width={Math.min(150, 40 + column.name.length * 7)} height={6} rx={3} fill={column.pk ? "#17212b" : "#c9d2d9"} />
                )}
              </g>
            );
          })}
        </g>
      );
    case "sticky":
      return (
        <g>
          <rect x={b.x} y={b.y} width={b.width} height={b.height} fill={NOTE_FILL[node.data.color]} stroke="#d8c870" strokeWidth={1} />
          {detail && (
            <foreignObject x={b.x + 12} y={b.y + 10} width={b.width - 24} height={b.height - 20}>
              <p style={{ fontSize: 13, lineHeight: 1.35, color: "#17212b", margin: 0 }}>{node.data.text}</p>
            </foreignObject>
          )}
        </g>
      );
  }
}
