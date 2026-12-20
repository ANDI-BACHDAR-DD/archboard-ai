import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import * as Y from "yjs";
import { fromBase64, ORIGIN, toBase64 } from "./doc";

export type ConnectionState = "connecting" | "online" | "offline";

type SyncStep1 = { kind: "step1"; from: string; session: string; sv: string };
type SyncStep2 = { kind: "step2"; from: string; to: string; update: string };

/** Local changes are collected this long and sent as one merged update, so a drag is ~20 messages a second, not 60. */
const FLUSH_MS = 50;
/** An encoded update with nothing in it ("no structs, no deletes") is two zero bytes. */
const isEmpty = (update: Uint8Array) => update.length <= 2;

export const docTopic = (boardId: string) => `archboard:board:${boardId}:doc`;
export const roomTopic = (boardId: string) => `archboard:board:${boardId}:room`;

/**
 * Keeps a Y.Doc in sync with everyone else on the board, over one private Supabase Realtime broadcast channel.
 *
 *  - yjs-update     every local change, batched for FLUSH_MS and merged into one update.
 *  - yjs-sync-step  on (re)joining, a client sends its state vector (step 1). Each peer answers with exactly the
 *                   updates the newcomer is missing (step 2), and sends its own state vector back once, so the
 *                   newcomer can return what the peer is missing, such as edits made offline.
 *
 * Yjs updates are commutative and idempotent, so it does not matter if a message arrives twice, late, or before
 * another: every copy ends in the same state. That is why no server-side ordering or locking is needed.
 */
export class SupabaseYjsProvider {
  /** One per browser tab, so the same account in two tabs counts as two peers. */
  readonly clientKey = crypto.randomUUID();
  state: ConnectionState = "connecting";
  private readonly channel: RealtimeChannel;
  private pending: Uint8Array[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  /** New every time this client (re)joins, so peers know a reconnect is a new conversation. */
  private session = crypto.randomUUID();
  /** Peer sessions we have already asked for their missing updates. */
  private readonly answered = new Set<string>();
  private readonly listeners = new Set<(state: ConnectionState) => void>();

  constructor(private readonly doc: Y.Doc, supabase: SupabaseClient, boardId: string, private readonly canSend: boolean) {
    this.channel = supabase.channel(docTopic(boardId), { config: { private: true, broadcast: { self: false, ack: false } } });
    this.channel
      .on("broadcast", { event: "yjs-update" }, ({ payload }) => this.receiveUpdate(payload as { update?: unknown }))
      .on("broadcast", { event: "yjs-sync-step" }, ({ payload }) => this.receiveSync(payload as SyncStep1 | SyncStep2))
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          this.setState("online");
          this.session = crypto.randomUUID();
          this.answered.clear();
          this.sendStep1();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          this.setState("offline");
        }
      });
    doc.on("update", this.onLocalUpdate);
    window.addEventListener("offline", this.onOffline);
  }

  onStateChange(listener: (state: ConnectionState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  destroy() {
    this.doc.off("update", this.onLocalUpdate);
    window.removeEventListener("offline", this.onOffline);
    if (this.flushTimer) clearTimeout(this.flushTimer);
    void this.channel.unsubscribe();
    this.listeners.clear();
  }

  private setState(state: ConnectionState) {
    if (this.state === state) return;
    this.state = state;
    for (const listener of this.listeners) listener(state);
  }

  private readonly onOffline = () => this.setState("offline");

  private readonly onLocalUpdate = (update: Uint8Array, origin: unknown) => {
    // Remote updates came from the channel; sending them back would echo them around forever.
    if (origin === ORIGIN.remote || !this.canSend) return;
    this.pending.push(update);
    this.flushTimer ??= setTimeout(this.flush, FLUSH_MS);
  };

  private readonly flush = () => {
    this.flushTimer = null;
    if (!this.pending.length) return;
    const update = Y.mergeUpdates(this.pending);
    this.pending = [];
    // While offline the update is dropped here, not lost: it is in the document (and IndexedDB), and the sync steps
    // after reconnecting hand it to every peer that does not have it yet.
    if (this.state !== "online") return;
    void this.channel.send({ type: "broadcast", event: "yjs-update", payload: { update: toBase64(update) } });
  };

  private receiveUpdate(payload: { update?: unknown }) {
    if (typeof payload.update !== "string") return;
    try {
      Y.applyUpdate(this.doc, fromBase64(payload.update), ORIGIN.remote);
    } catch {
      // A malformed message cannot be applied; the next sync step repairs anything it should have carried.
    }
  }

  private sendStep1() {
    if (!this.canSend) return;
    const message: SyncStep1 = { kind: "step1", from: this.clientKey, session: this.session, sv: toBase64(Y.encodeStateVector(this.doc)) };
    void this.channel.send({ type: "broadcast", event: "yjs-sync-step", payload: message });
  }

  private receiveSync(message: SyncStep1 | SyncStep2) {
    if (!message || message.from === this.clientKey) return;
    if (message.kind === "step2") {
      if (message.to === this.clientKey) this.receiveUpdate({ update: message.update });
      return;
    }
    if (message.kind !== "step1" || !this.canSend || typeof message.sv !== "string") return;
    try {
      const missing = Y.encodeStateAsUpdate(this.doc, fromBase64(message.sv));
      if (!isEmpty(missing)) {
        const reply: SyncStep2 = { kind: "step2", from: this.clientKey, to: message.from, update: toBase64(missing) };
        void this.channel.send({ type: "broadcast", event: "yjs-sync-step", payload: reply });
      }
    } catch {
      return;
    }
    // Ask the newcomer for what we are missing too (edits it made offline, say), once per connection of theirs.
    const peerSession = `${message.from}:${String(message.session)}`;
    if (!this.answered.has(peerSession)) {
      this.answered.add(peerSession);
      this.sendStep1();
    }
  }
}
