-- Worker requests (25 Nov 2026). The worker's Requests page has exactly five kinds:
--   1. holiday: paid (uses the yearly days) or unpaid (does not)      → holiday_requests.paid
--   2. leave early / come late                                         (exists: leave_requests)
--   3. swap a shift with a colleague: colleague accepts → the rules are checked → the manager decides → swap_requests
--   4. days I can't work (+ "I'd like extra shifts"): the manager sees them on the schedule → unavailable_requests
--   5. a work certificate, or a change of phone / bank account / address, saved when the manager confirms → data_requests
-- As before, a worker can only READ these tables; every request is made and answered through a function that checks
-- who is asking. Messages to a worker are written in her language (worker_lang).

-- ---------- helpers ----------
-- the name(s) of the manager(s) of the asking worker's restaurant, for "Sent to Roberta."
create function my_manager() returns text language sql stable security definer set search_path = public as $$
  select coalesce((select string_agg(p.full_name, ' / ' order by p.full_name) from profiles p
                   where p.role = 'manager' and p.branch_id = (select branch_id from workers where id = my_worker())), 'your manager')
$$;
grant execute on function my_manager() to shiftlex_app;

-- a day as a worker reads it in a message: 'Fri 30 Oct' / 'spalio 30 d.'
create function day_text(d date, lang text) returns text language sql stable as $$
  select case when lang = 'lt'
    then (array['sausio','vasario','kovo','balandžio','gegužės','birželio','liepos','rugpjūčio','rugsėjo','spalio','lapkričio','gruodžio'])[extract(month from d)::int]
         || ' ' || extract(day from d)::int || ' d.'
    else to_char(d, 'Dy FMDD Mon') end
$$;
create function span_text(a date, b date, lang text) returns text language sql stable as $$
  select case when a = b then day_text(a, lang) else day_text(a, lang) || ' – ' || day_text(b, lang) end
$$;
-- where a manager answers: the Requests box of the schedule, in the week of the day asked about
create function requests_link(p_branch uuid, p_day date) returns text language sql stable security definer set search_path = public as $$
  select '/schedule?branch=' || (select letter from branches where id = p_branch) || '&week=' || (p_day - (extract(isodow from p_day)::int - 1)) || '#requests'
$$;

-- ---------- 1. holiday: paid or unpaid ----------
alter table holiday_requests add column paid boolean not null default true;

drop function request_holiday(date, date, text, bytea);
-- Unpaid days off do not use the yearly days, so only a paid holiday is checked against the balance.
create function request_holiday(p_from date, p_to date, p_paid boolean, p_filename text, p_pdf bytea) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := my_worker(); w v_workers; n int; free numeric; f uuid; req uuid; m uuid; paid boolean := coalesce(p_paid, true);
begin
  if me is null then raise exception using errcode = 'SL001', message = 'holiday:worker'; end if;
  select * into w from v_workers where id = me;
  if p_from is null or p_to is null or p_to < p_from then raise exception using errcode = 'SL001', message = 'holiday:order'; end if;
  if p_from < app_today() then raise exception using errcode = 'SL001', message = 'holiday:past'; end if;
  if p_to - p_from > 60 then raise exception using errcode = 'SL001', message = 'holiday:long'; end if;
  if extract(year from p_from) <> extract(year from p_to) then raise exception using errcode = 'SL001', message = 'holiday:year'; end if;
  if exists (select 1 from holiday_requests h where h.worker_id = me and h.status in ('waiting', 'approved') and h.from_day <= p_to and h.to_day >= p_from) then
    raise exception using errcode = 'SL001', message = 'holiday:overlap';
  end if;
  select count(*) into n from shifts s where s.worker_id = me and s.kind = 'planned' and s.day between p_from and p_to;
  if n = 0 then raise exception using errcode = 'SL001', message = 'holiday:none'; end if;
  if paid then
    -- paid days already asked for and still waiting are kept aside
    free := holiday_left(me, extract(year from p_from)::int)
            - coalesce((select sum(h.days) from holiday_requests h where h.worker_id = me and h.status = 'waiting' and h.paid and extract(year from h.from_day) = extract(year from p_from)), 0);
    if n > free then raise exception using errcode = 'SL001', message = 'holiday:left:' || n || ':' || greatest(free, 0)::float8; end if;
  end if;

  insert into worker_files (worker_id, kind, filename, mime, content, uploaded_at, uploaded_by, by_worker)
  values (me, 'holiday_request', left(coalesce(p_filename, 'prasymas.pdf'), 120), 'application/pdf', p_pdf, app_now(), app_user(), true) returning id into f;
  insert into holiday_requests (branch_id, worker_id, worker_name, from_day, to_day, days, file_id, created_at, paid)
  values (w.branch_id, me, w.full_name, p_from, p_to, n, f, app_now(), paid) returning id into req;
  for m in select managers_of(w.branch_id) loop
    perform notify(m, null, case when paid then 'Holiday request: ' else 'Unpaid days off: ' end || w.full_name || ' (' || w.code || ') · '
                   || to_char(p_from, 'FMDD Mon') || ' – ' || to_char(p_to, 'FMDD Mon'),
                   n || ' working day' || case when n = 1 then '' else 's' end || case when paid then '' else ', without pay' end
                   || '. Open the schedule to say yes or no.', requests_link(w.branch_id, p_from), false, false);
  end loop;
  return my_manager();
end $$;
grant execute on function request_holiday(date, date, boolean, text, bytea) to shiftlex_app;

-- Yes to a paid holiday: the planned shifts become leave days ("holiday" in her week). Yes to unpaid days off: the
-- planned shifts are taken away (kept as cancelled, nothing is deleted): she does not work and is not paid.
create or replace function answer_holiday(p_request uuid, p_yes boolean, p_comment text) returns text
language plpgsql security definer set search_path = public as $$
declare h holiday_requests; n int; free text; lang text; span text; why text := nullif(trim(coalesce(p_comment, '')), '');
begin
  select * into h from holiday_requests where id = p_request for update;
  if h.id is null or not coalesce(manages(h.branch_id), false) then raise exception using errcode = 'SL001', message = 'Request not found'; end if;
  if h.status <> 'waiting' then raise exception using errcode = 'SL001', message = 'This request was already answered'; end if;
  if not p_yes and why is null then raise exception using errcode = 'SL001', message = 'Please write the reason, so the worker knows why'; end if;
  lang := worker_lang(h.worker_id);
  span := to_char(h.from_day, 'DD.MM') || '–' || to_char(h.to_day, 'DD.MM');
  if p_yes and h.paid then
    update shifts set kind = 'leave', note = 'Annual leave (request)' where worker_id = h.worker_id and kind = 'planned' and day between h.from_day and h.to_day;
    get diagnostics n = row_count;
    update holiday_requests set status = 'approved', days = n, answered_at = app_now(), answered_by = app_user() where id = h.id;
    free := holiday_left(h.worker_id, extract(year from h.from_day)::int)::float8::text;
    perform notify(null, h.worker_id,
      case when lang = 'lt' then 'Atostogos patvirtintos · ' || span || ' · liko ' || free || ' d.' else 'Holiday approved · ' || span || ' · ' || free || ' days left' end,
      case when lang = 'lt' then 'Šios dienos Jūsų savaitėje rodomos kaip atostogos.' else 'These days show as holiday in your week.' end, '/requests', false, false);
    return h.worker_name || '’s holiday ' || span || ' is approved: ' || n || ' working day' || case when n = 1 then '' else 's' end || ' became leave. ' || free || ' days left this year.';
  elsif p_yes then
    update shifts set kind = 'cancelled', note = 'Unpaid day off (request)' where worker_id = h.worker_id and kind = 'planned' and day between h.from_day and h.to_day;
    get diagnostics n = row_count;
    update holiday_requests set status = 'approved', days = n, answered_at = app_now(), answered_by = app_user() where id = h.id;
    perform notify(null, h.worker_id,
      case when lang = 'lt' then 'Nemokamos laisvos dienos patvirtintos · ' || span else 'Unpaid days off approved · ' || span end,
      case when lang = 'lt' then 'Šiomis dienomis nedirbate; atostogų dienų skaičius nesikeičia.' else 'You do not work on these days; your holiday days stay the same.' end, '/requests', false, false);
    return h.worker_name || '’s unpaid days off ' || span || ' are approved: ' || n || ' shift' || case when n = 1 then '' else 's' end || ' taken out of the schedule. Find someone for them if the station is short.';
  end if;
  update holiday_requests set status = 'refused', comment = why, answered_at = app_now(), answered_by = app_user() where id = h.id;
  perform notify(null, h.worker_id,
    case when lang = 'lt' then 'Prašymas ' || span || ': vadovas nesutiko' else (case when h.paid then 'Holiday request ' else 'Unpaid days off ' end) || span || ': your manager said no' end,
    case when lang = 'lt' then 'Priežastis: ' || why else 'Reason: ' || why end, '/requests', false, false);
  return 'You said no to ' || h.worker_name || '’s ' || case when h.paid then 'holiday ' else 'unpaid days off ' end || span || '. The reason was sent.';
end $$;

-- ---------- 3. swap a shift with a colleague ----------
create table swap_requests (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches(id),
  worker_id uuid not null references workers(id),          -- who asks
  worker_name text not null,
  shift_id uuid not null references shifts(id),            -- the asker's shift: the colleague takes it
  colleague_id uuid not null references workers(id),
  colleague_name text not null,
  their_shift_id uuid not null references shifts(id),      -- the colleague's shift: the asker takes it
  my_day date not null, my_time text not null,             -- as they were when asked, for the texts
  their_day date not null, their_time text not null,
  status text not null default 'asked' check (status in ('asked', 'declined', 'checking', 'waiting', 'broken', 'approved', 'refused')),
  problem text,                                            -- what the rules said ('broken')
  comment text,                                            -- the manager's reason for a no
  created_at timestamptz not null, colleague_at timestamptz, answered_at timestamptz, answered_by uuid references users(id)
);
create index swap_requests_branch on swap_requests (branch_id, status);
alter table swap_requests enable row level security;
-- the two people of the swap and the managers of their restaurant; nobody else
create policy "read swap requests" on swap_requests for select using (worker_id = my_worker() or colleague_id = my_worker() or manages(branch_id));
grant select on swap_requests to shiftlex_app;
create trigger log_swap_requests after insert or update on swap_requests for each row execute function log_change();

-- The colleagues a worker may ask, with their coming shifts (day and time only: no hours, no pay): people of the same
-- restaurant who work at her station, or who are trained for it while she is trained for theirs. Next six weeks.
create function swap_options() returns table (o_colleague uuid, o_name text, o_shift uuid, o_day date, o_start time, o_end time, o_station text)
language sql stable security definer set search_path = public as $$
  with me as (select w.id, w.branch_id, w.station_id, s.code as station_code, w.trained from workers w left join stations s on s.id = w.station_id where w.id = my_worker())
  select c.id, c.full_name, sh.id, sh.day, sh.start_time, sh.end_time, st.name
  from me join workers c on c.branch_id = me.branch_id and c.id <> me.id and c.status = 'active'
  join stations cs on cs.id = c.station_id
  join shifts sh on sh.worker_id = c.id and sh.kind = 'planned' and sh.day between app_today() and app_today() + 42
  join stations st on st.id = sh.station_id
  where (c.station_id = me.station_id or (me.station_code = any(c.trained) and cs.code = any(me.trained)))
    and not exists (select 1 from swap_requests r where r.status in ('asked', 'checking', 'waiting') and (r.shift_id = sh.id or r.their_shift_id = sh.id))
  order by c.full_name, sh.day
$$;
grant execute on function swap_options() to shiftlex_app;

create function request_swap(p_my_shift uuid, p_their_shift uuid) returns text language plpgsql security definer set search_path = public as $$
declare me uuid := my_worker(); a shifts; b shifts; w workers; c workers; lang text;
begin
  if me is null then raise exception using errcode = 'SL001', message = 'swap:worker'; end if;
  select * into a from shifts where id = p_my_shift;
  select * into b from shifts where id = p_their_shift;
  if a.id is null or a.worker_id is distinct from me or a.kind <> 'planned' then raise exception using errcode = 'SL001', message = 'swap:mine'; end if;
  if exists (select 1 from swap_requests r where r.status in ('asked', 'checking', 'waiting') and (r.shift_id in (a.id, p_their_shift) or r.their_shift_id in (a.id, p_their_shift))) then
    raise exception using errcode = 'SL001', message = 'swap:open';
  end if;
  if not exists (select 1 from swap_options() o where o.o_shift = p_their_shift) then raise exception using errcode = 'SL001', message = 'swap:theirs'; end if;
  if a.day < app_today() or b.day < app_today() then raise exception using errcode = 'SL001', message = 'swap:past'; end if;
  select * into w from workers where id = me;
  select * into c from workers where id = b.worker_id;
  insert into swap_requests (branch_id, worker_id, worker_name, shift_id, colleague_id, colleague_name, their_shift_id, my_day, my_time, their_day, their_time, created_at)
  values (w.branch_id, me, w.full_name, a.id, c.id, c.full_name, b.id, a.day, to_char(a.start_time, 'HH24:MI') || '–' || to_char(a.end_time, 'HH24:MI'),
          b.day, to_char(b.start_time, 'HH24:MI') || '–' || to_char(b.end_time, 'HH24:MI'), app_now());
  lang := worker_lang(c.id);
  perform notify(null, c.id,
    case when lang = 'lt' then w.full_name || ' siūlo apsikeisti pamainomis' else w.full_name || ' asks to swap a shift with you' end,
    case when lang = 'lt' then 'Jūs dirbtumėte ' || day_text(a.day, 'lt') || ', o ' || w.full_name || ' – Jūsų ' || day_text(b.day, 'lt') || '. Atsakykite skiltyje „Prašymai“.'
         else 'You would work ' || day_text(a.day, 'en') || ' and ' || w.full_name || ' would work your ' || day_text(b.day, 'en') || '. Answer on Requests.' end,
    '/requests#incoming', false, false);
  return c.full_name;
end $$;
grant execute on function request_swap(uuid, uuid) to shiftlex_app;

-- The colleague answers. No: the asker is told. Yes: the rules are checked next (by the website, as the system).
create function answer_swap_colleague(p_request uuid, p_yes boolean) returns text language plpgsql security definer set search_path = public as $$
declare r swap_requests; lang text;
begin
  select * into r from swap_requests where id = p_request for update;
  if r.id is null or r.colleague_id is distinct from my_worker() then raise exception using errcode = 'SL001', message = 'Request not found'; end if;
  if r.status <> 'asked' then raise exception using errcode = 'SL001', message = 'This request was already answered'; end if;
  update swap_requests set status = case when p_yes then 'checking' else 'declined' end, colleague_at = app_now() where id = r.id;
  if not p_yes then
    lang := worker_lang(r.worker_id);
    perform notify(null, r.worker_id,
      case when lang = 'lt' then r.colleague_name || ' nesutiko keistis pamainomis' else r.colleague_name || ' said no to the swap' end,
      case when lang = 'lt' then 'Jūsų pamaina lieka kaip buvo.' else 'Your shift stays as it was.' end, '/requests', false, false);
    return 'declined';
  end if;
  return 'checking';
end $$;
grant execute on function answer_swap_colleague(uuid, boolean) to shiftlex_app;

-- After the colleague's yes the website checks the Labour Code for both people (only the system may call this).
-- No problem: the managers are asked. A problem: both are told what it is, and the swap stops there.
create function swap_checked(p_request uuid, p_problem text) returns text language plpgsql security definer set search_path = public as $$
declare r swap_requests; m uuid; who uuid; lang text;
begin
  if not is_system() then raise exception 'Not allowed'; end if;
  select * into r from swap_requests where id = p_request for update;
  if r.id is null or r.status <> 'checking' then raise exception using errcode = 'SL001', message = 'Request not found'; end if;
  if p_problem is not null then
    update swap_requests set status = 'broken', problem = p_problem where id = r.id;
    foreach who in array array[r.worker_id, r.colleague_id] loop
      lang := worker_lang(who);
      perform notify(null, who,
        case when lang = 'lt' then 'Apsikeisti negalima: būtų pažeista darbo laiko taisyklė' else 'Swap not possible: it would break a work-time rule' end,
        p_problem, '/requests', false, false);
    end loop;
    return 'broken';
  end if;
  update swap_requests set status = 'waiting' where id = r.id;
  for m in select managers_of(r.branch_id) loop
    perform notify(m, null, 'Swap: ' || r.worker_name || ' ↔ ' || r.colleague_name || ' · ' || to_char(r.my_day, 'Dy FMDD Mon') || ' / ' || to_char(r.their_day, 'Dy FMDD Mon'),
                   'Both agree and the rules are kept. Approve or say no on the schedule.', requests_link(r.branch_id, least(r.my_day, r.their_day)), false, false);
  end loop;
  lang := worker_lang(r.worker_id);
  perform notify(null, r.worker_id,
    case when lang = 'lt' then r.colleague_name || ' sutiko keistis. Dabar sprendžia vadovas.' else r.colleague_name || ' agreed to swap. Now your manager decides.' end,
    null, '/requests', false, false);
  return 'waiting';
end $$;
grant execute on function swap_checked(uuid, text) to shiftlex_app;

-- The manager answers (the website checks the rules again just before). Yes: the two shifts change hands.
create function answer_swap(p_request uuid, p_yes boolean, p_comment text) returns text language plpgsql security definer set search_path = public as $$
declare r swap_requests; why text := nullif(trim(coalesce(p_comment, '')), ''); who uuid; lang text; mine boolean;
begin
  select * into r from swap_requests where id = p_request for update;
  if r.id is null or not coalesce(manages(r.branch_id), false) then raise exception using errcode = 'SL001', message = 'Request not found'; end if;
  if r.status <> 'waiting' then raise exception using errcode = 'SL001', message = 'This request was already answered'; end if;
  if not p_yes and why is null then raise exception using errcode = 'SL001', message = 'Please write the reason, so both know why'; end if;
  if p_yes then
    if not exists (select 1 from shifts where id = r.shift_id and worker_id = r.worker_id and kind = 'planned')
       or not exists (select 1 from shifts where id = r.their_shift_id and worker_id = r.colleague_id and kind = 'planned') then
      raise exception using errcode = 'SL001', message = 'One of the two shifts was changed since they asked. Say no and let them ask again';
    end if;
    update shifts set worker_id = r.colleague_id, note = 'Swapped with ' || r.worker_name || ' (request)' where id = r.shift_id;
    update shifts set worker_id = r.worker_id, note = 'Swapped with ' || r.colleague_name || ' (request)' where id = r.their_shift_id;
    update swap_requests set status = 'approved', answered_at = app_now(), answered_by = app_user() where id = r.id;
  else
    update swap_requests set status = 'refused', comment = why, answered_at = app_now(), answered_by = app_user() where id = r.id;
  end if;
  foreach who in array array[r.worker_id, r.colleague_id] loop
    lang := worker_lang(who); mine := who = r.worker_id;
    perform notify(null, who,
      case when p_yes then
        case when lang = 'lt' then 'Pasikeitimas patvirtintas: dabar dirbate ' || day_text(case when mine then r.their_day else r.my_day end, 'lt')
             else 'Swap approved: you now work ' || day_text(case when mine then r.their_day else r.my_day end, 'en') end
      else case when lang = 'lt' then 'Pasikeitimas nepatvirtintas' else 'Swap not approved' end end,
      case when p_yes then null when lang = 'lt' then 'Priežastis: ' || why else 'Reason: ' || why end, '/requests', false, false);
  end loop;
  return case when p_yes then 'Swap approved: ' || r.worker_name || ' now works ' || to_char(r.their_day, 'Dy FMDD Mon') || ', ' || r.colleague_name || ' works ' || to_char(r.my_day, 'Dy FMDD Mon') || '.'
              else 'You said no to the swap of ' || r.worker_name || ' and ' || r.colleague_name || '. The reason was sent to both.' end;
end $$;
grant execute on function answer_swap(uuid, boolean, text) to shiftlex_app;

-- ---------- 4. days I can't work ----------
create table unavailable_requests (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches(id),
  worker_id uuid not null references workers(id),
  worker_name text not null,
  from_day date not null, to_day date not null check (to_day >= from_day),
  reason text,                                   -- optional, the worker's own words
  wants_extra boolean not null default false,    -- "I'd like extra shifts" (on other days)
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'refused')),
  comment text,
  created_at timestamptz not null, answered_at timestamptz, answered_by uuid references users(id)
);
create index unavailable_requests_branch on unavailable_requests (branch_id, from_day);
alter table unavailable_requests enable row level security;
create policy "read unavailable requests" on unavailable_requests for select using (worker_id = my_worker() or manages(branch_id));
grant select on unavailable_requests to shiftlex_app;
create trigger log_unavailable_requests after insert or update on unavailable_requests for each row execute function log_change();

create function request_unavailable(p_from date, p_to date, p_reason text, p_extra boolean) returns text
language plpgsql security definer set search_path = public as $$
declare me uuid := my_worker(); w v_workers; why text := nullif(left(trim(coalesce(p_reason, '')), 200), ''); m uuid;
begin
  if me is null then raise exception using errcode = 'SL001', message = 'days:worker'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception using errcode = 'SL001', message = 'days:order'; end if;
  if p_from < app_today() then raise exception using errcode = 'SL001', message = 'days:past'; end if;
  if p_to - p_from > 60 then raise exception using errcode = 'SL001', message = 'days:long'; end if;
  if exists (select 1 from unavailable_requests u where u.worker_id = me and u.status in ('waiting', 'approved') and u.from_day <= p_to and u.to_day >= p_from) then
    raise exception using errcode = 'SL001', message = 'days:overlap';
  end if;
  select * into w from v_workers where id = me;
  insert into unavailable_requests (branch_id, worker_id, worker_name, from_day, to_day, reason, wants_extra, created_at)
  values (w.branch_id, me, w.full_name, p_from, p_to, why, coalesce(p_extra, false), app_now());
  for m in select managers_of(w.branch_id) loop
    perform notify(m, null, 'Can’t work: ' || w.full_name || ' (' || w.code || ') · ' || to_char(p_from, 'Dy FMDD Mon') || case when p_to > p_from then ' – ' || to_char(p_to, 'Dy FMDD Mon') else '' end,
                   coalesce('“' || why || '”', 'No reason given.') || case when p_extra then ' Would like extra shifts on other days.' else '' end
                   || ' The days show on the schedule; approve or say no there.', requests_link(w.branch_id, p_from), false, false);
  end loop;
  return my_manager();
end $$;
grant execute on function request_unavailable(date, date, text, boolean) to shiftlex_app;

create function answer_unavailable(p_request uuid, p_yes boolean, p_comment text) returns text
language plpgsql security definer set search_path = public as $$
declare u unavailable_requests; why text := nullif(trim(coalesce(p_comment, '')), ''); lang text; span text;
begin
  select * into u from unavailable_requests where id = p_request for update;
  if u.id is null or not coalesce(manages(u.branch_id), false) then raise exception using errcode = 'SL001', message = 'Request not found'; end if;
  if u.status <> 'waiting' then raise exception using errcode = 'SL001', message = 'This request was already answered'; end if;
  if not p_yes and why is null then raise exception using errcode = 'SL001', message = 'Please write the reason, so the worker knows why'; end if;
  update unavailable_requests set status = case when p_yes then 'approved' else 'refused' end, comment = case when p_yes then null else why end,
         answered_at = app_now(), answered_by = app_user() where id = u.id;
  lang := worker_lang(u.worker_id);
  span := span_text(u.from_day, u.to_day, lang);
  perform notify(null, u.worker_id,
    case when p_yes then case when lang = 'lt' then 'Pažymėta, kad negalite dirbti: ' || span else 'Noted that you can’t work: ' || span end
         else case when lang = 'lt' then 'Dienos, kai negalite dirbti (' || span || '): vadovas nesutiko' else 'Days you can’t work (' || span || '): your manager said no' end end,
    case when p_yes then case when lang = 'lt' then 'Šiomis dienomis Jums nebus siūlomos pamainos.' else 'You will not be offered shifts on these days.' end
         when lang = 'lt' then 'Priežastis: ' || why else 'Reason: ' || why end, '/requests', false, false);
  return case when p_yes then u.worker_name || ' can’t work ' || to_char(u.from_day, 'Dy FMDD Mon') || case when u.to_day > u.from_day then ' – ' || to_char(u.to_day, 'Dy FMDD Mon') else '' end
              || ': noted on the schedule. Shifts already planned on these days stay until you change them.'
              else 'You said no to ' || u.worker_name || '’s days. The reason was sent.' end;
end $$;
grant execute on function answer_unavailable(uuid, boolean, text) to shiftlex_app;

-- For planning and for finding a replacement (also among other restaurants' people, whose requests a manager cannot
-- read): the approved days on which these people can't work, and who would like extra shifts. Managers only.
create function cant_work(p_workers uuid[], p_from date, p_to date) returns table (o_worker uuid, o_day date)
language sql stable security definer set search_path = public as $$
  select u.worker_id, d::date from unavailable_requests u, generate_series(greatest(u.from_day, p_from), least(u.to_day, p_to), interval '1 day') d
  where (my_role() in ('manager', 'gm') or is_system()) and u.status = 'approved' and u.worker_id = any(p_workers) and u.from_day <= p_to and u.to_day >= p_from
$$;
create function wants_extra(p_workers uuid[]) returns setof uuid language sql stable security definer set search_path = public as $$
  select x.worker_id from (
    select distinct on (u.worker_id) u.worker_id, u.wants_extra from unavailable_requests u
    where (my_role() in ('manager', 'gm') or is_system()) and u.worker_id = any(p_workers) and u.status <> 'refused'
    order by u.worker_id, u.created_at desc) x
  where x.wants_extra
$$;
grant execute on function cant_work(uuid[], date, date) to shiftlex_app;
grant execute on function wants_extra(uuid[]) to shiftlex_app;

-- ---------- 5. work certificate, or a change of personal data ----------
-- Bank account and address: kept apart from the staff list, because managers of OTHER restaurants can see a lent
-- worker in the staff list. Only the worker herself and the managers of her own restaurant read this table.
create table worker_private (
  worker_id uuid primary key references workers(id),
  bank_account text,
  address text,
  updated_at timestamptz
);
alter table worker_private enable row level security;
create policy "read worker private" on worker_private for select using (worker_id = my_worker() or manages(worker_branch(worker_id)));
grant select on worker_private to shiftlex_app;   -- written only by answer_data below

alter table worker_files drop constraint worker_files_kind_check;
alter table worker_files add constraint worker_files_kind_check check (kind in ('contract', 'hygiene', 'health', 'permit', 'holiday_request', 'work_certificate'));

create table data_requests (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches(id),
  worker_id uuid not null references workers(id),
  worker_name text not null,
  kind text not null check (kind in ('certificate', 'bank_account', 'phone', 'address')),
  new_value text,                                -- the new phone / bank account / address (null for a certificate)
  note text,                                     -- certificate: what it is for (optional)
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'refused')),
  comment text,
  file_id uuid references worker_files(id),      -- the certificate made when the manager said yes
  created_at timestamptz not null, answered_at timestamptz, answered_by uuid references users(id)
);
create index data_requests_branch on data_requests (branch_id, status);
alter table data_requests enable row level security;
create policy "read data requests" on data_requests for select using (worker_id = my_worker() or manages(branch_id));
grant select on data_requests to shiftlex_app;
-- (no change log trigger with the whole row: the log is readable by the general manager and the values are personal;
--  the functions write their own short log lines without the values)

-- An IBAN is correct when its check digits are (ISO 13616, mod 97).
create function iban_ok(p text) returns boolean language plpgsql immutable as $$
declare s text := upper(regexp_replace(coalesce(p, ''), '\s', '', 'g')); r text; ch text; rem int := 0;
begin
  if s !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$' then return false; end if;
  r := substr(s, 5) || substr(s, 1, 4);
  for i in 1 .. length(r) loop
    ch := substr(r, i, 1);
    if ch ~ '[0-9]' then rem := (rem * 10 + ch::int) % 97; else rem := (rem * 100 + ascii(ch) - 55) % 97; end if;
  end loop;
  return rem = 1;
end $$;

create function request_data(p_kind text, p_value text, p_note text) returns text language plpgsql security definer set search_path = public as $$
declare me uuid := my_worker(); w v_workers; v text := nullif(trim(coalesce(p_value, '')), ''); m uuid; what text;
begin
  if me is null then raise exception using errcode = 'SL001', message = 'data:worker'; end if;
  if p_kind is null or p_kind not in ('certificate', 'bank_account', 'phone', 'address') then raise exception using errcode = 'SL001', message = 'data:kind'; end if;
  if p_kind = 'phone' and (v is null or v !~ '^\+?[0-9][0-9 ()-]{5,19}$') then raise exception using errcode = 'SL001', message = 'data:phone'; end if;
  if p_kind = 'bank_account' then
    v := upper(regexp_replace(coalesce(v, ''), '\s', '', 'g'));
    if not iban_ok(v) then raise exception using errcode = 'SL001', message = 'data:iban'; end if;
  end if;
  if p_kind = 'address' and (v is null or length(v) < 5 or length(v) > 200) then raise exception using errcode = 'SL001', message = 'data:address'; end if;
  if p_kind = 'certificate' then v := null; end if;
  if exists (select 1 from data_requests d where d.worker_id = me and d.kind = p_kind and d.status = 'waiting') then
    raise exception using errcode = 'SL001', message = 'data:open';
  end if;
  select * into w from v_workers where id = me;
  insert into data_requests (branch_id, worker_id, worker_name, kind, new_value, note, created_at)
  values (w.branch_id, me, w.full_name, p_kind, v, nullif(left(trim(coalesce(p_note, '')), 200), ''), app_now());
  insert into audit_log (user_id, action, detail) values (app_user(), 'data_request.add', jsonb_build_object('worker', me, 'kind', p_kind));
  what := case p_kind when 'certificate' then 'asks for a work certificate' when 'phone' then 'asks to change their phone number'
                      when 'bank_account' then 'asks to change their bank account' else 'asks to change their address' end;
  for m in select managers_of(w.branch_id) loop
    perform notify(m, null, w.full_name || ' (' || w.code || ') ' || what, 'Confirm or say no in the Requests box of the schedule.', requests_link(w.branch_id, app_today()), false, false);
  end loop;
  return my_manager();
end $$;
grant execute on function request_data(text, text, text) to shiftlex_app;

-- The manager confirms: the new value is saved where it belongs (phone in the staff list, bank account and address
-- in worker_private); a certificate is stored in the worker's Documents. Or says no, with a reason.
create function answer_data(p_request uuid, p_yes boolean, p_comment text, p_filename text, p_pdf bytea) returns text
language plpgsql security definer set search_path = public as $$
declare d data_requests; why text := nullif(trim(coalesce(p_comment, '')), ''); lang text; f uuid; what_en text; what_lt text;
begin
  select * into d from data_requests where id = p_request for update;
  if d.id is null or not coalesce(manages(d.branch_id), false) then raise exception using errcode = 'SL001', message = 'Request not found'; end if;
  if d.status <> 'waiting' then raise exception using errcode = 'SL001', message = 'This request was already answered'; end if;
  if not p_yes and why is null then raise exception using errcode = 'SL001', message = 'Please write the reason, so the worker knows why'; end if;
  what_en := case d.kind when 'certificate' then 'work certificate' when 'phone' then 'phone number' when 'bank_account' then 'bank account' else 'address' end;
  what_lt := case d.kind when 'certificate' then 'pažyma iš darbo' when 'phone' then 'telefono numeris' when 'bank_account' then 'banko sąskaita' else 'adresas' end;
  lang := worker_lang(d.worker_id);
  if p_yes then
    if d.kind = 'phone' then update workers set phone = d.new_value where id = d.worker_id;
    elsif d.kind in ('bank_account', 'address') then
      insert into worker_private (worker_id, bank_account, address, updated_at)
      values (d.worker_id, case when d.kind = 'bank_account' then d.new_value end, case when d.kind = 'address' then d.new_value end, app_now())
      on conflict (worker_id) do update set
        bank_account = case when d.kind = 'bank_account' then excluded.bank_account else worker_private.bank_account end,
        address = case when d.kind = 'address' then excluded.address else worker_private.address end,
        updated_at = excluded.updated_at;
    else
      if p_pdf is null then raise exception using errcode = 'SL001', message = 'The certificate file is missing'; end if;
      insert into worker_files (worker_id, kind, filename, mime, content, uploaded_at, uploaded_by, by_worker)
      values (d.worker_id, 'work_certificate', left(coalesce(p_filename, 'pazyma.pdf'), 120), 'application/pdf', p_pdf, app_now(), app_user(), false) returning id into f;
    end if;
    update data_requests set status = 'approved', file_id = f, answered_at = app_now(), answered_by = app_user() where id = d.id;
  else
    update data_requests set status = 'refused', comment = why, answered_at = app_now(), answered_by = app_user() where id = d.id;
  end if;
  insert into audit_log (user_id, action, detail) values (app_user(), 'data_request.answer', jsonb_build_object('worker', d.worker_id, 'kind', d.kind, 'yes', p_yes));
  perform notify(null, d.worker_id,
    case when p_yes and d.kind = 'certificate' then case when lang = 'lt' then 'Jūsų pažyma iš darbo parengta' else 'Your work certificate is ready' end
         when p_yes then case when lang = 'lt' then 'Pakeista: ' || what_lt else 'Your ' || what_en || ' was changed' end
         else case when lang = 'lt' then 'Prašymas (' || what_lt || '): vadovas nesutiko' else 'Your request (' || what_en || '): your manager said no' end end,
    case when p_yes and d.kind = 'certificate' then case when lang = 'lt' then 'Ją rasite skiltyje „Dokumentai“.' else 'You find it under Documents.' end
         when p_yes then null when lang = 'lt' then 'Priežastis: ' || why else 'Reason: ' || why end,
    case when p_yes and d.kind = 'certificate' then '/papers#certificates' else '/requests' end, false, false);
  return case when p_yes and d.kind = 'certificate' then 'The work certificate for ' || d.worker_name || ' was made and put in their Documents.'
              when p_yes then d.worker_name || '’s ' || what_en || ' was changed.'
              else 'You said no to ' || d.worker_name || '’s request. The reason was sent.' end;
end $$;
grant execute on function answer_data(uuid, boolean, text, text, bytea) to shiftlex_app;
