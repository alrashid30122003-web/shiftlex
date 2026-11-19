-- ShiftLex · a manager changes the e-mail address of a login (asked for by the student on 19 Nov 2026).
--
-- An address that was typed wrong, or a person who has a new address: until now the address of a login could not be
-- changed. The same people who may give a new one-time password may change the address (function may_manage_login):
-- whoever manages the worker's restaurant, and the general manager for a branch manager of the group.
-- The old address stops working at once, the person is logged out everywhere, and the manager receives a new
-- one-time password to pass on, exactly as when the login was made. Answers with the same row as create_login().
create function change_login_email(p_user uuid, p_email text)
returns table (o_name text, o_email text, o_password text, o_until timestamptz)
language plpgsql security definer set search_path = public as $$
declare em text; old_email text; pw text;
begin
  if not may_manage_login(p_user) then raise exception using errcode = 'SL001', message = 'Login not found.'; end if;
  select x.email into old_email from users x where x.id = p_user;
  if is_demo_login(old_email) then
    raise exception using errcode = 'SL001', message = 'This is a shared login of the demonstration. Its address stays the same for everybody.';
  end if;
  em := clean_email(p_email);
  if em = old_email then
    raise exception using errcode = 'SL001', message = 'This is already the e-mail address of this login.';
  end if;
  if exists (select 1 from users x where x.email = em) then
    raise exception using errcode = 'SL001', message = 'This e-mail address already belongs to another login.';
  end if;
  update users set email = em where id = p_user;
  pw := give_temp_password(p_user);
  -- the log says who changed whose address and when; the addresses themselves are not copied into the log
  insert into audit_log (user_id, action, detail) values (app_user(), 'login.email', jsonb_build_object('for', p_user));
  return query select t.full_name, x.email, pw, x.temp_expires from users x join profiles t on t.user_id = x.id where x.id = p_user;
exception when unique_violation then
  raise exception using errcode = 'SL001', message = 'This e-mail address already belongs to another login.';
end $$;

grant execute on function change_login_email(uuid, text) to shiftlex_app;
