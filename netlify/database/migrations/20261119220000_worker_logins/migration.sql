-- ShiftLex · logins for the people a manager adds on the website, and a password of one's own.
--
-- Until now only the logins of the demonstration could log in. Now:
--   * a manager makes a login for a worker of their restaurant; a general manager makes one for a branch manager;
--   * the person gets a ONE-TIME password from the manager (shown once, valid 7 days) and must choose their own
--     password at the first login;
--   * everyone can change their own password; the other devices of that person are logged out;
--   * a manager can give a new one-time password (forgotten password) or switch a login off;
--   * a worker who has left cannot log in after their last working day;
--   * five wrong passwords for one address stop further tries for 15 minutes.
-- The website still has no right on the tables users and sessions: everything goes through the functions below.

-- ---------- 1. what a login remembers ----------
alter table users add column must_change  boolean not null default false;  -- has a one-time password: must choose an own one
alter table users add column temp_expires timestamptz;                     -- until when the one-time password works
alter table users add column disabled_at  timestamptz;                     -- switched off by a manager

-- one login per worker
create unique index profiles_worker_key on profiles (worker_id) where worker_id is not null;

-- wrong passwords, to slow down guessing (no rule and no grant: reached only through the functions below)
create table login_failures (
  id bigserial primary key,
  at timestamptz not null default now(),
  email text not null
);
create index login_failures_email_at on login_failures (email, at);
alter table login_failures enable row level security;

-- ---------- 2. small helpers ----------
-- the shared logins of the demonstration (everybody opens them with the same password): they stay as they are
create function is_demo_login(p_email text) returns boolean language sql immutable as
$$ select coalesce(p_email like '%@demo.shiftlex.lt', false) $$;

-- a one-time password such as K7MQ-4XTP-9RWD: 12 random characters without the look-alikes I, L, O, 0 and 1
create function temp_password() returns text language plpgsql volatile set search_path = public as $$
declare abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea := gen_random_bytes(12); pw text := '';
begin
  for i in 0..11 loop
    if i in (4, 8) then pw := pw || '-'; end if;
    pw := pw || substr(abc, get_byte(b, i) % 31 + 1, 1);
  end loop;
  return pw;
end $$;

-- an e-mail address as it is stored (small letters), or a sentence for the person who typed it
create function clean_email(p_email text) returns text language plpgsql immutable as $$
declare em text := lower(trim(coalesce(p_email, '')));
begin
  if char_length(em) > 254 or em !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then
    raise exception using errcode = 'SL001', message = 'Please type a real e-mail address, for example name@gmail.com.';
  end if;
  if is_demo_login(em) then
    raise exception using errcode = 'SL001', message = 'Addresses that end in @demo.shiftlex.lt belong to the demonstration. Please type the person''s own e-mail address.';
  end if;
  return em;
end $$;

-- may this login not be used (any more)? Switched off by a manager, or a worker after their last working day.
create function login_blocked(p_user uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from users where id = p_user and disabled_at is not null)
       or exists (select 1 from profiles p join workers w on w.id = p.worker_id
                  where p.user_id = p_user and w.status = 'archived' and coalesce(w.last_day, app_today() - 1) < app_today()) $$;

-- five wrong passwords for one address in 15 minutes: no more tries for now
create function too_many_tries(p_email text) returns boolean language sql stable security definer set search_path = public as
$$ select count(*) >= 5 from login_failures where email = p_email and at > now() - interval '15 minutes' $$;

-- INTERNAL (the website's role may not call it): give a login a fresh one-time password and end its sessions.
create function give_temp_password(p_user uuid) returns text language plpgsql security definer set search_path = public as $$
declare pw text := temp_password();
begin
  update users set password_hash = crypt(pw, gen_salt('bf', 12)), must_change = true, temp_expires = now() + interval '7 days'
   where id = p_user;
  update sessions set expires_at = now() where user_id = p_user and expires_at > now();
  return pw;
end $$;
revoke execute on function give_temp_password(uuid) from public;

-- may the person who is asking look after this login? A worker's login: whoever manages the worker's restaurant.
-- A manager's login: the general manager of the same group. Never one's own login.
create function may_manage_login(p_user uuid) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select t.user_id <> app_user()
                           and ((t.role = 'worker' and manages(t.branch_id))
                                or (t.role = 'manager' and my_role() = 'gm' and t.group_id = my_group()))
                    from profiles t where t.user_id = p_user), false) $$;

-- ---------- 3. logging in ----------
-- Returns a new session token when e-mail + password match, otherwise null. New: wrong tries are counted, a login that
-- is switched off or has left is refused, and a one-time password works only until its date.
create or replace function login(p_email text, p_password text) returns text language plpgsql security definer set search_path = public as $$
declare em text := left(lower(trim(coalesce(p_email, ''))), 254); pw text := coalesce(p_password, ''); r users%rowtype; tok text;
begin
  if too_many_tries(em) then
    raise exception using errcode = 'SL001', message = 'Too many wrong tries. Please wait 15 minutes and try again.';
  end if;
  select * into r from users where email = em;
  if r.id is null then
    perform crypt(pw, gen_salt('bf', 12));   -- take as long as for a real login, so the answer does not tell whether the address exists
  end if;
  -- a one-time password may also be typed in small letters or with spaces around it
  if r.id is null or not (r.password_hash = crypt(pw, r.password_hash)
                          or (r.must_change and r.password_hash = crypt(upper(trim(pw)), r.password_hash))) then
    delete from login_failures where at < now() - interval '1 day';
    insert into login_failures (email) values (em);
    return null;
  end if;
  -- the password was right, so the person may be told why they cannot get in
  if login_blocked(r.id) then
    raise exception using errcode = 'SL001', message = 'This login is switched off. Please ask your manager.';
  end if;
  if r.must_change and r.temp_expires < now() then
    raise exception using errcode = 'SL001', message = 'This one-time password is too old. Please ask your manager for a new one.';
  end if;
  delete from login_failures where email = em;
  tok := encode(gen_random_bytes(32), 'hex');
  insert into sessions (token, user_id, expires_at) values (tok, r.id, now() + interval '14 days');
  insert into audit_log (user_id, action) values (r.id, 'login');
  return tok;
end $$;

-- a session counts only while its login may be used
create or replace function user_for_session(p_token text) returns uuid language sql stable security definer set search_path = public as
$$ select user_id from sessions where token = p_token and expires_at > now() and not login_blocked(user_id) $$;

-- what the website needs to know about the login of the person who is asking
create function my_login() returns table (email text, must_change boolean, demo boolean)
language sql stable security definer set search_path = public as
$$ select u.email, u.must_change, is_demo_login(u.email) from users u where u.id = app_user() $$;

-- ---------- 4. a password of one's own ----------
-- Returns false when the current password is wrong. With a one-time password (first login) the current password is
-- not asked again: the person has just logged in with it. All other sessions of the person are ended.
create function change_password(p_current text, p_new text, p_keep_token text) returns boolean
language plpgsql security definer set search_path = public as $$
declare r users%rowtype; pw text := coalesce(p_new, '');
begin
  select * into r from users where id = app_user();
  if r.id is null or is_system() then raise exception 'Not logged in'; end if;
  if is_demo_login(r.email) then
    raise exception using errcode = 'SL001', message = 'This is a shared login of the demonstration. Its password stays the same for everybody.';
  end if;
  if not r.must_change then
    if too_many_tries(r.email) then
      raise exception using errcode = 'SL001', message = 'Too many wrong tries. Please wait 15 minutes and try again.';
    end if;
    if r.password_hash <> crypt(coalesce(p_current, ''), r.password_hash) then
      insert into login_failures (email) values (r.email);
      return false;
    end if;
  end if;
  if char_length(pw) < 10 then raise exception using errcode = 'SL001', message = 'The new password must have at least 10 characters.'; end if;
  if char_length(pw) > 200 then raise exception using errcode = 'SL001', message = 'The new password is too long (at most 200 characters).'; end if;
  if lower(pw) = r.email then raise exception using errcode = 'SL001', message = 'The password must not be your e-mail address.'; end if;
  if r.password_hash = crypt(pw, r.password_hash) or r.password_hash = crypt(upper(trim(pw)), r.password_hash) then
    raise exception using errcode = 'SL001', message = 'The new password must be different from the old one.';
  end if;
  update users set password_hash = crypt(pw, gen_salt('bf', 12)), must_change = false, temp_expires = null where id = r.id;
  update sessions set expires_at = now() where user_id = r.id and token is distinct from p_keep_token and expires_at > now();
  insert into audit_log (user_id, action) values (r.id, 'password.change');
  return true;
end $$;

-- ---------- 5. a manager looks after the logins of their people ----------
-- The three functions that hand out a one-time password answer with one row: the person's name, the address they log
-- in with, the one-time password (the only time it can be read) and until when it works.

-- A login for a worker. A worker who has only a login of the demonstration gets an own one in its place.
create function create_login(p_worker uuid, p_email text) returns table (o_name text, o_email text, o_password text, o_until timestamptz)
language plpgsql security definer set search_path = public as $$
declare w workers%rowtype; em text; u uuid; old_email text; pw text;
begin
  select * into w from workers where id = p_worker;
  if w.id is null or not manages(w.branch_id) then raise exception using errcode = 'SL001', message = 'Worker not found.'; end if;
  if w.status = 'archived' then
    raise exception using errcode = 'SL001', message = w.full_name || ' has left (archived). A login can be made only for people who work here.';
  end if;
  em := clean_email(p_email);
  select p.user_id, x.email into u, old_email from profiles p join users x on x.id = p.user_id where p.worker_id = w.id;
  if u is not null and not is_demo_login(old_email) then
    raise exception using errcode = 'SL001', message = w.full_name || ' already has a login (' || old_email || '). If they cannot get in, give them a new one-time password.';
  end if;
  if exists (select 1 from users where email = em) then
    raise exception using errcode = 'SL001', message = 'This e-mail address already belongs to another login.';
  end if;
  if u is null then
    insert into users (email, password_hash) values (em, crypt(gen_random_uuid()::text, gen_salt('bf', 6))) returning id into u;
    insert into profiles (user_id, role, branch_id, worker_id, full_name, group_id)
    values (u, 'worker', w.branch_id, w.id, w.full_name, branch_group(w.branch_id));
  else
    update users set email = em, disabled_at = null where id = u;
  end if;
  pw := give_temp_password(u);
  insert into audit_log (user_id, action, detail) values (app_user(), 'login.create', jsonb_build_object('for', u, 'worker', w.id));
  return query select w.full_name, em, pw, x.temp_expires from users x where x.id = u;
exception when unique_violation then
  raise exception using errcode = 'SL001', message = 'This e-mail address already belongs to another login.';
end $$;

-- A login for the manager of one restaurant: only the general manager of that restaurant's group.
create function create_manager_login(p_branch uuid, p_name text, p_email text) returns table (o_name text, o_email text, o_password text, o_until timestamptz)
language plpgsql security definer set search_path = public as $$
declare nm text := trim(coalesce(p_name, '')); em text; u uuid; pw text;
begin
  if my_role() is distinct from 'gm' or my_group() is null or branch_group(p_branch) is distinct from my_group() then
    raise exception using errcode = 'SL001', message = 'Only the general manager can add a manager.';
  end if;
  if char_length(nm) not between 2 and 80 then raise exception using errcode = 'SL001', message = 'Please type the manager''s name (2 to 80 letters).'; end if;
  em := clean_email(p_email);
  if exists (select 1 from users where email = em) then
    raise exception using errcode = 'SL001', message = 'This e-mail address already belongs to another login.';
  end if;
  insert into users (email, password_hash) values (em, crypt(gen_random_uuid()::text, gen_salt('bf', 6))) returning id into u;
  insert into profiles (user_id, role, branch_id, worker_id, full_name, group_id) values (u, 'manager', p_branch, null, nm, my_group());
  pw := give_temp_password(u);
  insert into audit_log (user_id, action, detail) values (app_user(), 'login.create', jsonb_build_object('for', u, 'manager_of', p_branch));
  return query select nm, em, pw, x.temp_expires from users x where x.id = u;
exception when unique_violation then
  raise exception using errcode = 'SL001', message = 'This e-mail address already belongs to another login.';
end $$;

-- Forgotten password: a new one-time password. The old password stops working and the person is logged out everywhere.
create function reset_login(p_user uuid) returns table (o_name text, o_email text, o_password text, o_until timestamptz)
language plpgsql security definer set search_path = public as $$
declare pw text;
begin
  if not may_manage_login(p_user) then raise exception using errcode = 'SL001', message = 'Login not found.'; end if;
  if is_demo_login((select email from users where id = p_user)) then
    raise exception using errcode = 'SL001', message = 'This is a shared login of the demonstration. Its password stays the same for everybody.';
  end if;
  pw := give_temp_password(p_user);
  insert into audit_log (user_id, action, detail) values (app_user(), 'login.reset', jsonb_build_object('for', p_user));
  return query select t.full_name, x.email, pw, x.temp_expires from users x join profiles t on t.user_id = x.id where x.id = p_user;
end $$;

-- Switch a login off (the person is logged out at once and cannot log in) or on again.
create function set_login_active(p_user uuid, p_on boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if not may_manage_login(p_user) then raise exception using errcode = 'SL001', message = 'Login not found.'; end if;
  if is_demo_login((select email from users where id = p_user)) then
    raise exception using errcode = 'SL001', message = 'This is a shared login of the demonstration. It cannot be switched off.';
  end if;
  update users set disabled_at = case when coalesce(p_on, false) then null else coalesce(disabled_at, now()) end where id = p_user;
  if not coalesce(p_on, false) then update sessions set expires_at = now() where user_id = p_user and expires_at > now(); end if;
  insert into audit_log (user_id, action, detail)
  values (app_user(), case when coalesce(p_on, false) then 'login.on' else 'login.off' end, jsonb_build_object('for', p_user));
end $$;

-- The logins of one restaurant, for the people who manage it: the workers' logins, and (general manager only) the managers'.
-- state: demo = shared login of the demonstration · off = switched off · expired = one-time password too old ·
--        new = has a one-time password, has not chosen an own one yet · active
create function logins_of(p_branch uuid)
returns table (user_id uuid, worker_id uuid, role text, full_name text, email text, state text, temp_expires timestamptz)
language sql stable security definer set search_path = public as $$
  select p.user_id, p.worker_id, p.role, p.full_name, u.email,
         case when is_demo_login(u.email) then 'demo' when u.disabled_at is not null then 'off'
              when u.must_change and u.temp_expires < now() then 'expired' when u.must_change then 'new' else 'active' end,
         u.temp_expires
  from profiles p join users u on u.id = p.user_id
  where p.branch_id = p_branch and manages(p_branch) and (p.role = 'worker' or my_role() = 'gm')
$$;

-- ---------- 6. what the website's role may do ----------
grant execute on function is_demo_login(text), temp_password(), clean_email(text), login_blocked(uuid), too_many_tries(text),
  may_manage_login(uuid), my_login(), change_password(text, text, text), create_login(uuid, text),
  create_manager_login(uuid, text, text), reset_login(uuid), set_login_active(uuid, boolean), logins_of(uuid) to shiftlex_app;
-- no grant on login_failures and none on give_temp_password(): reached only from inside the functions above
