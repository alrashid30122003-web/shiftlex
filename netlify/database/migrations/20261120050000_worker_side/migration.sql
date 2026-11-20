-- Worker side, steps 5–8: my contract, annual leave, reminders about papers, and the language of the worker's pages.
-- Everything a worker may do goes through a function that checks who is asking; the tables themselves can only be read.

-- ---------- 1. language of the worker's pages, remembered with the login ----------
alter table profiles add column lang text not null default 'en' check (lang in ('en', 'lt'));

create function set_my_lang(p_lang text) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_lang is null or p_lang not in ('en', 'lt') then raise exception using errcode = 'SL001', message = 'Unknown language'; end if;
  update profiles set lang = p_lang where user_id = app_user();
end $$;
grant execute on function set_my_lang(text) to shiftlex_app;

-- the language a message to a worker is written in (the system writes the message, the worker reads it later)
create function worker_lang(p_worker uuid) returns text language sql stable security definer set search_path = public as
$$ select coalesce((select lang from profiles where worker_id = p_worker limit 1), 'en') $$;

-- ---------- 2. the facts of the contract, and the yearly holiday ----------
alter table workers
  add column started date,                                   -- first day of work
  add column contract_type text not null default 'permanent' check (contract_type in ('permanent', 'fixed')),
  add column contract_until date,                            -- last day of a fixed-term contract
  -- VERIFY: Labour Code Art. 126: 20 working days a year with a five-day week, 24 with a six-day week, "four weeks" when
  -- the number of working days differs from week to week; extra days for parents and others (Art. 138). The manager
  -- can set another number per worker.
  add column leave_days numeric(4,1) not null default 20 check (leave_days between 0 and 60);

-- ---------- 3. files that belong to one worker ----------
-- contract = the signed contract; hygiene / health / permit = papers with a last day; holiday_request = the written
-- request made when a worker asks for holiday. A row without a file is "only the date" (typed in by the manager).
create table worker_files (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references workers(id),
  kind text not null check (kind in ('contract', 'hygiene', 'health', 'permit', 'holiday_request')),
  filename text, mime text, content bytea,
  expires date,                                  -- the last day the paper is valid
  uploaded_at timestamptz not null,
  uploaded_by uuid references users(id),
  by_worker boolean not null default false,      -- the worker added it herself
  read_at timestamptz                            -- contract: when the worker pressed "I've read it"
);
create index worker_files_worker on worker_files (worker_id, kind, uploaded_at desc);
alter table worker_files enable row level security;
-- a worker reads only her own files; the manager of her restaurant and the general manager of the group read them too
create policy "read worker files" on worker_files for select using (worker_id = my_worker() or manages(worker_branch(worker_id)));
grant select on worker_files to shiftlex_app;   -- no insert or update: only through the functions below

create function paper_name(p_kind text, p_lang text) returns text language sql immutable as $$
  select case when p_lang = 'lt'
    then case p_kind when 'hygiene' then 'higienos pažymėjimas' when 'health' then 'sveikatos pažymėjimas' when 'permit' then 'leidimas gyventi' else 'dokumentas' end
    else case p_kind when 'hygiene' then 'hygiene certificate' when 'health' then 'health certificate' when 'permit' then 'residence permit' else 'paper' end end
$$;

-- Add a file (or only a date) for a worker. The manager may add anything; a worker only her own papers, never a contract.
create function add_worker_file(p_worker uuid, p_kind text, p_filename text, p_mime text, p_content bytea, p_expires date)
returns uuid language plpgsql security definer set search_path = public as $$
declare w v_workers; mine boolean; boss boolean; new_id uuid; m uuid; lang text; first boolean;
begin
  select * into w from v_workers where id = p_worker;
  mine := coalesce(p_worker = my_worker(), false);
  boss := w.id is not null and coalesce(manages(w.branch_id), false);
  if w.id is null or not (mine or boss) then raise exception using errcode = 'SL001', message = 'Worker not found'; end if;
  if p_kind is null or p_kind not in ('contract', 'hygiene', 'health', 'permit') then raise exception using errcode = 'SL001', message = 'Unknown kind of paper'; end if;
  if p_kind = 'contract' and not boss then raise exception using errcode = 'SL001', message = 'Only the manager can add a contract'; end if;
  if p_content is not null then
    if octet_length(p_content) > 8 * 1024 * 1024 then raise exception using errcode = 'SL001', message = 'The file is too big (8 MB at most)'; end if;
    if p_mime is null or p_mime not in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif') then
      raise exception using errcode = 'SL001', message = 'Only a PDF or a photo can be added';
    end if;
  elsif p_kind = 'contract' then raise exception using errcode = 'SL001', message = 'Choose the contract file';
  elsif p_expires is null then raise exception using errcode = 'SL001', message = 'Give the last day the paper is valid, or choose a file';
  end if;
  first := not exists (select 1 from worker_files where worker_id = p_worker and kind = p_kind);
  insert into worker_files (worker_id, kind, filename, mime, content, expires, uploaded_at, uploaded_by, by_worker)
  values (p_worker, p_kind, case when p_content is not null then left(coalesce(nullif(trim(p_filename), ''), p_kind), 120) end,
          case when p_content is not null then p_mime end, p_content, p_expires, app_now(), app_user(), mine and not boss)
  returning id into new_id;
  insert into audit_log (user_id, action, detail) values (app_user(), 'worker_file.add', jsonb_build_object('worker', p_worker, 'kind', p_kind, 'file', new_id));
  -- the residence permit date the Staff page shows stays the same date as here, once a manager has set it
  if p_kind = 'permit' and boss and p_expires is not null then update workers set permit_expires = p_expires where id = p_worker; end if;

  if p_kind = 'contract' then
    lang := worker_lang(p_worker);
    perform notify(null, p_worker,
      case when lang = 'lt' then case when first then 'Jūsų darbo sutartis įkelta – prašome perskaityti' else 'Jūsų darbo sutartis atnaujinta – prašome perskaityti' end
           else case when first then 'Your contract is here — please read it' else 'Your contract was updated — please read it' end end,
      case when lang = 'lt' then 'Atidarykite „Mano dokumentai“ ir paspauskite „Perskaičiau“.' else 'Open “My papers” and press “I’ve read it”.' end,
      '/papers#contract', false, false);
  elsif mine and not boss then
    for m in select managers_of(w.branch_id) loop
      perform notify(m, null, w.full_name || ' (' || w.code || ') added a new paper: ' || paper_name(p_kind, 'en'),
                     'Open it to check the photo and the date.', '/staff/papers?worker=' || p_worker, false, false);
    end loop;
  end if;
  return new_id;
end $$;
grant execute on function add_worker_file(uuid, text, text, text, bytea, date) to shiftlex_app;

-- "I've read it": only the worker herself, only once; the time is kept.
create function contract_read(p_file uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update worker_files set read_at = app_now() where id = p_file and kind = 'contract' and worker_id = my_worker() and read_at is null;
  if not found then raise exception using errcode = 'SL001', message = 'Contract not found'; end if;
end $$;
grant execute on function contract_read(uuid) to shiftlex_app;

-- The paper that counts now: the newest row of each kind. The residence permit date typed on the Staff page counts
-- too, until a newer row is added here.
create view v_worker_papers with (security_invoker = true) as
select distinct on (f.worker_id, f.kind) f.worker_id, f.kind, f.id as file_id, f.expires, f.content is not null as has_file, f.uploaded_at, f.by_worker
from worker_files f where f.kind in ('hygiene', 'health', 'permit')
order by f.worker_id, f.kind, f.uploaded_at desc, f.id
;
create view v_paper_dates with (security_invoker = true) as
select worker_id, kind, file_id, expires, has_file, uploaded_at, by_worker from v_worker_papers
union all
select w.id, 'permit', null, w.permit_expires, false, null, false from workers w
where w.permit_expires is not null and not exists (select 1 from worker_files f where f.worker_id = w.id and f.kind = 'permit');
grant select on v_worker_papers, v_paper_dates to shiftlex_app;

-- ---------- 4. reminders: 60 and 30 days before a paper runs out ----------
create table paper_reminders (
  worker_id uuid not null references workers(id), kind text not null, expires date not null, days int not null, at timestamptz not null,
  primary key (worker_id, kind, expires, days)
);
alter table paper_reminders enable row level security;   -- nobody reads it through the website; only the function below writes it

-- Run by the system's timer (and by the demo clock buttons). One message at 60 days and one at 30 days for each paper;
-- a paper first seen with fewer than 30 days left gets one message, not two. Returns how many were sent.
create function send_paper_reminders() returns int language plpgsql security definer set search_path = public as $$
declare r record; left_days int; step int; n int := 0; lang text; what text;
begin
  if not is_system() then raise exception 'Not allowed'; end if;
  for r in
    select p.worker_id, p.kind, p.expires from v_paper_dates p join workers w on w.id = p.worker_id
    where w.status = 'active' and p.expires is not null and p.expires - app_today() between 0 and 60
  loop
    left_days := r.expires - app_today();
    step := case when left_days <= 30 then 30 else 60 end;
    continue when exists (select 1 from paper_reminders x where x.worker_id = r.worker_id and x.kind = r.kind and x.expires = r.expires and x.days <= step);
    insert into paper_reminders (worker_id, kind, expires, days, at) values (r.worker_id, r.kind, r.expires, step, app_now());
    lang := worker_lang(r.worker_id);
    what := paper_name(r.kind, lang);
    perform notify(null, r.worker_id,
      case when lang = 'lt' then 'Jūsų ' || what || ' baigs galioti po ' || left_days || ' d. – įkelkite naują'
           else 'Your ' || what || ' expires in ' || left_days || ' days — upload the new one' end,
      case when lang = 'lt' then 'Atidarykite „Mano dokumentai“ ir nufotografuokite naują dokumentą.' else 'Open “My papers” and take a photo of the new one.' end,
      '/papers#documents', false, false);
    n := n + 1;
  end loop;
  return n;
end $$;
grant execute on function send_paper_reminders() to shiftlex_app;

-- ---------- 5. annual leave ----------
create table holiday_requests (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches(id),
  worker_id uuid not null references workers(id),
  worker_name text not null,
  from_day date not null, to_day date not null check (to_day >= from_day),
  days int not null,                               -- working days: the worker's planned shifts between the two dates
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'refused')),
  comment text,                                    -- the manager's reason when saying no
  file_id uuid references worker_files(id),        -- the written request (prašymas), made automatically
  created_at timestamptz not null, answered_at timestamptz, answered_by uuid references users(id)
);
create index holiday_requests_branch on holiday_requests (branch_id, status, from_day);
alter table holiday_requests enable row level security;
create policy "read holiday requests" on holiday_requests for select using (worker_id = my_worker() or manages(branch_id));
grant select on holiday_requests to shiftlex_app;   -- asked and answered only through the functions below
create trigger log_holiday_requests after insert or update on holiday_requests for each row execute function log_change();

-- Holiday days left in a year: the yearly days minus the leave days already in the schedule of that year.
-- Only for the worker herself, her manager and the general manager; anyone else gets nothing.
create function holiday_left(p_worker uuid, p_year int) returns numeric language sql stable security definer set search_path = public as $$
  select case when coalesce(p_worker = my_worker(), false) or coalesce(manages(worker_branch(p_worker)), false) then
    (select w.leave_days from workers w where w.id = p_worker)
    - (select count(*) from shifts s where s.worker_id = p_worker and s.kind = 'leave' and extract(year from s.day) = p_year)
  end
$$;
grant execute on function holiday_left(uuid, int) to shiftlex_app;

-- A worker asks for holiday. Only her working days count (her planned shifts between the two dates). The written
-- request (a PDF made by the website) is stored with it. Errors are short codes; the page says them in her language.
create function request_holiday(p_from date, p_to date, p_filename text, p_pdf bytea) returns uuid
language plpgsql security definer set search_path = public as $$
declare me uuid := my_worker(); w v_workers; n int; free numeric; f uuid; req uuid; m uuid;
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
  -- days already asked for and still waiting are kept aside
  free := holiday_left(me, extract(year from p_from)::int)
          - coalesce((select sum(h.days) from holiday_requests h where h.worker_id = me and h.status = 'waiting' and extract(year from h.from_day) = extract(year from p_from)), 0);
  if n > free then raise exception using errcode = 'SL001', message = 'holiday:left:' || n || ':' || greatest(free, 0)::float8; end if;

  insert into worker_files (worker_id, kind, filename, mime, content, uploaded_at, uploaded_by, by_worker)
  values (me, 'holiday_request', left(coalesce(p_filename, 'prasymas.pdf'), 120), 'application/pdf', p_pdf, app_now(), app_user(), true) returning id into f;
  insert into holiday_requests (branch_id, worker_id, worker_name, from_day, to_day, days, file_id, created_at)
  values (w.branch_id, me, w.full_name, p_from, p_to, n, f, app_now()) returning id into req;
  for m in select managers_of(w.branch_id) loop
    perform notify(m, null, 'Holiday request: ' || w.full_name || ' (' || w.code || ') · ' || to_char(p_from, 'FMDD Mon') || ' – ' || to_char(p_to, 'FMDD Mon'),
                   n || ' working day' || case when n = 1 then '' else 's' end || '. Open the schedule to say yes or no.',
                   '/schedule?branch=' || w.branch || '&week=' || (p_from - (extract(isodow from p_from)::int - 1)) || '#requests', false, false);
  end loop;
  return req;
end $$;
grant execute on function request_holiday(date, date, text, bytea) to shiftlex_app;

-- The manager answers. Yes: the worker's planned shifts between the dates become leave days ("holiday" in her week).
-- No: only with a reason, so the worker knows why.
create function answer_holiday(p_request uuid, p_yes boolean, p_comment text) returns text
language plpgsql security definer set search_path = public as $$
declare h holiday_requests; n int; free text; lang text; span text; why text := nullif(trim(coalesce(p_comment, '')), '');
begin
  select * into h from holiday_requests where id = p_request for update;
  if h.id is null or not coalesce(manages(h.branch_id), false) then raise exception using errcode = 'SL001', message = 'Request not found'; end if;
  if h.status <> 'waiting' then raise exception using errcode = 'SL001', message = 'This request was already answered'; end if;
  if not p_yes and why is null then raise exception using errcode = 'SL001', message = 'Please write the reason, so the worker knows why'; end if;
  lang := worker_lang(h.worker_id);
  span := to_char(h.from_day, 'DD.MM') || '–' || to_char(h.to_day, 'DD.MM');
  if p_yes then
    update shifts set kind = 'leave', note = 'Annual leave (request)' where worker_id = h.worker_id and kind = 'planned' and day between h.from_day and h.to_day;
    get diagnostics n = row_count;
    update holiday_requests set status = 'approved', days = n, answered_at = app_now(), answered_by = app_user() where id = h.id;
    free := holiday_left(h.worker_id, extract(year from h.from_day)::int)::float8::text;
    perform notify(null, h.worker_id,
      case when lang = 'lt' then 'Atostogos patvirtintos · ' || span || ' · liko ' || free || ' d.' else 'Holiday approved · ' || span || ' · ' || free || ' days left' end,
      case when lang = 'lt' then 'Šios dienos Jūsų savaitėje rodomos kaip atostogos.' else 'These days show as holiday in your week.' end, '/holiday', false, false);
    return h.worker_name || '’s holiday ' || span || ' is approved: ' || n || ' working day' || case when n = 1 then '' else 's' end || ' became leave. ' || free || ' days left this year.';
  end if;
  update holiday_requests set status = 'refused', comment = why, answered_at = app_now(), answered_by = app_user() where id = h.id;
  perform notify(null, h.worker_id,
    case when lang = 'lt' then 'Atostogų prašymas ' || span || ': vadovas nesutiko' else 'Holiday request ' || span || ': your manager said no' end,
    case when lang = 'lt' then 'Priežastis: ' || why else 'Reason: ' || why end, '/holiday', false, false);
  return 'You said no to ' || h.worker_name || '’s holiday ' || span || '. The reason was sent.';
end $$;
grant execute on function answer_holiday(uuid, boolean, text) to shiftlex_app;
