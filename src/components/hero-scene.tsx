import { KIND_STYLE } from "@/lib/graph/kinds";

const boxes = [
  { x: 24, y: 40, kind: "CLIENT" as const, label: "Storefront Web" },
  { x: 268, y: 40, kind: "API_GATEWAY" as const, label: "API Gateway" },
  { x: 268, y: 176, kind: "MICROSERVICE" as const, label: "Order Service" },
  { x: 24, y: 312, kind: "REDIS_CACHE" as const, label: "Redis" },
];

/** A small board with two named cursors moving over it. Decorative: the real thing is behind the demo button. */
export function HeroScene() {
  return (
    <div className="dot-grid relative overflow-hidden rounded-xl border border-line" aria-hidden>
      <svg viewBox="0 0 520 440" className="block w-full">
        <defs>
          <marker id="hero-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M0 0 L10 5 L0 10 z" fill="#566270" />
          </marker>
        </defs>
        <path d="M224 76 H262" stroke="#566270" strokeWidth="2" markerEnd="url(#hero-arrow)" />
        <path d="M368 112 V170" stroke="#566270" strokeWidth="2" markerEnd="url(#hero-arrow)" />
        <path d="M268 230 H160 V306" fill="none" stroke="#566270" strokeWidth="2" markerEnd="url(#hero-arrow)" />
        <text x="176" y="222" fontSize="12" fill="#17212b" className="font-code">DECR atomik</text>
        {boxes.map((b) => (
          <g key={b.label}>
            <rect x={b.x} y={b.y} width="200" height="72" rx="10" fill="#fff" stroke="#9aa6b2" strokeWidth="1.5" />
            <rect x={b.x} y={b.y} width="7" height="72" rx="3.5" fill={KIND_STYLE[b.kind].color} />
            <text x={b.x + 20} y={b.y + 28} fontSize="11" fontWeight="600" fill={KIND_STYLE[b.kind].color}>{KIND_STYLE[b.kind].label}</text>
            <text x={b.x + 20} y={b.y + 50} fontSize="15" fontWeight="600" fill="#17212b">{b.label}</text>
          </g>
        ))}
        <g transform="translate(300 312)">
          <rect width="196" height="104" rx="8" fill="#fff" stroke="#9aa6b2" strokeWidth="1.5" />
          <path d="M0 8 a8 8 0 0 1 8 -8 h180 a8 8 0 0 1 8 8 v24 h-196 z" fill="#17212b" />
          <text x="12" y="21" fontSize="13" fontWeight="600" fill="#fff" className="font-code">orders</text>
          <text x="12" y="52" fontSize="11" fontWeight="700" fill="#17212b" className="font-code">id</text>
          <text x="184" y="52" fontSize="10" textAnchor="end" fill="#566270" className="font-code">PK uuid</text>
          <text x="12" y="74" fontSize="11" fill="#17212b" className="font-code">user_id</text>
          <text x="184" y="74" fontSize="10" textAnchor="end" fill="#566270" className="font-code">FK uuid</text>
          <text x="12" y="96" fontSize="11" fill="#17212b" className="font-code">total_idr</text>
          <text x="184" y="96" fontSize="10" textAnchor="end" fill="#566270" className="font-code">bigint</text>
        </g>
        <g style={{ animation: "cursor-a 9s ease-in-out infinite" }}>
          <Cursor x={120} y={120} color="#d6336c" name="Andi" />
        </g>
        <g style={{ animation: "cursor-b 9s ease-in-out infinite" }}>
          <Cursor x={430} y={150} color="#1c64d9" name="Rara" />
        </g>
      </svg>
    </div>
  );
}

function Cursor({ x, y, color, name }: { x: number; y: number; color: string; name: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0 0 L0 18 L5 13.5 L8.5 21 L11.5 19.6 L8 12.4 L14 12.2 z" fill={color} stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="14" y="18" width={name.length * 8 + 16} height="22" rx="11" fill={color} />
      <text x="22" y="33" fontSize="12" fontWeight="600" fill="#fff">{name}</text>
    </g>
  );
}
