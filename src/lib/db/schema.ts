import { boolean, jsonb, pgSchema, text, timestamp, uuid } from "drizzle-orm/pg-core";

// The SQL migrations in supabase/migrations are the source of truth, including what Drizzle cannot express:
// the size checks, the update guard trigger and the row-level security policies.
export const archboard = pgSchema("archboard");

export const templateType = archboard.enum("template_type", ["BLANK", "ARCHITECTURE", "ERD"]);
export const accessMode = archboard.enum("access_mode", ["PRIVATE", "PUBLIC_VIEW", "PUBLIC_EDIT"]);
export const collaboratorRole = archboard.enum("collaborator_role", ["EDITOR", "VIEWER"]);
export const aiTarget = archboard.enum("ai_target", ["POSTGRES_SQL", "DRIZZLE_TS", "DOCKER_COMPOSE", "ARCH_REVIEW"]);

export type AccessMode = (typeof accessMode.enumValues)[number];
export type CollaboratorRole = (typeof collaboratorRole.enumValues)[number];
export type BoardRole = "OWNER" | CollaboratorRole;

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const profiles = archboard.table("profiles", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull(),
  fullName: text("full_name").notNull(),
  avatarUrl: text("avatar_url"),
  demoResetAt: timestamp("demo_reset_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const boards = archboard.table("boards", {
  id: uuid("id").primaryKey().defaultRandom(),
  ownerId: uuid("owner_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  templateType: templateType("template_type").notNull().default("BLANK"),
  accessMode: accessMode("access_mode").notNull().default("PRIVATE"),
  // Validated with graphSchema (src/lib/graph/schema.ts) on the way in and out.
  graphData: jsonb("graph_data").$type<unknown>().notNull(),
  yjsStateBase64: text("yjs_state_base64"),
  thumbnailUrl: text("thumbnail_url"),
  isDemo: boolean("is_demo").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const boardCollaborators = archboard.table("board_collaborators", {
  id: uuid("id").primaryKey().defaultRandom(),
  boardId: uuid("board_id").notNull(),
  userId: uuid("user_id").notNull(),
  role: collaboratorRole("role").notNull(),
  createdAt: createdAt(),
});

export const aiGenerations = archboard.table("ai_generations", {
  id: uuid("id").primaryKey().defaultRandom(),
  boardId: uuid("board_id").notNull(),
  targetFormat: aiTarget("target_format").notNull(),
  generatedOutput: text("generated_output").notNull(),
  createdAt: createdAt(),
});
