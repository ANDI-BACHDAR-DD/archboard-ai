"use client";

import { useReactFlow, useViewport, ViewportPortal } from "@xyflow/react";
import { AlertCircle, AlertTriangle, CloudCheck, CloudOff, RefreshCw } from "lucide-react";
import type { Cursor, Peer } from "@/lib/collab/room";
import type { AppEdge, AppNode } from "@/lib/graph/flow";
import type { SyncStatus } from "./collab";

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** Who else has the board open. The same account in two tabs shows twice, which is what the multiplayer test needs. */
export function PresenceBar({ me, peers }: { me: Peer; peers: Peer[] }) {
  const shown = peers.slice(0, 5);
  return (
    <div className="flex items-center" aria-label={`${peers.length + 1} orang di board ini`}>
      <ul className="flex -space-x-2">
        {[me, ...shown].map((p, i) => (
          <li key={p.key} title={i === 0 ? `${p.name} (kamu)` : `${p.name}${p.editor ? "" : ", melihat"}`}
            className="grid size-8 place-items-center rounded-full border-2 border-paper text-xs font-semibold text-white" style={{ background: p.color }}>
            {initials(p.name)}
          </li>
        ))}
      </ul>
      {peers.length > shown.length && <span className="ml-1.5 text-sm text-muted">+{peers.length - shown.length}</span>}
    </div>
  );
}

/** Saved to cloud, syncing, offline, or what went wrong. */
export function SyncBadge({ status, onRetry }: { status: SyncStatus; onRetry: () => void }) {
  if (status.state === "error") {
    return (
      <p role="alert" className="flex max-w-sm items-center gap-1.5 text-sm text-fail">
        <AlertCircle className="size-4 shrink-0" aria-hidden />
        <span className="min-w-0 truncate" title={status.message}>{status.message}</span>
        <button type="button" onClick={onRetry} className="shrink-0 font-medium underline underline-offset-2">Coba lagi</button>
      </p>
    );
  }
  if (status.state === "offline") {
    return <p role="status" className="flex items-center gap-1.5 text-sm text-[#94570a]"><CloudOff className="size-4" aria-hidden />Mode offline. Perubahan disimpan di browser.</p>;
  }
  if (status.state === "syncing") {
    return <p role="status" className="flex items-center gap-1.5 text-sm text-muted"><RefreshCw className="size-4 animate-spin" aria-hidden />Menyinkronkan</p>;
  }
  return (
    <p role="status" className="flex max-w-sm items-center gap-1.5 text-sm text-muted" title={status.problem ?? undefined}>
      {status.problem
        ? <><AlertTriangle className="size-4 shrink-0 text-[#94570a]" aria-hidden /><span className="truncate">Tersimpan, tapi {status.problem.charAt(0).toLowerCase() + status.problem.slice(1)}</span></>
        : <><CloudCheck className="size-4 text-marker" aria-hidden />Tersimpan di cloud</>}
    </p>
  );
}

/**
 * Other people's pointers and the nodes they have selected, drawn in flow coordinates so they stay on the right
 * spot at any zoom. The pointer is scaled back to screen size so it does not grow when you zoom in.
 */
export function PeerLayer({ peers, cursors }: { peers: Peer[]; cursors: Map<string, Cursor> }) {
  const { zoom } = useViewport();
  const { getInternalNode } = useReactFlow<AppNode, AppEdge>();
  return (
    <ViewportPortal>
      {peers.map((peer) => {
        const cursor = cursors.get(peer.key);
        if (!cursor) return null;
        return (
          <div key={peer.key} aria-hidden>
            {cursor.selected.map((id) => {
              const node = getInternalNode(id);
              if (!node) return null;
              const { x, y } = node.internals.positionAbsolute;
              return (
                <div key={id} className="pointer-events-none absolute rounded-[12px]"
                  style={{ transform: `translate(${x - 6}px, ${y - 6}px)`, width: (node.measured.width ?? 0) + 12, height: (node.measured.height ?? 0) + 12, outline: `${2 / zoom}px solid ${peer.color}`, zIndex: 1000 }} />
              );
            })}
            <div className="pointer-events-none absolute left-0 top-0 transition-transform duration-75 ease-linear" style={{ transform: `translate(${cursor.x}px, ${cursor.y}px)`, zIndex: 1001 }}>
              <div style={{ transform: `scale(${1 / zoom})`, transformOrigin: "0 0" }}>
                <svg width="18" height="22" viewBox="0 0 18 22"><path d="M1 1 L1 18 L5.5 13.8 L9 21 L12 19.6 L8.6 12.6 L14.6 12.4 Z" fill={peer.color} stroke="#fff" strokeWidth="1.5" strokeLinejoin="round" /></svg>
                <span className="ml-3 -mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap text-white" style={{ background: peer.color }}>{peer.name}</span>
              </div>
            </div>
          </div>
        );
      })}
    </ViewportPortal>
  );
}
