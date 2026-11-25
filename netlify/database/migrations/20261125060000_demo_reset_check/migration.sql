-- "Reset demo" (Sent messages page, demo mode) rebuilds the whole database as a clean demo. It must never run on a
-- database that also holds somebody's own work, so the website asks this function first. It names what is in the way,
-- never who or what exactly (no names, no addresses):
--   own_restaurant  a restaurant group that signed up by itself (not the demonstration group)
--   real_logins     a login with an e-mail address that is not one of the demonstration's (@demo.shiftlex.lt)
-- A migration: NEVER edit after it has been applied — add a new migration instead.
create function demo_reset_blockers() returns text[] language sql stable security definer set search_path = public as $$
  select array_remove(array[
    case when exists (select 1 from groups where not is_demo) then 'own_restaurant' end,
    case when exists (select 1 from users where email not like '%@demo.shiftlex.lt' and email not like '%@shiftlex.local') then 'real_logins' end
  ], null)
$$;
grant execute on function demo_reset_blockers() to shiftlex_app;
