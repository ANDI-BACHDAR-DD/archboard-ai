"use server";

import { z } from "zod";
import { attempt } from "@/lib/action";
import { currentUser } from "@/lib/auth";
import { saveBoardState } from "@/lib/boards";
import { boardId } from "@/lib/validation";

const saveInput = z.object({
  id: boardId,
  epoch: z.iso.datetime(),
  // A base64 Yjs update. The database caps the merged document at 4 million characters.
  state: z.string().min(1).max(4_000_000).regex(/^[A-Za-z0-9+/]*={0,2}$/),
});

/** The editor's cloud save: the browser's whole CRDT document, merged into the stored one on the server. */
export async function saveBoardAction(input: unknown) {
  // Checked before attempt(), which would send the browser to the login page and lose what is on the canvas.
  if (!(await currentUser())) return { ok: false as const, code: "SIGNED_OUT", message: "Sesimu berakhir. Masuk lagi di tab lain. Perubahanmu tetap tersimpan di browser ini." };
  return attempt("board.save", async ({ user }) => {
    const { id, epoch, state } = saveInput.parse(input);
    const result = await saveBoardState(user.id, id, epoch, state);
    return { savedAt: result.savedAt.toISOString(), graphProblem: result.graphProblem };
  });
}
