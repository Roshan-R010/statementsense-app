-- Roshan, 31 Dec 2026: people use several tabs, and the laptop and the phone together. Up to 5 reports can be waiting or being made
-- for one person (it was 1), and a second upload no longer deletes the first. The report maker takes turns between people.
-- The API that is online now keeps working with this: p_replaces can be left out.

create function public.reports_at_once() returns integer language sql immutable set search_path = '' as $$ select 5 $$;
-- In all of the person's workspaces. A report waiting for its password does not count. Call with the account locked.
create or replace function public.nothing_in_progress(p_user uuid) returns void language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.statements s join public.workspaces w on w.id = s.workspace_id
      where w.owner_id = p_user and s.status in ('queued', 'reading', 'learning_format', 'building_report')) >= public.reports_at_once() then
    raise exception 'REPORT_IN_PROGRESS';
  end if;
end $$;

drop function public.api_start_report(uuid, uuid, jsonb, text);
create function public.api_start_report(p_user uuid, p_workspace uuid, p_files jsonb, p_request_key text, p_replaces text default null)  -- p_files: [{fileName, sizeBytes}]
returns jsonb language plpgsql set search_path = '' as $$
declare
  made public.statements;
  f jsonb;
  kind text;
  left_over uuid[];
  n integer := 0;
  is_new boolean := false;
begin
  if p_request_key is null or jsonb_typeof(p_files) is distinct from 'array' then raise exception 'INVALID_INPUT'; end if;
  if jsonb_array_length(p_files) not between 1 and 6 then
    raise exception 'INVALID_INPUT' using detail = 'Choose 1 to 6 statements.';
  end if;
  for f in select * from jsonb_array_elements(p_files) loop
    kind := lower(substring(f ->> 'fileName' from '\.([A-Za-z]+)$'));
    if kind is null or kind not in ('pdf', 'xlsx', 'xls') then raise exception 'FILE_TYPE_NOT_SUPPORTED'; end if;
    if (f ->> 'sizeBytes')::bigint > 20971520 then raise exception 'FILE_TOO_LARGE'; end if;
    if coalesce((f ->> 'sizeBytes')::bigint, 0) < 1 or char_length(f ->> 'fileName') > 255 then raise exception 'INVALID_INPUT'; end if;
  end loop;
  perform 1 from public.profiles where id = p_user for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  select s.* into made from public.statements s join public.workspaces w on w.id = s.workspace_id
    where s.request_key = p_request_key and w.owner_id = p_user;
  if not found then  -- else: the same click again
    is_new := true;
    if p_workspace is not null then perform public.my_workspace(p_user, p_workspace); end if;
    perform public.can_read_one_more(p_user);
    if (select count(*) from public.uploads_started where user_id = p_user and at > now() - interval '1 hour') + jsonb_array_length(p_files) > 60 then
      raise exception 'RATE_LIMITED' using detail = 'Too many uploads in one hour. Try again later.';
    end if;
    insert into public.uploads_started (user_id) select p_user from jsonb_array_elements(p_files);  -- one line for each file
    -- An upload in another tab or on the phone goes on. Only this tab's own unfinished one is replaced, and any older than an hour
    with old as (delete from public.statements s using public.workspaces w
                 where w.id = s.workspace_id and w.owner_id = p_user and s.status = 'uploading'
                   and (s.request_key = p_replaces or s.uploaded_at < now() - interval '1 hour') returning s.workspace_id)
      select array_agg(workspace_id) into left_over from old;
    delete from public.workspaces w where w.id = any (left_over) and w.named_by_us and w.id is distinct from p_workspace
      and not exists (select 1 from public.statements s where s.workspace_id = w.id);
    if p_workspace is null then
      if (select count(*) from public.workspaces where owner_id = p_user) >= 200 then
        raise exception 'INVALID_INPUT' using detail = 'You have 200 workspaces, which is the most allowed.';
      end if;
      insert into public.workspaces (owner_id, name, named_by_us)
      select p_user, 'Workspace ' || min(x), true from generate_series(1, 201) x
      where not exists (select 1 from public.workspaces w where w.owner_id = p_user and lower(w.name) = 'workspace ' || x)
      returning id into p_workspace;
    else
      update public.workspaces set last_opened_at = now() where id = p_workspace;
    end if;
    insert into public.statements (workspace_id, request_key) values (p_workspace, p_request_key) returning * into made;
    for f in select * from jsonb_array_elements(p_files) loop
      n := n + 1;
      insert into public.statement_files (statement_id, position, file_name, size_bytes, storage_path)
      values (made.id, n, f ->> 'fileName', (f ->> 'sizeBytes')::bigint,
              p_user || '/statements/' || made.id || '-' || n || '.' || lower(substring(f ->> 'fileName' from '\.([A-Za-z]+)$')));
    end loop;
  end if;
  return jsonb_build_object('report', public.statement_json(made), 'again', not is_new,
    'paths', (select jsonb_agg(x.storage_path order by x.position) from public.statement_files x where x.statement_id = made.id));
end $$;

create or replace function public.take_job() returns jsonb language plpgsql set search_path = '' as $$
declare job public.jobs; dead public.jobs;
begin
  for dead in update public.jobs set status = 'failed', finished_at = now()
              where status = 'running' and attempts >= 2 and alive_at < now() - interval '5 minutes' returning * loop
    update public.statements set status = 'failed', error_code = 'SERVICE_UNAVAILABLE' where id = dead.statement_id;
  end loop;
  -- In turns: whoever has not had one started for the longest time (looking back an hour) is next
  select j.* into job from public.jobs j
  join public.statements s on s.id = j.statement_id join public.workspaces w on w.id = s.workspace_id
  where j.status = 'queued' or (j.status = 'running' and j.attempts < 2 and j.alive_at < now() - interval '5 minutes')
  order by (select max(x.started_at) from public.jobs x join public.statements xs on xs.id = x.statement_id
            join public.workspaces xw on xw.id = xs.workspace_id
            where xw.owner_id = w.owner_id and x.started_at > now() - interval '1 hour') nulls first, j.created_at
  limit 1 for update of j skip locked;
  if not found then return null; end if;
  update public.jobs set status = 'running', attempts = attempts + 1, started_at = now(), alive_at = now() where id = job.id returning * into job;
  update public.statements set status = 'reading' where id = job.statement_id;
  return jsonb_build_object('job', job.id, 'attempt', job.attempts, 'report', job.statement_id,
    'user', (select w.owner_id from public.statements s join public.workspaces w on w.id = s.workspace_id where s.id = job.statement_id),
    'files', (select jsonb_agg(jsonb_build_object('id', f.id, 'path', f.storage_path, 'fileName', f.file_name, 'sealed', x.sealed) order by f.position)
              from public.statement_files f left join public.sealed_passwords x on x.file_id = f.id where f.statement_id = job.statement_id),
    'aiPaiseToday', (select coalesce(sum(x.ai_paise), 0) from public.statements x where x.uploaded_at > now() - interval '24 hours'));
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
