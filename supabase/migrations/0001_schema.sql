-- ArchBoard lives in its own schemas, next to other apps in the same Supabase project.
-- A board's diagram is stored twice: graph_data is readable JSON (nodes and edges, for the dashboard preview and the
-- AI compiler), and yjs_state_base64 is the CRDT document the realtime editor resumes from.

create schema archboard;
create schema archboard_private;

create type archboard.template_type     as enum ('BLANK', 'ARCHITECTURE', 'ERD');
create type archboard.access_mode       as enum ('PRIVATE', 'PUBLIC_VIEW', 'PUBLIC_EDIT');
create type archboard.collaborator_role as enum ('EDITOR', 'VIEWER');
create type archboard.ai_target         as enum ('POSTGRES_SQL', 'DRIZZLE_TS', 'DOCKER_COMPOSE', 'ARCH_REVIEW');

create table archboard.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text not null check (email = lower(email) and char_length(email) <= 254),
  full_name     text not null check (char_length(full_name) between 1 and 80),
  avatar_url    text check (avatar_url ~ '^https://' and char_length(avatar_url) <= 500),
  -- Set only on the shared demo account: when its boards were last rebuilt.
  demo_reset_at timestamptz,
  created_at    timestamptz not null default now()
);

create table archboard.boards (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references archboard.profiles (id) on delete cascade,
  title            text not null check (char_length(title) between 1 and 120),
  description      text check (char_length(description) <= 500),
  template_type    archboard.template_type not null default 'BLANK',
  -- PRIVATE: owner and the people on the collaborator list. PUBLIC_VIEW / PUBLIC_EDIT: anyone with the link,
  -- who joins the list with that role when they open it while signed in.
  access_mode      archboard.access_mode not null default 'PRIVATE',
  graph_data       jsonb not null default '{"nodes": [], "edges": []}',
  yjs_state_base64 text check (char_length(yjs_state_base64) <= 4000000),
  thumbnail_url    text check (thumbnail_url ~ '^https://' and char_length(thumbnail_url) <= 500),
  is_demo          boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  -- The application validates the full shape with Zod. The database keeps the two invariants every reader relies on,
  -- and a size cap so one board cannot grow without limit through the auto-save.
  check (jsonb_typeof(graph_data -> 'nodes') = 'array' and jsonb_typeof(graph_data -> 'edges') = 'array'),
  check (pg_column_size(graph_data) <= 2000000)
);
create index boards_owner_recent on archboard.boards (owner_id, updated_at desc);

create table archboard.board_collaborators (
  id         uuid primary key default gen_random_uuid(),
  board_id   uuid not null references archboard.boards (id) on delete cascade,
  user_id    uuid not null references archboard.profiles (id) on delete cascade,
  role       archboard.collaborator_role not null,
  created_at timestamptz not null default now(),
  unique (board_id, user_id)
);
-- "Shared with me" on the dashboard reads by user.
create index board_collaborators_user on archboard.board_collaborators (user_id);

create table archboard.ai_generations (
  id               uuid primary key default gen_random_uuid(),
  board_id         uuid not null references archboard.boards (id) on delete cascade,
  target_format    archboard.ai_target not null,
  generated_output text not null check (char_length(generated_output) <= 200000),
  created_at       timestamptz not null default now()
);
create index ai_generations_board_recent on archboard.ai_generations (board_id, created_at desc);

-- Fixed-window counters for the demo button and, later, the AI compiler. Keys are hashes, never IP addresses.
create table archboard_private.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         integer not null default 1,
  primary key (key, window_start)
);
