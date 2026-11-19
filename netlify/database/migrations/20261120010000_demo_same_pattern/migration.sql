-- All three restaurants of the demonstration follow the same plan (asked for by the student on 20 Nov 2026).
--
-- Restaurants B and C still planned with the "4/3 rotation". Now they use the work pattern "Long / short week", like
-- restaurant A: a long week (Mon, Tue, Fri, Sat, Sun) followed by a short week (Wed, Thu), with the standard unpaid
-- breaks (without them the long week would be 60 hours, more than the 52 the Labour Code allows, Art. 115(3)).
-- B and C stay open on public holidays (paid double), so the demonstration still shows both ways.
-- The people of the stories keep their days: Jonas, Eimantas and Laima work on Thursday 29 Oct; Eglė, Rita, Paulius
-- and Lukas are off that day and work on Friday, Saturday and Sunday.
-- A migration: NEVER edit after it has been deployed — add a new migration instead.

-- 1. Unpaid breaks for B and C: 1 h over 5 h, 2 h over 10 h (only where none were chosen yet).
update branches b set break_rule = '[{"over": 5, "minutes": 60}, {"over": 10, "minutes": 120}]'::jsonb
from groups g where g.id = b.group_id and g.is_demo and b.letter in ('B', 'C') and b.break_rule is null;

-- 2. B and C get their own copy of the pattern; their people move to it (pair slot 1 starts with the long week in
--    week 45, slot 2 with the short one, as in restaurant A); the two 4/3 patterns are kept but put away.
insert into patterns (branch_id, name, weeks, anchor, days)
select b.id, p.name, p.weeks, p.anchor, p.days
from branches b
join groups g on g.id = b.group_id and g.is_demo
join patterns p on p.branch_id is null and p.name = 'Long / short week'
where b.letter in ('B', 'C')
  and not exists (select 1 from patterns x where x.branch_id = b.id and x.name = 'Long / short week' and not x.archived);

update workers w
set pattern_id = (select n.id from patterns n where n.branch_id = b.id and n.name = 'Long / short week' and not n.archived order by n.created_at limit 1),
    pattern_week = w.pair_slot
from branches b, groups g, patterns o
where b.id = w.branch_id and g.id = b.group_id and g.is_demo and b.letter in ('B', 'C')
  and o.id = w.pattern_id and o.name like '4/3 rotation%' and w.pair_slot is not null and w.status <> 'archived';

update patterns p set archived = true
from branches b, groups g
where p.branch_id = b.id and g.id = b.group_id and g.is_demo and b.letter in ('B', 'C')
  and p.name like '4/3 rotation%' and not exists (select 1 from workers w where w.pattern_id = p.id);

-- 3. The weeks that exist already. Every station has one ordinary shift a day; it goes to the person of that station
--    whose pattern says "work" on that day (the same arithmetic as cycleWeek() in src/lib/rotation.ts).
--    Left alone: a day with anything special at the station (a sick report, a shift waiting for a replacement, a
--    shift cut in two), shifts with a note, shifts outside a generated week, and a person who has something else that day.
with plain as (
  select sh.id, sh.station_id, sh.day
  from shifts sh
  join stations st on st.id = sh.station_id
  join branches b on b.id = st.branch_id and b.letter in ('B', 'C')
  join groups g on g.id = b.group_id and g.is_demo
  where sh.kind = 'planned' and sh.worker_id is not null and sh.note is null
    and exists (select 1 from schedule_weeks sw where sw.branch_id = b.id and sw.week_start = date_trunc('week', sh.day)::date)
    and (select count(*) from shifts x where x.station_id = sh.station_id and x.day = sh.day and x.kind <> 'cancelled') = 1),
plan as (
  select plain.id as shift_id, who.worker_id, who.entry
  from plain
  cross join lateral (
    select w.id as worker_id, e.entry
    from workers w
    join patterns p on p.id = w.pattern_id
    cross join lateral (select p.days -> ((((((date_trunc('week', plain.day)::date - p.anchor) / 7 + w.pattern_week - 1) % p.weeks) + p.weeks) % p.weeks) * 7
                                          + extract(isodow from plain.day)::int - 1) as entry) e
    where w.station_id = plain.station_id and w.status = 'active' and jsonb_typeof(e.entry) = 'object'
    order by w.seq limit 1) who
  where not exists (select 1 from shifts x where x.worker_id = who.worker_id and x.day = plain.day and x.id <> plain.id))
update shifts sh
set worker_id = plan.worker_id, start_time = (plan.entry ->> 'start')::time, end_time = (plan.entry ->> 'end')::time
from plan where plan.shift_id = sh.id;

-- 4. The unpaid break of those ordinary shifts, from the setting of the restaurant.
update shifts sh set break_minutes = coalesce((
  select max((r ->> 'minutes')::int)
  from jsonb_array_elements(coalesce(b.break_rule, '[]'::jsonb)) r
  where (case when sh.end_time > sh.start_time then extract(epoch from sh.end_time - sh.start_time)
              else 86400 + extract(epoch from sh.end_time - sh.start_time) end) / 3600 > (r ->> 'over')::numeric), 0)
from stations st, branches b, groups g
where st.id = sh.station_id and b.id = st.branch_id and g.id = b.group_id and g.is_demo and b.letter in ('B', 'C')
  and sh.kind = 'planned' and sh.note is null and sh.break_minutes = 0
  and exists (select 1 from schedule_weeks sw where sw.branch_id = b.id and sw.week_start = date_trunc('week', sh.day)::date);
