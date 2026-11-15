-- Archiving a worker with a last working day, and realistic test phone numbers.

-- 1. The last day the person works. When a worker is archived, shifts after this day are removed (kept as
--    'cancelled', nobody deletes) and shifts up to it stay.
alter table workers add column last_day date;

-- 2. A manager may add a deadline for their own branch: the 2-SD notice that tells Sodra the job has ended.
--    (Until now only the sick-report function added deadlines.)
grant insert on deadlines to shiftlex_app;
create policy "manager adds deadlines" on deadlines for insert with check (manages(branch_id));

-- 3. Test phone numbers that look real: +3706000NNNN (NNNN = branch number + worker number, e.g. A-001 → 1001).
--    Only the old placeholders (with a letter in them) are changed; a number a manager typed in stays as it is.
--    SMS is still only written to the log, never sent.
update workers w set phone = '+3706000' || (ascii(b.letter) - 64)::text || lpad(w.seq::text, 3, '0')
  from branches b where b.id = w.branch_id and w.phone ~ '^[+]370600[A-Z][0-9]{3}$';
update profiles p set phone = '+3706000900' || (ascii(b.letter) - 64)::text
  from branches b where b.id = p.branch_id and p.phone ~ '^[+]370600M0[A-Z]$';
update profiles set phone = '+37060009000' where phone = '+370600GM0';
