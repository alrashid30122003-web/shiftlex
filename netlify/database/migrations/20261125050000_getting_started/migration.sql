-- The "Getting started" checklist on the manager's Schedule page can be hidden with "Hide this list". The choice is
-- remembered with the login (like the language and Compact / Detailed), so it stays hidden on any computer.
-- The ticks themselves are not stored: the page works them out from the restaurant's data each time.
-- A migration: NEVER edit after it has been applied — add a new migration instead.
alter table profiles add column getting_started_hidden boolean not null default false;

create function set_my_getting_started(p_hidden boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_hidden is null then raise exception using errcode = 'SL001', message = 'Show or hide?'; end if;
  update profiles set getting_started_hidden = p_hidden where user_id = app_user();
end $$;
grant execute on function set_my_getting_started(boolean) to shiftlex_app;
