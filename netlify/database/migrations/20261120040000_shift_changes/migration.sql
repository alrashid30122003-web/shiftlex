-- Worker side, step 1: a worker sees when a manager changed a shift AFTER the week was sent to workers.
-- Until now a moved, added, shortened or removed shift simply looked different on the worker's page, without a word.
--
-- The database itself notes it (a trigger, like the change log): who changed the shift and when, by the site's clock
-- (the demo clock in demo mode, so the date fits what the worker sees as "today").
-- Noted only when ALL of this is true:
--   · a manager or the general manager did it by hand (not the worker, not the automatic steps of the system),
--   · the week of the shift was already sent to workers (schedule_weeks.published_at),
--   · something the worker cares about changed: the person, the day, the hours, the station, or the kind of day.

alter table shifts
  add column changed_at timestamptz,                 -- when a manager last changed it after the week was sent
  add column changed_by text,                        -- that manager's name, as the worker reads it
  add column changed_from uuid references workers(id);   -- who had the shift before it was given to somebody else

create function mark_shift_change() returns trigger language plpgsql security definer set search_path = public as $$
declare who text;
begin
  select p.full_name into who from profiles p
   where p.user_id = app_user() and p.role in ('manager', 'gm')
     and p.user_id <> '00000000-0000-0000-0000-000000000001';   -- the system's own login is not a person
  if who is null then return new; end if;
  if not exists (select 1 from schedule_weeks w join stations s on s.branch_id = w.branch_id
                 where s.id = new.station_id and w.week_start = date_trunc('week', new.day)::date and w.published_at is not null) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.changed_at := app_now(); new.changed_by := who;
  elsif (new.worker_id, new.day, new.start_time, new.end_time, new.kind, new.station_id)
        is distinct from (old.worker_id, old.day, old.start_time, old.end_time, old.kind, old.station_id) then
    new.changed_at := app_now(); new.changed_by := who;
    if new.worker_id is distinct from old.worker_id then new.changed_from := old.worker_id; end if;
  end if;
  return new;
end $$;
create trigger shifts_mark_change before insert or update on shifts for each row execute function mark_shift_change();

-- the two new columns at the end of the view every page reads (cancelled shifts stay out, as before)
create or replace view v_shifts with (security_invoker = true) as
select sh.id, sh.day, sh.start_time, sh.end_time, sh.kind, sh.rate, sh.note,
       st.id as station_id, st.name as station, st.code as station_code, b.letter as branch, b.letter || '-' || st.code as zone,
       sh.worker_id, w.full_name as worker, wb.letter || '-' || lpad(w.seq::text, 3, '0') as worker_code,
       sh.break_minutes, sh.changed_at, sh.changed_by
from shifts sh join stations st on st.id = sh.station_id join branches b on b.id = st.branch_id
left join workers w on w.id = sh.worker_id left join branches wb on wb.id = w.branch_id
where sh.kind <> 'cancelled';

-- The days on which a manager took a shift AWAY from the person who is asking (removed it, or gave it to somebody
-- else) after the week was sent. Such a shift is no longer among the worker's own shifts, so the page cannot read it;
-- this function answers with the day, the time of the change and the manager's name only. Nothing about who got it.
create function my_removed_days(p_from date, p_to date)
returns table(o_day date, o_at timestamptz, o_by text)
language sql stable security definer set search_path = public as $$
  select sh.day, max(sh.changed_at), (array_agg(sh.changed_by order by sh.changed_at desc))[1]
  from shifts sh
  where sh.day between p_from and p_to and sh.changed_at is not null and my_worker() is not null
    and ((sh.worker_id = my_worker() and sh.kind = 'cancelled')
      or (sh.changed_from = my_worker() and sh.worker_id is distinct from my_worker()))
  group by sh.day
$$;
grant execute on function my_removed_days(date, date) to shiftlex_app;
