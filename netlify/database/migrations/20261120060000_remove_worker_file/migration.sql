-- A wrong file added to a worker's papers (the wrong PDF, another person's paper) can be removed by the manager.
-- Until now a file could only be added, so a mistake stayed in front of the worker for good.
--
-- This is a real removal: the file itself is deleted, because a wrong file may hold somebody else's personal data and
-- must not be kept. What stays is one line in the change log: who removed which file of whom, and when (not the file).
-- Only the manager of the worker's restaurant or the general manager can do it. The written holiday request cannot be
-- removed: it belongs to the request it was made for.
create function remove_worker_file(p_file uuid) returns text language plpgsql security definer set search_path = public as $$
declare f worker_files; who text;
begin
  select * into f from worker_files where id = p_file for update;
  if f.id is null or not coalesce(manages(worker_branch(f.worker_id)), false) then
    raise exception using errcode = 'SL001', message = 'File not found';
  end if;
  if f.kind = 'holiday_request' then
    raise exception using errcode = 'SL001', message = 'A written holiday request stays with its request and cannot be removed';
  end if;
  select full_name into who from workers where id = f.worker_id;
  -- the Inbox message that asked the worker to read exactly this contract goes away with it
  if f.kind = 'contract' then
    delete from notifications where channel = 'inbox' and to_worker = f.worker_id and link = '/papers#contract' and at = f.uploaded_at;
  end if;
  delete from worker_files where id = f.id;
  insert into audit_log (user_id, action, detail)
  values (app_user(), 'worker_file.remove', jsonb_build_object('worker', f.worker_id, 'kind', f.kind, 'file', f.id, 'filename', f.filename,
                                                               'added_at', f.uploaded_at, 'had_been_read', f.read_at is not null));
  return case when f.kind = 'contract' then 'The contract file' else 'The ' || paper_name(f.kind, 'en') end
         || coalesce(' “' || f.filename || '”', '') || ' of ' || who || ' was removed.';
end $$;
grant execute on function remove_worker_file(uuid) to shiftlex_app;
