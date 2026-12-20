import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createBoard, listBoards } from "@/lib/boards";
import { asServer } from "@/lib/db/client";
import { boards, profiles } from "@/lib/db/schema";
import { DEMO_BOARD_IDS, DEMO_OWNER } from "@/lib/demo/data";
import { resetDemo } from "@/lib/demo/reset";
import { signUp } from "./support/fixtures";

describe("demo reset", () => {
  it("seeds the flash-sale board first, rebuilds at most every 6 hours, and clears visitors' boards", async () => {
    const demo = await signUp("Akun demo", { demo: true, app: "archboard" });
    expect(await resetDemo({ ownerId: demo.id, olderThanHours: 6 })).toBe(true);

    const first = await listBoards(demo.id);
    expect(first.own.map((b) => b.id)).toEqual([DEMO_BOARD_IDS.flashSale, DEMO_BOARD_IDS.raceGate]);
    expect(first.own[0]).toMatchObject({ title: "High-Scale E-Commerce & Flash-Sale System", accessMode: "PUBLIC_EDIT" });
    const [profile] = await asServer((tx) => tx.select().from(profiles).where(eq(profiles.id, demo.id)));
    expect(profile?.fullName).toBe(DEMO_OWNER);

    const visitorBoard = await createBoard(demo.id, { title: "Coretan pengunjung", templateType: "BLANK" });
    expect(await resetDemo({ ownerId: demo.id, olderThanHours: 6 })).toBe(false);
    expect((await listBoards(demo.id)).own.map((b) => b.id)).toContain(visitorBoard);

    expect(await resetDemo({ ownerId: demo.id })).toBe(true);
    const after = await listBoards(demo.id);
    expect(after.own.map((b) => b.id)).toEqual([DEMO_BOARD_IDS.flashSale, DEMO_BOARD_IDS.raceGate]);
    const seeded = await asServer((tx) => tx.select({ isDemo: boards.isDemo }).from(boards).where(eq(boards.ownerId, demo.id)));
    expect(seeded.every((b) => b.isDemo)).toBe(true);
  });
});
