-- The deadline of the sick-leave notice to Sodra (NP-SD2) as Sodra's own instruction sets it. Found on 9 Dec 2026
-- while the thesis was checked against the sources. Until now the deadline was five working days after the sick day.
-- Sodra's "NP-SD2 pranesimo pateikimo ir pildymo instrukcija" (point 57, page updated 21 Jul 2025) says instead: the
-- notice is sent after the sick leave ends (for a longer one, for every completed 14 calendar days), at least twice a
-- month, no later than the 15th and the last day of the calendar month; a deadline on a Saturday, a Sunday or a public
-- holiday moves to the next working day. (Five working days is the rule for the maternity benefit, point 59.)
-- Example: sick on Thu 29 Oct 2026 -> the last day of October is Sat 31 Oct -> Sun 1 Nov and Mon 2 Nov are public
-- holidays -> due Tue 3 Nov. The old rule said Fri 6 Nov, three days too late.
-- ShiftLex makes one deadline per reported sick day, so the days of a longer absence each get their own date: never
-- later than the date for the whole absence, sometimes earlier. The public holidays are those of add_working_days().

-- the first 15th or last day of a month after the given sick day, moved to the next working day
create function np_sd2_due(p_day date) returns date language sql immutable as $$
  select add_working_days(cutoff - 1, 1)
  from (select case when extract(day from p_day + 1) <= 15
                    then date_trunc('month', p_day + 1)::date + 14
                    else (date_trunc('month', p_day + 1) + interval '1 month - 1 day')::date end as cutoff) c
$$;
grant execute on function np_sd2_due(date) to shiftlex_app;

-- the sick report makes the deadline with the new rule (the rest of the function is unchanged)
create or replace function report_sick(p_shift uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare s shifts; br uuid; who v_workers; open_id uuid; cov uuid; m uuid; zone text; label text;
begin
  select * into s from shifts where id = p_shift for update;
  if s.id is null or s.worker_id is null or s.kind not in ('planned', 'cover', 'lent') then raise exception 'This shift cannot be reported sick'; end if;
  br := station_branch(s.station_id);
  if not coalesce(s.worker_id = my_worker() or manages(br), false) then raise exception 'Not allowed'; end if;
  if s.day < app_today() then raise exception 'This shift is in the past'; end if;
  select * into who from v_workers where id = s.worker_id;
  select b.letter || '-' || st.code into zone from stations st join branches b on b.id = st.branch_id where st.id = s.station_id;
  label := to_char(s.day, 'Dy DD Mon');

  update shifts set kind = 'sick', note = 'Reported sick ' || to_char(app_now() at time zone 'Europe/Vilnius', 'DD Mon HH24:MI') where id = p_shift;
  insert into shifts (station_id, worker_id, day, start_time, end_time, kind, rate, note, break_minutes)
  values (s.station_id, null, s.day, s.start_time, s.end_time, 'planned', case when s.kind = 'planned' then s.rate else 1.0 end, 'Open · needs cover', s.break_minutes)
  returning id into open_id;
  insert into covers (open_shift_id, sick_shift_id, branch_id, opened_at) values (open_id, p_shift, br, app_now()) returning id into cov;
  -- Sodra: NP-SD2 by the 15th or the last day of the month after the sick day (np_sd2_due)
  insert into deadlines (branch_id, worker_id, kind, due, about, created_at)
  values (br, s.worker_id, 'NP-SD2', np_sd2_due(s.day), 'Sick-leave notice to Sodra for ' || who.full_name || ' (' || who.code || '), sick from ' || label, app_now());
  perform log_cover(cov, who.full_name || ' (' || who.code || ') reported sick for ' || label || '. Shift ' || zone || ' opened.', false);
  for m in select managers_of(br) loop
    perform notify(m, null, 'Sick: ' || who.full_name || ' (' || who.code || ') · ' || label,
                   zone || ' ' || to_char(s.start_time, 'HH24:MI') || '–' || to_char(s.end_time, 'HH24:MI') || ' is open. Find a cover.',
                   '/schedule?branch=' || left(zone, 1) || '&week=' || (s.day - (extract(isodow from s.day)::int - 1)) || '&cover=' || open_id,
                   true, s.day <= app_today() + 1);
  end loop;
  return open_id;
end $$;

-- deadlines not yet ticked off move to the new date. The sick day of each is found again through the old rule
-- (five working days after a sick shift of the same worker); a deadline with no such shift is left as it is.
update deadlines d set due = x.due
from (select d2.id, min(np_sd2_due(s.day)) as due
      from deadlines d2
      join shifts s on s.worker_id = d2.worker_id and s.kind = 'sick' and add_working_days(s.day, 5) = d2.due
      where d2.kind = 'NP-SD2' and d2.done_at is null
      group by d2.id) x
where d.id = x.id and d.due <> x.due;
