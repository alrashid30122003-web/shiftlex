-- Step 5 · month end. A branch manager closes a month; the timesheet PDF, payroll Excel, NP-SD2 list and
-- lending act are generated, stored and sent to the accountant. Later changes to that month are logged corrections.
-- A migration: NEVER edit after it has been deployed — add a new migration instead.

-- where the month-end documents are sent (test mode: recorded, not really emailed)
alter table settings add column accountant_email text not null default 'accountant@demo.shiftlex.lt';

-- generated files are kept in the database itself, so the same access rules protect them
create table documents (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches(id),
  other_branch_id uuid references branches(id),   -- lending act: the branch that received the hours may read it too
  kind text not null check (kind in ('timesheet', 'payroll', 'np-sd2', 'lending-act', 'request', 'permit', 'other')),
  title text not null,
  filename text not null,
  mime text not null,
  content bytea not null,
  month date,                                     -- month-end documents: first day of the month
  worker_id uuid references workers(id),
  created_at timestamptz not null,
  created_by uuid references users(id)
);

-- one row per branch per closed month. totals = the timesheet exactly as it was when closed.
create table month_closes (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches(id),
  month date not null check (extract(day from month) = 1),
  closed_at timestamptz not null,
  closed_by uuid not null references users(id),
  sent_to text not null,
  totals jsonb not null,
  unique (branch_id, month)
);

-- a change to a shift of a month that is already closed (written by the trigger below, never by the website)
create table corrections (
  id bigserial primary key,
  branch_id uuid not null references branches(id),
  month date not null,
  at timestamptz not null,
  actor text not null,
  what text not null
);

alter table documents    enable row level security;
alter table month_closes enable row level security;
alter table corrections  enable row level security;

-- the branch's manager and the general manager; a lending act also the receiving branch's manager
create policy "read documents" on documents for select
  using (manages(branch_id) or (other_branch_id is not null and manages(other_branch_id)));
create policy "manager adds documents" on documents for insert with check (manages(branch_id));
create policy "read month closes" on month_closes for select using (manages(branch_id));
create policy "manager closes month" on month_closes for insert with check (manages(branch_id));
create policy "read corrections" on corrections for select using (manages(branch_id));

create trigger log_month_closes after insert or update on month_closes for each row execute function log_change();

-- After a month is closed, every added or changed shift of that month is written down as a correction,
-- for the branch where the shift is and for the branch that employs the worker (before and after the change).
create function log_correction() returns trigger language plpgsql security definer set search_path = public as $$
declare br uuid; m date := date_trunc('month', new.day)::date; zone text; what text; touched uuid[];
begin
  touched := array[station_branch(new.station_id), worker_branch(new.worker_id)];
  if tg_op = 'UPDATE' then
    touched := touched || worker_branch(old.worker_id);
    what := concat_ws(', ',
      case when old.worker_id is distinct from new.worker_id then
        coalesce((select code from v_workers where id = old.worker_id), 'open') || ' → ' ||
        coalesce((select code from v_workers where id = new.worker_id), 'open') end,
      case when old.kind <> new.kind then old.kind || ' → ' || new.kind end,
      case when old.rate <> new.rate then old.rate::text || '× → ' || new.rate::text || '×' end,
      case when old.start_time <> new.start_time or old.end_time <> new.end_time or old.day <> new.day then 'time or day changed' end);
    if what = '' then return new; end if;   -- only the note changed: not a correction
  else
    what := 'shift added (' || new.kind || ')';
  end if;
  select b.letter || '-' || st.code into zone from stations st join branches b on b.id = st.branch_id where st.id = new.station_id;
  for br in select distinct x from unnest(touched) x where x is not null loop
    if exists (select 1 from month_closes c where c.branch_id = br and c.month = m) then
      insert into corrections (branch_id, month, at, actor, what)
      values (br, m, app_now(), actor_name(), zone || ' ' || to_char(new.day, 'Dy DD Mon') || ': ' || what);
    end if;
  end loop;
  return new;
end $$;
create trigger shifts_correction after insert or update on shifts for each row execute function log_correction();

-- the website's role: may read and add, never change or delete
grant select, insert on documents, month_closes to shiftlex_app;
grant select on corrections to shiftlex_app;
