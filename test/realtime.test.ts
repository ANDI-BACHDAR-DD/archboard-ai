import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createBoard, openBoard, setAccessMode } from "@/lib/boards";
import { asServer } from "@/lib/db/client";
import { boards } from "@/lib/db/schema";
import { admin, signUp } from "./support/fixtures";

/**
 * What Supabase Realtime does when a client joins a private channel: it runs a query on realtime.messages as the
 * client's role, with the client's JWT claims and the channel topic set, and checks whether the policies let it
 * read (receive) and insert (send).
 */
async function can(role: "anon" | "authenticated", userId: string | null, topic: string) {
  return admin.begin(async (tx) => {
    await tx`select set_config('request.jwt.claims', ${JSON.stringify(userId ? { sub: userId, role } : { role })}, true), set_config('realtime.topic', ${topic}, true)`;
    await tx.unsafe(`set local role ${role}`);
    const [read] = await tx`select archboard_realtime.allowed(realtime.topic(), false) as ok`;
    let send = false;
    await tx.savepoint(async (sp) => {
      await sp`insert into realtime.messages (topic, extension, event) values (${topic}, 'broadcast', 'probe')`;
      send = true;
    }).catch(() => undefined);
    return { receive: read!.ok as boolean, send };
  });
}

const doc = (id: string) => `archboard:board:${id}:doc`;
const room = (id: string) => `archboard:board:${id}:room`;

describe("realtime channel policies", () => {
  it("lets the owner and editors send diagram updates, and viewers only receive them", async () => {
    const owner = await signUp();
    const editor = await signUp();
    const viewer = await signUp();
    const id = await createBoard(owner.id, { title: "Realtime", templateType: "BLANK" });
    await setAccessMode(owner.id, id, "PUBLIC_EDIT");
    await openBoard(editor.id, id);
    await setAccessMode(owner.id, id, "PUBLIC_VIEW");
    await openBoard(viewer.id, id);

    expect(await can("authenticated", owner.id, doc(id))).toEqual({ receive: true, send: true });
    expect(await can("authenticated", editor.id, doc(id))).toEqual({ receive: true, send: true });
    expect(await can("authenticated", viewer.id, doc(id))).toEqual({ receive: true, send: false });
    // Viewers are in the room: their presence and cursor show.
    expect(await can("authenticated", viewer.id, room(id))).toEqual({ receive: true, send: true });
  });

  it("keeps strangers out of a private board's channels", async () => {
    const owner = await signUp();
    const stranger = await signUp();
    const id = await createBoard(owner.id, { title: "Privat", templateType: "BLANK" });
    expect(await can("authenticated", stranger.id, doc(id))).toEqual({ receive: false, send: false });
    expect(await can("authenticated", stranger.id, room(id))).toEqual({ receive: false, send: false });
    expect(await can("anon", null, doc(id))).toEqual({ receive: false, send: false });
  });

  it("lets signed-out guests watch a public board live, without sending or joining the room", async () => {
    const owner = await signUp();
    const id = await createBoard(owner.id, { title: "Publik", templateType: "BLANK" });
    await asServer((tx) => tx.update(boards).set({ accessMode: "PUBLIC_EDIT" }).where(eq(boards.id, id)));
    expect(await can("anon", null, doc(id))).toEqual({ receive: true, send: false });
    expect(await can("anon", null, room(id))).toEqual({ receive: false, send: false });
  });

  it("says no to every topic that is not an ArchBoard channel, so other apps' channels are unaffected", async () => {
    const owner = await signUp();
    for (const topic of ["room-1", "slotpay:orders", "archboard:board:not-a-uuid:doc", `archboard:board:${crypto.randomUUID()}:doc`]) {
      expect(await can("authenticated", owner.id, topic)).toEqual({ receive: false, send: false });
    }
  });

  it("gives the browser roles nothing else in the archboard schemas", async () => {
    const [row] = await admin`select has_schema_privilege('authenticated', 'archboard', 'usage') as a, has_schema_privilege('anon', 'archboard_private', 'usage') as b`;
    expect(row).toEqual({ a: false, b: false });
    await expect(asServer((tx) => tx.execute(sql`select 1`))).resolves.toBeDefined();
  });
});
