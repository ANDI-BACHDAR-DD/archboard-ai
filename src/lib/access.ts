import type { AccessMode } from "./db/schema";

export const ACCESS_INFO: Record<AccessMode, { label: string; summary: string }> = {
  PRIVATE: { label: "Privat", summary: "Hanya kamu dan orang di daftar kolaborator." },
  PUBLIC_VIEW: { label: "Tautan: bisa melihat", summary: "Siapa pun yang punya tautan bisa membuka board ini tanpa mengubahnya." },
  PUBLIC_EDIT: { label: "Tautan: bisa mengedit", summary: "Siapa pun yang punya tautan dan sudah masuk bisa ikut mengedit." },
};

export const ROLE_LABEL = { OWNER: "Pemilik", EDITOR: "Editor", VIEWER: "Pelihat", GUEST_VIEW: "Tamu", GUEST_EDIT: "Tamu" } as const;
