-- Who may join which realtime channel. Each board has two private Supabase Realtime channels:
--   archboard:board:<id>:doc   Yjs updates. Everyone who may see the board receives them (guests too, on a public
--                              link); only the owner and editors may send, so a viewer cannot change other people's
--                              copy of the diagram.
--   archboard:board:<id>:room  presence and cursors. Everyone on the board's list sends and receives, viewers too,
--                              so their cursors show; signed-out guests do neither.
-- Realtime checks these policies once, when a client joins a channel, by running a query on realtime.messages as
-- that client's role (anon or authenticated, with the user's JWT).
--
-- The browser roles have no access to the archboard schemas, so the check is one SECURITY DEFINER function in a
-- schema of its own that holds nothing else.
create schema archboard_realtime;
revoke all on schema archboard_realtime from public;
grant usage on schema archboard_realtime to anon, authenticated;

create function archboard_realtime.allowed(p_topic text, p_send boolean) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  parts text[];
  board archboard.boards;
  viewer uuid := auth.uid();
  role_text text;
begin
  parts := regexp_match(p_topic, '^archboard:board:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):(doc|room)$');
  if parts is null then return false; end if;
  select * into board from archboard.boards where id = parts[1]::uuid;
  if not found then return false; end if;
  if viewer is not null then
    if board.owner_id = viewer then role_text := 'OWNER';
    else select c.role::text into role_text from archboard.board_collaborators c where c.board_id = board.id and c.user_id = viewer;
    end if;
  end if;
  if parts[2] = 'room' then return role_text is not null; end if;
  if p_send then return role_text in ('OWNER', 'EDITOR'); end if;
  return role_text is not null or board.access_mode <> 'PRIVATE';
end $$;

revoke execute on function archboard_realtime.allowed(text, boolean) from public;
grant execute on function archboard_realtime.allowed(text, boolean) to anon, authenticated;

-- Scoped by topic inside the function: for any channel that is not an ArchBoard one it returns false, so these
-- policies never widen access to the other apps' channels in this project.
create policy archboard_receive on realtime.messages for select to anon, authenticated
  using (archboard_realtime.allowed((select realtime.topic()), false));
create policy archboard_send on realtime.messages for insert to authenticated
  with check (archboard_realtime.allowed((select realtime.topic()), true));
