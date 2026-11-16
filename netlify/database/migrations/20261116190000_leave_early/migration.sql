-- Leave early / come late: a worker asks to work only part of a shift; the manager says yes or no; if someone takes
-- over the remaining hours, they get an ordinary offer for those hours.
-- After a yes there are two shift rows on that station and day with times that do not overlap (the shortened shift and
-- the remaining hours), so "is anybody missing" is a question about hours, not whole days.

create table leave_requests (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches(id),
  worker_id uuid not null references workers(id),
  worker_name text not null,                    -- first name, for the texts shown to the manager and to whoever takes over
  shift_id uuid not null references shifts(id), -- the worker's own shift
  day date not null,
  mode text not null check (mode in ('leave', 'late')),          -- leave early / come late
  at_time time not null,                                         -- leaves at / starts at
  old_start time not null, old_end time not null,                -- the shift as it was when the worker asked
  missing text not null check (missing in ('unpaid', 'holiday', 'makeup')),   -- what happens to the hours not worked
  missing_hours numeric(4,1),                                    -- worked hours lost (set when the manager says yes)
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'refused')),
  takeover text check (takeover in ('worker', 'none')),          -- yes with someone taking over / yes with one person less
  takeover_shift_id uuid references shifts(id),                  -- the row for the remaining hours
  taker_id uuid references workers(id), taker_name text,         -- who accepted them
  pay_rate numeric(3,1),                                         -- what the remaining hours pay (1 or 2)
  makeup_shift_id uuid references shifts(id),                    -- 'makeup': the extra shift that gives the hours back
  comment text,                                                  -- the manager's words when saying no
  created_at timestamptz not null, answered_at timestamptz, answered_by uuid references users(id)
);
create index leave_requests_branch_day on leave_requests (branch_id, day);

-- the worker sees their own requests, the person who took over sees that one, the branch's manager and the gm see the branch's
alter table leave_requests enable row level security;
create policy "read leave requests" on leave_requests for select
  using (worker_id = my_worker() or taker_id = my_worker() or manages(branch_id));
create policy "manager answers leave requests" on leave_requests for update using (manages(branch_id)) with check (manages(branch_id));
grant select, update on leave_requests to shiftlex_app;   -- no insert: a request is made only through request_leave() below
create trigger log_leave_requests after insert or update on leave_requests for each row execute function log_change();

-- what the remaining hours pay, set by the manager's yes: 2 = a rest day at short notice (Art. 144(1)),
-- 1 = planned at least 7 days ahead (Art. 115(2)). Empty = an ordinary sick cover, always at least 2×.
alter table covers add column pay_rate numeric(3,1);
-- an offer for someone's remaining hours: the first name of the person who leaves early or comes late
alter table offers add column takeover_of text;

-- The worker asks. Runs inside the database and checks that the shift really is theirs (like report_sick).
-- Returns the first name of the manager who will answer.
create function request_leave(p_shift uuid, p_mode text, p_time time, p_missing text) returns text
language plpgsql security definer set search_path = public as $$
declare s shifts; who v_workers; br uuid; m uuid; mgr text; title text; monday date;
begin
  select * into s from shifts where id = p_shift;
  if s.id is null or s.worker_id is distinct from my_worker() then raise exception 'This is not your shift'; end if;
  if s.kind <> 'planned' then raise exception 'Only an ordinary planned shift can be changed this way'; end if;
  if s.day < app_today() then raise exception 'This shift is in the past'; end if;
  if p_mode not in ('leave', 'late') or p_missing not in ('unpaid', 'holiday', 'makeup') then raise exception 'Unknown choice'; end if;
  if s.end_time <= s.start_time then raise exception 'This shift ends after midnight. Please ask your manager directly'; end if;
  if p_time <= s.start_time or p_time >= s.end_time then raise exception 'The time must be inside your shift'; end if;
  if exists (select 1 from leave_requests where shift_id = s.id and status in ('waiting', 'approved')) then
    raise exception 'You already asked about this shift';
  end if;
  br := station_branch(s.station_id);
  select * into who from v_workers where id = s.worker_id;
  insert into leave_requests (branch_id, worker_id, worker_name, shift_id, day, mode, at_time, old_start, old_end, missing, created_at)
  values (br, s.worker_id, split_part(who.full_name, ' ', 1), s.id, s.day, p_mode, p_time, s.start_time, s.end_time, p_missing, app_now());
  title := split_part(who.full_name, ' ', 1) || case when p_mode = 'leave' then ' wants to leave at ' else ' can only start at ' end
           || to_char(p_time, 'HH24:MI') || ' on ' || to_char(s.day, 'Dy FMDD Mon');
  monday := s.day - (extract(isodow from s.day)::int - 1);
  for m in select managers_of(br) loop
    perform notify(m, null, title, 'Open Requests on the schedule to say yes or no.',
                   '/schedule?branch=' || (select letter from branches where id = br) || '&week=' || monday, true, s.day <= app_today() + 1);
  end loop;
  select split_part(full_name, ' ', 1) into mgr from profiles where role = 'manager' and branch_id = br order by full_name limit 1;
  return coalesce(mgr, 'your manager');
end $$;
grant execute on function request_leave(uuid, text, time, text) to shiftlex_app;

-- The worker answers their own offer (as before), now also for someone's remaining hours:
-- those pay what the manager's yes set (covers.pay_rate), and the request remembers who took over.
create or replace function answer_offer(p_offer uuid, p_accept boolean) returns text language plpgsql security definer set search_path = public as $$
declare o offers; c covers; sh shifts; who v_workers; m uuid; same boolean; planned boolean; lr leave_requests;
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
  -- Art. 144(1): work on a rest day that was not in the announced schedule is paid at least double (kind 'cover').
  -- Art. 115(2): hours planned at least 7 days ahead are ordinary planned work at 1× (kind 'planned'). A public holiday stays 2×.
  planned := same and c.pay_rate is not null and c.pay_rate < 2;
  update shifts set worker_id = o.worker_id, kind = case when not same then 'lent' when planned then 'planned' else 'cover' end,
         rate = case when planned then greatest(sh.rate, c.pay_rate) else greatest(sh.rate, 2.0) end,
         note = case when planned then 'Remaining hours · accepted ' else 'Cover · accepted ' end || to_char(app_now() at time zone 'Europe/Vilnius', 'DD Mon HH24:MI')
                || case when planned then ' (planned in time, 1×)' else ' (written consent, 2×)' end
  where id = sh.id;
  update offers set status = 'accepted', answered_at = app_now() where id = o.id;
  update offers set status = 'expired', answered_at = app_now() where cover_id = c.id and id <> o.id and status in ('pending', 'awaiting_approval');
  update covers set status = 'covered' where id = c.id;
  perform log_cover(c.id, who.full_name || ' (' || who.code || ') accepted — ' || case when planned then 'planned in time, normal pay.' else 'written consent, paid 2×.' end
                    || case when same then '' else ' Lent from branch ' || who.branch || '.' end, false);
  for m in select managers_of(c.branch_id) union select managers_of(worker_branch(o.worker_id)) loop
    perform notify(m, null, 'Covered: ' || o.zone || ' ' || to_char(o.day, 'Dy DD Mon') || ' by ' || who.full_name,
                   'Accepted on the phone. ' || case when planned then 'Normal pay.' else 'Paid 2×.' end, null, false, false);
  end loop;
  -- someone's remaining hours: the request remembers who took over, and the person who asked is told
  update leave_requests set taker_id = o.worker_id, taker_name = split_part(who.full_name, ' ', 1) where takeover_shift_id = sh.id returning * into lr;
  if lr.id is not null then
    perform notify(null, lr.worker_id, lr.taker_name || case when lr.mode = 'leave' then ' takes over at ' || to_char(sh.start_time, 'HH24:MI') else ' works until you start at ' || to_char(sh.end_time, 'HH24:MI') end
                   || ' on ' || to_char(lr.day, 'Dy FMDD Mon'), 'The rest of your shift is sorted.', '/me', false, false);
  end if;
  return 'accepted';
end $$;
