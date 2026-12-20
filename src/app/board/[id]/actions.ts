"use server";

import { attempt } from "@/lib/action";
import { currentUser } from "@/lib/auth";
import { saveGraph } from "@/lib/boards";
import { AppError } from "@/lib/errors";
import { graphSchema } from "@/lib/graph/schema";
import { boardId } from "@/lib/validation";

/** The editor's auto-save. The whole diagram is validated again here: the browser is not trusted to send a valid one. */
export async function saveGraphAction(id: unknown, graph: unknown) {
  // Checked before attempt(), which would send the browser to the login page and lose what is on the canvas.
  if (!(await currentUser())) return { ok: false as const, code: "SIGNED_OUT", message: "Sesimu berakhir. Masuk lagi di tab lain, lalu klik Coba lagi." };
  return attempt("board.save", async ({ user }) => {
    const parsed = graphSchema.safeParse(graph);
    if (!parsed.success) {
      // The first problem, in words the person can act on ("Kolom id ada dua kali di tabel users.").
      throw new AppError(422, "INVALID_GRAPH", parsed.error.issues[0]?.message ?? "Diagram tidak valid.");
    }
    const { updatedAt } = await saveGraph(user.id, boardId.parse(id), parsed.data);
    return { savedAt: updatedAt.toISOString() };
  });
}
