-- Busy days: a day when the restaurant expects more guests, so stations need more people than usual.
-- One row per branch and day: how many people each station needs that day, and a note saying why.
-- There is no "usual busy weekday": a day without a row needs each station's normal number (stations.headcount, 1 by default).
create table busy_days (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches(id),
  day date not null,
  needs jsonb not null,                      -- {"<station id>": people needed that day}; a station not listed needs its normal number
  note text not null default '',             -- why it is busy, e.g. "company party, 60 guests"
  cancelled boolean not null default false,  -- taken back to a normal day: the row is kept, nobody deletes
  saved_by uuid references users(id),
  saved_at timestamptz not null,
  unique (branch_id, day)
);

-- only the branch's manager and the general manager see and change busy days
alter table busy_days enable row level security;
create policy "manager reads busy days"   on busy_days for select using (manages(branch_id));
create policy "manager adds busy days"    on busy_days for insert with check (manages(branch_id));
create policy "manager changes busy days" on busy_days for update using (manages(branch_id)) with check (manages(branch_id));
grant select, insert, update on busy_days to shiftlex_app;
create trigger log_busy_days after insert or update on busy_days for each row execute function log_change();

-- the Monday on which the "busy weekend coming?" reminder was last sent to the branch managers (sent once per Monday)
alter table settings add column busy_reminded date;
