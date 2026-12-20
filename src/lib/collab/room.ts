import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { roomTopic } from "./supabase-provider";

/**
 * The ephemeral side of a board: who is here and where their pointer is. None of it is saved. It travels on its
 * own channel, separate from the Yjs document, so a burst of cursor messages never delays a diagram change.
 */

export const PEER_COLORS = ["#d6336c", "#1c64d9", "#b26a00", "#0f8a7e", "#7048e8", "#c2410c"] as const;

/** The same tab always gets the same colour, and different tabs usually get different ones. */
export function colorFor(key: string): string {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PEER_COLORS[hash % PEER_COLORS.length]!;
}

export type Peer = { key: string; name: string; color: string; editor: boolean };
export type Cursor = { x: number; y: number; selected: string[]; at: number };

/** At most 30 cursor messages a second per tab. */
const CURSOR_INTERVAL_MS = 1000 / 30;

export class BoardRoom {
  private readonly channel: RealtimeChannel;
  private peers: Peer[] = [];
  private readonly cursors = new Map<string, Cursor>();
  private readonly listeners = new Set<() => void>();
  private lastSent = 0;
  private trailing: ReturnType<typeof setTimeout> | null = null;
  private queued: { x: number; y: number; selected: string[] } | null = null;
  private joined = false;

  constructor(supabase: SupabaseClient, boardId: string, private readonly me: Peer) {
    this.channel = supabase.channel(roomTopic(boardId), { config: { private: true, presence: { key: me.key, enabled: true }, broadcast: { self: false } } });
    this.channel
      .on("presence", { event: "sync" }, () => {
        const state = this.channel.presenceState<Omit<Peer, "key">>();
        this.peers = Object.entries(state).flatMap(([key, metas]) => {
          const meta = metas[0];
          return key === me.key || !meta ? [] : [{ key, name: String(meta.name), color: String(meta.color), editor: meta.editor === true }];
        });
        // A peer who left takes their cursor with them.
        for (const key of [...this.cursors.keys()]) if (!this.peers.some((p) => p.key === key)) this.cursors.delete(key);
        this.emit();
      })
      .on("broadcast", { event: "cursor" }, ({ payload }) => {
        const p = payload as { key?: unknown; x?: unknown; y?: unknown; selected?: unknown };
        if (typeof p.key !== "string" || p.key === me.key) return;
        if (typeof p.x === "number" && typeof p.y === "number" && Number.isFinite(p.x) && Number.isFinite(p.y)) {
          const selected = Array.isArray(p.selected) ? p.selected.filter((s): s is string => typeof s === "string").slice(0, 50) : [];
          this.cursors.set(p.key, { x: p.x, y: p.y, selected, at: Date.now() });
        } else {
          this.cursors.delete(p.key);
        }
        this.emit();
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          this.joined = true;
          void this.channel.track({ name: me.name, color: me.color, editor: me.editor });
        } else if (status === "CLOSED" || status === "CHANNEL_ERROR") {
          this.joined = false;
        }
      });
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  snapshot() {
    return { peers: this.peers, cursors: this.cursors };
  }

  /** Pointer position in flow coordinates (so it lands on the same spot at any zoom), or null when it left. */
  moveCursor(position: { x: number; y: number } | null, selected: string[]) {
    if (!this.joined) return;
    if (!position) {
      this.queued = null;
      void this.channel.send({ type: "broadcast", event: "cursor", payload: { key: this.me.key, x: null, y: null } });
      return;
    }
    this.queued = { ...position, selected };
    const wait = CURSOR_INTERVAL_MS - (Date.now() - this.lastSent);
    if (wait <= 0) this.sendQueued();
    else this.trailing ??= setTimeout(() => { this.trailing = null; this.sendQueued(); }, wait);
  }

  destroy() {
    if (this.trailing) clearTimeout(this.trailing);
    void this.channel.untrack();
    void this.channel.unsubscribe();
    this.listeners.clear();
  }

  private sendQueued() {
    if (!this.queued) return;
    this.lastSent = Date.now();
    const { x, y, selected } = this.queued;
    this.queued = null;
    void this.channel.send({ type: "broadcast", event: "cursor", payload: { key: this.me.key, x: Math.round(x), y: Math.round(y), selected } });
  }

  private emit() {
    for (const listener of this.listeners) listener();
  }
}
