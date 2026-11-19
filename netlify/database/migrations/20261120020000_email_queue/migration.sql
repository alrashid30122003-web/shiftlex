-- ShiftLex · real e-mail: "a message is waiting for you" (chosen by the student on 19 Nov 2026 instead of SMS).
--
-- Until now a message reached a person only when they opened ShiftLex (the Inbox); text messages were a log in test
-- mode. Now every Inbox message for a person who has their own login (a real e-mail address) also puts one line on a
-- waiting list of e-mails. The website's own job sends them (src/lib/mail.ts) and notes here what happened.
--   * The e-mail never shows the message: it only says that something is waiting, with a link to the Inbox.
--     A sick report or a request stays inside ShiftLex (data minimisation, GDPR Art. 5(1)(c)).
--   * Nothing is queued in demonstration mode, for the shared logins of the demonstration, or for a login that is
--     switched off or belongs to somebody who has left.
--   * Quiet hours (22:00–08:00) hold an e-mail back until the morning unless it is urgent, as for text messages.
-- A migration: NEVER edit after it has been deployed — add a new migration instead.

alter table notifications add column sent_at    timestamptz;                -- when the e-mail really went out
alter table notifications add column send_error text;                       -- why the last try failed (short)
alter table notifications add column tries      smallint not null default 0;

-- One Inbox message (as before), one line in the text-message log when asked for (as before), and now also one line
-- on the e-mail waiting list.
create or replace function notify(p_user uuid, p_worker uuid, p_title text, p_body text, p_link text, p_sms boolean, p_urgent boolean)
returns void language plpgsql security definer set search_path = public as $$
declare st settings; local_t time := (app_now() at time zone 'Europe/Vilnius')::time; ph text; deliver timestamptz := app_now(); u uuid;
begin
  select * into st from settings where id = 1;
  insert into notifications (at, to_user, to_worker, channel, title, body, link) values (app_now(), p_user, p_worker, 'inbox', p_title, p_body, p_link);
  -- outside the Inbox: at once, or after the quiet hours when it is not urgent
  if not p_urgent and (local_t >= st.quiet_from or local_t < st.quiet_to) then
    deliver := ((app_today() + case when local_t >= st.quiet_from then 1 else 0 end) + st.quiet_to) at time zone 'Europe/Vilnius';
  end if;

  -- e-mail: only on the real date, only to a person with a login of their own that may be used
  u := coalesce(p_user, (select pr.user_id from profiles pr where pr.worker_id = p_worker));
  if st.demo_now is null and u is not null and not login_blocked(u)
     and exists (select 1 from users x where x.id = u and not is_demo_login(x.email) and x.email not like '%@shiftlex.local') then
    insert into notifications (at, to_user, channel, title, link, deliver_at)
    values (app_now(), u, 'email', 'E-mail: a message is waiting in ShiftLex', '/inbox', deliver);
  end if;

  if not p_sms then return; end if;
  ph := coalesce((select phone from workers where id = p_worker), (select phone from profiles where user_id = p_user));
  if ph is null then return; end if;
  insert into notifications (at, to_user, to_worker, channel, phone, title, body, link, deliver_at)
  values (app_now(), p_user, p_worker, 'sms', ph, p_title, p_body, p_link, deliver);
end $$;

-- The e-mails that are due now. Only the system's own job gets an answer (everybody else: nothing).
-- An e-mail that could not be sent is tried three times; one that is older than a day is not sent any more.
create function mail_due() returns table (id bigint, user_id uuid, email text, first_name text)
language sql stable security definer set search_path = public as $$
  select n.id, n.to_user, u.email, split_part(p.full_name, ' ', 1)
  from notifications n join users u on u.id = n.to_user join profiles p on p.user_id = u.id
  where is_system() and n.channel = 'email' and n.sent_at is null and n.tries < 3
    and coalesce(n.deliver_at, n.at) <= now() and n.at > now() - interval '1 day'
    and not is_demo_login(u.email) and not login_blocked(u.id)
  order by n.id limit 200
$$;

-- The job reports what happened to some of them: sent (no error) or why not.
create function mail_done(p_ids bigint[], p_error text) returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_system() then raise exception 'Not allowed'; end if;
  update notifications
  set tries = tries + 1, sent_at = case when p_error is null then now() end, send_error = left(p_error, 300)
  where id = any(p_ids) and channel = 'email' and sent_at is null;
end $$;

-- The general manager sees the log of e-mails of their own group, like the log of text messages (never an address:
-- the page shows the person's name).
drop policy "read own messages" on notifications;
create policy "read own messages" on notifications for select
  using (to_user = app_user() or to_worker = my_worker()
         or (my_role() = 'gm' and channel in ('sms', 'email')
             and coalesce(user_group(to_user), branch_group(worker_branch(to_worker))) = my_group()));

grant execute on function mail_due(), mail_done(bigint[], text) to shiftlex_app;
