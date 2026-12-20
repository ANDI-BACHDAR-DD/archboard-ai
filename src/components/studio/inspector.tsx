"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import type { AppEdge, AppNode, TableFlowNode } from "@/lib/graph/flow";
import { KIND_STYLE, NOTE_FILL } from "@/lib/graph/kinds";
import { ARCHITECTURE_KINDS, CARDINALITIES, LIMITS, NOTE_COLORS, SECTION_TONES, type ArchitectureKind, type Cardinality } from "@/lib/graph/schema";
import { cn } from "@/lib/utils";
import { useStudio } from "./context";

const TONE_LABEL = { architecture: "Arsitektur", erd: "ERD", neutral: "Netral" } as const;
const NOTE_LABEL = { yellow: "Kuning", pink: "Merah muda", blue: "Biru", green: "Hijau" } as const;
const CARDINALITY_LABEL = { "1:1": "Satu ke satu (1:1)", "1:N": "Satu ke banyak (1:N)", "N:M": "Banyak ke banyak (N:M)" } as const;

const Label = ({ htmlFor, children }: { htmlFor: string; children: string }) => <label htmlFor={htmlFor} className="mb-1 block text-sm font-medium">{children}</label>;

/** Details of the one selected element. Everything here can also be read by viewers; only editors can change it. */
export function Inspector({ node, edge, nodes, onDelete }: { node: AppNode | null; edge: AppEdge | null; nodes: AppNode[]; onDelete: () => void }) {
  const { editable, setNodes, setEdges } = useStudio();
  const patchNode = (id: string, data: Record<string, unknown>) =>
    setNodes((list) => list.map((n) => (n.id === id ? ({ ...n, data: { ...n.data, ...data } } as AppNode) : n)));
  const patchEdge = (id: string, data: Record<string, unknown>) =>
    setEdges((list) => list.map((e) => (e.id === id && e.data ? ({ ...e, data: { ...e.data, ...data } } as AppEdge) : e)));

  let body: React.ReactNode = null;
  let title = "";

  if (node?.type === "architecture") {
    title = "Komponen";
    body = (
      <div className="space-y-4">
        <div>
          <Label htmlFor="ins-kind">Jenis</Label>
          <Select id="ins-kind" disabled={!editable} value={node.data.kind} onChange={(e) => patchNode(node.id, { kind: e.target.value as ArchitectureKind })} className="h-10">
            {ARCHITECTURE_KINDS.map((k) => <option key={k} value={k}>{KIND_STYLE[k].label}</option>)}
          </Select>
        </div>
        <div>
          <Label htmlFor="ins-label">Nama</Label>
          <Input id="ins-label" disabled={!editable} maxLength={60} value={node.data.label} onChange={(e) => patchNode(node.id, { label: e.target.value })} className="h-10" />
        </div>
        <div>
          <Label htmlFor="ins-desc">Deskripsi</Label>
          <Textarea id="ins-desc" disabled={!editable} maxLength={280} value={node.data.description} onChange={(e) => patchNode(node.id, { description: e.target.value })} className="min-h-24 text-sm" />
        </div>
        <TechInput key={node.id} value={node.data.tech} disabled={!editable} onChange={(tech) => patchNode(node.id, { tech })} />
      </div>
    );
  } else if (node?.type === "erdTable") {
    title = "Tabel";
    const pk = node.data.columns.filter((c) => c.pk).map((c) => c.name);
    body = (
      <div className="space-y-2 text-sm">
        <p className="font-code text-base font-semibold">{node.data.name}</p>
        <p className="text-muted">{node.data.columns.length} kolom. Primary key: {pk.length ? <span className="font-code">{pk.join(", ")}</span> : "belum ada"}.</p>
        {editable && <p className="text-muted">Ubah nama, tipe, dan atribut kolom langsung di tabelnya. Klik teks atribut (misalnya PK) untuk mengatur kolom.</p>}
      </div>
    );
  } else if (node?.type === "sticky") {
    title = "Catatan";
    body = (
      <fieldset disabled={!editable}>
        <legend className="mb-1.5 text-sm font-medium">Warna</legend>
        <div className="flex gap-2">
          {NOTE_COLORS.map((c) => (
            <button key={c} type="button" aria-label={NOTE_LABEL[c]} aria-pressed={node.data.color === c} onClick={() => patchNode(node.id, { color: c })}
              className={cn("size-8 rounded-full border-2", node.data.color === c ? "border-ink" : "border-transparent")} style={{ background: NOTE_FILL[c] }} />
          ))}
        </div>
      </fieldset>
    );
  } else if (node?.type === "section") {
    title = "Area";
    body = (
      <div>
        <Label htmlFor="ins-tone">Warna latar</Label>
        <Select id="ins-tone" disabled={!editable} value={node.data.tone} onChange={(e) => patchNode(node.id, { tone: e.target.value })} className="h-10">
          {SECTION_TONES.map((t) => <option key={t} value={t}>{TONE_LABEL[t]}</option>)}
        </Select>
      </div>
    );
  } else if (edge?.type === "flow") {
    title = "Alur";
    const from = nodes.find((n) => n.id === edge.source);
    const to = nodes.find((n) => n.id === edge.target);
    body = (
      <div className="space-y-3">
        <p className="text-sm text-muted">{from?.type === "architecture" ? from.data.label : "?"} ke {to?.type === "architecture" ? to.data.label : "?"}</p>
        <div>
          <Label htmlFor="ins-edge-label">Label</Label>
          <Input id="ins-edge-label" disabled={!editable} maxLength={40} placeholder="Misalnya: HTTPS, order.created" value={edge.data?.label ?? ""} onChange={(e) => patchEdge(edge.id, { label: e.target.value })} className="h-10" />
        </div>
      </div>
    );
  } else if (edge?.type === "relation" && edge.data) {
    title = "Relasi";
    const column = (tableId: string, columnId: string) => {
      const t = nodes.find((n): n is TableFlowNode => n.id === tableId && n.type === "erdTable");
      return `${t?.data.name ?? "?"}.${t?.data.columns.find((c) => c.id === columnId)?.name ?? "?"}`;
    };
    body = (
      <div className="space-y-3">
        <p className="font-code text-sm">{column(edge.target, edge.data.targetColumn)} <span className="font-sans text-muted">merujuk</span> {column(edge.source, edge.data.sourceColumn)}</p>
        <div>
          <Label htmlFor="ins-card">Kardinalitas</Label>
          <Select id="ins-card" disabled={!editable} value={edge.data.cardinality} onChange={(e) => patchEdge(edge.id, { cardinality: e.target.value as Cardinality })} className="h-10">
            {CARDINALITIES.map((c) => <option key={c} value={c}>{CARDINALITY_LABEL[c]}</option>)}
          </Select>
        </div>
      </div>
    );
  }

  if (!body) return null;
  return (
    <aside aria-label="Detail elemen terpilih" className="space-y-4">
      <h2 className="text-lg font-semibold">{title}</h2>
      {body}
      {editable && <Button variant="outline" size="sm" className="text-fail" onClick={onDelete}><Trash2 aria-hidden />Hapus</Button>}
    </aside>
  );
}

/** Tags typed as a comma-separated list, kept as text while typing so a trailing comma does not vanish. */
function TechInput({ value, disabled, onChange }: { value: string[]; disabled: boolean; onChange: (tech: string[]) => void }) {
  const [text, setText] = useState(value.join(", "));
  return (
    <div>
      <Label htmlFor="ins-tech">Teknologi</Label>
      <Input id="ins-tech" disabled={disabled} value={text} placeholder="Node.js, Redis 7" className="h-10"
        onChange={(e) => {
          setText(e.target.value);
          onChange(e.target.value.split(",").map((t) => t.trim().slice(0, 30)).filter(Boolean).slice(0, LIMITS.tech));
        }} />
      <p className="mt-1 text-xs text-muted">Pisahkan dengan koma. Maksimal {LIMITS.tech}.</p>
    </div>
  );
}
