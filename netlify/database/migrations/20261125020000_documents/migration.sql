-- The worker's Documents page (25 Nov 2026): the job and the start date, one checklist of what a worker in a kitchen
-- must have (contract, health check, hygiene certificate, first-aid certificate, safety briefing, residence permit for
-- non-EU workers), and every opening of a worker's file written down.

-- ---------- 1. the job ("Cook · Grill station") ----------
alter table workers add column job text not null default 'cook' check (job in ('cook', 'dishwasher', 'bartender', 'administrator', 'other'));
update workers w set job = case s.code when 'DW' then 'dishwasher' when 'BA' then 'bartender' when 'AD' then 'administrator' else 'cook' end
from stations s where s.id = w.station_id;

-- ---------- 2. start dates for the demonstration workers (invented, like all demo data except branch A's first names) ----------
update workers w set started = date '2022-03-01' + ((w.seq * 131 + ascii(b.letter) * 17) % 1300)
from branches b join groups g on g.id = b.group_id
where b.id = w.branch_id and g.is_demo and w.started is null;

-- ---------- 3. first-aid certificate: a photo and its last day, like the hygiene certificate ----------
alter table worker_files drop constraint worker_files_kind_check;
alter table worker_files add constraint worker_files_kind_check
  check (kind in ('contract', 'hygiene', 'health', 'permit', 'holiday_request', 'work_certificate', 'first_aid'));

-- ---------- 4. health check and safety briefing: entered by the manager ----------
-- Health check: the doctor files it electronically (form E048 in ESPBIS), so the worker uploads nothing; the manager
-- writes "done on" and "next by". Safety briefing: the manager writes the day it was given.
create table worker_checks (
  id uuid primary key default gen_random_uuid(),
  worker_id uuid not null references workers(id),
  kind text not null check (kind in ('health', 'safety')),
  done_on date,
  next_by date not null,
  entered_at timestamptz not null,
  entered_by uuid references users(id)
);
create index worker_checks_worker on worker_checks (worker_id, kind, entered_at desc);
alter table worker_checks enable row level security;
create policy "read worker checks" on worker_checks for select using (worker_id = my_worker() or manages(worker_branch(worker_id)));
grant select on worker_checks to shiftlex_app;   -- written only by set_worker_check

create function set_worker_check(p_worker uuid, p_kind text, p_done date, p_next date) returns text
language plpgsql security definer set search_path = public as $$
declare nxt date;
begin
  if not coalesce(manages(worker_branch(p_worker)), false) then raise exception using errcode = 'SL001', message = 'Worker not found'; end if;
  if p_kind is null or p_kind not in ('health', 'safety') then raise exception using errcode = 'SL001', message = 'Unknown check'; end if;
  if p_done is null then raise exception using errcode = 'SL001', message = 'Give the day it was done'; end if;
  if p_done > app_today() then raise exception using errcode = 'SL001', message = 'The day it was done cannot be in the future'; end if;
  -- VERIFY: food-business workers' mandatory health check is repeated every year (Government resolution No. 544 of
  --         1999 and its annex; the doctor may set a shorter interval) — 1 year is used when no "next by" is given.
  -- VERIFY: periodic occupational safety briefing (Darbuotojų instruktavimo darbų saugos klausimais nuostatai) —
  --         taken here as at least once a year.
  nxt := coalesce(p_next, p_done + interval '1 year');
  if nxt <= p_done then raise exception using errcode = 'SL001', message = '“Next by” must be after the day it was done'; end if;
  insert into worker_checks (worker_id, kind, done_on, next_by, entered_at, entered_by) values (p_worker, p_kind, p_done, nxt, app_now(), app_user());
  insert into audit_log (user_id, action, detail) values (app_user(), 'worker_check.set', jsonb_build_object('worker', p_worker, 'kind', p_kind));
  return to_char(nxt, 'YYYY-MM-DD');
end $$;
grant execute on function set_worker_check(uuid, text, date, date) to shiftlex_app;

-- ---------- 5. the papers that count now, with their last day ----------
create or replace function paper_name(p_kind text, p_lang text) returns text language sql immutable as $$
  select case when p_lang = 'lt'
    then case p_kind when 'hygiene' then 'higienos pažymėjimas' when 'health' then 'sveikatos patikrinimas' when 'permit' then 'leidimas gyventi'
                     when 'first_aid' then 'pirmosios pagalbos pažymėjimas' when 'safety' then 'darbų saugos instruktažas' else 'dokumentas' end
    else case p_kind when 'hygiene' then 'hygiene certificate' when 'health' then 'health check' when 'permit' then 'residence permit'
                     when 'first_aid' then 'first-aid certificate' when 'safety' then 'safety briefing' else 'paper' end end
$$;

-- the newest photo of each kind (the health check is no longer a photo: see worker_checks)
create or replace view v_worker_papers with (security_invoker = true) as
select distinct on (f.worker_id, f.kind) f.worker_id, f.kind, f.id as file_id, f.expires, f.content is not null as has_file, f.uploaded_at, f.by_worker
from worker_files f where f.kind in ('hygiene', 'permit', 'first_aid')
order by f.worker_id, f.kind, f.uploaded_at desc, f.id
;
create or replace view v_paper_dates with (security_invoker = true) as
select worker_id, kind, file_id, expires, has_file, uploaded_at, by_worker from v_worker_papers
union all
select w.id, 'permit', null, w.permit_expires, false, null, false from workers w
where w.permit_expires is not null and not exists (select 1 from worker_files f where f.worker_id = w.id and f.kind = 'permit')
union all
select c.worker_id, c.kind, null, c.next_by, false, c.entered_at, false from (
  select distinct on (worker_id, kind) worker_id, kind, next_by, entered_at from worker_checks order by worker_id, kind, entered_at desc, id) c;

-- Photos: a worker adds her own hygiene / first-aid / residence-permit photo; the manager adds anything, a contract only
-- they. (The health check is entered with set_worker_check.)
create or replace function add_worker_file(p_worker uuid, p_kind text, p_filename text, p_mime text, p_content bytea, p_expires date)
returns uuid language plpgsql security definer set search_path = public as $$
declare w v_workers; mine boolean; boss boolean; new_id uuid; m uuid; lang text; first boolean;
begin
  select * into w from v_workers where id = p_worker;
  mine := coalesce(p_worker = my_worker(), false);
  boss := w.id is not null and coalesce(manages(w.branch_id), false);
  if w.id is null or not (mine or boss) then raise exception using errcode = 'SL001', message = 'Worker not found'; end if;
  if p_kind is null or p_kind not in ('contract', 'hygiene', 'first_aid', 'permit') then raise exception using errcode = 'SL001', message = 'Unknown kind of paper'; end if;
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
  if p_kind = 'permit' and boss and p_expires is not null then update workers set permit_expires = p_expires where id = p_worker; end if;

  if p_kind = 'contract' then
    lang := worker_lang(p_worker);
    perform notify(null, p_worker,
      case when lang = 'lt' then case when first then 'Jūsų darbo sutartis įkelta – prašome perskaityti' else 'Jūsų darbo sutartis atnaujinta – prašome perskaityti' end
           else case when first then 'Your contract is here — please read it' else 'Your contract was updated — please read it' end end,
      case when lang = 'lt' then 'Atidarykite „Dokumentai“ ir paspauskite „Perskaičiau“.' else 'Open “Documents” and press “I’ve read it”.' end,
      '/papers#contract', false, false);
  elsif mine and not boss then
    for m in select managers_of(w.branch_id) loop
      perform notify(m, null, w.full_name || ' (' || w.code || ') added a new paper: ' || paper_name(p_kind, 'en'),
                     'Open it to check the photo and the date.', '/staff/papers?worker=' || p_worker, false, false);
    end loop;
  end if;
  return new_id;
end $$;

-- Reminders 60 and 30 days before a date: a photo item asks for the new photo; the health check and the safety
-- briefing are arranged by the manager, so they only say so.
create or replace function send_paper_reminders() returns int language plpgsql security definer set search_path = public as $$
declare r record; left_days int; step int; n int := 0; lang text; what text; managed boolean;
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
    managed := r.kind in ('health', 'safety');
    perform notify(null, r.worker_id,
      case when managed then
        case when lang = 'lt' then 'Jūsų ' || what || ' – po ' || left_days || ' d.' else 'Your ' || what || ' is due in ' || left_days || ' days' end
      else
        case when lang = 'lt' then 'Jūsų ' || what || ' baigs galioti po ' || left_days || ' d. – įkelkite naują'
             else 'Your ' || what || ' expires in ' || left_days || ' days — upload the new one' end
      end,
      case when managed then
        case when lang = 'lt' then 'Jį suorganizuos Jūsų vadovas.' else 'Your manager will arrange it.' end
      else
        case when lang = 'lt' then 'Atidarykite „Dokumentai“ ir nufotografuokite naują dokumentą.' else 'Open “Documents” and take a photo of the new one.' end
      end,
      case when managed then '/papers#checks' else '/papers#documents' end, false, false);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- 6. every opening of a worker's file is written down ----------
-- Called by the page that opens a file, before it is read. Who may: the worker herself, the managers of her restaurant
-- and the general manager. Anyone else gets false (and the page answers "not found").
create function log_file_view(p_file uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare f record;
begin
  select id, worker_id, kind into f from worker_files where id = p_file;
  if f.id is null or not coalesce(f.worker_id = my_worker() or manages(worker_branch(f.worker_id)), false) then return false; end if;
  insert into audit_log (user_id, action, detail) values (app_user(), 'worker_file.view', jsonb_build_object('file', f.id, 'worker', f.worker_id, 'kind', f.kind));
  return true;
end $$;
grant execute on function log_file_view(uuid) to shiftlex_app;

-- A worker sees who opened her files (her own login, her managers): the dates and the names, nothing else.
create function views_of_my_files() returns table (o_at timestamptz, o_who text, o_kind text)
language sql stable security definer set search_path = public as $$
  select a.at, coalesce(p.full_name, '?'), a.detail->>'kind'
  from audit_log a left join profiles p on p.user_id = a.user_id
  where a.action = 'worker_file.view' and (a.detail->>'worker')::uuid = my_worker()
  order by a.at desc limit 50
$$;
grant execute on function views_of_my_files() to shiftlex_app;
