import "server-only";
import { eq } from "drizzle-orm";
import { asServer } from "@/lib/db/client";
import { boards, profiles } from "@/lib/db/schema";
import { stateFromGraph } from "@/lib/collab/doc";
import { graphSchema } from "@/lib/graph/schema";
import { demoBoards, DEMO_OWNER } from "./data";

/**
 * Rebuilds every board of the demo account in one transaction: the seeded boards come back as they were, and boards
 * that visitors created are removed. With `olderThanHours` it only runs when the last reset is older than that, so
 * visitors arriving together share one reset and nobody's edits vanish mid-session.
 */
export async function resetDemo({ ownerId, olderThanHours }: { ownerId: string; olderThanHours?: number }): Promise<boolean> {
  const now = new Date();
  // Validated here, not trusted: a seeded board that the editor could not open would be worse than an error now.
  const seeds = demoBoards().map((board) => ({ ...board, graph: graphSchema.parse(board.graph) }));
  return asServer(async (tx) => {
    const [profile] = await tx.select().from(profiles).where(eq(profiles.id, ownerId)).for("update");
    if (!profile) throw new Error("The demo profile does not exist yet");
    if (olderThanHours && profile.demoResetAt && now.getTime() - profile.demoResetAt.getTime() < olderThanHours * 3_600_000) return false;

    // Collaborator rows and AI generations go with their board (on delete cascade).
    await tx.delete(boards).where(eq(boards.ownerId, ownerId));
    // Spaced a second apart, so the dashboard lists them in this order.
    await tx.insert(boards).values(seeds.map((seed, i) => ({
      id: seed.id,
      ownerId,
      title: seed.title,
      description: seed.description,
      templateType: seed.templateType,
      accessMode: "PUBLIC_EDIT" as const,
      graphData: seed.graph,
      yjsStateBase64: stateFromGraph(seed.graph),
      isDemo: true,
      createdAt: now,
      updatedAt: new Date(now.getTime() - i * 1000),
    })));
    await tx.update(profiles).set({ demoResetAt: now, fullName: DEMO_OWNER }).where(eq(profiles.id, ownerId));
    return true;
  });
}
