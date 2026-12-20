import { z } from "zod";
import { TEMPLATES } from "./graph/templates";

export const ACCESS_MODES = ["PRIVATE", "PUBLIC_VIEW", "PUBLIC_EDIT"] as const;
export const COLLABORATOR_ROLES = ["EDITOR", "VIEWER"] as const;

export const boardId = z.uuid("Board tidak ditemukan.");

const title = z.string().trim().min(1, "Judul tidak boleh kosong.").max(120, "Judul maksimal 120 karakter.");
const description = z.string().trim().max(500, "Deskripsi maksimal 500 karakter.").transform((v) => v || null);

export const createBoardInput = z.object({
  title,
  templateType: z.enum(TEMPLATES, "Pilih salah satu template."),
});

export const renameBoardInput = z.object({ id: boardId, title, description });

export const accessInput = z.object({ id: boardId, accessMode: z.enum(ACCESS_MODES, "Pilih siapa yang boleh membuka board.") });

export const collaboratorInput = z.object({ boardId, userId: z.uuid(), role: z.enum(COLLABORATOR_ROLES) });
export const removeCollaboratorInput = z.object({ boardId, userId: z.uuid() });

export type CreateBoardInput = z.infer<typeof createBoardInput>;
export type RenameBoardInput = z.infer<typeof renameBoardInput>;
