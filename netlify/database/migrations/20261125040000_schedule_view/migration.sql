-- The Schedule page can show the grid "Compact" (one line per cell, so every worker fits on one laptop screen) or
-- "Detailed" (as before). The choice is remembered with the login, like the language (profiles.lang): the same
-- manager sees the same view on any computer.
-- A migration: NEVER edit after it has been applied — add a new migration instead.
alter table profiles add column schedule_compact boolean not null default false;

create function set_my_schedule_view(p_compact boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_compact is null then raise exception using errcode = 'SL001', message = 'Choose Compact or Detailed'; end if;
  update profiles set schedule_compact = p_compact where user_id = app_user();
end $$;
grant execute on function set_my_schedule_view(boolean) to shiftlex_app;
