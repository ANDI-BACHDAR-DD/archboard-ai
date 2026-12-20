"use server";

import { revalidatePath } from "next/cache";
import { attempt } from "@/lib/action";
import { createBoard, deleteBoard, duplicateBoard, listCollaborators, removeCollaborator, renameBoard, setAccessMode, setCollaboratorRole } from "@/lib/boards";
import { accessInput, boardId, collaboratorInput, createBoardInput, removeCollaboratorInput, renameBoardInput } from "@/lib/validation";

// Inputs arrive as `unknown`: a server action is a public endpoint, whatever the TypeScript types on the caller say.

export async function createBoardAction(input: unknown) {
  return attempt("board.create", async ({ user }) => {
    const id = await createBoard(user.id, createBoardInput.parse(input));
    revalidatePath("/dashboard");
    return { id };
  });
}

export async function renameBoardAction(input: unknown) {
  return attempt("board.rename", async ({ user }) => {
    await renameBoard(user.id, renameBoardInput.parse(input));
    revalidatePath("/dashboard");
  });
}

export async function duplicateBoardAction(id: unknown) {
  return attempt("board.duplicate", async ({ user }) => {
    const copy = await duplicateBoard(user.id, boardId.parse(id));
    revalidatePath("/dashboard");
    return { id: copy };
  });
}

export async function deleteBoardAction(id: unknown) {
  return attempt("board.delete", async ({ user }) => {
    await deleteBoard(user.id, boardId.parse(id));
    revalidatePath("/dashboard");
  });
}

export async function setAccessAction(input: unknown) {
  return attempt("board.access", async ({ user }) => {
    const { id, accessMode } = accessInput.parse(input);
    await setAccessMode(user.id, id, accessMode);
    revalidatePath("/dashboard");
  });
}

export async function listCollaboratorsAction(id: unknown) {
  return attempt("board.collaborators", ({ user }) => listCollaborators(user.id, boardId.parse(id)));
}

export async function setCollaboratorRoleAction(input: unknown) {
  return attempt("board.collaborator_role", async ({ user }) => {
    const { boardId: id, userId, role } = collaboratorInput.parse(input);
    await setCollaboratorRole(user.id, id, userId, role);
  });
}

export async function removeCollaboratorAction(input: unknown) {
  return attempt("board.collaborator_remove", async ({ user }) => {
    const { boardId: id, userId } = removeCollaboratorInput.parse(input);
    await removeCollaborator(user.id, id, userId);
    revalidatePath("/dashboard");
  });
}

export async function leaveBoardAction(id: unknown) {
  return attempt("board.leave", async ({ user }) => {
    await removeCollaborator(user.id, boardId.parse(id), user.id);
    revalidatePath("/dashboard");
  });
}
