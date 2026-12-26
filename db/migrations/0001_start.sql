-- Accounts, workspaces, statements, reports, jobs and credits.
-- The browser never touches these tables: only the API and the worker do, with Supabase's secret key.
-- A function that refuses raises an error whose message is a code from contracts/types.ts.

create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  name       text not null default '',
  created_at timestamptz not null default now()
);

create table public.workspaces (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references public.profiles (id) on delete cascade,
  name             text not null check (name = btrim(name) and char_length(name) between 1 and 60),
  is_default       boolean not null default false,
  created_at       timestamptz not null default now(),
  last_activity_at timestamptz not null default now()
);
create index on public.workspaces (owner_id);
create unique index one_default_workspace on public.workspaces (owner_id) where is_default;

create table public.statements (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces (id) on delete cascade,
  file_name       text not null check (char_length(file_name) between 1 and 255),
  size_bytes      bigint not null check (size_bytes between 1 and 20971520),
  storage_path    text unique,  -- null once the file is deleted
  status          text not null default 'uploading' check (status in ('uploading', 'queued', 'reading',
                    'learning_format', 'needs_password', 'ready', 'ready_check', 'ready_suspicious', 'failed',
                    'file_removed')),
  bank            text,
  period_from     date,
  period_to       date,
  entry_count     integer,
  message         text,
  error_code      text,
  password_tries  integer not null default 0,
  uploaded_at     timestamptz not null default now(),
  file_removed_at timestamptz not null default now() + interval '24 hours'
);
create index on public.statements (workspace_id, uploaded_at desc);
create index on public.statements (file_removed_at) where storage_path is not null;

create table public.reports (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  request_key   text not null check (char_length(request_key) between 8 and 100),
  title         text not null default 'Statement report',
  status        text not null default 'queued' check (status in ('queued', 'making', 'ready', 'failed', 'removed')),
  summary       text,
  all_checks_ok boolean,
  error_code    text,
  storage_path  text unique,
  created_at    timestamptz not null default now(),
  removed_at    timestamptz not null default now() + interval '30 days',
  unique (user_id, request_key)
);
create index on public.reports (workspace_id, created_at desc);
create index on public.reports (removed_at) where storage_path is not null;

create table public.report_statements (
  report_id    uuid not null references public.reports (id) on delete cascade,
  statement_id uuid not null references public.statements (id) on delete cascade,
  primary key (report_id, statement_id)
);
create index on public.report_statements (statement_id);

create table public.jobs (
  id           uuid primary key default gen_random_uuid(),
  type         text not null check (type in ('read_statement', 'make_report')),
  statement_id uuid references public.statements (id) on delete cascade,
  report_id    uuid references public.reports (id) on delete cascade,
  status       text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  attempts     integer not null default 0,
  created_at   timestamptz not null default now(),
  started_at   timestamptz,
  finished_at  timestamptz,
  check ((type = 'read_statement' and statement_id is not null and report_id is null)
      or (type = 'make_report' and report_id is not null and statement_id is null))
);
create index on public.jobs (created_at) where status = 'queued';
create unique index one_open_read on public.jobs (statement_id) where status in ('queued', 'running');
create unique index one_open_report on public.jobs (report_id) where status in ('queued', 'running');

-- Only ever added to. The balance is the sum of amounts. op_key makes a repeated event count once.
create table public.credit_transactions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  type       text not null check (type in ('purchase', 'grant', 'hold', 'release', 'charge', 'refund')),
  amount     integer not null,
  report_id  uuid,  -- no foreign key: the history stays when a report is deleted
  payment_id uuid,
  op_key     text not null unique,
  created_at timestamptz not null default now(),
  check (case type when 'charge' then amount = 0 when 'hold' then amount < 0 when 'refund' then amount < 0
         else amount > 0 end)
);
create index on public.credit_transactions (user_id, created_at desc);

-- Files whose row is gone. The worker deletes them from storage, then removes the line here.
create table public.files_to_delete (
  storage_path text primary key,
  added_at     timestamptz not null default now()
);

create function public.remember_file() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.storage_path is not null then
    insert into public.files_to_delete (storage_path) values (old.storage_path) on conflict do nothing;
  end if;
  return old;
end $$;
create trigger remember_file after delete on public.statements for each row execute function public.remember_file();
create trigger remember_file after delete on public.reports for each row execute function public.remember_file();

-- A new Google sign-in: an account, "My statements" and 1 free credit.
create function public.new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, name) values (new.id, coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''));
  insert into public.workspaces (owner_id, name, is_default) values (new.id, 'My statements', true);
  insert into public.credit_transactions (user_id, type, amount, op_key) values (new.id, 'grant', 1, 'welcome:' || new.id);
  return new;
end $$;
create trigger new_user after insert on auth.users for each row execute function public.new_user();

create function public.credit_balance(p_user uuid, out available integer, out held integer)
language sql stable set search_path = '' as $$
  select coalesce(sum(t.amount), 0)::integer,
         coalesce(-sum(t.amount) filter (where t.type = 'hold' and not exists (
           select 1 from public.credit_transactions s
           where s.op_key in ('charge:' || t.report_id, 'release:' || t.report_id))), 0)::integer
  from public.credit_transactions t where t.user_id = p_user
$$;

-- Everything that spends locks the account's row first, so two requests at once take turns.
create function public.start_statement(p_user uuid, p_workspace uuid, p_file_name text, p_size bigint)
returns public.statements language plpgsql set search_path = '' as $$
declare
  made public.statements;
  kind text := lower(substring(p_file_name from '\.([A-Za-z]+)$'));
  new_id uuid := gen_random_uuid();
begin
  perform 1 from public.profiles where id = p_user for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  perform 1 from public.workspaces where id = p_workspace and owner_id = p_user;
  if not found then raise exception 'NOT_FOUND'; end if;
  if kind is null or kind not in ('pdf', 'xlsx', 'xls') then raise exception 'FILE_TYPE_NOT_SUPPORTED'; end if;
  if p_size > 20971520 then raise exception 'FILE_TOO_LARGE'; end if;
  if p_size is null or p_size < 1 or char_length(p_file_name) > 255 then raise exception 'INVALID_INPUT'; end if;
  if (select available from public.credit_balance(p_user)) < 1 then raise exception 'INSUFFICIENT_CREDITS'; end if;
  if (select count(*) from public.statements s join public.workspaces w on w.id = s.workspace_id
      where w.owner_id = p_user and s.uploaded_at > now() - interval '24 hours') >= 30 then
    raise exception 'RATE_LIMITED';
  end if;
  insert into public.statements (id, workspace_id, file_name, size_bytes, storage_path)
  values (new_id, p_workspace, p_file_name, p_size, p_user || '/statements/' || new_id || '.' || kind)
  returning * into made;
  update public.workspaces set last_activity_at = now() where id = p_workspace;
  return made;
end $$;

create function public.statement_uploaded(p_user uuid, p_statement uuid)
returns public.statements language plpgsql set search_path = '' as $$
declare st public.statements;
begin
  select s.* into st from public.statements s join public.workspaces w on w.id = s.workspace_id
  where s.id = p_statement and w.owner_id = p_user for update of s;
  if not found then raise exception 'NOT_FOUND'; end if;
  if st.status = 'uploading' then  -- told twice: queued once
    update public.statements set status = 'queued' where id = p_statement returning * into st;
    insert into public.jobs (type, statement_id) values ('read_statement', p_statement);
  end if;
  return st;
end $$;

create function public.make_report(p_user uuid, p_workspace uuid, p_statements uuid[], p_request_key text)
returns public.reports language plpgsql set search_path = '' as $$
declare
  made public.reports;
  ids uuid[];
  mine integer;
  usable integer;
begin
  perform 1 from public.profiles where id = p_user for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into made from public.reports where user_id = p_user and request_key = p_request_key;
  if found then return made; end if;  -- the same click again
  perform 1 from public.workspaces where id = p_workspace and owner_id = p_user;
  if not found then raise exception 'NOT_FOUND'; end if;
  select array_agg(distinct x) into ids from unnest(p_statements) x;
  if ids is null or cardinality(ids) > 6 or p_request_key is null or char_length(p_request_key) not between 8 and 100 then
    raise exception 'INVALID_INPUT';
  end if;
  perform 1 from public.statements where id = any (ids) and workspace_id = p_workspace for update;
  select count(*), count(*) filter (where status in ('ready', 'ready_check', 'ready_suspicious')
                                    and storage_path is not null and file_removed_at > now())
    into mine, usable from public.statements where id = any (ids) and workspace_id = p_workspace;
  if mine <> cardinality(ids) then raise exception 'NOT_FOUND'; end if;
  if usable <> mine then raise exception 'STATEMENT_NOT_READY'; end if;
  if (select available from public.credit_balance(p_user)) < 1 then raise exception 'INSUFFICIENT_CREDITS'; end if;
  insert into public.reports (workspace_id, user_id, request_key) values (p_workspace, p_user, p_request_key) returning * into made;
  insert into public.report_statements (report_id, statement_id) select made.id, x from unnest(ids) x;
  insert into public.credit_transactions (user_id, type, amount, report_id, op_key)
  values (p_user, 'hold', -1, made.id, 'hold:' || made.id);
  insert into public.jobs (type, report_id) values ('make_report', made.id);
  update public.workspaces set last_activity_at = now() where id = p_workspace;
  return made;
end $$;

-- Charges or returns the held credit, once, whichever comes first.
create function public.settle_credit(p_report uuid, p_charge boolean) returns void
language plpgsql set search_path = '' as $$
declare held_by uuid;
begin
  select user_id into held_by from public.credit_transactions where op_key = 'hold:' || p_report for update;
  if not found or exists (select 1 from public.credit_transactions
                          where op_key in ('charge:' || p_report, 'release:' || p_report)) then return; end if;
  if p_charge then
    insert into public.credit_transactions (user_id, type, amount, report_id, op_key)
    values (held_by, 'charge', 0, p_report, 'charge:' || p_report);
  else
    insert into public.credit_transactions (user_id, type, amount, report_id, op_key)
    values (held_by, 'release', 1, p_report, 'release:' || p_report);
  end if;
end $$;

create function public.settle_report() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    -- Not when the whole account is being deleted: there is no one left to return it to
    if old.status in ('queued', 'making') and exists (select 1 from public.profiles where id = old.user_id) then
      perform public.settle_credit(old.id, false);
    end if;
    return old;
  end if;
  if new.status = 'ready' then perform public.settle_credit(new.id, true);
  elsif new.status = 'failed' then perform public.settle_credit(new.id, false);
  end if;
  return new;
end $$;
create trigger settle_report after update of status on public.reports for each row execute function public.settle_report();
create trigger settle_deleted_report after delete on public.reports for each row execute function public.settle_report();

-- The worker takes one job at a time. One that stopped halfway for 15 minutes is tried once more, then fails.
create function public.take_job() returns public.jobs language plpgsql set search_path = '' as $$
declare
  job public.jobs;
  dead public.jobs;
begin
  for dead in update public.jobs set status = 'failed', finished_at = now()
              where status = 'running' and attempts >= 2 and started_at < now() - interval '15 minutes' returning * loop
    update public.statements set status = 'failed', error_code = 'SERVICE_UNAVAILABLE' where id = dead.statement_id;
    update public.reports set status = 'failed', error_code = 'REPORT_FAILED' where id = dead.report_id;
  end loop;
  select * into job from public.jobs
  where status = 'queued' or (status = 'running' and attempts < 2 and started_at < now() - interval '15 minutes')
  order by created_at limit 1 for update skip locked;
  if not found then return null; end if;
  update public.jobs set status = 'running', attempts = attempts + 1, started_at = now() where id = job.id returning * into job;
  update public.statements set status = 'reading' where id = job.statement_id;
  update public.reports set status = 'making' where id = job.report_id;
  return job;
end $$;

-- Nobody but the server. Supabase otherwise lets any visitor call functions and read tables in "public".
do $$
declare t text;
begin
  foreach t in array array['profiles', 'workspaces', 'statements', 'reports', 'report_statements', 'jobs',
                           'credit_transactions', 'files_to_delete'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;
revoke update, delete on public.credit_transactions from service_role;
grant update (created_at) on public.credit_transactions to service_role;  -- only so its rows can be locked
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
