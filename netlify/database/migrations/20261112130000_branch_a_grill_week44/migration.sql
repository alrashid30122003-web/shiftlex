-- Branch A, Grill, week 44 (26 Oct – 1 Nov 2026): the shifts of the archived worker who used to hold shift 1
-- go to the person who holds that place now. Asked for by the student on 12 Nov 2026.
-- On a fresh database nobody is archived there, so this changes nothing. The audit log records every moved shift.
-- A migration: NEVER edit after it has been deployed — add a new migration instead.
update shifts sh
set worker_id = now_there.id,
    note = 'Reassigned from archived ' || b.letter || '-' || lpad(was_there.seq::text, 3, '0')
from branches b
join stations st on st.branch_id = b.id and st.code = 'GR'
join workers was_there on was_there.station_id = st.id and was_there.pair_slot = 1 and was_there.status = 'archived'
join workers now_there on now_there.station_id = st.id and now_there.pair_slot = 1 and now_there.status <> 'archived'
where b.letter = 'A'
  and sh.worker_id = was_there.id
  and sh.day between date '2026-10-26' and date '2026-11-01'
  and not exists (select 1 from shifts x where x.worker_id = now_there.id and x.day = sh.day);
