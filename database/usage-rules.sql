-- Keeps the usage report tidy: opening a section counts once an hour, and actions are deleted after 12 months.
-- Run after sign-in-schema.sql on each Supabase project. Running it again is safe.
begin;

create index if not exists events_at on public.events (at);

-- Runs as the project owner, because customers cannot read or delete usage records themselves.
create or replace function private.before_event_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Looks only at the signed-in customer, never at the owner they sent, so nobody can learn when someone else was active.
  if starts_with(new.action, 'opened_') and exists (select 1 from public.events e
      where e.owner = (select auth.uid()) and e.action = new.action and e.at > now() - interval '1 hour') then
    return null;
  end if;
  -- shortcut: old records go when anyone next does something, use a scheduled job if the site can sit unused for long.
  delete from public.events where at < now() - interval '12 months';
  return new;
end $$;
create or replace trigger before_write before insert on public.events
  for each row execute function private.before_event_write();

commit;
