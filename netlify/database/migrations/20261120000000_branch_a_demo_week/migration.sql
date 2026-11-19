-- Restaurant A in the demonstration follows the plan it really uses (asked for by the student on 19 Nov 2026).
--
-- Until now the demonstration week of restaurant A (week 44, 26 Oct – 1 Nov 2026) still had the old plan "4 days, then
-- 3 days", although restaurant A plans its weeks with the work pattern "Long / short week" (migration …_patterns).
-- Now the demonstration week follows that pattern too, with the settings the student chose for restaurant A:
-- unpaid breaks (1 h over 5 h, 2 h over 10 h) and closed on public holidays.
-- A migration: NEVER edit after it has been deployed — add a new migration instead.

-- 1. The two settings of restaurant A (the breaks only where none were chosen yet).
update branches b set break_rule = '[{"over": 5, "minutes": 60}, {"over": 10, "minutes": 120}]'::jsonb
from groups g where g.id = b.group_id and g.is_demo and b.letter = 'A' and b.break_rule is null;
update branches b set closed_on_holidays = true
from groups g where g.id = b.group_id and g.is_demo and b.letter = 'A';

-- 2. Week 44: every station still has one shift a day. Each shift goes to the person of that station whose pattern
--    says "work" on that day (the same arithmetic as cycleWeek() in src/lib/rotation.ts), with the times of the
--    pattern. A day on which nobody's pattern says "work" keeps its shift as it was.
with plan as (
  select sh.id as shift_id, who.worker_id, who.entry
  from shifts sh
  join stations st on st.id = sh.station_id
  join branches b on b.id = st.branch_id and b.letter = 'A'
  join groups g on g.id = b.group_id and g.is_demo
  cross join lateral (
    select w.id as worker_id, e.entry
    from workers w
    join patterns p on p.id = w.pattern_id
    cross join lateral (select p.days -> ((((((date_trunc('week', sh.day)::date - p.anchor) / 7 + w.pattern_week - 1) % p.weeks) + p.weeks) % p.weeks) * 7
                                          + extract(isodow from sh.day)::int - 1) as entry) e
    where w.station_id = sh.station_id and w.status = 'active' and jsonb_typeof(e.entry) = 'object'
    order by w.seq limit 1) who
  where sh.day between date '2026-10-26' and date '2026-11-01' and sh.kind = 'planned' and sh.worker_id is not null)
update shifts sh
set worker_id = plan.worker_id, start_time = (plan.entry ->> 'start')::time, end_time = (plan.entry ->> 'end')::time
from plan where plan.shift_id = sh.id;

-- 3. The unpaid break of each shift of that week, from the setting of the restaurant (the largest step the shift is longer than).
update shifts sh set break_minutes = coalesce((
  select max((r ->> 'minutes')::int)
  from jsonb_array_elements(coalesce(b.break_rule, '[]'::jsonb)) r
  where (case when sh.end_time > sh.start_time then extract(epoch from sh.end_time - sh.start_time)
              else 86400 + extract(epoch from sh.end_time - sh.start_time) end) / 3600 > (r ->> 'over')::numeric), 0)
from stations st, branches b, groups g
where st.id = sh.station_id and b.id = st.branch_id and g.id = b.group_id and g.is_demo and b.letter = 'A'
  and sh.day between date '2026-10-26' and date '2026-11-01' and sh.kind = 'planned';

-- 4. Sunday 1 November 2026 is a public holiday (All Saints' Day) and the restaurant is closed: nobody works.
--    The shifts are kept and marked as cancelled, as everywhere else (nobody deletes).
update shifts sh set kind = 'cancelled', note = 'Closed on the public holiday (was planned)'
from stations st, branches b, groups g
where st.id = sh.station_id and b.id = st.branch_id and g.id = b.group_id and g.is_demo and b.letter = 'A'
  and b.closed_on_holidays and sh.day = date '2026-11-01' and sh.kind = 'planned';
