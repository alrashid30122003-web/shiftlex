-- The worker's Inbox (25 Nov 2026): one list where every message has exactly one action, done right there.
--   offer → Accept / Decline · schedule sent or changed → Acknowledged · request answered → See my week ·
--   document expiring → Upload new one · anything else → OK.  ("question" = a colleague asks to swap: Accept / Decline.)
-- The time of the action is saved. A worker chooses how she is reached (SMS on/off, e-mail on/off).
-- Workers are now told when their week is sent to them and when a manager changes a shift of a sent week.
-- Managers get a log of every e-mail and text message to their people ("Sent messages").

-- ---------- 1. what kind of message, and what was done with it ----------
alter table notifications
  add column kind text check (kind in ('offer', 'question', 'schedule', 'answer', 'document', 'notice')),
  add column ref_id uuid,                     -- the offer (or other record) the action works on
  add column acted text check (acted in ('accepted', 'declined', 'acknowledged', 'week', 'upload', 'ok')),
  add column acted_at timestamptz;

-- The kind of a message to a worker, from what it says and where it leads (for messages made by the functions written
-- before this change, which do not say their kind themselves).
create function notice_kind(p_title text, p_link text) returns text language sql immutable as $$
  select case
    when p_title ~ '^(Shift offer:|Can you do )' then 'offer'
    when coalesce(p_link, '') like '/requests#incoming%' then 'question'
    when coalesce(p_link, '') like '/papers#documents%' then 'document'
    when coalesce(p_link, '') like '/requests%' or coalesce(p_link, '') like '/holiday%' then 'answer'
    else 'notice' end
$$;
update notifications set kind = notice_kind(title, link) where channel = 'inbox' and to_worker is not null;

-- ---------- 2. how a person is reached ----------
alter table profiles add column notify_sms boolean not null default true, add column notify_email boolean not null default true;

create function set_my_reach(p_sms boolean, p_email boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  update profiles set notify_sms = coalesce(p_sms, true), notify_email = coalesce(p_email, true) where user_id = app_user();
end $$;
grant execute on function set_my_reach(boolean, boolean) to shiftlex_app;

-- notify() with the kind of message and the record it is about. A WORKER gets every message also as a text message,
-- unless she switched text messages off ("How we reach you"); a manager gets one when the caller asks for it, as before.
-- E-mail ("a message is waiting") stays as it was, unless the person switched e-mail off.
create function notify(p_user uuid, p_worker uuid, p_title text, p_body text, p_link text, p_sms boolean, p_urgent boolean, p_kind text, p_ref uuid)
returns void language plpgsql security definer set search_path = public as $$
declare st settings; local_t time := (app_now() at time zone 'Europe/Vilnius')::time; ph text; deliver timestamptz := app_now();
        u uuid; pr profiles; sms boolean := p_sms; mail boolean := true;
begin
  select * into st from settings where id = 1;
  u := coalesce(p_user, (select x.user_id from profiles x where x.worker_id = p_worker limit 1));
  if u is not null then select * into pr from profiles where user_id = u; end if;
  if p_worker is not null then sms := true; end if;
  if pr.user_id is not null then
    sms := sms and pr.notify_sms;
    mail := pr.notify_email;
  end if;
  insert into notifications (at, to_user, to_worker, channel, title, body, link, kind, ref_id)
  values (app_now(), p_user, p_worker, 'inbox', p_title, p_body, p_link,
          case when p_worker is not null then coalesce(p_kind, notice_kind(p_title, p_link)) end, p_ref);
  -- outside the Inbox: at once, or after the quiet hours when it is not urgent
  if not p_urgent and (local_t >= st.quiet_from or local_t < st.quiet_to) then
    deliver := ((app_today() + case when local_t >= st.quiet_from then 1 else 0 end) + st.quiet_to) at time zone 'Europe/Vilnius';
  end if;
  -- e-mail: only on the real date, only to a person with a login of their own that may be used
  if mail and st.demo_now is null and u is not null and not login_blocked(u)
     and exists (select 1 from users x where x.id = u and not is_demo_login(x.email) and x.email not like '%@shiftlex.local') then
    insert into notifications (at, to_user, channel, title, link, deliver_at)
    values (app_now(), u, 'email', 'E-mail: a message is waiting in ShiftLex', '/inbox', deliver);
  end if;
  if not sms then return; end if;
  ph := coalesce((select phone from workers where id = p_worker), (select phone from profiles where user_id = p_user));
  if ph is null then return; end if;
  insert into notifications (at, to_user, to_worker, channel, phone, title, body, link, deliver_at)
  values (app_now(), p_user, p_worker, 'sms', ph, p_title, p_body, p_link, deliver);
end $$;

create or replace function notify(p_user uuid, p_worker uuid, p_title text, p_body text, p_link text, p_sms boolean, p_urgent boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform notify(p_user, p_worker, p_title, p_body, p_link, p_sms, p_urgent, null::text, null::uuid);
end $$;
grant execute on function notify(uuid, uuid, text, text, text, boolean, boolean, text, uuid) to shiftlex_app;

-- The action of a message, once; the time is saved and the message counts as read.
create function act_on_notice(p_id bigint, p_action text) returns timestamptz language plpgsql security definer set search_path = public as $$
declare n notifications; ok text[];
begin
  select * into n from notifications where id = p_id and channel = 'inbox' for update;
  if n.id is null or not coalesce(n.to_worker = my_worker() or n.to_user = app_user(), false) then
    raise exception using errcode = 'SL001', message = 'Message not found';
  end if;
  if n.acted_at is not null then return n.acted_at; end if;
  ok := case coalesce(n.kind, 'notice') when 'offer' then array['accepted', 'declined'] when 'question' then array['accepted', 'declined']
          when 'schedule' then array['acknowledged'] when 'answer' then array['week'] when 'document' then array['upload'] else array['ok'] end;
  if p_action is null or not (p_action = any(ok)) then raise exception using errcode = 'SL001', message = 'This message has another action'; end if;
  update notifications set acted = p_action, acted_at = app_now(), read_at = coalesce(read_at, app_now()) where id = p_id;
  return app_now();
end $$;
grant execute on function act_on_notice(bigint, text) to shiftlex_app;

-- ---------- 3. the week is sent: each worker of the restaurant who works that week is told ----------
-- (p_worker: tell only this person)
create function notify_week_sent(p_branch uuid, p_monday date, p_worker uuid) returns int language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; lang text; wk int := extract(week from p_monday)::int;
begin
  if not coalesce(manages(p_branch), false) then raise exception 'Not allowed'; end if;
  for r in select s.worker_id, count(*)::int as shifts, min(s.day) as first from shifts s join workers w on w.id = s.worker_id
           where w.branch_id = p_branch and s.day between p_monday and p_monday + 6 and s.kind <> 'cancelled' and (p_worker is null or s.worker_id = p_worker)
           group by s.worker_id
  loop
    lang := worker_lang(r.worker_id);
    perform notify(null, r.worker_id,
      case when lang = 'lt' then wk || ' savaitės grafikas paskelbtas: pamainų ' || r.shifts || ', pirmoji ' || day_text(r.first, 'lt')
           else 'Week ' || wk || ' schedule is out: ' || r.shifts || ' shift' || case when r.shifts = 1 then '' else 's' end || ', the first on ' || day_text(r.first, 'en') end,
      case when lang = 'lt' then 'Savo dienas matysite skiltyje „Mano savaitė“.' else 'Open My week to see your days.' end,
      '/me?week=' || p_monday, true, false, 'schedule', null);
    n := n + 1;
  end loop;
  return n;
end $$;
grant execute on function notify_week_sent(uuid, date, uuid) to shiftlex_app;

-- ---------- 4. a manager changes a shift of a sent week: the worker is told at once ----------
-- Same rules as the yellow label "Changed by …" (a manager's own change, in a week already sent). Not for what the
-- worker asked for herself (the answer to her request already says it: notes with "(request)" or "(asked)", make-up
-- shifts) and not for sick reports.
create or replace function mark_shift_change() returns trigger language plpgsql security definer set search_path = public as $$
declare who text; lang text; why text; times text;
begin
  select p.full_name into who from profiles p
   where p.user_id = app_user() and p.role in ('manager', 'gm')
     and p.user_id <> '00000000-0000-0000-0000-000000000001';   -- the system's own login is not a person
  if who is null then return new; end if;
  if not exists (select 1 from schedule_weeks w join stations s on s.branch_id = w.branch_id
                 where s.id = new.station_id and w.week_start = date_trunc('week', new.day)::date and w.published_at is not null) then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.changed_at := app_now(); new.changed_by := who;
  elsif (new.worker_id, new.day, new.start_time, new.end_time, new.kind, new.station_id)
        is distinct from (old.worker_id, old.day, old.start_time, old.end_time, old.kind, old.station_id) then
    new.changed_at := app_now(); new.changed_by := who;
    if new.worker_id is distinct from old.worker_id then new.changed_from := old.worker_id; end if;
  else
    return new;   -- nothing the worker cares about changed
  end if;

  if coalesce(new.note, '') ~ '\((request|asked)\)' or coalesce(new.note, '') like 'Makes up %' or new.kind = 'sick'
     or (tg_op = 'UPDATE' and old.kind = 'sick') then
    return new;
  end if;
  why := nullif(trim(substr(coalesce(new.note, ''), strpos(coalesce(new.note, ''), ':') + 1)), '');
  if strpos(coalesce(new.note, ''), ':') = 0 then why := null; end if;     -- only the manager's reason, after "Times changed: "
  if why is not null then why := upper(left(why, 1)) || substr(why, 2); end if;   -- "Busy day, …"
  times := to_char(new.start_time, 'HH24:MI') || '–' || to_char(new.end_time, 'HH24:MI');
  if new.worker_id is not null then
    lang := worker_lang(new.worker_id);
    perform notify(null, new.worker_id,
      case when lang = 'lt' then
        case when new.kind = 'cancelled' then 'Jūsų pamaina ' || day_text(new.day, 'lt') || ' atšaukta'
             when new.kind = 'leave' then day_text(new.day, 'lt') || ' – Jūsų atostogų diena'
             when tg_op = 'INSERT' or new.worker_id is distinct from old.worker_id then 'Jums paskirta pamaina ' || day_text(new.day, 'lt') || ': ' || times
             else 'Pakeista Jūsų pamaina ' || day_text(new.day, 'lt') || ': ' || times end
      else
        case when new.kind = 'cancelled' then 'Your shift on ' || day_text(new.day, 'en') || ' was removed'
             when new.kind = 'leave' then day_text(new.day, 'en') || ' is now a leave day for you'
             when tg_op = 'INSERT' or new.worker_id is distinct from old.worker_id then 'You were added on ' || day_text(new.day, 'en') || ': ' || times
             else 'Your shift on ' || day_text(new.day, 'en') || ' was changed: ' || times end
      end,
      coalesce(why || '. ', '') || case when lang = 'lt' then 'Pakeitė ' || who || '.' else 'Changed by ' || who || '.' end,
      '/me?week=' || date_trunc('week', new.day)::date, true, false, 'schedule', new.id);
  end if;
  if tg_op = 'UPDATE' and old.worker_id is not null and new.worker_id is distinct from old.worker_id then
    lang := worker_lang(old.worker_id);
    perform notify(null, old.worker_id,
      case when lang = 'lt' then day_text(old.day, 'lt') || ' Jūs nebedirbate' else 'You are not planned on ' || day_text(old.day, 'en') || ' any more' end,
      coalesce(why || '. ', '') || case when lang = 'lt' then 'Pakeitė ' || who || '.' else 'Changed by ' || who || '.' end,
      '/me?week=' || date_trunc('week', old.day)::date, true, false, 'schedule', null);
  end if;
  return new;
end $$;

-- ---------- 5. "Sent messages": every e-mail and text message to the people of the restaurants this person manages ----------
-- A manager sees their own restaurant, the general manager all restaurants of the group. Never an address or a number:
-- the person's name only. Nobody else gets anything back.
create function sent_log() returns table (o_id bigint, o_at timestamptz, o_deliver timestamptz, o_sent timestamptz, o_error text, o_tries int,
                                          o_channel text, o_person text, o_branch text, o_text text)
language sql stable security definer set search_path = public as $$
  select n.id, n.at, n.deliver_at, n.sent_at, n.send_error, n.tries, n.channel, coalesce(w.full_name, p.full_name, '?'), b.letter, n.title
  from notifications n
  left join profiles p on p.user_id = n.to_user
  left join workers w on w.id = coalesce(n.to_worker, p.worker_id)
  join branches b on b.id = coalesce(w.branch_id, p.branch_id)
  where n.channel in ('sms', 'email') and coalesce(manages(b.id), false)
  order by n.id desc
  limit 500
$$;
grant execute on function sent_log() to shiftlex_app;

-- ---------- 6. the demo button: the login of a worker of a DEMONSTRATION restaurant this person manages ----------
-- (the button asks for a holiday as Eglė, as the website would for her; no other group, and nobody else, gets an answer)
create function demo_user_of(p_worker uuid) returns uuid language sql stable security definer set search_path = public as $$
  select p.user_id from profiles p join workers w on w.id = p.worker_id join groups g on g.id = branch_group(w.branch_id)
  where p.worker_id = p_worker and g.is_demo and coalesce(manages(w.branch_id), false)
  limit 1
$$;
grant execute on function demo_user_of(uuid) to shiftlex_app;
