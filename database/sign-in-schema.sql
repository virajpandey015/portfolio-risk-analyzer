-- Saved work and usage records for Portfolio Lab accounts.
-- Run once, in one go, on an empty Supabase project: the test project first, then the live one.
-- Requests reach these tables as the signed-in customer, so these rules, not the website, keep customers apart.
begin;

-- Functions here cannot be called through Supabase's public API.
create schema private;

create table public.saved_items (
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  id uuid not null, -- chosen by the browser, so sending the same create twice cannot make a duplicate
  kind text not null check (kind in ('study', 'story', 'game')),
  name text not null check (char_length(name) between 1 and 80),
  story_id text check (char_length(story_id) between 1 and 80),
  -- json, not jsonb: it keeps the exact text sent, so sizes and "is it identical?" match what the browser has.
  -- Vercel allows 4.5 MB per request and reply, so send and open content and prices in separate requests.
  content json not null check (json_typeof(content) = 'object'),
  prices json check (json_typeof(prices) = 'object'), -- set once at creation; Postgres does not rewrite it on later saves
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner, id), -- includes the owner, so one customer's IDs never clash with or reveal another's
  unique (owner, story_id), -- one saved copy per story
  check ((kind = 'story') = (story_id is not null)),
  check ((kind = 'study') = (prices is not null)),
  constraint content_size check (octet_length(content::text) <= 1572864) -- 1.5 MB
);

-- Save with "where version = <the version you opened>": no row changed means someone saved a newer copy.
create function private.before_item_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
    new.updated_at := now();
  else
    -- Checked here because a table check would measure the unchanged prices again on every save.
    if octet_length(new.prices::text) > 4194304 then -- 4 MB
      raise exception 'prices_too_large' using errcode = 'check_violation';
    end if;
    -- One create at a time per customer, so two tabs cannot both take the last place.
    perform pg_advisory_xact_lock(hashtextextended(new.owner::text, 0));
    -- Ignores the same ID, so retrying the 20th create is a duplicate and not a refusal.
    if (select count(*) from public.saved_items i
        where i.owner = new.owner and i.kind = new.kind and i.id <> new.id) >= 20 then
      raise exception 'item_limit' using errcode = 'check_violation';
    end if;
  end if;
  -- 25 MB in total per customer, so a few accounts cannot fill the database for everyone.
  if pg_column_size(new.content) + coalesce(pg_column_size(new.prices), 0) + coalesce((
      select sum(pg_column_size(i.content) + coalesce(pg_column_size(i.prices), 0)) from public.saved_items i
      where i.owner = new.owner and i.id <> new.id), 0) > 26214400 then
    raise exception 'storage_limit' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger before_write before insert or update on public.saved_items
  for each row execute function private.before_item_write();

-- Action names only. Never add holdings, amounts, tickers, file names or text here.
-- shortcut: no limit on how many a customer can record, add one if the table grows unexpectedly.
create table public.events (
  id bigint generated always as identity primary key,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  action text not null check (action in ('signed_in', 'opened_understanding', 'opened_portfolio', 'opened_story',
    'created_study', 'finished_story', 'saved_game', 'downloaded_report')),
  at timestamptz not null default now()
);
create index on public.events (owner, at);

-- Supabase may grant everything on new tables by default. Take it all back, then allow only what is needed.
alter table public.saved_items enable row level security;
alter table public.events enable row level security;
revoke all on public.saved_items, public.events from public, anon, authenticated;
grant select, delete on public.saved_items to authenticated;
grant insert (owner, id, kind, name, story_id, content, prices) on public.saved_items to authenticated;
grant update (name, content) on public.saved_items to authenticated;
grant insert (owner, action) on public.events to authenticated;

create policy "read own" on public.saved_items for select to authenticated using (owner = (select auth.uid()));
create policy "create own" on public.saved_items for insert to authenticated with check (owner = (select auth.uid()));
create policy "save own" on public.saved_items for update to authenticated
  using (owner = (select auth.uid())) with check (owner = (select auth.uid()));
create policy "delete own" on public.saved_items for delete to authenticated using (owner = (select auth.uid()));
create policy "record own" on public.events for insert to authenticated with check (owner = (select auth.uid()));

-- The owners' private report, read in the Supabase dashboard. Never add "reporting" to the API's exposed schemas.
create schema reporting;
create view reporting.customers as
select u.id, coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name') as name, u.email,
  u.created_at as signed_up, greatest(u.last_sign_in_at, e.last_action) as last_visit, coalesce(e.actions, '{}') as actions
from auth.users u left join (
  select owner, max(last_at) as last_action, jsonb_object_agg(action, times) as actions
  from (select owner, action, count(*) as times, max(at) as last_at from public.events group by owner, action) counts
  group by owner
) e on e.owner = u.id;
revoke all on reporting.customers from public, anon, authenticated;

commit;
