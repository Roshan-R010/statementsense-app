-- Roshan, 27 Dec 2026: reports are kept for 180 days, not 30. Uploaded statements still go as soon as the report is ready.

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
  return true;
end $$;

-- The reports that are there now: 180 days from the day they were made
update public.statements set report_removed_at = report_removed_at + interval '150 days'
  where status like 'ready%' and report_path is not null and report_removed_at > now();
