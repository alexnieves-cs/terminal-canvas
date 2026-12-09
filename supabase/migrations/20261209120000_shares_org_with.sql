-- M763. Observer mode's question for the collab server: does the CALLER
-- share an organization with this person? Asked, as the caller, before
-- someone else's unshared presence room (tc:workspace:<owner>:<local id>)
-- is opened to them. A boolean only: it names no org and lists nobody.
-- private.shares_org is the accounts migration's helper; private is not
-- exposed over REST, so this is the one public door to it.
create function public.shares_org_with(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.shares_org(p_user)
$$;

revoke all on function public.shares_org_with(uuid) from public, anon;
grant execute on function public.shares_org_with(uuid) to authenticated;
