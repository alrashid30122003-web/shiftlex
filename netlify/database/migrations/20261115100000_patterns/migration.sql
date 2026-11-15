-- Work patterns: every restaurant draws its own schedule instead of the built-in 4/3 rotation.
-- A pattern is a cycle of 1–6 weeks; each day is rest or a shift with its own times. Each worker follows one pattern,
-- starting in a chosen week of the cycle (a pair = the same pattern, one person in week 1, the other in week 2).
-- Also: unpaid breaks, how many people a station needs per day, closing on public holidays, removing a shift.
-- A migration: NEVER edit after it has been deployed — add a new migration instead.

create table patterns (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references branches(id),   -- null = an example in the library that every restaurant can copy
  name text not null,
  weeks smallint not null check (weeks between 1 and 6),
  days jsonb not null,                      -- 7 × weeks entries, Monday first: null = rest, {"start":"09:00","end":"21:30"} = work
  anchor date not null check (extract(isodow from anchor) = 1),   -- the Monday on which week 1 of the cycle begins
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  check (jsonb_typeof(days) = 'array' and jsonb_array_length(days) = 7 * weeks)
);

alter table workers add column pattern_id uuid references patterns(id),
                    add column pattern_week smallint not null default 1 check (pattern_week between 1 and 6);
alter table stations add column headcount smallint not null default 1 check (headcount between 1 and 50);   -- people needed per day
-- unpaid breaks, e.g. [{"over": 5, "minutes": 60}, {"over": 10, "minutes": 120}]: a shift longer than 5 h has 1 h unpaid, longer than 10 h 2 h
alter table branches add column break_rule jsonb,
                     add column closed_on_holidays boolean not null default false;
alter table shifts add column break_minutes smallint not null default 0 check (break_minutes between 0 and 240);
-- a removed shift is kept (nobody deletes) and marked cancelled; it no longer counts anywhere
alter table shifts drop constraint shifts_kind_check;
alter table shifts add constraint shifts_kind_check check (kind in ('planned', 'cover', 'sick', 'leave', 'lent', 'cancelled'));

alter table patterns enable row level security;
create policy "read patterns" on patterns for select
  using (branch_id is null or manages(branch_id) or branch_id = my_branch());
create policy "manager adds patterns" on patterns for insert with check (branch_id is not null and manages(branch_id));
create policy "manager updates patterns" on patterns for update
  using (branch_id is not null and manages(branch_id)) with check (branch_id is not null and manages(branch_id));
create policy "manager updates branch" on branches for update using (manages(id)) with check (manages(id));
create trigger log_patterns after insert or update on patterns for each row execute function log_change();

grant select, insert, update on patterns to shiftlex_app;
grant update (break_rule, closed_on_holidays) on branches to shiftlex_app;

-- views: cancelled shifts disappear from everything that reads v_shifts; new columns at the end
create or replace view v_shifts with (security_invoker = true) as
select sh.id, sh.day, sh.start_time, sh.end_time, sh.kind, sh.rate, sh.note,
       st.id as station_id, st.name as station, st.code as station_code, b.letter as branch, b.letter || '-' || st.code as zone,
       sh.worker_id, w.full_name as worker, wb.letter || '-' || lpad(w.seq::text, 3, '0') as worker_code,
       sh.break_minutes
from shifts sh join stations st on st.id = sh.station_id join branches b on b.id = st.branch_id
left join workers w on w.id = sh.worker_id left join branches wb on wb.id = w.branch_id
where sh.kind <> 'cancelled';

create or replace view v_workers with (security_invoker = true) as
select w.id, w.branch_id, b.letter as branch, b.letter || '-' || lpad(w.seq::text, 3, '0') as code,
       w.full_name, w.station_id, s.code as station_code, s.name as station, b.letter || '-' || s.code as zone,
       w.pair_slot, w.citizenship, w.permit_expires, w.status, w.phone, w.seq, w.trained,
       w.pattern_id, w.pattern_week, p.name as pattern
from workers w join branches b on b.id = w.branch_id left join stations s on s.id = w.station_id
left join patterns p on p.id = w.pattern_id;

-- the open shift of a sick report keeps the same unpaid break as the shift it replaces
create or replace function report_sick(p_shift uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare s shifts; br uuid; who v_workers; open_id uuid; cov uuid; m uuid; zone text; label text;
begin
  select * into s from shifts where id = p_shift for update;
  if s.id is null or s.worker_id is null or s.kind not in ('planned', 'cover', 'lent') then raise exception 'This shift cannot be reported sick'; end if;
  br := station_branch(s.station_id);
  if not (s.worker_id = my_worker() or manages(br)) then raise exception 'Not allowed'; end if;
  if s.day < app_today() then raise exception 'This shift is in the past'; end if;
  select * into who from v_workers where id = s.worker_id;
  select b.letter || '-' || st.code into zone from stations st join branches b on b.id = st.branch_id where st.id = s.station_id;
  label := to_char(s.day, 'Dy DD Mon');

  update shifts set kind = 'sick', note = 'Reported sick ' || to_char(app_now() at time zone 'Europe/Vilnius', 'DD Mon HH24:MI') where id = p_shift;
  insert into shifts (station_id, worker_id, day, start_time, end_time, kind, rate, note, break_minutes)
  values (s.station_id, null, s.day, s.start_time, s.end_time, 'planned', case when s.kind = 'planned' then s.rate else 1.0 end, 'Open · needs cover', s.break_minutes)
  returning id into open_id;
  insert into covers (open_shift_id, sick_shift_id, branch_id, opened_at) values (open_id, p_shift, br, app_now()) returning id into cov;
  -- Sodra: NP-SD2 within 5 working days after the sick period ends (here: the reported day)
  insert into deadlines (branch_id, worker_id, kind, due, about, created_at)
  values (br, s.worker_id, 'NP-SD2', add_working_days(s.day, 5), 'Sick-leave notice to Sodra for ' || who.full_name || ' (' || who.code || '), sick from ' || label, app_now());
  perform log_cover(cov, who.full_name || ' (' || who.code || ') reported sick for ' || label || '. Shift ' || zone || ' opened.', false);
  for m in select managers_of(br) loop
    perform notify(m, null, 'Sick: ' || who.full_name || ' (' || who.code || ') · ' || label,
                   zone || ' ' || to_char(s.start_time, 'HH24:MI') || '–' || to_char(s.end_time, 'HH24:MI') || ' is open. Find a cover.',
                   '/schedule?branch=' || left(zone, 1) || '&week=' || (s.day - (extract(isodow from s.day)::int - 1)) || '&cover=' || open_id,
                   true, s.day <= app_today() + 1);
  end loop;
  return open_id;
end $$;

-- candidates' shift times now include the unpaid break, and removed shifts are left out
drop function candidate_shifts(uuid[], date, date);
create function candidate_shifts(p_workers uuid[], p_from date, p_to date)
returns table (id uuid, worker_id uuid, day date, start_time time, end_time time, kind text, rate numeric, station_id uuid, break_minutes smallint)
language sql stable security definer set search_path = public as $$
  select id, worker_id, day, start_time, end_time, kind, rate, station_id, break_minutes from shifts
  where worker_id = any(p_workers) and day between p_from and p_to and kind <> 'cancelled' and my_role() in ('manager', 'gm')
$$;
grant execute on function candidate_shifts(uuid[], date, date) to shiftlex_app;

-- ---------- the library: example patterns every restaurant can copy (times can be changed after copying) ----------
-- d(start, end) = a working day, null = rest. Monday first, one line per week.
create function pg_temp.d(s text, e text) returns jsonb language sql immutable as $$ select jsonb_build_object('start', s, 'end', e) $$;
insert into patterns (branch_id, name, weeks, anchor, days) values
(null, '4/3 rotation · first half', 2, date '2026-10-26', jsonb_build_array(
   pg_temp.d('10:00','22:00'), pg_temp.d('10:00','22:00'), pg_temp.d('10:00','22:00'), pg_temp.d('10:00','22:00'), null, null, null,
   pg_temp.d('10:00','22:00'), pg_temp.d('10:00','22:00'), pg_temp.d('10:00','22:00'), null, null, null, null)),
(null, '4/3 rotation · second half', 2, date '2026-10-26', jsonb_build_array(
   null, null, null, null, pg_temp.d('10:00','22:00'), pg_temp.d('10:00','22:00'), pg_temp.d('10:00','22:00'),
   null, null, null, pg_temp.d('10:00','22:00'), pg_temp.d('10:00','22:00'), pg_temp.d('10:00','22:00'), pg_temp.d('10:00','22:00'))),
(null, 'Long / short week', 2, date '2026-11-02', jsonb_build_array(
   pg_temp.d('10:00','22:00'), pg_temp.d('10:00','22:00'), null, null, pg_temp.d('10:00','22:00'), pg_temp.d('10:00','22:00'), pg_temp.d('10:00','22:00'),
   null, null, pg_temp.d('10:00','22:00'), pg_temp.d('10:00','22:00'), null, null, null)),
(null, 'Kitchen 2-week cycle (example)', 2, date '2026-11-02', jsonb_build_array(
   null, pg_temp.d('09:00','21:30'), pg_temp.d('09:00','21:30'), null, null, pg_temp.d('09:00','22:00'), pg_temp.d('09:00','21:30'),
   pg_temp.d('09:00','21:30'), null, null, pg_temp.d('09:00','21:30'), pg_temp.d('09:00','23:00'), null, null)),
(null, 'Weekend part-time (example)', 1, date '2026-11-02', jsonb_build_array(
   null, null, null, null, pg_temp.d('15:00','22:00'), pg_temp.d('09:00','22:00'), pg_temp.d('09:00','17:00'))),
(null, '1 day on, 1 day off', 2, date '2026-11-02', jsonb_build_array(
   pg_temp.d('10:00','22:00'), null, pg_temp.d('10:00','22:00'), null, pg_temp.d('10:00','22:00'), null, pg_temp.d('10:00','22:00'),
   null, pg_temp.d('10:00','22:00'), null, pg_temp.d('10:00','22:00'), null, pg_temp.d('10:00','22:00'), null)),
(null, 'Monday–Friday 08:00–17:00', 1, date '2026-11-02', jsonb_build_array(
   pg_temp.d('08:00','17:00'), pg_temp.d('08:00','17:00'), pg_temp.d('08:00','17:00'), pg_temp.d('08:00','17:00'), pg_temp.d('08:00','17:00'), null, null));

-- ---------- every branch gets its own copies of what it uses today ----------
-- branches B and C keep the 4/3 rotation (two patterns that fit together); branch A switches to long / short weeks
insert into patterns (branch_id, name, weeks, anchor, days)
select b.id, p.name, p.weeks, p.anchor, p.days from branches b
join patterns p on p.branch_id is null and p.name in ('4/3 rotation · first half', '4/3 rotation · second half')
where b.letter in ('B', 'C');
insert into patterns (branch_id, name, weeks, anchor, days)
select b.id, p.name, p.weeks, p.anchor, p.days from branches b
join patterns p on p.branch_id is null and p.name = 'Long / short week'
where b.letter = 'A';

-- B and C: slot 1 → first half, slot 2 → second half
update workers w set pattern_id = p.id, pattern_week = 1
from patterns p, branches b
where b.id = w.branch_id and b.letter in ('B', 'C') and p.branch_id = b.id and w.pair_slot is not null and w.status <> 'archived'
  and p.name = case w.pair_slot when 1 then '4/3 rotation · first half' else '4/3 rotation · second half' end;
-- A: both people of a station follow long / short weeks, one starting with the long week, the partner with the short one
update workers w set pattern_id = p.id, pattern_week = w.pair_slot
from patterns p, branches b
where b.id = w.branch_id and b.letter = 'A' and p.branch_id = b.id and p.name = 'Long / short week'
  and w.pair_slot is not null and w.status <> 'archived';
