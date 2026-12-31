-- Run in the Supabase SQL Editor after sign-in-schema.sql, usage-rules.sql and delete-account.sql to prove the rules hold on that project.
-- Makes two pretend customers, attacks their work, then removes them. Any failure undoes everything.
begin;
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); item uuid := gen_random_uuid();
  n integer; attack text; passed integer := 0;
begin
  insert into auth.users (id, email) values (a, a || '@example.com'), (b, b || '@example.com');

  -- Customer A saves a study, then saves a change.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true),
    set_config('request.jwt.claim.sub', a::text, true), set_config('role', 'authenticated', true);
  insert into public.saved_items (id, kind, name, content, prices) values (item, 'study', 'A private study', '{}', '{}');
  update public.saved_items set name = 'A saved study' where id = item and version = 1;
  if not exists (select 1 from public.saved_items where id = item and version = 2) then raise exception 'FAILED: A cannot save'; end if;
  update public.saved_items set name = 'Old copy' where id = item and version = 1;
  get diagnostics n = row_count; if n <> 0 then raise exception 'FAILED: an old copy overwrote a newer one'; end if;
  insert into public.events (action) values ('created_study');
  insert into public.events (action) values ('opened_story');
  insert into public.events (action) values ('opened_story');
  passed := passed + 3;

  -- Customer B tries to see, change and delete it.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true),
    set_config('request.jwt.claim.sub', b::text, true);
  if exists (select 1 from public.saved_items) then raise exception 'FAILED: B can see saved work'; end if;
  update public.saved_items set name = 'Stolen';
  get diagnostics n = row_count; if n <> 0 then raise exception 'FAILED: B changed saved work'; end if;
  delete from public.saved_items;
  get diagnostics n = row_count; if n <> 0 then raise exception 'FAILED: B deleted saved work'; end if;
  passed := passed + 3;

  -- These must all be refused, first for customer B and then for a signed-out visitor.
  foreach attack in array array[
    format('insert into public.saved_items (owner, id, kind, name, content) values (%L, gen_random_uuid(), ''game'', ''x'', ''{}'')', a),
    format('insert into public.events (owner, action) values (%L, ''signed_in'')', a),
    'select * from public.events', 'select * from reporting.customers', 'select * from auth.users',
    'update public.saved_items set prices = ''{}''', 'update public.saved_items set version = 9', 'truncate public.saved_items',
    'anon', 'select * from public.saved_items', 'delete from public.saved_items', 'select * from public.events',
    'insert into public.events (action) values (''signed_in'')', 'select * from reporting.customers', 'select * from auth.users',
    'select public.delete_account()'
  ] loop
    if attack = 'anon' then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.jwt.claim.sub', '', true), set_config('role', 'anon', true);
      continue;
    end if;
    begin
      execute attack;
      raise exception using errcode = 'P0002', message = 'FAILED: this was allowed: ' || attack;
    exception when insufficient_privilege then passed := passed + 1;
    end;
  end loop;

  -- Back to the project owner: the report counts A, and deleting the accounts removes every row.
  perform set_config('role', 'none', true);
  if (select actions ->> 'created_study' from reporting.customers where id = a) is distinct from '1' then raise exception 'FAILED: the customer report is wrong'; end if;
  if (select actions ->> 'opened_story' from reporting.customers where id = a) is distinct from '1' then raise exception 'FAILED: opening a section twice was counted twice. Run usage-rules.sql first'; end if;
  -- Customer B deletes their own account. Customer A keeps theirs.
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true),
    set_config('request.jwt.claim.sub', b::text, true), set_config('role', 'authenticated', true);
  perform public.delete_account();
  perform set_config('role', 'none', true);
  if exists (select 1 from auth.users where id = b) or not exists (select 1 from auth.users where id = a) then
    raise exception 'FAILED: deleting your own account removed the wrong one'; end if;
  delete from auth.users where id = a;
  if exists (select 1 from public.saved_items where owner in (a, b)) or exists (select 1 from public.events where owner in (a, b)) then
    raise exception 'FAILED: deleting an account left rows behind'; end if;
  if exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r', 'p') and not relrowsecurity) then
    raise exception 'FAILED: a public table is not locked'; end if;
  passed := passed + 5;
  perform set_config('portfolio.check', 'ALL ' || passed || ' CHECKS PASSED', false);
end $$;
commit;
select current_setting('portfolio.check') as result;
