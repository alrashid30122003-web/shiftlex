-- ShiftLex · database schema for plain PostgreSQL (16+): tables, logins, row-level security, audit log, views.
-- A migration: Netlify applies it to the online database on deploy; `npm run db:reset` applies it locally.
-- NEVER edit this file after it has been deployed — add a new migration folder instead.
-- The website works as the limited role `shiftlex_app` (src/lib/db.ts: SET LOCAL ROLE), so every rule below applies to it.

-- the website's role: no login of its own online (the owner switches to it), may read/add/change but never delete
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'shiftlex_app') then create role shiftlex_app nologin; end if;
end $$;
grant shiftlex_app to current_user;

create extension if not exists pgcrypto;   -- crypt() for password hashes, gen_random_bytes() for session tokens

-- ---------- tables ----------
create table companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique            -- company registration code (demo: fake)
);

create table branches (
  id uuid primary key default gen_random_uuid(),
  letter char(1) not null unique,      -- A, B, C
  name text not null,
  company_id uuid not null references companies(id),
  open_time time not null default '10:00',
  close_time time not null default '22:00'
);

create table stations (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches(id),
  code char(2) not null,               -- GR, FR, BU ...
  name text not null,
  sort int not null default 0,
  unique (branch_id, code)
);
-- zone code = branch letter + '-' + station code, e.g. B-GR (derived, never stored twice)

create table workers (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches(id),
  seq int not null,                    -- 1..n inside the branch; worker code = letter-00n (set by a trigger)
  full_name text not null,
  station_id uuid references stations(id),
  pair_slot smallint check (pair_slot in (1, 2)),  -- 1 = long week in even ISO weeks, 2 = long week in odd weeks
  trained text[] not null default '{}',             -- other station codes the worker can cover, e.g. {GR}
  phone text,
  citizenship text not null default 'EU',
  permit_expires date,
  status text not null default 'active' check (status in ('invited', 'active', 'archived')),
  unique (branch_id, seq)
);

-- logins: the password is stored only as a bcrypt hash; the website never reads this table directly
create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

-- a logged-in browser holds a random token in a cookie; the token points to a row here
create table sessions (
  token text primary key,
  user_id uuid not null references users(id),
  expires_at timestamptz not null
);

-- one row per login: role + (for managers/workers) branch
create table profiles (
  user_id uuid primary key references users(id),
  role text not null check (role in ('worker', 'manager', 'gm')),
  branch_id uuid references branches(id),   -- null for gm
  worker_id uuid references workers(id),    -- set for workers
  full_name text not null,
  phone text                                -- managers' phone for SMS (workers' phone is in workers)
);

create table shifts (
  id uuid primary key default gen_random_uuid(),
  station_id uuid not null references stations(id),
  worker_id uuid references workers(id),    -- null = open shift
  day date not null,
  start_time time not null default '10:00',
  end_time time not null default '22:00',
  kind text not null default 'planned' check (kind in ('planned', 'cover', 'sick', 'leave', 'lent')),
  rate numeric(3,1) not null default 1.0,   -- 1.0, 1.5, 2.0
  note text,
  unique (station_id, day, worker_id)
);

-- one row per branch per week (Monday). generated_at = made from the rotation; published_at = announced (Art. 115(2))
create table schedule_weeks (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches(id),
  week_start date not null check (extract(isodow from week_start) = 1),
  generated_at timestamptz,
  published_at timestamptz,
  published_by uuid references users(id),
  unique (branch_id, week_start)
);

-- every change is logged by the database itself (triggers below); nothing is deleted (archive instead)
create table audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  user_id uuid,
  action text not null,
  detail jsonb
);

-- ---------- step 4: settings, covers, offers, inbox, deadlines ----------
-- Timers and limits are settings, not code. demo_now = the demo clock (null in real use = the real time).
create table settings (
  id int primary key default 1 check (id = 1),
  demo_now timestamptz,
  offer_expiry interval not null default '2 hours',       -- an offer waits this long, then the next candidate is asked
  remind_after interval not null default '30 minutes',    -- no offer sent yet → reminder SMS to the manager
  auto_offer_after interval not null default '1 hour',    -- still nothing → the system offers to candidate 1 itself
  gm_after interval not null default '6 hours',           -- still open → the general manager is told
  evening_sms time not null default '18:00',              -- evening before the shift → SMS to manager and GM
  quiet_from time not null default '22:00',               -- no SMS 22:00–08:00, except cover for the next day
  quiet_to time not null default '08:00',
  sick_pay_pct numeric(5,2) not null default 62.06        -- employer's sick pay for days 1–2 (step 5)
);

-- one row per opened shift that needs a cover (created by a sick report)
create table covers (
  id uuid primary key default gen_random_uuid(),
  open_shift_id uuid not null unique references shifts(id),
  sick_shift_id uuid references shifts(id),
  branch_id uuid not null references branches(id),
  opened_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'covered')),
  reminded_at timestamptz, auto_offered_at timestamptz, gm_at timestamptz, evening_at timestamptz  -- escalation steps done
);

-- an offer to one worker; one at a time per cover. Accepting = written consent to work on a rest day (paid 2×).
create table offers (
  id uuid primary key default gen_random_uuid(),
  cover_id uuid not null references covers(id),
  worker_id uuid not null references workers(id),
  tier smallint not null,              -- 1 pair partner · 2 trained for the station · 3 another branch (needs approval)
  status text not null check (status in ('awaiting_approval', 'pending', 'accepted', 'declined', 'expired', 'refused')),
  day date not null, start_time time not null, end_time time not null, zone text not null, rate numeric(3,1) not null,  -- the offer as sent
  created_by uuid, created_at timestamptz not null,
  approved_by uuid, sent_at timestamptz, expires_at timestamptz, answered_at timestamptz
);

-- the readable timeline of a cover ("while you were away")
create table cover_events (
  id bigserial primary key,
  cover_id uuid not null references covers(id),
  at timestamptz not null,
  actor text not null,
  automatic boolean not null default false,
  what text not null
);

-- Inbox (always) and SMS (test mode: only written here, nothing is really sent)
create table notifications (
  id bigserial primary key,
  at timestamptz not null,
  to_user uuid references users(id),
  to_worker uuid references workers(id),
  channel text not null check (channel in ('inbox', 'sms', 'email')),
  phone text,
  title text not null,
  body text,
  link text,
  deliver_at timestamptz,              -- SMS held for quiet hours goes out at this time
  read_at timestamptz
);

-- legal deadlines, e.g. the NP-SD2 sick-leave notice to Sodra
create table deadlines (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches(id),
  worker_id uuid references workers(id),
  kind text not null,
  due date not null,
  about text not null,
  created_at timestamptz not null,
  done_at timestamptz
);

-- ---------- who is asking ----------
-- The website starts every request with set_config('app.user_id', <logged-in user>) inside a transaction (src/lib/db.ts).
create function app_user() returns uuid language sql stable as
$$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
create function my_role() returns text language sql stable security definer set search_path = public as
$$ select role from profiles where user_id = app_user() $$;
create function my_branch() returns uuid language sql stable security definer set search_path = public as
$$ select branch_id from profiles where user_id = app_user() $$;
create function my_worker() returns uuid language sql stable security definer set search_path = public as
$$ select worker_id from profiles where user_id = app_user() $$;

-- small helpers used by the rules below (security definer = they may look up a row the caller cannot see)
create function app_now() returns timestamptz language sql stable security definer set search_path = public as
$$ select coalesce((select demo_now from settings where id = 1), now()) $$;
create function app_today() returns date language sql stable as
$$ select (app_now() at time zone 'Europe/Vilnius')::date $$;
create function station_branch(p uuid) returns uuid language sql stable security definer set search_path = public as
$$ select branch_id from stations where id = p $$;
create function worker_branch(p uuid) returns uuid language sql stable security definer set search_path = public as
$$ select branch_id from workers where id = p $$;
create function cover_branch(p uuid) returns uuid language sql stable security definer set search_path = public as
$$ select branch_id from covers where id = p $$;
-- "may I manage this branch?": the general manager always, a manager only their own
create function manages(p_branch uuid) returns boolean language sql stable as
$$ select coalesce(my_role() = 'gm' or (my_role() = 'manager' and my_branch() = p_branch), false) $$;
-- a worker from another branch who has a shift here (lent) is visible to this branch's manager
create function works_in_branch(p_worker uuid, p_branch uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from shifts sh join stations s on s.id = sh.station_id where sh.worker_id = p_worker and s.branch_id = p_branch) $$;
create function managers_of(p_branch uuid) returns setof uuid language sql stable security definer set search_path = public as
$$ select user_id from profiles where role = 'manager' and branch_id = p_branch $$;
create function gm_users() returns setof uuid language sql stable security definer set search_path = public as
$$ select user_id from profiles where role = 'gm' and user_id <> '00000000-0000-0000-0000-000000000001' $$;
create function actor_name() returns text language sql stable security definer set search_path = public as
$$ select coalesce((select full_name from profiles where user_id = app_user()), 'ShiftLex (automatic)') $$;
-- working days (Mon–Fri) after a date. VERIFY: public holidays are not skipped here yet.
create function add_working_days(p_day date, p_n int) returns date language plpgsql immutable as $$
declare d date := p_day; n int := 0;
begin
  while n < p_n loop d := d + 1; if extract(isodow from d) < 6 then n := n + 1; end if; end loop;
  return d;
end $$;

-- ---------- logging in (the only way the website touches users and sessions) ----------
-- Returns a new session token when email + password match, otherwise null.
create function login(p_email text, p_password text) returns text language plpgsql security definer set search_path = public as $$
declare uid uuid; tok text;
begin
  select id into uid from users where email = lower(trim(p_email)) and password_hash = crypt(p_password, password_hash);
  if uid is null then return null; end if;
  tok := encode(gen_random_bytes(32), 'hex');
  insert into sessions (token, user_id, expires_at) values (tok, uid, now() + interval '14 days');
  insert into audit_log (user_id, action) values (uid, 'login');
  return tok;
end $$;
create function user_for_session(p_token text) returns uuid language sql stable security definer set search_path = public as
$$ select user_id from sessions where token = p_token and expires_at > now() $$;
create function logout(p_token text) returns void language sql security definer set search_path = public as
$$ update sessions set expires_at = now() where token = p_token $$;

-- ---------- row-level security ----------
alter table companies      enable row level security;
alter table branches       enable row level security;
alter table stations       enable row level security;
alter table workers        enable row level security;
alter table profiles       enable row level security;
alter table shifts         enable row level security;
alter table schedule_weeks enable row level security;
alter table audit_log      enable row level security;
alter table settings       enable row level security;
alter table covers         enable row level security;
alter table offers         enable row level security;
alter table cover_events   enable row level security;
alter table notifications  enable row level security;
alter table deadlines      enable row level security;

-- everyone logged in may read companies, branches, station names and settings (nothing personal in them)
create policy "read companies" on companies for select using (app_user() is not null);
create policy "read branches"  on branches  for select using (app_user() is not null);
create policy "read stations"  on stations  for select using (app_user() is not null);
create policy "read settings"  on settings  for select using (app_user() is not null);
-- the demo clock and timers: managers and the general manager
create policy "change settings" on settings for update using (my_role() in ('manager', 'gm')) with check (my_role() in ('manager', 'gm'));

-- profiles: you read your own row; gm reads all
create policy "own profile" on profiles for select using (user_id = app_user() or my_role() = 'gm');

-- stations: managers add/change their own branch's
create policy "manager adds stations" on stations for insert with check (manages(branch_id));
create policy "manager updates stations" on stations for update using (manages(branch_id)) with check (manages(branch_id));

-- workers: manager → own branch (+ people lent to it); gm → all; worker → only themselves
create policy "read workers" on workers for select
  using (manages(branch_id) or id = my_worker() or (my_role() = 'manager' and works_in_branch(id, my_branch())));
create policy "manager adds workers" on workers for insert with check (manages(branch_id));
create policy "manager updates workers" on workers for update using (manages(branch_id)) with check (manages(branch_id));

-- shifts: manager → shifts in their branch and their own workers' shifts anywhere; gm → all;
-- worker → own shifts (any branch) + open shifts of their branch
create policy "read shifts" on shifts for select
  using (manages(station_branch(station_id))
         or (worker_id is not null and manages(worker_branch(worker_id)))
         or worker_id = my_worker()
         or (worker_id is null and station_branch(station_id) = my_branch()));
create policy "manager adds shifts" on shifts for insert with check (manages(station_branch(station_id)));
create policy "manager updates shifts" on shifts for update using (manages(station_branch(station_id))) with check (manages(station_branch(station_id)));

-- weeks: everyone in the branch reads (workers need to know if a week is published); managers write their own branch
create policy "read weeks" on schedule_weeks for select using (manages(branch_id) or branch_id = my_branch());
create policy "manager adds weeks" on schedule_weeks for insert with check (manages(branch_id));
create policy "manager updates weeks" on schedule_weeks for update using (manages(branch_id)) with check (manages(branch_id));

-- covers and their timeline: the branch's manager and the gm
create policy "read covers" on covers for select using (manages(branch_id));
create policy "manager adds covers" on covers for insert with check (manages(branch_id));
create policy "manager updates covers" on covers for update using (manages(branch_id)) with check (manages(branch_id));
create policy "read cover events" on cover_events for select using (manages(cover_branch(cover_id)));

-- offers: the cover's manager, the worker's own manager (approves lending), the worker (reads only; answers via answer_offer)
create policy "read offers" on offers for select
  using (manages(cover_branch(cover_id)) or manages(worker_branch(worker_id)) or worker_id = my_worker());
create policy "manager adds offers" on offers for insert with check (manages(cover_branch(cover_id)));
create policy "manager updates offers" on offers for update
  using (manages(cover_branch(cover_id)) or manages(worker_branch(worker_id)))
  with check (manages(cover_branch(cover_id)) or manages(worker_branch(worker_id)));

-- inbox: your own messages; the gm also sees the SMS log. Messages are written only by notify() below.
create policy "read own messages" on notifications for select
  using (to_user = app_user() or to_worker = my_worker() or (my_role() = 'gm' and channel = 'sms'));
create policy "mark own messages read" on notifications for update
  using (to_user = app_user() or to_worker = my_worker()) with check (to_user = app_user() or to_worker = my_worker());

-- deadlines: the branch's manager and the gm
create policy "read deadlines" on deadlines for select using (manages(branch_id));
create policy "manager updates deadlines" on deadlines for update using (manages(branch_id)) with check (manages(branch_id));

-- audit log: only gm reads; only the database's own triggers write
create policy "gm reads log" on audit_log for select using (my_role() = 'gm');

-- ---------- worker codes are automatic: next number in the branch, never reused ----------
-- Archived workers keep their number, so max(seq) + 1 never hands out an old code again.
create function next_worker_seq() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.seq is null then
    select coalesce(max(seq), 0) + 1 into new.seq from workers where branch_id = new.branch_id;
  end if;
  return new;
end $$;
create trigger workers_seq before insert on workers for each row execute function next_worker_seq();

-- ---------- audit log: every insert/update on these tables is written down by the database ----------
create function log_change() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log (user_id, action, detail)
  values (app_user(), tg_table_name || '.' || lower(tg_op),
          jsonb_build_object('old', case when tg_op = 'UPDATE' then to_jsonb(old) end, 'new', to_jsonb(new)));
  return new;
end $$;
create trigger log_workers  after insert or update on workers        for each row execute function log_change();
create trigger log_stations after insert or update on stations       for each row execute function log_change();
create trigger log_shifts   after insert or update on shifts         for each row execute function log_change();
create trigger log_weeks    after insert or update on schedule_weeks for each row execute function log_change();
create trigger log_covers   after insert or update on covers         for each row execute function log_change();
create trigger log_offers   after insert or update on offers         for each row execute function log_change();

-- ---------- views (security_invoker: the reader's row-level security applies through them) ----------
create view v_workers with (security_invoker = true) as
select w.id, w.branch_id, b.letter as branch, b.letter || '-' || lpad(w.seq::text, 3, '0') as code,
       w.full_name, w.station_id, s.code as station_code, s.name as station, b.letter || '-' || s.code as zone,
       w.pair_slot, w.citizenship, w.permit_expires, w.status, w.phone, w.seq, w.trained
from workers w join branches b on b.id = w.branch_id left join stations s on s.id = w.station_id;

create view v_shifts with (security_invoker = true) as
select sh.id, sh.day, sh.start_time, sh.end_time, sh.kind, sh.rate, sh.note,
       st.id as station_id, st.name as station, st.code as station_code, b.letter as branch, b.letter || '-' || st.code as zone,
       sh.worker_id, w.full_name as worker, wb.letter || '-' || lpad(w.seq::text, 3, '0') as worker_code  -- the worker's OWN branch (lent: B-004 in branch C)
from shifts sh join stations st on st.id = sh.station_id join branches b on b.id = st.branch_id
left join workers w on w.id = sh.worker_id left join branches wb on wb.id = w.branch_id;

-- ---------- step 4: actions done by the database itself (each checks who is asking) ----------

-- Inbox message always; an SMS too when asked (test mode: only written to the table).
-- Quiet hours 22:00–08:00: the SMS waits until 08:00 unless it is urgent (cover for today or tomorrow).
create function notify(p_user uuid, p_worker uuid, p_title text, p_body text, p_link text, p_sms boolean, p_urgent boolean)
returns void language plpgsql security definer set search_path = public as $$
declare st settings; local_t time := (app_now() at time zone 'Europe/Vilnius')::time; ph text; deliver timestamptz := app_now();
begin
  select * into st from settings where id = 1;
  insert into notifications (at, to_user, to_worker, channel, title, body, link) values (app_now(), p_user, p_worker, 'inbox', p_title, p_body, p_link);
  if not p_sms then return; end if;
  ph := coalesce((select phone from workers where id = p_worker), (select phone from profiles where user_id = p_user));
  if ph is null then return; end if;
  if not p_urgent and (local_t >= st.quiet_from or local_t < st.quiet_to) then
    deliver := ((app_today() + case when local_t >= st.quiet_from then 1 else 0 end) + st.quiet_to) at time zone 'Europe/Vilnius';
  end if;
  insert into notifications (at, to_user, to_worker, channel, phone, title, body, link, deliver_at)
  values (app_now(), p_user, p_worker, 'sms', ph, p_title, p_body, p_link, deliver);
end $$;

-- One line in a cover's timeline, with who did it (or "ShiftLex (automatic)").
create function log_cover(p_cover uuid, p_what text, p_automatic boolean) returns void language sql security definer set search_path = public as
$$ insert into cover_events (cover_id, at, actor, automatic, what) values (p_cover, app_now(), actor_name(), p_automatic, p_what) $$;

-- Sick report: immediate, no approval. Marks the shift sick, opens the shift, creates the NP-SD2 deadline,
-- logs it and tells the branch manager only. The worker reports their own shift; a manager may report for them.
create function report_sick(p_shift uuid) returns uuid language plpgsql security definer set search_path = public as $$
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
  insert into shifts (station_id, worker_id, day, start_time, end_time, kind, rate, note)
  values (s.station_id, null, s.day, s.start_time, s.end_time, 'planned', case when s.kind = 'planned' then s.rate else 1.0 end, 'Open · needs cover')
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

-- The worker answers their own offer. Accept = written consent to work on a rest day: the open shift becomes theirs
-- at ≥ 2× (Art. 144(1–2)); 'lent' when they come from another branch. Decline is free and never counted.
create function answer_offer(p_offer uuid, p_accept boolean) returns text language plpgsql security definer set search_path = public as $$
declare o offers; c covers; sh shifts; who v_workers; m uuid; same boolean;
begin
  select * into o from offers where id = p_offer for update;
  if o.id is null or o.worker_id is distinct from my_worker() then raise exception 'This is not your offer'; end if;
  if o.status <> 'pending' then raise exception 'This offer is no longer open'; end if;
  select * into c from covers where id = o.cover_id for update;
  select * into who from v_workers where id = o.worker_id;
  if o.expires_at <= app_now() then
    update offers set status = 'expired', answered_at = app_now() where id = o.id;
    return 'expired';
  end if;
  if not p_accept then
    update offers set status = 'declined', answered_at = app_now() where id = o.id;
    perform log_cover(c.id, who.full_name || ' declined (free, not counted against anyone).', false);
    for m in select managers_of(c.branch_id) loop
      perform notify(m, null, who.full_name || ' declined ' || o.zone || ' ' || to_char(o.day, 'Dy DD Mon'), 'The next candidate in the branch is asked automatically, if there is one.', null, false, false);
    end loop;
    return 'declined';
  end if;
  select * into sh from shifts where id = c.open_shift_id for update;
  if sh.worker_id is not null then raise exception 'Somebody already took this shift'; end if;
  same := worker_branch(o.worker_id) = c.branch_id;
  update shifts set worker_id = o.worker_id, kind = case when same then 'cover' else 'lent' end, rate = greatest(sh.rate, 2.0),
         note = 'Cover · accepted ' || to_char(app_now() at time zone 'Europe/Vilnius', 'DD Mon HH24:MI') || ' (written consent, 2×)'
  where id = sh.id;
  update offers set status = 'accepted', answered_at = app_now() where id = o.id;
  update offers set status = 'expired', answered_at = app_now() where cover_id = c.id and id <> o.id and status in ('pending', 'awaiting_approval');
  update covers set status = 'covered' where id = c.id;
  perform log_cover(c.id, who.full_name || ' (' || who.code || ') accepted — written consent, paid 2×.' || case when same then '' else ' Lent from branch ' || who.branch || '.' end, false);
  for m in select managers_of(c.branch_id) union select managers_of(worker_branch(o.worker_id)) loop
    perform notify(m, null, 'Covered: ' || o.zone || ' ' || to_char(o.day, 'Dy DD Mon') || ' by ' || who.full_name, 'Accepted on the phone. Paid 2×.', null, false, false);
  end loop;
  return 'accepted';
end $$;

-- Cover candidates from OTHER branches (same station code or trained for it). Only name, code and station —
-- the asking manager cannot otherwise see other branches' people.
create function other_branch_candidates(p_open_shift uuid)
returns table (id uuid, code text, full_name text, branch text, branch_id uuid, station_id uuid, station_code text, trained text[])
language sql stable security definer set search_path = public as $$
  select w.id, w.code, w.full_name, w.branch::text, w.branch_id, w.station_id, w.station_code::text, w.trained
  from shifts sh join stations st on st.id = sh.station_id
  join v_workers w on w.branch_id <> st.branch_id and w.status = 'active' and (w.station_code = st.code or st.code = any(w.trained))
  where sh.id = p_open_shift and manages(st.branch_id)
$$;
-- Only the times of candidates' shifts, so the rules engine can check them (managers and gm only).
create function candidate_shifts(p_workers uuid[], p_from date, p_to date)
returns table (id uuid, worker_id uuid, day date, start_time time, end_time time, kind text, rate numeric, station_id uuid)
language sql stable security definer set search_path = public as $$
  select id, worker_id, day, start_time, end_time, kind, rate, station_id from shifts
  where worker_id = any(p_workers) and day between p_from and p_to and my_role() in ('manager', 'gm')
$$;

-- ---------- what the website's role may do: read, add, change — never delete ----------
grant usage on schema public to shiftlex_app;
grant select on companies, branches, profiles, audit_log, v_workers, v_shifts, cover_events to shiftlex_app;
grant select, insert, update on stations, workers, shifts, schedule_weeks, covers, offers to shiftlex_app;
grant select, update on settings, notifications, deadlines to shiftlex_app;
grant execute on all functions in schema public to shiftlex_app;
-- no grant at all on users and sessions: the website reaches them only through login / user_for_session / logout
