-- Roshan, 31 Dec 2026: three files that are no bank statement (a letter, a scan, a harmful file) stop a person's uploads for an hour,
-- six within a day for a day. A right statement starts the count again. The credit of each comes back as before.
-- The API and the report maker that run now keep working with this: they never say these three error codes.

create table public.wrong_files (
  user_id      uuid primary key references public.profiles (id) on delete cascade,
  count        integer not null,
  last_at      timestamptz not null,
  paused_until timestamptz not null default '-infinity'
);
alter table public.wrong_files enable row level security;
revoke all on public.wrong_files from public, anon, authenticated;
grant select, insert, update, delete on public.wrong_files to service_role;

create function public.owner_of(p_statement uuid) returns uuid language sql stable set search_path = '' as $$
  select w.owner_id from public.statements s join public.workspaces w on w.id = s.workspace_id where s.id = p_statement
$$;

create function public.wrong_file(p_user uuid) returns void language plpgsql set search_path = '' as $$
begin
  insert into public.wrong_files as x (user_id, count, last_at) values (p_user, 1, now())
  on conflict (user_id) do update set count = case when x.last_at < now() - interval '24 hours' then 1 else x.count + 1 end, last_at = now()
    where x.paused_until <= now();  -- those already waiting when the pause began do not make it longer
  update public.wrong_files set paused_until = now() + case when count >= 6 then interval '24 hours' else interval '1 hour' end
    where user_id = p_user and paused_until <= now() and last_at = now() and (count = 3 or count >= 6);
end $$;

create function public.uploads_not_paused(p_user uuid) returns void language plpgsql set search_path = '' as $$
declare minutes integer;
begin
  select ceil(extract(epoch from paused_until - now()) / 60) into minutes from public.wrong_files where user_id = p_user and paused_until > now();
  if found then
    raise exception 'UPLOADS_PAUSED' using detail = 'Uploads are paused: too many files that were not bank statements. Try again in '
      || case when minutes > 60 then ceil(minutes / 60.0) || ' hours.' when minutes > 1 then minutes || ' minutes.' else 'a minute.' end;
  end if;
end $$;

create or replace function public.can_read_one_more(p_user uuid) returns void language plpgsql set search_path = '' as $$
begin
  perform 1 from public.profiles where id = p_user for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  perform public.uploads_not_paused(p_user);
  perform public.nothing_in_progress(p_user);
  if (select available from public.credit_balance(p_user)) < 1 then raise exception 'INSUFFICIENT_CREDITS'; end if;
  -- Counted in the credit history, which stays when a statement is deleted: each reading can cost us money
  if (select count(*) from public.credit_transactions where user_id = p_user and type = 'hold'
      and created_at > now() - interval '24 hours') >= 30 then raise exception 'RATE_LIMITED'; end if;
end $$;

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
    report_removed_at = case when to_be like 'ready%' then now() + interval '180 days' end
  where id = st;
  if to_be = 'failed' and code in ('NOT_A_STATEMENT', 'SCAN_NOT_SUPPORTED', 'FILE_NOT_SAFE') then perform public.wrong_file(public.owner_of(st));
  elsif to_be like 'ready%' then delete from public.wrong_files where user_id = public.owner_of(st);
  end if;
  return true;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
