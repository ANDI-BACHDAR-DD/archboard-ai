import { sql } from "drizzle-orm";
import { z } from "zod";
import { requireUserId } from "@/lib/auth";
import { asUser } from "@/lib/db/client";
import { aiGenerations } from "@/lib/db/schema";
import { AppError, notFound } from "@/lib/errors";
import { graphSchema } from "@/lib/graph/schema";
import { readJson, route } from "@/lib/http";
import { log } from "@/lib/log";
import { rateLimit } from "@/lib/rate-limit";
import { COMPILE_TARGETS, compileDiagram, storedOutput } from "@/lib/ai/compile";
import { geminiModels } from "@/lib/ai/model";

export const dynamic = "force-dynamic";
// A compile can take two model calls. Vercel stops the function at this limit, so the code keeps its own 52 s deadline below it.
export const maxDuration = 60;

const body = z.object({ boardId: z.uuid(), target: z.enum(COMPILE_TARGETS), graph: graphSchema });

/** 20 compiles an hour for each account, and 400 a day for the whole app so one busy afternoon cannot empty the quota. */
const PER_USER = { limit: 20, window: 3600 };
const PER_APP = { limit: 400, window: 86_400 };

export const POST = route("ai.compile", async (request) => {
  const userId = await requireUserId();
  const input = await readJson(request, body, 700_000);

  const access = await asUser(userId, async (tx) => {
    const rows = await tx.execute<{ view: boolean; edit: boolean }>(sql`select archboard_private.can_view(${input.boardId}::uuid) as view, archboard_private.can_edit(${input.boardId}::uuid) as edit`);
    return rows[0];
  });
  if (!access?.view) throw notFound("Board");
  if (!access.edit) throw new AppError(403, "FORBIDDEN", "Hanya pemilik dan editor yang bisa memakai kompiler AI.");

  const model = geminiModels();
  await rateLimit("ai:user", userId, PER_USER.limit, PER_USER.window);
  await rateLimit("ai:app", "all", PER_APP.limit, PER_APP.window);

  const result = await compileDiagram({ model, target: input.target, graph: input.graph, signal: request.signal });

  // The answer is the point. If the history cannot be saved, the person still gets it.
  await asUser(userId, (tx) => tx.insert(aiGenerations).values({ boardId: input.boardId, targetFormat: input.target, generatedOutput: storedOutput(result) }))
    .catch((error: unknown) => log("warn", "ai.history_failed", { error }));

  return result;
});
