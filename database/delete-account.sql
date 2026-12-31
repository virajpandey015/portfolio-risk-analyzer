-- Lets a signed-in customer delete their own account, and nobody else's. Run after sign-in-schema.sql. Safe to run again.
-- Deleting the account removes their saved work and usage records with it, because those rows belong to it.
-- Supabase's Security Advisor may point out that signed-in customers can call this. That is the intention:
-- it takes no input and only ever acts on the caller, and it keeps Supabase's secret key off the website's server.
begin;
create or replace function public.delete_account() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke all on function public.delete_account() from public, anon, authenticated;
grant execute on function public.delete_account() to authenticated;
commit;
