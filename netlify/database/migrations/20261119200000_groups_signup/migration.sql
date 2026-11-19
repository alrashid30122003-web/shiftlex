-- Restaurant groups and sign-up.
-- Until now the database held ONE restaurant group, and its general manager saw every branch there was.
-- From now on the owner of any restaurant can sign up on the website. Every sign-up makes a new GROUP
-- (one or more restaurants with their companies), and nobody ever sees another group's data:
--   * a general manager reaches only the branches of their own group (function manages());
--   * names of companies, branches and stations are visible inside the group only;
--   * replacement candidates "from another branch" come from the same group only;
--   * branch letters (A, B, C …) are unique inside a group, no longer in the whole database.
-- A migration: NEVER edit after it has been deployed — add a new migration instead.

-- ---------- 1. groups ----------
create table groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  is_demo boolean not null default false,   -- only the demonstration group may switch the demo clock
  accountant_email text,                    -- where the month-end documents go (empty = not set yet)
  created_at timestamptz not null default now()
);

alter table companies add column group_id uuid references groups(id);
alter table branches  add column group_id uuid references groups(id);
alter table profiles  add column group_id uuid references groups(id);

-- everything that exists today becomes one group: the demonstration group
insert into groups (name, is_demo, accountant_email)
select 'Demo restaurant group', true, (select accountant_email from settings where id = 1);
update companies set group_id = (select id from groups where is_demo);
update branches  set group_id = (select id from groups where is_demo);
update profiles  set group_id = (select id from groups where is_demo)
 where user_id <> '00000000-0000-0000-0000-000000000001';   -- the system's own login belongs to no group

alter table companies alter column group_id set not null;
alter table branches  alter column group_id set not null;
alter table profiles  add constraint profiles_group_check
  check (group_id is not null or user_id = '00000000-0000-0000-0000-000000000001');

-- a branch belongs to the same group as its company
alter table companies add constraint companies_id_group_key unique (id, group_id);
alter table branches  add constraint branches_company_group_fkey foreign key (company_id, group_id) references companies (id, group_id);
-- letters A, B, C … are counted inside a group
alter table branches drop constraint branches_letter_key;
alter table branches add constraint branches_group_letter_key unique (group_id, letter);
-- a company that signs up need not give its registration code
alter table companies alter column code drop not null;

-- a login for a branch must be in the group of that branch
create function profiles_group_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.branch_id is not null and (select group_id from branches where id = new.branch_id) is distinct from new.group_id then
    raise exception 'A login and its branch must belong to the same group';
  end if;
  return new;
end $$;
create trigger profiles_group before insert or update on profiles for each row execute function profiles_group_guard();

-- ---------- 2. who is asking, now with the group ----------
create function is_system() returns boolean language sql stable as
$$ select coalesce(app_user() = '00000000-0000-0000-0000-000000000001'::uuid, false) $$;
create function my_group() returns uuid language sql stable security definer set search_path = public as
$$ select group_id from profiles where user_id = app_user() $$;
create function branch_group(p uuid) returns uuid language sql stable security definer set search_path = public as
$$ select group_id from branches where id = p $$;
create function user_group(p uuid) returns uuid language sql stable security definer set search_path = public as
$$ select group_id from profiles where user_id = p $$;
create function in_demo_group() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select is_demo from groups where id = my_group()), false) $$;

-- "may I manage this branch?": the system's own job always; a general manager inside their own group; a manager their own branch.
-- Almost every access rule is built on this one function, so this is where the groups are kept apart.
create or replace function manages(p_branch uuid) returns boolean language sql stable as
$$ select coalesce(is_system()
                   or (my_role() = 'gm' and branch_group(p_branch) = my_group())
                   or (my_role() = 'manager' and my_branch() = p_branch), false) $$;

-- ---------- 3. access rules that used to say "everybody" or "every general manager" ----------
alter table groups enable row level security;
create policy "read own group" on groups for select using (id = my_group() or is_system());

drop policy "read companies" on companies;
create policy "read companies" on companies for select using (group_id = my_group() or is_system());
drop policy "read branches" on branches;
create policy "read branches" on branches for select using (group_id = my_group() or is_system());
drop policy "read stations" on stations;
create policy "read stations" on stations for select using (branch_group(branch_id) = my_group() or is_system());

-- the demo clock and the timers belong to the whole installation: only the demonstration group (and the system) may change them
drop policy "change settings" on settings;
create policy "change settings" on settings for update
  using (is_system() or (my_role() in ('manager', 'gm') and in_demo_group()))
  with check (is_system() or (my_role() in ('manager', 'gm') and in_demo_group()));

-- profiles: your own row; a general manager those of their group
drop policy "own profile" on profiles;
create policy "own profile" on profiles for select
  using (user_id = app_user() or is_system() or (my_role() = 'gm' and group_id = my_group()));

-- the log of text messages: a general manager sees those sent to people of their own group
drop policy "read own messages" on notifications;
create policy "read own messages" on notifications for select
  using (to_user = app_user() or to_worker = my_worker()
         or (my_role() = 'gm' and channel = 'sms'
             and coalesce(user_group(to_user), branch_group(worker_branch(to_worker))) = my_group()));

-- audit log: a general manager reads what the people of their own group did
drop policy "gm reads log" on audit_log;
create policy "gm reads log" on audit_log for select using (my_role() = 'gm' and user_group(user_id) = my_group());

-- ---------- 4. functions that looked across all branches ----------
-- the general managers to tell about a branch: those of that branch's group
drop function gm_users();
create function gm_users(p_branch uuid) returns setof uuid language sql stable security definer set search_path = public as
$$ select user_id from profiles where role = 'gm' and group_id = branch_group(p_branch) $$;

-- replacement candidates from OTHER branches: of the same group only
create or replace function other_branch_candidates(p_open_shift uuid)
returns table (id uuid, code text, full_name text, branch text, branch_id uuid, station_id uuid, station_code text, trained text[])
language sql stable security definer set search_path = public as $$
  select w.id, w.code, w.full_name, w.branch::text, w.branch_id, w.station_id, w.station_code::text, w.trained
  from shifts sh join stations st on st.id = sh.station_id
  join v_workers w on w.branch_id <> st.branch_id and w.status = 'active' and (w.station_code = st.code or st.code = any(w.trained))
  where sh.id = p_open_shift and manages(st.branch_id) and branch_group(w.branch_id) = branch_group(st.branch_id)
$$;

-- the shift times of candidates: only of workers in the asker's own group
create or replace function candidate_shifts(p_workers uuid[], p_from date, p_to date)
returns table (id uuid, worker_id uuid, day date, start_time time, end_time time, kind text, rate numeric, station_id uuid, break_minutes smallint)
language sql stable security definer set search_path = public as $$
  select id, worker_id, day, start_time, end_time, kind, rate, station_id, break_minutes from shifts
  where worker_id = any(p_workers) and day between p_from and p_to and kind <> 'cancelled' and my_role() in ('manager', 'gm')
    and (is_system() or branch_group(worker_branch(worker_id)) = my_group())
$$;

-- ---------- 4b. two holes found by the new tests (tests in src/lib/signup.test.ts) ----------
-- (1) report_sick let any manager through. For a manager my_worker() is empty, so "s.worker_id = my_worker()" was
--     neither true nor false, the whole condition was unknown, and "if not unknown" does not raise. A manager who knew
--     the id of a shift in ANOTHER branch could report it sick. The check now treats unknown as "no".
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

-- (2) A manager may write shifts on the stations of their own branch, but the rule never looked at WHOSE shift it was:
--     the id of a worker of another branch (or another group) could be written into it. Now the website's own role can
--     only put a branch's own workers on that branch's stations. A worker of another branch gets a shift there in one
--     way only: by accepting an offer (function answer_offer, after the approval of their own manager).
create function shifts_own_people() returns trigger language plpgsql as $$
begin
  if current_user = 'shiftlex_app' and new.worker_id is not null
     and (tg_op = 'INSERT' or new.worker_id is distinct from old.worker_id)
     and worker_branch(new.worker_id) is distinct from station_branch(new.station_id) then
    raise exception 'A worker of another branch can take a shift here only by accepting an offer';
  end if;
  return new;
end $$;
create trigger shifts_own_people before insert or update on shifts for each row execute function shifts_own_people();

-- an offer can only go to a worker of the same group as the shift
drop policy "manager adds offers" on offers;
create policy "manager adds offers" on offers for insert
  with check (manages(cover_branch(cover_id)) and branch_group(worker_branch(worker_id)) = branch_group(cover_branch(cover_id)));
drop policy "manager updates offers" on offers;
create policy "manager updates offers" on offers for update
  using (manages(cover_branch(cover_id)) or manages(worker_branch(worker_id)))
  with check ((manages(cover_branch(cover_id)) or manages(worker_branch(worker_id)))
              and branch_group(worker_branch(worker_id)) = branch_group(cover_branch(cover_id)));

-- ---------- 5. sign-up ----------
-- Every try is counted, so that one address cannot create accounts without end. Only a salted fingerprint of the
-- network address is kept, never the address itself, and rows older than a day are removed.
create table signup_attempts (
  id bigserial primary key,
  at timestamptz not null default now(),
  source text not null
);
alter table signup_attempts enable row level security;   -- no rule and no grant: reached only through signup_attempt()

-- Notes one try and says whether it may go on: at most 5 an hour from one source and 60 an hour altogether.
create function signup_attempt(p_source text) returns boolean language plpgsql security definer set search_path = public as $$
declare src text := left(coalesce(p_source, ''), 64); mine int; everyone int;
begin
  delete from signup_attempts where at < now() - interval '1 day';
  insert into signup_attempts (source) values (src);
  select count(*) filter (where source = src), count(*) into mine, everyone from signup_attempts where at > now() - interval '1 hour';
  return mine <= 5 and everyone <= 60;
end $$;

-- The owner of a restaurant signs up: a new group, its company, its first restaurant (branch A) and the owner's login
-- as general manager of that group. Returns a session token, like login(). Mistakes in what was typed are reported with
-- the code SL001, so the website can show the sentence to the person.
create function sign_up(p_restaurant text, p_company text, p_name text, p_email text, p_password text) returns text
language plpgsql security definer set search_path = public as $$
declare rest text := trim(coalesce(p_restaurant, '')); comp text := trim(coalesce(p_company, '')); nm text := trim(coalesce(p_name, ''));
        em text := lower(trim(coalesce(p_email, ''))); pw text := coalesce(p_password, '');
        g uuid; c uuid; b uuid; u uuid; tok text;
begin
  if char_length(rest) not between 2 and 80 then raise exception using errcode = 'SL001', message = 'Please type the name of your restaurant (2 to 80 letters).'; end if;
  if char_length(comp) > 120 then raise exception using errcode = 'SL001', message = 'The company name is too long (at most 120 letters).'; end if;
  if char_length(nm) not between 2 and 80 then raise exception using errcode = 'SL001', message = 'Please type your name (2 to 80 letters).'; end if;
  if char_length(em) > 254 or em !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then raise exception using errcode = 'SL001', message = 'Please type a real e-mail address, for example name@restaurant.lt.'; end if;
  if char_length(pw) < 10 then raise exception using errcode = 'SL001', message = 'The password must have at least 10 characters.'; end if;
  if char_length(pw) > 200 then raise exception using errcode = 'SL001', message = 'The password is too long (at most 200 characters).'; end if;
  if lower(pw) = em then raise exception using errcode = 'SL001', message = 'The password must not be your e-mail address.'; end if;
  if exists (select 1 from users where email = em) then raise exception using errcode = 'SL001', message = 'This e-mail address already has an account. Log in instead.'; end if;

  insert into groups (name) values (rest) returning id into g;
  insert into companies (name, group_id) values (case when comp = '' then rest else comp end, g) returning id into c;
  insert into branches (letter, name, company_id, group_id) values ('A', rest, c, g) returning id into b;
  insert into users (email, password_hash) values (em, crypt(pw, gen_salt('bf', 12))) returning id into u;
  insert into profiles (user_id, role, branch_id, worker_id, full_name, group_id) values (u, 'gm', null, null, nm, g);
  tok := encode(gen_random_bytes(32), 'hex');
  insert into sessions (token, user_id, expires_at) values (tok, u, now() + interval '14 days');
  insert into audit_log (user_id, action, detail) values (u, 'signup', jsonb_build_object('group', g, 'branch', b));
  return tok;
exception when unique_violation then
  raise exception using errcode = 'SL001', message = 'This e-mail address already has an account. Log in instead.';
end $$;

-- A general manager adds another restaurant to their own group. It gets the next free letter (B, C …).
-- An empty company name = the same company as the group's first restaurant; a new name = a new company.
create function add_branch(p_restaurant text, p_company text) returns text
language plpgsql security definer set search_path = public as $$
declare rest text := trim(coalesce(p_restaurant, '')); comp text := trim(coalesce(p_company, ''));
        g uuid := my_group(); c uuid; l char(1);
begin
  if my_role() is distinct from 'gm' or g is null then raise exception using errcode = 'SL001', message = 'Only the general manager can add a restaurant.'; end if;
  if char_length(rest) not between 2 and 80 then raise exception using errcode = 'SL001', message = 'Please type the name of the restaurant (2 to 80 letters).'; end if;
  if char_length(comp) > 120 then raise exception using errcode = 'SL001', message = 'The company name is too long (at most 120 letters).'; end if;
  perform 1 from groups where id = g for update;   -- two additions at once must not pick the same letter
  select chr(x) into l from generate_series(65, 90) x where chr(x) not in (select letter::text from branches where group_id = g) order by x limit 1;
  if l is null then raise exception using errcode = 'SL001', message = 'A group can have at most 26 restaurants.'; end if;
  if comp = '' then
    select company_id into c from branches where group_id = g order by letter limit 1;
  else
    select id into c from companies where group_id = g and lower(name) = lower(comp) limit 1;
    if c is null then insert into companies (name, group_id) values (comp, g) returning id into c; end if;
  end if;
  insert into branches (letter, name, company_id, group_id) values (l, rest, c, g);
  insert into audit_log (user_id, action, detail) values (app_user(), 'branches.insert', jsonb_build_object('group', g, 'letter', l, 'name', rest));
  return l;
end $$;

-- ---------- 6. what the website's role may do ----------
grant select on groups to shiftlex_app;
grant execute on function is_system(), my_group(), branch_group(uuid), user_group(uuid), in_demo_group(), gm_users(uuid),
  signup_attempt(text), sign_up(text, text, text, text, text), add_branch(text, text) to shiftlex_app;
-- no grant on signup_attempts: the website reaches it only through signup_attempt()
