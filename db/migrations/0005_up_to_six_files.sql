-- Roshan, 26 Dec 2026: one report is made from 1 to 6 statement files of one bank, uploaded together. One fails: all fail.
-- 1 credit = 1 report. From here a row in "statements" is one REPORT (the API calls it that) and its files are in
-- "statement_files". Written before the first customer: the tables were empty.

create table public.statement_files (
  id             uuid primary key default gen_random_uuid(),
  statement_id   uuid not null references public.statements (id) on delete cascade,
  position       integer not null check (position between 1 and 6),
  file_name      text not null check (char_length(file_name) between 1 and 255),
  size_bytes     bigint not null check (size_bytes between 1 and 20971520),
  storage_path   text unique,  -- null once the file is deleted
  state          text not null default 'waiting' check (state in ('waiting', 'ok', 'needs_password', 'wrong_password', 'failed')),
  password_tries integer not null default 0,
  unique (statement_id, position)
);
alter table public.statement_files enable row level security;
revoke all on public.statement_files from public, anon, authenticated;
grant select, insert, update, delete on public.statement_files to service_role;

drop table public.sealed_passwords;
create table public.sealed_passwords (  -- a file's password, readable only with the worker's private key
  file_id  uuid primary key references public.statement_files (id) on delete cascade,
  sealed   text not null check (char_length(sealed) between 1 and 1000),
  added_at timestamptz not null default now()
);
alter table public.sealed_passwords enable row level security;
revoke all on public.sealed_passwords from public, anon, authenticated;
grant select, insert, update, delete on public.sealed_passwords to service_role;

alter table public.statements drop column file_name, drop column size_bytes, drop column storage_path, drop column password_tries,
  drop column account_end, add column account_ends text[] not null default '{}';

create or replace function public.statement_changed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.report_path is not null then insert into public.files_to_delete (storage_path) values (old.report_path) on conflict do nothing; end if;
    -- Not when the whole account is being deleted: there is no one left to return it to
    if exists (select 1 from public.credit_transactions t join public.profiles p on p.id = t.user_id where t.statement_id = old.id) then
      perform public.settle_credit(old.id, false);
    end if;
  elsif new.status in ('ready', 'ready_check', 'ready_suspicious') then perform public.settle_credit(new.id, true);
  elsif new.status = 'failed' then perform public.settle_credit(new.id, false);
  end if;
  return null;
end $$;
create function public.file_deleted() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.storage_path is not null then insert into public.files_to_delete (storage_path) values (old.storage_path) on conflict do nothing; end if;
  return null;
end $$;
create trigger file_deleted after delete on public.statement_files for each row execute function public.file_deleted();
create function public.drop_files(p_statement uuid) returns void language plpgsql set search_path = '' as $$
begin
  insert into public.files_to_delete (storage_path) select storage_path from public.statement_files
    where statement_id = p_statement and storage_path is not null on conflict do nothing;
  update public.statement_files set storage_path = null where statement_id = p_statement;
  delete from public.sealed_passwords where file_id in (select id from public.statement_files where statement_id = p_statement);
end $$;

create or replace function public.statement_json(s public.statements) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'workspaceId', s.workspace_id,
    'workspaceName', (select w.name from public.workspaces w where w.id = s.workspace_id),
    'files', (select jsonb_agg(jsonb_build_object('id', f.id, 'fileName', f.file_name, 'state', f.state) order by f.position)
              from public.statement_files f where f.statement_id = s.id),
    'status', case when gone then 'removed' else s.status end, 'bank', s.bank, 'accountEnds', s.account_ends,
    'periodFrom', s.period_from, 'periodTo', s.period_to, 'entryCount', s.entry_count,
    'moneyIn', case when not gone then s.money_in end, 'moneyOut', case when not gone then s.money_out end,
    'months', case when not gone then s.months end, 'problem', case when not gone then s.problem end,
    'message', case when not gone then s.message end, 'error', s.error_code,
    'uploadedAt', public.iso(s.uploaded_at), 'removedAt', public.iso(s.report_removed_at))
  from (select s.status like 'ready%' and coalesce(s.report_removed_at <= now(), true) as gone) x
$$;
create or replace function public.workspace_json(w public.workspaces) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', w.id, 'name', w.name, 'reportCount', count(s.id),
    'processing', coalesce(bool_or(s.status in ('queued', 'reading', 'learning_format', 'building_report')), false),
    'needsPassword', coalesce(bool_or(s.status = 'needs_password'), false),
    'createdAt', public.iso(w.created_at), 'lastOpenedAt', public.iso(w.last_opened_at))
  from (select 1) one left join public.statements s on s.workspace_id = w.id
$$;

drop function public.api_start_statement(uuid, uuid, text, bigint, text);
create function public.api_start_report(p_user uuid, p_workspace uuid, p_files jsonb, p_request_key text)  -- p_files: [{fileName, sizeBytes}]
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
    -- Only one can be made at a time, so a newer upload replaces one that never finished
    with old as (delete from public.statements s using public.workspaces w
                 where w.id = s.workspace_id and w.owner_id = p_user and s.status = 'uploading' returning s.workspace_id)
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

drop function public.api_statement_file(uuid, uuid);
create function public.api_report_uploads(p_user uuid, p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  s := public.my_statement(p_user, p_id);
  return jsonb_build_object('status', s.status, 'files', (select jsonb_agg(jsonb_build_object('path', f.storage_path, 'fileName', f.file_name) order by f.position)
    from public.statement_files f where f.statement_id = p_id));
end $$;
drop function public.api_statement_uploaded(uuid, uuid, bigint);
create function public.api_report_uploaded(p_user uuid, p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
begin
  perform 1 from public.profiles where id = p_user for update;  -- always the account first, then the report
  if (public.my_statement(p_user, p_id)).status = 'uploading' then perform public.queue_reading(p_user, p_id); end if;  -- told twice: once
  return public.statement_json(public.my_statement(p_user, p_id));
end $$;

drop function public.api_give_password(uuid, uuid, text);
create function public.api_give_password(p_user uuid, p_id uuid, p_file uuid, p_sealed text) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  perform 1 from public.profiles where id = p_user for update;
  s := public.my_statement(p_user, p_id);
  if s.status <> 'needs_password' or s.file_removed_at <= now() or not exists (select 1 from public.statement_files f
      where f.id = p_file and f.statement_id = p_id and f.state in ('needs_password', 'wrong_password') and f.storage_path is not null) then
    raise exception 'INVALID_INPUT' using detail = 'This statement is not waiting for a password.';
  end if;
  perform public.nothing_in_progress(p_user);
  insert into public.sealed_passwords (file_id, sealed) values (p_file, p_sealed)
  on conflict (file_id) do update set sealed = excluded.sealed, added_at = now();
  update public.statements set status = 'queued', error_code = null where id = p_id returning * into s;  -- the same credit stays held
  insert into public.jobs (statement_id) values (p_id);
  return public.statement_json(s);
end $$;
create or replace function public.api_retry_statement(p_user uuid, p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  perform 1 from public.profiles where id = p_user for update;
  s := public.my_statement(p_user, p_id);
  if s.status <> 'failed' or s.error_code is distinct from 'SERVICE_UNAVAILABLE' or s.file_removed_at <= now()
     or exists (select 1 from public.statement_files f where f.statement_id = p_id and f.storage_path is null) then
    raise exception 'INVALID_INPUT' using detail = 'This report cannot be tried again. Upload the statements again.';
  end if;
  perform public.queue_reading(p_user, p_id);
  return public.statement_json(public.my_statement(p_user, p_id));
end $$;
create or replace function public.api_report(p_user uuid, p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  s := public.my_ready_report(p_user, p_id);
  return s.report || jsonb_build_object('report', public.statement_json(s));
end $$;
create or replace function public.api_credits(p_user uuid, p_cursor text default null) returns jsonb language plpgsql stable set search_path = '' as $$
declare j jsonb;
begin
  with page as (
    select public.sort_key(t.created_at, t.id) k, jsonb_build_object('id', t.id, 'type', t.type, 'amount', t.amount,
      'reportId', t.statement_id, 'paymentId', t.payment_id, 'createdAt', public.iso(t.created_at)) item
    from public.credit_transactions t
    where t.user_id = p_user and (p_cursor is null or public.sort_key(t.created_at, t.id) collate "C" < p_cursor)
    order by public.sort_key(t.created_at, t.id) collate "C" desc limit 51),
  shown as (select * from page order by k collate "C" desc limit 50)
  select jsonb_build_object('items', coalesce(jsonb_agg(item order by k collate "C" desc), '[]'),
    'nextCursor', case when (select count(*) from page) > 50 then min(k collate "C") end) into j from shown;
  return j;
end $$;

create or replace function public.take_job() returns jsonb language plpgsql set search_path = '' as $$
declare job public.jobs; dead public.jobs;
begin
  for dead in update public.jobs set status = 'failed', finished_at = now()
              where status = 'running' and attempts >= 2 and alive_at < now() - interval '5 minutes' returning * loop
    update public.statements set status = 'failed', error_code = 'SERVICE_UNAVAILABLE' where id = dead.statement_id;
  end loop;
  select * into job from public.jobs
  where status = 'queued' or (status = 'running' and attempts < 2 and alive_at < now() - interval '5 minutes')
  order by created_at limit 1 for update skip locked;
  if not found then return null; end if;
  update public.jobs set status = 'running', attempts = attempts + 1, started_at = now(), alive_at = now() where id = job.id returning * into job;
  update public.statements set status = 'reading' where id = job.statement_id;
  return jsonb_build_object('job', job.id, 'attempt', job.attempts, 'report', job.statement_id,
    'user', (select w.owner_id from public.statements s join public.workspaces w on w.id = s.workspace_id where s.id = job.statement_id),
    'files', (select jsonb_agg(jsonb_build_object('id', f.id, 'path', f.storage_path, 'fileName', f.file_name, 'sealed', x.sealed) order by f.position)
              from public.statement_files f left join public.sealed_passwords x on x.file_id = f.id where f.statement_id = job.statement_id),
    'aiPaiseToday', (select coalesce(sum(x.ai_paise), 0) from public.statements x where x.uploaded_at > now() - interval '24 hours'));
end $$;
-- p_result: status, error, files [{id, state}], and for a finished report its numbers
create or replace function public.finish_job(p_job uuid, p_attempt integer, p_result jsonb) returns boolean language plpgsql set search_path = '' as $$
declare st uuid; r jsonb := p_result; to_be text := p_result ->> 'status'; code text := p_result ->> 'error';
begin
  update public.jobs set status = case when to_be = 'failed' then 'failed' else 'done' end, finished_at = now()
    where id = p_job and attempts = p_attempt and status = 'running' returning statement_id into st;
  if not found then return false; end if;
  update public.statement_files f set state = x ->> 'state', password_tries = password_tries + (x ->> 'state' = 'wrong_password')::integer
    from jsonb_array_elements(coalesce(r -> 'files', '[]')) x where f.statement_id = st and f.id = (x ->> 'id')::uuid;
  if to_be = 'needs_password' then
    -- Passwords that worked stay until the report is made
    delete from public.sealed_passwords where file_id in (select id from public.statement_files where statement_id = st and state = 'wrong_password');
    if exists (select 1 from public.statement_files where statement_id = st and password_tries >= 3) then
      to_be := 'failed'; code := 'TOO_MANY_PASSWORD_TRIES';
    end if;
  elsif to_be not in ('ready', 'ready_check', 'ready_suspicious', 'failed') then raise exception 'unknown status';
  end if;
  if to_be like 'ready%' then
    if r ->> 'reportPath' is null or r -> 'report' is null then raise exception 'a finished report needs its page and PDF'; end if;
    perform public.drop_files(st);  -- the uploaded files have done their work: they go now, not after 24 hours
  elsif to_be = 'failed' and code is distinct from 'SERVICE_UNAVAILABLE' then perform public.drop_files(st);  -- cannot be tried again
  end if;
  update public.statements set status = to_be, error_code = code, message = r ->> 'message',
    ai_paise = ai_paise + coalesce((r ->> 'aiPaise')::integer, 0),
    bank = r ->> 'bank', holder = r ->> 'holder',
    account_ends = coalesce((select array_agg(x) from jsonb_array_elements_text(r -> 'accountEnds') x), '{}'),
    period_from = (r ->> 'periodFrom')::date, period_to = (r ->> 'periodTo')::date, entry_count = (r ->> 'entryCount')::integer,
    money_in = (r ->> 'moneyIn')::bigint, money_out = (r ->> 'moneyOut')::bigint,
    months = nullif(r -> 'months', 'null'), problem = nullif(r -> 'problem', 'null'), report = nullif(r -> 'report', 'null'),
    report_path = r ->> 'reportPath',
    report_removed_at = case when to_be like 'ready%' then now() + interval '30 days' end
  where id = st;
  return true;
end $$;

drop function public.clean_up_rows();
create or replace function public.clean_up() returns jsonb language plpgsql set search_path = '' as $$
begin
  -- Files that no report knows, such as one sent with an old upload link
  insert into public.files_to_delete (storage_path)
    select o.name from storage.objects o where o.bucket_id = 'files' and o.created_at < now() - interval '10 minutes'
      and not exists (select 1 from public.statement_files f where f.storage_path = o.name)
      and not exists (select 1 from public.statements s where s.report_path = o.name) limit 1000
    on conflict do nothing;
  delete from public.uploads_started where at < now() - interval '1 day';
  delete from public.statements where status = 'uploading' and uploaded_at < now() - interval '3 hours';
  update public.jobs j set status = 'failed', finished_at = now() from public.statements s
    where s.id = j.statement_id and j.status = 'queued' and s.file_removed_at <= now();
  update public.statements set status = 'failed',
      error_code = case when status = 'needs_password' then 'UPLOAD_EXPIRED' else 'SERVICE_UNAVAILABLE' end
    where file_removed_at <= now() and status in ('needs_password', 'queued');
  perform public.drop_files(s.id) from public.statements s where s.file_removed_at <= now() and s.status in ('failed', 'removed')
    and exists (select 1 from public.statement_files f where f.statement_id = s.id and f.storage_path is not null);
  with old as (select id, report_path from public.statements where report_path is not null and report_removed_at <= now() for update),
       gone as (update public.statements s set status = 'removed', report_path = null, report = null, months = null, problem = null,
                  money_in = null, money_out = null, message = null, holder = null from old where s.id = old.id)
    insert into public.files_to_delete (storage_path) select report_path from old on conflict do nothing;
  delete from public.workspaces w where named_by_us and created_at < now() - interval '3 hours'
    and not exists (select 1 from public.statements s where s.workspace_id = w.id);
  return (select coalesce(jsonb_agg(storage_path), '[]') from (select storage_path from public.files_to_delete order by added_at limit 100) x);
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
