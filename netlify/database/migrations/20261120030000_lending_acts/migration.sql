-- ShiftLex · the hours hand-over act between two companies, with a number and both managers' confirmations
-- (asked for by the student on 20 Nov 2026).
--
-- When a worker of one restaurant works a shift in another restaurant of the group, the hours go on a paper between
-- the two companies at month end. Until now that paper was a stored PDF with two empty signature lines. Now it is a
-- record of its own:
--   * one act per pair "lent → received" and month, numbered B-C-2026-10;
--   * its lines are fixed when the lending restaurant closes the month (later changes are corrections, as before);
--   * the manager of each of the two restaurants confirms it in ShiftLex; the time and the name are kept;
--   * the PDF is made from this record whenever somebody opens it, so it always shows who has confirmed.
-- A migration: NEVER edit after it has been deployed — add a new migration instead.

create table lending_acts (
  id uuid primary key default gen_random_uuid(),
  from_branch uuid not null references branches(id),      -- the restaurant that lent its people
  to_branch uuid not null references branches(id),        -- the restaurant where the hours were worked
  month date not null check (extract(day from month) = 1),
  number text not null,                                   -- B-C-2026-10
  lines jsonb not null,                                   -- the lent shifts as they were when the month was closed
  hours numeric(6,1) not null,                            -- their sum
  created_at timestamptz not null,
  created_by uuid references users(id),
  from_confirmed_at timestamptz, from_confirmed_by text,  -- the lending side: when, and the name of who confirmed
  to_confirmed_at timestamptz, to_confirmed_by text,      -- the receiving side
  check (from_branch <> to_branch),
  unique (from_branch, to_branch, month)
);

-- both restaurants (and the general manager of the group) read the act; the lending restaurant makes it when it closes
-- the month; nobody changes it directly: confirmations go through confirm_act()
alter table lending_acts enable row level security;
create policy "read acts" on lending_acts for select using (manages(from_branch) or manages(to_branch));
create policy "lender makes the act" on lending_acts for insert
  with check (manages(from_branch) and branch_group(from_branch) = branch_group(to_branch)
              and from_confirmed_at is null and to_confirmed_at is null);
grant select, insert on lending_acts to shiftlex_app;

-- One side confirms: 'from' = the restaurant that lent the people, 'to' = the restaurant that received the hours.
-- Only somebody who manages that restaurant may do it, and only once. The other side (or, when both have confirmed,
-- the general manager) is told. Answers with what the act is waiting for now.
create function confirm_act(p_act uuid, p_side text) returns text language plpgsql security definer set search_path = public as $$
declare a lending_acts; side_branch uuid; other_branch uuid; f text; t text; m uuid; label text; h text;
begin
  select * into a from lending_acts where id = p_act for update;
  if a.id is null or not (manages(a.from_branch) or manages(a.to_branch)) then
    raise exception using errcode = 'SL001', message = 'Act not found.';
  end if;
  if p_side not in ('from', 'to') then raise exception 'Unknown side'; end if;
  side_branch := case p_side when 'from' then a.from_branch else a.to_branch end;
  other_branch := case p_side when 'from' then a.to_branch else a.from_branch end;
  if not manages(side_branch) then
    raise exception using errcode = 'SL001', message = 'Only the manager of that restaurant can confirm for it.';
  end if;
  if (p_side = 'from' and a.from_confirmed_at is not null) or (p_side = 'to' and a.to_confirmed_at is not null) then
    raise exception using errcode = 'SL001', message = 'This side has confirmed the act already.';
  end if;
  if p_side = 'from' then
    update lending_acts set from_confirmed_at = app_now(), from_confirmed_by = actor_name() where id = p_act returning * into a;
  else
    update lending_acts set to_confirmed_at = app_now(), to_confirmed_by = actor_name() where id = p_act returning * into a;
  end if;
  insert into audit_log (user_id, action, detail) values (app_user(), 'act.confirm', jsonb_build_object('act', a.number, 'side', p_side));

  select letter into f from branches where id = a.from_branch;
  select letter into t from branches where id = a.to_branch;
  label := 'Hours act ' || a.number;
  h := trim(trailing '.' from trim(trailing '0' from a.hours::text));   -- 10.0 → 10, 7.5 stays
  if a.from_confirmed_at is not null and a.to_confirmed_at is not null then
    for m in select gm_users(a.from_branch) loop
      perform notify(m, null, label || ': confirmed by both restaurants', 'The paper for the ' || h || ' lent hours is complete.',
                     '/branches#acts', false, false);
    end loop;
    return 'confirmed by both';
  end if;
  for m in select managers_of(other_branch) loop
    perform notify(m, null, label || ': the other restaurant has confirmed',
                   'They confirmed the ' || h || ' lent hours. Your confirmation is still needed: open Month end to look at the act and confirm it.',
                   '/month?branch=' || case p_side when 'from' then t else f end || '&month=' || to_char(a.month, 'YYYY-MM') || '#acts', false, false);
  end loop;
  return 'waiting for Manager ' || case p_side when 'from' then t else f end;
end $$;
grant execute on function confirm_act(uuid, text) to shiftlex_app;
