-- Working days for the Sodra deadlines (NP-SD2 five working days after a sick day, 2-SD on the working day after the
-- last working day) leave out the public holidays as well as Saturdays and Sundays. Until now add_working_days() skipped
-- only weekends: the evaluation of 29 Nov 2026 found that a sick day on Thu 29 Oct 2026 gave an NP-SD2 deadline of
-- Thu 5 Nov, although Mon 2 Nov (All Souls' Day) is a public holiday and the fifth working day is Fri 6 Nov.
-- The holidays are the same list as src/lib/dates.ts (Labour Code Art. 123(1)) for the years the code knows, 2026 and
-- 2027; story.test.ts checks that the two lists agree. The function keeps its name and arguments, so every caller (the
-- sick report and archiving a worker) gets the corrected count without a change.
create or replace function add_working_days(p_day date, p_n int) returns date language plpgsql immutable as $$
declare
  d date := p_day;
  n int := 0;
  holidays constant date[] := array[
    '2026-01-01', '2026-02-16', '2026-03-11', '2026-04-05', '2026-04-06', '2026-05-01', '2026-05-03', '2026-06-07',
    '2026-06-24', '2026-07-06', '2026-08-15', '2026-11-01', '2026-11-02', '2026-12-24', '2026-12-25', '2026-12-26',
    '2027-01-01', '2027-02-16', '2027-03-11', '2027-03-28', '2027-03-29', '2027-05-01', '2027-05-02', '2027-06-06',
    '2027-06-24', '2027-07-06', '2027-08-15', '2027-11-01', '2027-11-02', '2027-12-24', '2027-12-25', '2027-12-26'
  ]::date[];
begin
  while n < p_n loop
    d := d + 1;
    if extract(isodow from d) < 6 and not (d = any(holidays)) then n := n + 1; end if;
  end loop;
  return d;
end $$;

-- Deadlines that are still open move to the corrected date; a deadline already marked as done stays as it was.
-- The old count took every Monday to Friday, so each open deadline is counted back over those days to the day it was
-- counted from, and counted forward again with the new function.
do $$
declare r record; d date; k int; n int;
begin
  for r in select id, kind, due from deadlines where done_at is null and kind in ('NP-SD2', '2-SD') loop
    n := case r.kind when 'NP-SD2' then 5 else 1 end;
    d := r.due; k := 0;
    while k < n loop
      if extract(isodow from d) < 6 then k := k + 1; end if;
      d := d - 1;
    end loop;
    update deadlines set due = add_working_days(d, n) where id = r.id and due <> add_working_days(d, n);
  end loop;
end $$;
