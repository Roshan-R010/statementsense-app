-- What the API reads and changes. Every function takes the signed-in user first and checks they own it.
-- The JSON matches contracts/types.ts, except "error": a code here, a full ApiError once the API adds its words.

create table public.sealed_passwords (  -- a statement's password, readable only with the worker's private key
  statement_id uuid primary key references public.statements (id) on delete cascade,
  sealed       text not null check (char_length(sealed) between 1 and 1000),
  added_at     timestamptz not null default now()
);
alter table public.sealed_passwords enable row level security;
revoke all on public.sealed_passwords from public, anon, authenticated;
grant select, insert, update, delete on public.sealed_passwords to service_role;

create function public.iso(t timestamptz) returns text language sql stable set search_path = '' as $$
  select to_char(t at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
$$;
create function public.sort_key(t timestamptz, id uuid) returns text language sql stable set search_path = '' as $$
  select to_char(t at time zone 'UTC', 'YYYYMMDDHH24MISSUS') || '_' || id
$$;

create function public.statement_json(s public.statements) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'workspaceId', s.workspace_id, 'fileName', s.file_name,
    'status', case when s.status <> 'failed' and (s.storage_path is null or s.file_removed_at <= now())
              then 'file_removed' else s.status end,
    'bank', s.bank, 'periodFrom', s.period_from, 'periodTo', s.period_to, 'entryCount', s.entry_count,
    'message', s.message, 'error', s.error_code, 'uploadedAt', public.iso(s.uploaded_at),
    'fileRemovedAt', public.iso(s.file_removed_at))
$$;
create function public.report_json(r public.reports) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', r.id, 'workspaceId', r.workspace_id,
    'workspaceName', (select w.name from public.workspaces w where w.id = r.workspace_id), 'title', r.title,
    'statementIds', (select coalesce(jsonb_agg(x.statement_id order by x.statement_id), '[]')
                     from public.report_statements x where x.report_id = r.id),
    'status', case when r.status = 'ready' and (r.storage_path is null or r.removed_at <= now()) then 'removed' else r.status end,
    'summary', r.summary, 'allChecksOk', r.all_checks_ok, 'error', r.error_code,
    'createdAt', public.iso(r.created_at), 'removedAt', public.iso(r.removed_at))
$$;
create function public.workspace_json(w public.workspaces) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', w.id, 'name', w.name,
    'statementCount', (select count(*) from public.statements s where s.workspace_id = w.id),
    'reportCount', (select count(*) from public.reports r where r.workspace_id = w.id),
    'createdAt', public.iso(w.created_at), 'lastActivityAt', public.iso(w.last_activity_at))
$$;

-- The user's own row, or NOT_FOUND
create function public.my_workspace(p_user uuid, p_id uuid) returns public.workspaces language plpgsql stable set search_path = '' as $$
declare w public.workspaces;
begin
  select * into w from public.workspaces where id = p_id and owner_id = p_user;
  if not found then raise exception 'NOT_FOUND'; end if;
  return w;
end $$;
create function public.my_statement(p_user uuid, p_id uuid) returns public.statements language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  select x.* into s from public.statements x join public.workspaces w on w.id = x.workspace_id
  where x.id = p_id and w.owner_id = p_user for update of x;
  if not found then raise exception 'NOT_FOUND'; end if;
  return s;
end $$;
create function public.my_report(p_user uuid, p_id uuid) returns public.reports language plpgsql set search_path = '' as $$
declare r public.reports;
begin
  select * into r from public.reports where id = p_id and user_id = p_user for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  return r;
end $$;

create function public.api_account(p_user uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare j jsonb;
begin
  select jsonb_build_object('id', p.id, 'name', p.name, 'email', p.email,
      'credits', (select jsonb_build_object('available', b.available, 'held', b.held) from public.credit_balance(p.id) b),
      'defaultWorkspaceId', (select w.id from public.workspaces w where w.owner_id = p.id and w.is_default))
    into j from public.profiles p where p.id = p_user;
  if j is null then raise exception 'NOT_FOUND'; end if;
  return j;
end $$;

create function public.api_workspaces(p_user uuid) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(public.workspace_json(w) order by w.last_activity_at desc, w.id), '[]')
  from public.workspaces w where w.owner_id = p_user
$$;
create function public.clean_name(p_name text) returns text language plpgsql immutable set search_path = '' as $$
begin
  if p_name is null or char_length(btrim(p_name)) not between 1 and 60 then
    raise exception 'INVALID_INPUT' using detail = 'Enter a name of 1 to 60 letters.';
  end if;
  return btrim(p_name);
end $$;
create function public.api_create_workspace(p_user uuid, p_name text) returns jsonb language plpgsql set search_path = '' as $$
declare w public.workspaces;
begin
  perform 1 from public.profiles where id = p_user for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if (select count(*) from public.workspaces where owner_id = p_user) >= 200 then
    raise exception 'INVALID_INPUT' using detail = 'You have 200 workspaces, which is the most allowed.';
  end if;
  insert into public.workspaces (owner_id, name) values (p_user, public.clean_name(p_name)) returning * into w;
  return public.workspace_json(w);
end $$;
create function public.api_rename_workspace(p_user uuid, p_id uuid, p_name text) returns jsonb language plpgsql set search_path = '' as $$
declare w public.workspaces;
begin
  w := public.my_workspace(p_user, p_id);
  update public.workspaces set name = public.clean_name(p_name) where id = p_id returning * into w;
  return public.workspace_json(w);
end $$;
create function public.api_delete_workspace(p_user uuid, p_id uuid) returns void language plpgsql set search_path = '' as $$
begin
  if (public.my_workspace(p_user, p_id)).is_default then
    raise exception 'INVALID_INPUT' using detail = 'This is your first workspace, so it cannot be deleted. You can rename it.';
  end if;
  delete from public.workspaces where id = p_id;
end $$;

create function public.api_statements(p_user uuid, p_workspace uuid, p_cursor text default null)
returns jsonb language plpgsql stable set search_path = '' as $$
declare j jsonb;
begin
  perform public.my_workspace(p_user, p_workspace);
  with page as (
    select s.id, public.sort_key(s.uploaded_at, s.id) k, public.statement_json(s) item from public.statements s
    where s.workspace_id = p_workspace and (p_cursor is null or public.sort_key(s.uploaded_at, s.id) collate "C" < p_cursor)
    order by public.sort_key(s.uploaded_at, s.id) collate "C" desc limit 51),
  shown as (select * from page order by k collate "C" desc limit 50)
  select jsonb_build_object('items', coalesce(jsonb_agg(item order by k collate "C" desc), '[]'),
    'nextCursor', case when (select count(*) from page) > 50 then min(k collate "C") end) into j from shown;
  return j;
end $$;
create function public.api_statement(p_user uuid, p_id uuid) returns jsonb language sql set search_path = '' as $$
  select public.statement_json(public.my_statement(p_user, p_id))
$$;
-- Where to put the file, and later where to look for it. Never sent to the browser as it is.
create function public.api_start_statement(p_user uuid, p_workspace uuid, p_file_name text, p_size bigint)
returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  s := public.start_statement(p_user, p_workspace, p_file_name, p_size);
  return jsonb_build_object('statement', public.statement_json(s), 'path', s.storage_path);
end $$;
create function public.api_statement_file(p_user uuid, p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  s := public.my_statement(p_user, p_id);
  return jsonb_build_object('path', s.storage_path, 'status', s.status);
end $$;
create function public.api_statement_uploaded(p_user uuid, p_id uuid, p_size bigint) returns jsonb language plpgsql set search_path = '' as $$
begin
  perform public.my_statement(p_user, p_id);
  update public.statements set size_bytes = p_size where id = p_id and status = 'uploading';
  return public.statement_json(public.statement_uploaded(p_user, p_id));
end $$;
create function public.api_give_password(p_user uuid, p_id uuid, p_sealed text) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  s := public.my_statement(p_user, p_id);
  if s.status <> 'needs_password' or s.storage_path is null or s.file_removed_at <= now() then
    raise exception 'INVALID_INPUT' using detail = 'This statement is not waiting for a password.';
  end if;
  insert into public.sealed_passwords (statement_id, sealed) values (p_id, p_sealed)
  on conflict (statement_id) do update set sealed = excluded.sealed, added_at = now();
  update public.statements set status = 'queued', error_code = null where id = p_id returning * into s;
  insert into public.jobs (type, statement_id) values ('read_statement', p_id);
  return public.statement_json(s);
end $$;
create function public.api_retry_statement(p_user uuid, p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  s := public.my_statement(p_user, p_id);
  if s.status <> 'failed' or s.error_code is distinct from 'SERVICE_UNAVAILABLE' or s.storage_path is null or s.file_removed_at <= now() then
    raise exception 'INVALID_INPUT' using detail = 'This statement cannot be tried again. Upload it again.';
  end if;
  update public.statements set status = 'queued', error_code = null where id = p_id returning * into s;
  insert into public.jobs (type, statement_id) values ('read_statement', p_id);
  return public.statement_json(s);
end $$;
create function public.api_delete_statement(p_user uuid, p_id uuid) returns void language plpgsql set search_path = '' as $$
begin
  perform public.my_statement(p_user, p_id);
  if exists (select 1 from public.report_statements x join public.reports r on r.id = x.report_id
             where x.statement_id = p_id and r.status in ('queued', 'making')) then
    raise exception 'INVALID_INPUT' using detail = 'A report is being made from this statement. Delete it when the report is ready.';
  end if;
  delete from public.statements where id = p_id;
end $$;

create function public.api_make_report(p_user uuid, p_workspace uuid, p_statements uuid[], p_request_key text)
returns jsonb language plpgsql set search_path = '' as $$
declare r public.reports;
begin
  r := public.make_report(p_user, p_workspace, p_statements, p_request_key);
  return public.report_json(r);  -- its own step, so that it sees the rows just added
end $$;
create function public.api_reports(p_user uuid, p_workspace uuid default null, p_cursor text default null)
returns jsonb language plpgsql stable set search_path = '' as $$
declare j jsonb;
begin
  if p_workspace is not null then perform public.my_workspace(p_user, p_workspace); end if;
  with page as (
    select public.sort_key(r.created_at, r.id) k, public.report_json(r) item from public.reports r
    where r.user_id = p_user and (p_workspace is null or r.workspace_id = p_workspace)
      and (p_cursor is null or public.sort_key(r.created_at, r.id) collate "C" < p_cursor)
    order by public.sort_key(r.created_at, r.id) collate "C" desc limit 51),
  shown as (select * from page order by k collate "C" desc limit 50)
  select jsonb_build_object('items', coalesce(jsonb_agg(item order by k collate "C" desc), '[]'),
    'nextCursor', case when (select count(*) from page) > 50 then min(k collate "C") end) into j from shown;
  return j;
end $$;
create function public.api_report(p_user uuid, p_id uuid) returns jsonb language sql set search_path = '' as $$
  select public.report_json(public.my_report(p_user, p_id))
$$;
create function public.api_report_file(p_user uuid, p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
declare r public.reports;
begin
  r := public.my_report(p_user, p_id);
  if r.status <> 'ready' or r.storage_path is null or r.removed_at <= now() then raise exception 'NOT_FOUND'; end if;
  return jsonb_build_object('path', r.storage_path, 'title', r.title);
end $$;
create function public.api_delete_report(p_user uuid, p_id uuid) returns void language plpgsql set search_path = '' as $$
begin
  perform public.my_report(p_user, p_id);
  delete from public.reports where id = p_id;
end $$;

create function public.api_credits(p_user uuid, p_cursor text default null) returns jsonb language plpgsql stable set search_path = '' as $$
declare j jsonb;
begin
  with page as (
    select public.sort_key(t.created_at, t.id) k, jsonb_build_object('id', t.id, 'type', t.type, 'amount', t.amount,
      'reportId', t.report_id, 'paymentId', t.payment_id, 'createdAt', public.iso(t.created_at)) item
    from public.credit_transactions t
    where t.user_id = p_user and (p_cursor is null or public.sort_key(t.created_at, t.id) collate "C" < p_cursor)
    order by public.sort_key(t.created_at, t.id) collate "C" desc limit 51),
  shown as (select * from page order by k collate "C" desc limit 50)
  select jsonb_build_object('items', coalesce(jsonb_agg(item order by k collate "C" desc), '[]'),
    'nextCursor', case when (select count(*) from page) > 50 then min(k collate "C") end) into j from shown;
  return j;
end $$;

-- Private file storage: one box for statements and reports, 20 MB a file.
insert into storage.buckets (id, name, public, file_size_limit) values ('files', 'files', false, 20971520);

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
