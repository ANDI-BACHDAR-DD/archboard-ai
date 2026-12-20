-- Access model, the same shape as the other apps in this project but with roles of its own:
--   archboard_app     the server's login role: sign-up, opening shared links, the demo reset.
--   archboard_member  no login. The server switches to it (SET LOCAL ROLE) for every query made for a signed-in
--                     user, and row-level security decides which boards that person may see or change.
--   anon, authenticated  Supabase's browser roles get nothing. The schema is not exposed through the Data API,
--                     and even if it were, these roles have no grants on it.
do $$ begin
  if not exists (select from pg_roles where rolname = 'archboard_member') then create role archboard_member nologin; end if;
  if not exists (select from pg_roles where rolname = 'archboard_app') then create role archboard_app login noinherit; end if;
end $$;
grant archboard_member to archboard_app;

revoke all on schema archboard, archboard_private from public;
grant usage on schema archboard, archboard_private to archboard_app, archboard_member;

create function archboard_private.uid() returns uuid language sql stable set search_path = '' as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

-- What the current user may do on a board: OWNER, EDITOR, VIEWER, or null for nothing.
-- SECURITY DEFINER, so the policies below can ask about a board without running the boards policy again.
create function archboard_private.board_role(p_board uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when b.owner_id = archboard_private.uid() then 'OWNER'
    else (select c.role::text from archboard.board_collaborators c where c.board_id = b.id and c.user_id = archboard_private.uid())
  end
  from archboard.boards b where b.id = p_board
$$;

create function archboard_private.can_view(p_board uuid) returns boolean
language sql stable set search_path = '' as $$ select archboard_private.board_role(p_board) is not null $$;

create function archboard_private.can_edit(p_board uuid) returns boolean
language sql stable set search_path = '' as $$ select archboard_private.board_role(p_board) in ('OWNER', 'EDITOR') $$;

create function archboard_private.owns(p_board uuid) returns boolean
language sql stable set search_path = '' as $$ select archboard_private.board_role(p_board) = 'OWNER' $$;

-- Collaborators see each other's names on a shared board. Nobody else's profile is visible.
create function archboard_private.shares_board_with(p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from archboard.boards b
    where (b.owner_id = p_profile or exists (select 1 from archboard.board_collaborators c where c.board_id = b.id and c.user_id = p_profile))
      and (b.owner_id = archboard_private.uid() or exists (select 1 from archboard.board_collaborators c where c.board_id = b.id and c.user_id = archboard_private.uid()))
  )
$$;

-- Opening a shared link while signed in puts the visitor on the collaborator list, so the board appears under
-- "Dibagikan ke saya" and stays reachable. PUBLIC_EDIT grants EDITOR (and upgrades an earlier VIEWER); PUBLIC_VIEW
-- grants VIEWER and never downgrades anyone. Returns the visitor's role after joining, or null for a private board
-- they are not on.
create function archboard_private.join_board(p_board uuid, p_user uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  b archboard.boards;
  current_role_text text;
begin
  select * into b from archboard.boards where id = p_board;
  if not found then return null; end if;
  if b.owner_id = p_user then return 'OWNER'; end if;
  if b.access_mode = 'PUBLIC_EDIT' then
    insert into archboard.board_collaborators (board_id, user_id, role) values (p_board, p_user, 'EDITOR')
    on conflict (board_id, user_id) do update set role = 'EDITOR';
    return 'EDITOR';
  end if;
  if b.access_mode = 'PUBLIC_VIEW' then
    insert into archboard.board_collaborators (board_id, user_id, role) values (p_board, p_user, 'VIEWER')
    on conflict (board_id, user_id) do nothing;
  end if;
  select role::text into current_role_text from archboard.board_collaborators where board_id = p_board and user_id = p_user;
  return current_role_text;
end $$;

-- Editors change the diagram; only the owner changes the board's title, description and who may open it.
-- Column grants cannot tell an owner from an editor, because both act as archboard_member, so this trigger does.
create function archboard_private.guard_board_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.owner_id is distinct from old.owner_id or new.is_demo is distinct from old.is_demo or new.created_at is distinct from old.created_at then
    raise exception 'owner_id, is_demo and created_at cannot change' using errcode = '42501';
  end if;
  if current_user = 'archboard_member' and old.owner_id is distinct from archboard_private.uid() and (
       new.title is distinct from old.title
    or new.description is distinct from old.description
    or new.access_mode is distinct from old.access_mode
    or new.template_type is distinct from old.template_type) then
    raise exception 'Only the board owner can change its settings' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger guard_board_update before update on archboard.boards
  for each row execute function archboard_private.guard_board_update();

-- Counts one hit and says whether the caller is still within the limit.
create function archboard_private.hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean language sql security definer set search_path = '' as $$
  insert into archboard_private.rate_limits as r (key, window_start)
  values (p_key, to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds))
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning r.hits <= p_limit;
$$;

alter table archboard.profiles             enable row level security;
alter table archboard.boards               enable row level security;
alter table archboard.board_collaborators  enable row level security;
alter table archboard.ai_generations       enable row level security;
alter table archboard_private.rate_limits  enable row level security;

-- Signed-in users ----------------------------------------------------------------------------------------------
grant select on archboard.profiles, archboard.boards, archboard.board_collaborators, archboard.ai_generations to archboard_member;
grant update (full_name, avatar_url) on archboard.profiles to archboard_member;
grant insert (owner_id, title, description, template_type, access_mode, graph_data, yjs_state_base64),
      update (title, description, template_type, access_mode, graph_data, yjs_state_base64, thumbnail_url),
      delete on archboard.boards to archboard_member;
-- Nobody adds themselves: joining goes through join_board(). The owner changes roles and removes people;
-- anyone may leave a board.
grant update (role), delete on archboard.board_collaborators to archboard_member;
grant insert (board_id, target_format, generated_output) on archboard.ai_generations to archboard_member;

create policy visible on archboard.profiles for select to archboard_member
  using (id = (select archboard_private.uid()) or archboard_private.shares_board_with(id));
create policy own_update on archboard.profiles for update to archboard_member
  using (id = (select archboard_private.uid())) with check (id = (select archboard_private.uid()));

create policy member_read on archboard.boards for select to archboard_member using (archboard_private.can_view(id));
create policy member_create on archboard.boards for insert to archboard_member with check (owner_id = (select archboard_private.uid()));
create policy member_edit on archboard.boards for update to archboard_member
  using (archboard_private.can_edit(id)) with check (archboard_private.can_edit(id));
create policy owner_delete on archboard.boards for delete to archboard_member using (archboard_private.owns(id));

create policy member_read on archboard.board_collaborators for select to archboard_member using (archboard_private.can_view(board_id));
create policy owner_update on archboard.board_collaborators for update to archboard_member
  using (archboard_private.owns(board_id)) with check (archboard_private.owns(board_id));
create policy owner_or_self_delete on archboard.board_collaborators for delete to archboard_member
  using (archboard_private.owns(board_id) or user_id = (select archboard_private.uid()));

create policy member_read on archboard.ai_generations for select to archboard_member using (archboard_private.can_view(board_id));
create policy editor_insert on archboard.ai_generations for insert to archboard_member with check (archboard_private.can_edit(board_id));

-- The server --------------------------------------------------------------------------------------------------
grant select, insert, update, delete on archboard.profiles, archboard.boards, archboard.board_collaborators,
  archboard.ai_generations to archboard_app;
grant select, insert, update, delete on archboard_private.rate_limits to archboard_app;

create policy server_all on archboard.profiles            for all to archboard_app using (true) with check (true);
create policy server_all on archboard.boards              for all to archboard_app using (true) with check (true);
create policy server_all on archboard.board_collaborators for all to archboard_app using (true) with check (true);
create policy server_all on archboard.ai_generations      for all to archboard_app using (true) with check (true);
create policy server_all on archboard_private.rate_limits for all to archboard_app using (true) with check (true);

revoke execute on all functions in schema archboard_private from public;
grant execute on function archboard_private.uid(), archboard_private.board_role(uuid), archboard_private.can_view(uuid),
  archboard_private.can_edit(uuid), archboard_private.owns(uuid), archboard_private.shares_board_with(uuid)
  to archboard_app, archboard_member;
grant execute on function archboard_private.join_board(uuid, uuid), archboard_private.hit_rate_limit(text, integer, integer) to archboard_app;
