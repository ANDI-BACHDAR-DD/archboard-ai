-- Drizzle names every column in an INSERT and sends DEFAULT for the ones the code leaves out, and PostgreSQL checks
-- the INSERT privilege on each named column, DEFAULT or not. So archboard_member needs INSERT on all columns.
-- What a user must not choose is decided here instead: their rows are never demo boards, and the timestamps are
-- the database's own clock.
create function archboard_private.member_insert_defaults() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'archboard_member' then
    new.created_at := now();
    if tg_table_name = 'boards' then
      new.updated_at := now();
      new.is_demo := false;
    end if;
  end if;
  return new;
end $$;

create trigger member_insert_defaults before insert on archboard.boards
  for each row execute function archboard_private.member_insert_defaults();
create trigger member_insert_defaults before insert on archboard.ai_generations
  for each row execute function archboard_private.member_insert_defaults();

grant insert on archboard.boards, archboard.ai_generations to archboard_member;

-- INSERT ... RETURNING checks the new row against the SELECT policy too. can_view() looks the board up with the
-- statement's starting snapshot, where the new row does not exist yet, so the owner test has to be inline.
-- It also saves the lookup on the most common case, a user reading their own boards.
drop policy member_read on archboard.boards;
create policy member_read on archboard.boards for select to archboard_member
  using (owner_id = (select archboard_private.uid()) or archboard_private.can_view(id));
drop policy member_edit on archboard.boards;
create policy member_edit on archboard.boards for update to archboard_member
  using (owner_id = (select archboard_private.uid()) or archboard_private.can_edit(id))
  with check (owner_id = (select archboard_private.uid()) or archboard_private.can_edit(id));
drop policy owner_delete on archboard.boards;
create policy owner_delete on archboard.boards for delete to archboard_member using (owner_id = (select archboard_private.uid()));
