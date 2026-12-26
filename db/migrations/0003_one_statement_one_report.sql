-- The designs of 26 Dec 2026: 1 credit reads 1 statement and makes its report, in one go. A statement uploaded on the
-- first page goes into a new "Workspace 1", "Workspace 2"... Payments buy any number of credits.
-- Written before the first customer: the tables it replaces were empty.

drop table public.report_statements;
drop trigger remember_file on public.statements;
drop table public.reports cascade;
drop function public.remember_file();
drop function if exists public.report_json, public.my_report, public.make_report, public.settle_report, public.settle_credit,
  public.api_make_report, public.api_reports, public.api_report, public.api_report_file, public.api_delete_report,
  public.start_statement, public.statement_uploaded, public.api_start_statement, public.api_statement_file, public.take_job;

-- Workspaces: none at sign-up, the first upload makes one
alter table public.workspaces drop column is_default;
alter table public.workspaces rename column last_activity_at to last_opened_at;
alter table public.workspaces add column named_by_us boolean not null default false;

-- The free credit is given once per email address, also after an account is deleted
create table public.welcomed (email_hash text primary key);
alter table public.welcomed enable row level security;
revoke all on public.welcomed from public, anon, authenticated;
create or replace function public.new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, name) values (new.id, coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 100));
  insert into public.welcomed values (encode(sha256(convert_to(lower(coalesce(new.email, new.id::text)), 'UTF8')), 'hex'))
    on conflict do nothing;
  if found then
    insert into public.credit_transactions (user_id, type, amount, op_key) values (new.id, 'grant', 1, 'welcome:' || new.id);
  end if;
  return new;
end $$;

-- A statement now carries its report
alter table public.statements drop constraint statements_status_check;
alter table public.statements add constraint statements_status_check check (status in ('uploading', 'queued', 'reading',
  'learning_format', 'building_report', 'needs_password', 'ready', 'ready_check', 'ready_suspicious', 'failed', 'removed'));
alter table public.statements
  add column holder text, add column account_end text,
  add column money_in bigint, add column money_out bigint,  -- paise
  add column months jsonb, add column problem jsonb, add column report jsonb,
  add column report_path text unique,
  add column report_removed_at timestamptz,
  add column hold_no integer not null default 0,  -- which credit hold is this reading's
  add column ai_paise integer not null default 0;
create index on public.statements (report_removed_at) where report_path is not null;

alter table public.jobs drop column report_id;
alter table public.jobs drop column type;
alter table public.jobs alter column statement_id set not null;
alter table public.jobs add column alive_at timestamptz;

alter table public.credit_transactions rename column report_id to statement_id;

create function public.settle_credit(p_statement uuid, p_charge boolean) returns void language plpgsql set search_path = '' as $$
declare h public.credit_transactions; k text;
begin
  select * into h from public.credit_transactions where statement_id = p_statement and type = 'hold'
    order by split_part(op_key, ':', 3)::integer desc limit 1 for update;
  if not found then return; end if;
  k := substr(h.op_key, 6);
  if exists (select 1 from public.credit_transactions where op_key in ('charge:' || k, 'release:' || k)) then return; end if;
  insert into public.credit_transactions (user_id, type, amount, statement_id, op_key)
  values (h.user_id, case when p_charge then 'charge' else 'release' end, case when p_charge then 0 else 1 end, p_statement,
          case when p_charge then 'charge:' else 'release:' end || k);
end $$;
create or replace function public.credit_balance(p_user uuid, out available integer, out held integer)
language sql stable set search_path = '' as $$
  select coalesce(sum(t.amount), 0)::integer,
         coalesce(-sum(t.amount) filter (where t.type = 'hold' and not exists (select 1 from public.credit_transactions s
           where s.op_key in ('charge:' || substr(t.op_key, 6), 'release:' || substr(t.op_key, 6)))), 0)::integer
  from public.credit_transactions t where t.user_id = p_user
$$;

create function public.statement_changed() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    insert into public.files_to_delete (storage_path)
      select p from unnest(array[old.storage_path, old.report_path]) p where p is not null on conflict do nothing;
    -- Not when the whole account is being deleted: there is no one left to return it to
    if exists (select 1 from public.credit_transactions t join public.profiles p on p.id = t.user_id where t.statement_id = old.id) then
      perform public.settle_credit(old.id, false);
    end if;
  elsif new.status in ('ready', 'ready_check', 'ready_suspicious') then perform public.settle_credit(new.id, true);
  elsif new.status = 'failed' then perform public.settle_credit(new.id, false);
  end if;
  return null;
end $$;
create trigger statement_deleted after delete on public.statements for each row execute function public.statement_changed();
create trigger statement_settled after update of status on public.statements for each row execute function public.statement_changed();

-- What the API sends
create or replace function public.statement_json(s public.statements) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'workspaceId', s.workspace_id,
    'workspaceName', (select w.name from public.workspaces w where w.id = s.workspace_id), 'fileName', s.file_name,
    'status', case when gone then 'removed' else s.status end, 'bank', s.bank, 'accountEnd', s.account_end,
    'periodFrom', s.period_from, 'periodTo', s.period_to, 'entryCount', s.entry_count,
    'moneyIn', case when not gone then s.money_in end, 'moneyOut', case when not gone then s.money_out end,
    'months', case when not gone then s.months end, 'problem', case when not gone then s.problem end,
    'message', case when not gone then s.message end, 'error', s.error_code,
    'uploadedAt', public.iso(s.uploaded_at), 'reportRemovedAt', public.iso(s.report_removed_at))
  from (select s.status like 'ready%' and coalesce(s.report_removed_at <= now(), true) as gone) x
$$;
create or replace function public.workspace_json(w public.workspaces) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', w.id, 'name', w.name, 'statementCount', count(s.id),
    'processing', coalesce(bool_or(s.status in ('queued', 'reading', 'learning_format', 'building_report')), false),
    'needsPassword', coalesce(bool_or(s.status = 'needs_password'), false),
    'createdAt', public.iso(w.created_at), 'lastOpenedAt', public.iso(w.last_opened_at))
  from (select 1) one left join public.statements s on s.workspace_id = w.id
$$;
create or replace function public.api_workspaces(p_user uuid) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(public.workspace_json(w) order by w.last_opened_at desc, w.id), '[]')
  from public.workspaces w where w.owner_id = p_user
$$;
create function public.api_open_workspace(p_user uuid, p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
declare w public.workspaces;
begin
  perform public.my_workspace(p_user, p_id);
  update public.workspaces set last_opened_at = now() where id = p_id returning * into w;
  return public.workspace_json(w);
end $$;
create or replace function public.api_rename_workspace(p_user uuid, p_id uuid, p_name text) returns jsonb language plpgsql set search_path = '' as $$
declare w public.workspaces;
begin
  perform public.my_workspace(p_user, p_id);
  update public.workspaces set name = public.clean_name(p_name), named_by_us = false where id = p_id returning * into w;
  return public.workspace_json(w);
end $$;
create or replace function public.api_delete_workspace(p_user uuid, p_id uuid) returns void language plpgsql set search_path = '' as $$
begin
  perform public.my_workspace(p_user, p_id);
  delete from public.workspaces where id = p_id;
end $$;

-- Locks the account first, so two requests at once take turns
create function public.can_read_one_more(p_user uuid) returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.profiles where id = p_user for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if (select available from public.credit_balance(p_user)) < 1 then raise exception 'INSUFFICIENT_CREDITS'; end if;
  -- Counted in the credit history, which stays when a statement is deleted: each reading can cost us money
  if (select count(*) from public.credit_transactions where user_id = p_user and type = 'hold'
      and created_at > now() - interval '24 hours') >= 30 then raise exception 'RATE_LIMITED'; end if;
end $$;

create function public.api_start_statement(p_user uuid, p_workspace uuid, p_file_name text, p_size bigint)
returns jsonb language plpgsql set search_path = '' as $$
declare
  made public.statements;
  kind text := lower(substring(p_file_name from '\.([A-Za-z]+)$'));
  new_id uuid := gen_random_uuid();
begin
  if kind is null or kind not in ('pdf', 'xlsx', 'xls') then raise exception 'FILE_TYPE_NOT_SUPPORTED'; end if;
  if p_size > 20971520 then raise exception 'FILE_TOO_LARGE'; end if;
  if p_size is null or p_size < 1 or char_length(p_file_name) > 255 then raise exception 'INVALID_INPUT'; end if;
  if p_workspace is not null then perform public.my_workspace(p_user, p_workspace); end if;
  perform public.can_read_one_more(p_user);
  if (select count(*) from public.statements s join public.workspaces w on w.id = s.workspace_id
      where w.owner_id = p_user and s.status = 'uploading') >= 30 then raise exception 'RATE_LIMITED'; end if;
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
  insert into public.statements (id, workspace_id, file_name, size_bytes, storage_path)
  values (new_id, p_workspace, p_file_name, p_size, p_user || '/statements/' || new_id || '.' || kind) returning * into made;
  return jsonb_build_object('statement', public.statement_json(made), 'path', made.storage_path);
end $$;
create function public.api_statement_file(p_user uuid, p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  s := public.my_statement(p_user, p_id);
  return jsonb_build_object('path', s.storage_path, 'status', s.status);
end $$;

-- Holds the credit and queues the reading
create function public.queue_reading(p_user uuid, p_id uuid) returns void language plpgsql set search_path = '' as $$
declare n integer;
begin
  perform public.can_read_one_more(p_user);
  update public.statements set status = 'queued', error_code = null, hold_no = hold_no + 1 where id = p_id returning hold_no into n;
  insert into public.credit_transactions (user_id, type, amount, statement_id, op_key) values (p_user, 'hold', -1, p_id, 'hold:' || p_id || ':' || n);
  insert into public.jobs (statement_id) values (p_id);
end $$;
create or replace function public.api_statement_uploaded(p_user uuid, p_id uuid, p_size bigint) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  perform 1 from public.profiles where id = p_user for update;  -- always the account first, then the statement
  s := public.my_statement(p_user, p_id);
  if s.status = 'uploading' then  -- told twice: queued and held once
    update public.statements set size_bytes = p_size where id = p_id;
    perform public.queue_reading(p_user, p_id);
  end if;
  return public.statement_json(public.my_statement(p_user, p_id));
end $$;
create or replace function public.api_give_password(p_user uuid, p_id uuid, p_sealed text) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  s := public.my_statement(p_user, p_id);
  if s.status <> 'needs_password' or s.storage_path is null or s.file_removed_at <= now() then
    raise exception 'INVALID_INPUT' using detail = 'This statement is not waiting for a password.';
  end if;
  insert into public.sealed_passwords (statement_id, sealed) values (p_id, p_sealed)
  on conflict (statement_id) do update set sealed = excluded.sealed, added_at = now();
  update public.statements set status = 'queued', error_code = null where id = p_id returning * into s;  -- the same credit stays held
  insert into public.jobs (statement_id) values (p_id);
  return public.statement_json(s);
end $$;
create or replace function public.api_retry_statement(p_user uuid, p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  perform 1 from public.profiles where id = p_user for update;
  s := public.my_statement(p_user, p_id);
  if s.status <> 'failed' or s.error_code is distinct from 'SERVICE_UNAVAILABLE' or s.storage_path is null or s.file_removed_at <= now() then
    raise exception 'INVALID_INPUT' using detail = 'This statement cannot be tried again. Upload it again.';
  end if;
  perform public.queue_reading(p_user, p_id);
  return public.statement_json(public.my_statement(p_user, p_id));
end $$;
create or replace function public.api_delete_statement(p_user uuid, p_id uuid) returns void language plpgsql set search_path = '' as $$
begin
  perform public.my_statement(p_user, p_id);
  delete from public.statements where id = p_id;
end $$;
create function public.my_ready_report(p_user uuid, p_id uuid) returns public.statements language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  s := public.my_statement(p_user, p_id);
  if s.status not like 'ready%' or s.report_path is null or s.report_removed_at <= now() then raise exception 'NOT_FOUND'; end if;
  return s;
end $$;
create function public.api_report(p_user uuid, p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  s := public.my_ready_report(p_user, p_id);
  return s.report || jsonb_build_object('statement', public.statement_json(s));
end $$;
create function public.api_report_file(p_user uuid, p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements;
begin
  s := public.my_ready_report(p_user, p_id);
  return jsonb_build_object('path', s.report_path, 'title', coalesce(nullif(s.holder, ''), s.bank, 'Statement') || ' report');
end $$;

-- Payments. They stay, without a name, when an account is deleted: the money's records must be kept.
create table public.payments (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references public.profiles (id) on delete set null,
  credits      integer not null check (credits between 1 and 100),
  amount_paise integer not null check (amount_paise > 0),
  status       text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'cancelled', 'refunded')),
  request_key  text not null check (char_length(request_key) between 8 and 100),
  link_id      text unique,  -- Razorpay's payment link
  checkout_url text,
  created_at   timestamptz not null default now(),
  settled_at   timestamptz,
  unique (user_id, request_key)
);
create index on public.payments (user_id, created_at desc);
alter table public.payments enable row level security;
revoke all on public.payments from public, anon, authenticated;
grant select, insert, update on public.payments to service_role;

create function public.credit_price_paise() returns integer language sql immutable set search_path = '' as $$ select 5000 $$;  -- Rs 50
create function public.payment_json(p public.payments) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'credits', p.credits, 'amountPaise', p.amount_paise, 'status', p.status, 'createdAt', public.iso(p.created_at))
$$;
create function public.payment_and_link(p public.payments) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('payment', public.payment_json(p), 'linkId', p.link_id, 'checkoutUrl', p.checkout_url)
$$;
create function public.api_start_payment(p_user uuid, p_credits integer, p_request_key text) returns jsonb language plpgsql set search_path = '' as $$
declare p public.payments;
begin
  perform 1 from public.profiles where id = p_user for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into p from public.payments where user_id = p_user and request_key = p_request_key;
  if not found then
    if p_credits is null or p_credits not between 1 and 100 then
      raise exception 'INVALID_INPUT' using detail = 'Choose 1 to 100 credits.';
    end if;
    if (select count(*) from public.payments where user_id = p_user and created_at > now() - interval '1 hour') >= 20 then
      raise exception 'RATE_LIMITED' using detail = 'Too many payments were started. Try again in an hour.';
    end if;
    insert into public.payments (user_id, credits, amount_paise, request_key)
    values (p_user, p_credits, p_credits * public.credit_price_paise(), p_request_key) returning * into p;
  end if;
  return public.payment_and_link(p);
end $$;
create function public.payment_linked(p_id uuid, p_link text, p_url text) returns jsonb language plpgsql set search_path = '' as $$
declare p public.payments;
begin
  update public.payments set link_id = p_link, checkout_url = p_url where id = p_id and link_id is null and status = 'pending';
  select * into p from public.payments where id = p_id;
  return public.payment_and_link(p);
end $$;
-- Adds the credits once, however often it is told
create function public.settle_payment(p_id uuid, p_status text) returns jsonb language plpgsql set search_path = '' as $$
declare p public.payments;
begin
  update public.payments set status = p_status, settled_at = now()
    where id = p_id and status = 'pending' and p_status in ('paid', 'failed', 'cancelled') returning * into p;
  if found and p.status = 'paid' and p.user_id is not null then
    insert into public.credit_transactions (user_id, type, amount, payment_id, op_key) values (p.user_id, 'purchase', p.credits, p.id, 'purchase:' || p.id);
  end if;
  select * into p from public.payments where id = p_id;
  return public.payment_json(p);
end $$;
create function public.api_payment(p_user uuid, p_id uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare p public.payments;
begin
  select * into p from public.payments where id = p_id and user_id = p_user;
  if not found then raise exception 'NOT_FOUND'; end if;
  return public.payment_and_link(p);
end $$;
create function public.api_payments(p_user uuid, p_cursor text default null) returns jsonb language plpgsql stable set search_path = '' as $$
declare j jsonb;
begin
  with page as (
    select public.sort_key(p.created_at, p.id) k, public.payment_json(p) item from public.payments p
    where p.user_id = p_user and p.link_id is not null and (p_cursor is null or public.sort_key(p.created_at, p.id) collate "C" < p_cursor)
    order by public.sort_key(p.created_at, p.id) collate "C" desc limit 51),
  shown as (select * from page order by k collate "C" desc limit 50)
  select jsonb_build_object('items', coalesce(jsonb_agg(item order by k collate "C" desc), '[]'),
    'nextCursor', case when (select count(*) from page) > 50 then min(k collate "C") end) into j from shown;
  return j;
end $$;

-- "unsettled" is for the API only: links to ask Razorpay about, so that a paid credit arrives even if the browser was closed
create or replace function public.api_account(p_user uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare j jsonb;
begin
  select jsonb_build_object('id', p.id, 'name', p.name, 'email', p.email, 'creditPricePaise', public.credit_price_paise(),
      'credits', (select jsonb_build_object('available', b.available, 'held', b.held) from public.credit_balance(p.id) b),
      'unsettled', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'linkId', x.link_id)), '[]') from (
        select y.id, y.link_id from public.payments y where y.user_id = p.id and y.status = 'pending' and y.link_id is not null
        order by y.created_at desc limit 3) x))
    into j from public.profiles p where p.id = p_user;
  if j is null then raise exception 'NOT_FOUND'; end if;
  return j;
end $$;
create or replace function public.api_credits(p_user uuid, p_cursor text default null) returns jsonb language plpgsql stable set search_path = '' as $$
declare j jsonb;
begin
  with page as (
    select public.sort_key(t.created_at, t.id) k, jsonb_build_object('id', t.id, 'type', t.type, 'amount', t.amount,
      'statementId', t.statement_id, 'paymentId', t.payment_id, 'createdAt', public.iso(t.created_at)) item
    from public.credit_transactions t
    where t.user_id = p_user and (p_cursor is null or public.sort_key(t.created_at, t.id) collate "C" < p_cursor)
    order by public.sort_key(t.created_at, t.id) collate "C" desc limit 51),
  shown as (select * from page order by k collate "C" desc limit 50)
  select jsonb_build_object('items', coalesce(jsonb_agg(item order by k collate "C" desc), '[]'),
    'nextCursor', case when (select count(*) from page) > 50 then min(k collate "C") end) into j from shown;
  return j;
end $$;

-- The worker: one statement at a time. One that went quiet for 5 minutes is tried once more, then fails.
create function public.take_job() returns jsonb language plpgsql set search_path = '' as $$
declare job public.jobs; dead public.jobs; s public.statements;
begin
  for dead in update public.jobs set status = 'failed', finished_at = now()
              where status = 'running' and attempts >= 2 and alive_at < now() - interval '5 minutes' returning * loop
    update public.statements set status = 'failed', error_code = 'SERVICE_UNAVAILABLE' where id = dead.statement_id;
    delete from public.sealed_passwords where statement_id = dead.statement_id;
  end loop;
  select * into job from public.jobs
  where status = 'queued' or (status = 'running' and attempts < 2 and alive_at < now() - interval '5 minutes')
  order by created_at limit 1 for update skip locked;
  if not found then return null; end if;
  update public.jobs set status = 'running', attempts = attempts + 1, started_at = now(), alive_at = now() where id = job.id returning * into job;
  update public.statements set status = 'reading' where id = job.statement_id returning * into s;
  return jsonb_build_object('job', job.id, 'attempt', job.attempts, 'statement', s.id, 'path', s.storage_path, 'fileName', s.file_name,
    'user', split_part(s.storage_path, '/', 1),
    'sealed', (select x.sealed from public.sealed_passwords x where x.statement_id = s.id),
    'aiPaiseToday', (select coalesce(sum(x.ai_paise), 0) from public.statements x where x.uploaded_at > now() - interval '24 hours'));
end $$;
-- "Still working", with the new stage if there is one. False: stop, the statement was deleted or someone else has it.
create function public.job_alive(p_job uuid, p_attempt integer, p_stage text default null) returns boolean language plpgsql set search_path = '' as $$
declare st uuid;
begin
  update public.jobs set alive_at = now() where id = p_job and attempts = p_attempt and status = 'running' returning statement_id into st;
  if not found then return false; end if;
  if p_stage in ('reading', 'learning_format', 'building_report') then
    update public.statements set status = p_stage where id = st;
  end if;
  return true;
end $$;
create function public.finish_job(p_job uuid, p_attempt integer, p_result jsonb) returns boolean language plpgsql set search_path = '' as $$
declare st uuid; r jsonb := p_result; to_be text := p_result ->> 'status'; code text := p_result ->> 'error';
begin
  update public.jobs set status = case when to_be = 'failed' then 'failed' else 'done' end, finished_at = now()
    where id = p_job and attempts = p_attempt and status = 'running' returning statement_id into st;
  if not found then return false; end if;
  delete from public.sealed_passwords where statement_id = st;
  if to_be = 'needs_password' then
    update public.statements set password_tries = password_tries + (code is not distinct from 'WRONG_PASSWORD')::integer where id = st;
    if (select password_tries from public.statements where id = st) >= 3 then to_be := 'failed'; code := 'TOO_MANY_PASSWORD_TRIES'; end if;
  elsif to_be not in ('ready', 'ready_check', 'ready_suspicious', 'failed') then raise exception 'unknown status';
  end if;
  if to_be like 'ready%' then
    if r ->> 'reportPath' is null or r -> 'report' is null then raise exception 'a ready statement needs its report'; end if;
    -- The uploaded file has done its work: it goes now, not after 24 hours
    insert into public.files_to_delete (storage_path) select storage_path from public.statements where id = st and storage_path is not null on conflict do nothing;
  end if;
  update public.statements set status = to_be, error_code = code, message = r ->> 'message',
    ai_paise = ai_paise + coalesce((r ->> 'aiPaise')::integer, 0),
    bank = r ->> 'bank', holder = r ->> 'holder', account_end = r ->> 'accountEnd',
    period_from = (r ->> 'periodFrom')::date, period_to = (r ->> 'periodTo')::date, entry_count = (r ->> 'entryCount')::integer,
    money_in = (r ->> 'moneyIn')::bigint, money_out = (r ->> 'moneyOut')::bigint,
    months = nullif(r -> 'months', 'null'), problem = nullif(r -> 'problem', 'null'), report = nullif(r -> 'report', 'null'),
    report_path = r ->> 'reportPath',
    report_removed_at = case when to_be like 'ready%' then now() + interval '30 days' end,
    storage_path = case when to_be like 'ready%' then null else storage_path end
  where id = st;
  return true;
end $$;
-- Runs every few minutes. Returns files to delete from storage; the worker says which are gone with files_deleted().
create function public.clean_up() returns jsonb language plpgsql set search_path = '' as $$
begin
  delete from public.statements where status = 'uploading' and uploaded_at < now() - interval '3 hours';
  update public.jobs j set status = 'failed', finished_at = now() from public.statements s
    where s.id = j.statement_id and j.status = 'queued' and s.file_removed_at <= now();
  delete from public.sealed_passwords x using public.statements s
    where s.id = x.statement_id and s.status = 'queued' and s.file_removed_at <= now();
  update public.statements set status = 'failed',
      error_code = case when status = 'needs_password' then 'UPLOAD_EXPIRED' else 'SERVICE_UNAVAILABLE' end
    where file_removed_at <= now() and status in ('needs_password', 'queued');
  with old as (select id, storage_path from public.statements where storage_path is not null and file_removed_at <= now()
                 and status in ('failed', 'removed') for update),
       gone as (update public.statements s set storage_path = null from old where s.id = old.id)
    insert into public.files_to_delete (storage_path) select storage_path from old on conflict do nothing;
  with old as (select id, report_path from public.statements where report_path is not null and report_removed_at <= now() for update),
       gone as (update public.statements s set status = 'removed', report_path = null, report = null, months = null, problem = null,
                  money_in = null, money_out = null, message = null, holder = null from old where s.id = old.id)
    insert into public.files_to_delete (storage_path) select report_path from old on conflict do nothing;
  delete from public.workspaces w where named_by_us and created_at < now() - interval '3 hours'
    and not exists (select 1 from public.statements s where s.workspace_id = w.id);
  return (select coalesce(jsonb_agg(storage_path), '[]') from (select storage_path from public.files_to_delete order by added_at limit 100) x);
end $$;
create function public.files_deleted(p_paths text[]) returns void language sql set search_path = '' as $$
  delete from public.files_to_delete where storage_path = any (p_paths)
$$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
