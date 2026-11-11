-- Only one Lina: the general manager is called Lina now, so the invented demo worker "Lina V."
-- (B-003, branch B, potato fryer) becomes "Laima V." (asked for by the student on 12 Nov 2026).
-- Her code, station, shifts and login (b-003@demo.shiftlex.lt) stay the same.
-- A migration: NEVER edit after it has been deployed — add a new migration instead.
update workers w set full_name = 'Laima V.'
from branches b
where b.id = w.branch_id and b.letter = 'B' and w.seq = 3 and w.full_name = 'Lina V.';

update profiles p set full_name = 'Laima V.'
from workers w join branches b on b.id = w.branch_id
where p.worker_id = w.id and b.letter = 'B' and w.seq = 3 and p.full_name = 'Lina V.';
