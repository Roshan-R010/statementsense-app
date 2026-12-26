-- From the security test of 26 Dec 2026 (secure/TESTED.md).
-- One report at a time for each person, repeated clicks count once, limits on uploads, stray files swept up.

alter table public.statements add column request_key text check (char_length(request_key) between 8 and 100);
create index on public.statements (request_key);

create table public.uploads_started (user_id uuid not null references public.profiles (id) on delete cascade, at timestamptz not null default now());
create index on public.uploads_started (user_id, at);
alter table public.uploads_started enable row level security;
revoke all on public.uploads_started from public, anon, authenticated;
grant select, insert, delete on public.uploads_started to service_role;

-- a.b+tag@gmail.com is ab@gmail.com: one free credit, not many
create function public.plain_email(p text) returns text language sql immutable set search_path = '' as $$
  select case when d in ('gmail.com', 'googlemail.com') then replace(n, '.', '') || '@gmail.com' else n || '@' || d end
  from (select split_part(split_part(lower(p), '@', 1), '+', 1) n, split_part(lower(p), '@', 2) d) x
$$;
create or replace function public.new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, name) values (new.id, coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 100));
  insert into public.welcomed values (encode(sha256(convert_to(public.plain_email(coalesce(new.email, new.id::text)), 'UTF8')), 'hex'))
    on conflict do nothing;
  if found then
    insert into public.credit_transactions (user_id, type, amount, op_key) values (new.id, 'grant', 1, 'welcome:' || new.id);
  end if;
  return new;
end $$;

-- In any of the person's workspaces. A statement waiting for its password is not in progress. Call with the account locked.
create function public.nothing_in_progress(p_user uuid) returns void language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.statements s join public.workspaces w on w.id = s.workspace_id
             where w.owner_id = p_user and s.status in ('queued', 'reading', 'learning_format', 'building_report')) then
    raise exception 'REPORT_IN_PROGRESS';
  end if;
end $$;
create or replace function public.can_read_one_more(p_user uuid) returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.profiles where id = p_user for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  perform public.nothing_in_progress(p_user);
  if (select available from public.credit_balance(p_user)) < 1 then raise exception 'INSUFFICIENT_CREDITS'; end if;
  -- Counted in the credit history, which stays when a statement is deleted: each reading can cost us money
  if (select count(*) from public.credit_transactions where user_id = p_user and type = 'hold'
      and created_at > now() - interval '24 hours') >= 30 then raise exception 'RATE_LIMITED'; end if;
end $$;

drop function public.api_start_statement(uuid, uuid, text, bigint);
create function public.api_start_statement(p_user uuid, p_workspace uuid, p_file_name text, p_size bigint, p_request_key text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  made public.statements;
  kind text := lower(substring(p_file_name from '\.([A-Za-z]+)$'));
  new_id uuid := gen_random_uuid();
  left_over uuid[];
begin
  if kind is null or kind not in ('pdf', 'xlsx', 'xls') then raise exception 'FILE_TYPE_NOT_SUPPORTED'; end if;
  if p_size > 20971520 then raise exception 'FILE_TOO_LARGE'; end if;
  if p_size is null or p_size < 1 or char_length(p_file_name) > 255 or p_request_key is null then raise exception 'INVALID_INPUT'; end if;
  perform 1 from public.profiles where id = p_user for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  select s.* into made from public.statements s join public.workspaces w on w.id = s.workspace_id
    where s.request_key = p_request_key and w.owner_id = p_user;
  if found then  -- the same click again
    return jsonb_build_object('statement', public.statement_json(made), 'path', made.storage_path, 'again', true);
  end if;
  if p_workspace is not null then perform public.my_workspace(p_user, p_workspace); end if;
  perform public.can_read_one_more(p_user);
  if (select count(*) from public.uploads_started where user_id = p_user and at > now() - interval '1 hour') >= 20 then
    raise exception 'RATE_LIMITED' using detail = 'Too many uploads in one hour. Try again later.';
  end if;
  insert into public.uploads_started (user_id) values (p_user);
  -- Only one can be read at a time, so a newer upload replaces one that never finished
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
    select p_user, 'Workspace ' || min(n), true from generate_series(1, 201) n
    where not exists (select 1 from public.workspaces w where w.owner_id = p_user and lower(w.name) = 'workspace ' || n)
    returning id into p_workspace;
  else
    update public.workspaces set last_opened_at = now() where id = p_workspace;
  end if;
  insert into public.statements (id, workspace_id, file_name, size_bytes, storage_path, request_key)
  values (new_id, p_workspace, p_file_name, p_size, p_user || '/statements/' || new_id || '.' || kind, p_request_key) returning * into made;
  return jsonb_build_object('statement', public.statement_json(made), 'path', made.storage_path, 'again', false);
end $$;

create or replace function public.api_give_password(p_user uuid, p_id uuid, p_sealed text) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  perform 1 from public.profiles where id = p_user for update;
  s := public.my_statement(p_user, p_id);
  if s.status <> 'needs_password' or s.storage_path is null or s.file_removed_at <= now() then
    raise exception 'INVALID_INPUT' using detail = 'This statement is not waiting for a password.';
  end if;
  perform public.nothing_in_progress(p_user);
  insert into public.sealed_passwords (statement_id, sealed) values (p_id, p_sealed)
  on conflict (statement_id) do update set sealed = excluded.sealed, added_at = now();
  update public.statements set status = 'queued', error_code = null where id = p_id returning * into s;  -- the same credit stays held
  insert into public.jobs (statement_id) values (p_id);
  return public.statement_json(s);
end $$;

-- Adds the credits once, however often it is told. Money that arrives after a link ended still counts.
create or replace function public.settle_payment(p_id uuid, p_status text) returns jsonb language plpgsql set search_path = '' as $$
declare p public.payments;
begin
  update public.payments set status = p_status, settled_at = now()
    where id = p_id and (status = 'pending' and p_status in ('paid', 'failed', 'cancelled') or status = 'cancelled' and p_status = 'paid') returning * into p;
  if found and p.status = 'paid' and p.user_id is not null then
    insert into public.credit_transactions (user_id, type, amount, payment_id, op_key) values (p.user_id, 'purchase', p.credits, p.id, 'purchase:' || p.id);
  end if;
  select * into p from public.payments where id = p_id;
  return public.payment_json(p);
end $$;

-- Files that no statement knows, such as one sent with an old upload link
alter function public.clean_up() rename to clean_up_rows;
create function public.clean_up() returns jsonb language plpgsql set search_path = '' as $$
begin
  insert into public.files_to_delete (storage_path)
    select o.name from storage.objects o where o.bucket_id = 'files' and o.created_at < now() - interval '10 minutes'
      and not exists (select 1 from public.statements s where s.storage_path = o.name or s.report_path = o.name) limit 1000
    on conflict do nothing;
  delete from public.uploads_started where at < now() - interval '1 day';
  return public.clean_up_rows();
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
