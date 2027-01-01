-- Roshan, 1 Jan 2027: the numbers for the owner's page (/stats). Counted for each day in India, without a name, a file or an account,
-- so they stay right when a report or a whole account is deleted. Claude's limit of the day counts here too.
-- The API and the report maker that run now keep working with this.

create table public.numbers (
  day  date not null,
  kind text not null,  -- report, reason, bank made, bank failed, claude paise, fix, sign-up, sign-in
  name text not null,
  n    bigint not null,
  primary key (day, kind, name)
);
create table public.told (  -- the newest word of the programs on our server: the bot's numbers, the report maker's limit
  name  text primary key check (name in ('bot', 'worker')),
  value jsonb not null,
  at    timestamptz not null default now()
);
alter table public.numbers enable row level security;
alter table public.told enable row level security;
revoke all on public.numbers, public.told from public, anon, authenticated;
grant select, insert, update on public.numbers, public.told to service_role;
alter table public.profiles add column last_seen_at timestamptz, add column last_sign_in_at timestamptz;

create function public.india_day(t timestamptz default now()) returns date language sql stable set search_path = '' as $$ select (t at time zone 'Asia/Kolkata')::date $$;
create function public.count_up(p_kind text, p_name text, p_n bigint default 1) returns void language sql set search_path = '' as $$
  insert into public.numbers as x (day, kind, name, n) values (public.india_day(), p_kind, p_name, p_n)
  on conflict (day, kind, name) do update set n = x.n + excluded.n
$$;
create function public.claude_spent(p_paise bigint) returns void language plpgsql set search_path = '' as $$
begin
  if p_paise > 0 then perform public.count_up('claude paise', '', p_paise); end if;
end $$;
create function public.claude_paise_today() returns bigint language sql stable set search_path = '' as $$
  select coalesce(sum(n), 0)::bigint from public.numbers where day = public.india_day() and kind = 'claude paise'
$$;

-- What happened before today, as far as it was not deleted
insert into public.numbers (day, kind, name, n)
  select public.india_day(created_at), 'sign-up', '', count(*) from public.profiles group by 1
  union all select public.india_day(uploaded_at), 'report', status, count(*) from public.statements where status like 'ready%' or status = 'failed' group by 1, 3
  union all select public.india_day(uploaded_at), 'reason', coalesce(error_code, 'SERVICE_UNAVAILABLE'), count(*) from public.statements where status = 'failed' group by 1, 3
  union all select public.india_day(uploaded_at), 'bank made', left(bank, 60), count(*) from public.statements where status like 'ready%' and bank <> '' group by 1, 3
  union all select public.india_day(uploaded_at), 'claude paise', '', sum(ai_paise) from public.statements group by 1 having sum(ai_paise) > 0;

create or replace function public.new_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email, name) values (new.id, coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 100));
  if public.free_credits() > 0 then
    insert into public.welcomed values (encode(sha256(convert_to(public.plain_email(coalesce(new.email, new.id::text)), 'UTF8')), 'hex'))
      on conflict do nothing;
    if found then
      insert into public.credit_transactions (user_id, type, amount, op_key) values (new.id, 'grant', public.free_credits(), 'welcome:' || new.id);
    end if;
  end if;
  perform public.count_up('sign-up', '');
  return new;
end $$;

create or replace function public.take_job() returns jsonb language plpgsql set search_path = '' as $$
declare job public.jobs; dead public.jobs;
begin
  for dead in update public.jobs set status = 'failed', finished_at = now()
              where status = 'running' and attempts >= 2 and alive_at < now() - interval '5 minutes' returning * loop
    update public.statements set status = 'failed', error_code = 'SERVICE_UNAVAILABLE' where id = dead.statement_id;
    perform public.count_up('report', 'failed'); perform public.count_up('reason', 'SERVICE_UNAVAILABLE');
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
    'aiPaiseToday', public.claude_paise_today());
end $$;

create or replace function public.finish_job(p_job uuid, p_attempt integer, p_result jsonb) returns boolean language plpgsql set search_path = '' as $$
declare st uuid; r jsonb := p_result; to_be text := p_result ->> 'status'; code text := p_result ->> 'error'; who text;
begin
  update public.jobs set status = case when to_be = 'failed' then 'failed' else 'done' end, finished_at = now()
    where id = p_job and attempts = p_attempt and status = 'running' returning statement_id into st;
  if not found then
    -- Deleted while it was read: Claude was paid all the same. Told a second time: counted already
    if not exists (select 1 from public.jobs where id = p_job) then perform public.claude_spent((r ->> 'aiPaise')::bigint); end if;
    return false;
  end if;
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
  perform public.claude_spent((r ->> 'aiPaise')::bigint);
  if r ->> 'selfFix' in ('claude', 'saved', 'failed') then perform public.count_up('fix', r ->> 'selfFix'); end if;
  if to_be <> 'needs_password' then
    perform public.count_up('report', to_be);
    if to_be = 'failed' then perform public.count_up('reason', coalesce(code, 'SERVICE_UNAVAILABLE')); end if;
    who := left(btrim(coalesce(r ->> 'bank', r ->> 'failedBank', '')), 60);
    if who <> '' then perform public.count_up(case when to_be = 'failed' then 'bank failed' else 'bank made' end, who); end if;
  end if;
  return true;
end $$;

-- Someone opened the website. They stay signed in, so a visit is not a sign-in
create function public.seen(p_user uuid, p_signed_in timestamptz) returns void language plpgsql set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = p_user for update;
  if not found then return; end if;
  if p_signed_in > coalesce(p.last_sign_in_at, now() - interval '1 hour') then perform public.count_up('sign-in', ''); end if;
  if p_signed_in is distinct from p.last_sign_in_at or coalesce(p.last_seen_at < now() - interval '5 minutes', true) then
    update public.profiles set last_seen_at = now(), last_sign_in_at = coalesce(p_signed_in, last_sign_in_at) where id = p_user;
  end if;
end $$;

create function public.tell(p_name text, p_value jsonb) returns void language plpgsql set search_path = '' as $$
begin
  if p_name not in ('bot', 'worker') or jsonb_typeof(p_value) is distinct from 'object' or length(p_value::text) > 500000 then raise exception 'INVALID_INPUT'; end if;
  insert into public.told values (p_name, p_value, now()) on conflict (name) do update set value = excluded.value, at = excluded.at;
end $$;

-- p_days: 1 is today, null is everything. The API lets only the owner ask
create function public.stats_web(p_days integer default null) returns jsonb language plpgsql stable set search_path = '' as $$
declare since date := public.india_day() - (p_days - 1); shown integer := least(greatest(coalesce(p_days, 90), 7), 90);
begin
  if p_days not between 1 and 366 then raise exception 'INVALID_INPUT'; end if;
  since := coalesce(since, '2026-01-01');
  return (with x as (select * from public.numbers where day >= since),
    paid as (select * from public.payments where status = 'paid' and public.india_day(settled_at) >= since)
  select jsonb_build_object('at', public.iso(now()),
    'reports', (select jsonb_build_object('made', coalesce(sum(n) filter (where name like 'ready%'), 0), 'check', coalesce(sum(n) filter (where name = 'ready_check'), 0),
      'suspicious', coalesce(sum(n) filter (where name = 'ready_suspicious'), 0), 'failed', coalesce(sum(n) filter (where name = 'failed'), 0)) from x where kind = 'report'),
    'reasons', (select coalesce(jsonb_agg(jsonb_build_object('name', r.name, 'count', r.c) order by r.c desc, r.name), '[]')
      from (select name, sum(n) c from x where kind = 'reason' group by name) r),
    'banks', (select coalesce(jsonb_agg(jsonb_build_object('name', b.name, 'made', b.made, 'failed', b.failed) order by b.made + b.failed desc, b.name), '[]')
      from (select name, coalesce(sum(n) filter (where kind = 'bank made'), 0) made, coalesce(sum(n) filter (where kind = 'bank failed'), 0) failed
            from x where kind in ('bank made', 'bank failed') group by name order by sum(n) desc, name limit 50) b),
    'days', (select jsonb_agg(jsonb_build_object('day', d.day::date, 'made', d.made, 'failed', d.failed) order by d.day) from (
      select g.day, coalesce(sum(n) filter (where name like 'ready%'), 0) made, coalesce(sum(n) filter (where name = 'failed'), 0) failed
      from generate_series(public.india_day() - (shown - 1), public.india_day(), interval '1 day') g (day)
      left join public.numbers y on y.day = g.day::date and y.kind = 'report' group by g.day) d),
    'people', jsonb_build_object('signUps', (select coalesce(sum(n), 0) from x where kind = 'sign-up'), 'signIns', (select coalesce(sum(n), 0) from x where kind = 'sign-in'),
      'active', (select count(*) from public.profiles where public.india_day(last_seen_at) >= since)),
    'money', jsonb_build_object('paise', (select coalesce(sum(amount_paise), 0) from paid),
      'plans', (select coalesce(jsonb_agg(jsonb_build_object('plan', m.plan, 'payments', m.c, 'paise', m.p) order by m.p desc, m.plan), '[]')
        from (select plan, count(*) c, sum(amount_paise) p from paid group by plan) m)),
    'claude', jsonb_build_object('paise', (select coalesce(sum(n), 0) from x where kind = 'claude paise'), 'todayPaise', public.claude_paise_today(),
      'limitPaise', (select value -> 'limitPaise' from public.told where name = 'worker')),
    'fixes', (select jsonb_build_object('claude', coalesce(sum(n) filter (where name = 'claude'), 0), 'saved', coalesce(sum(n) filter (where name = 'saved'), 0),
      'failed', coalesce(sum(n) filter (where name = 'failed'), 0)) from x where kind = 'fix'),
    'workerAt', (select public.iso(at) from public.told where name = 'worker'),
    'customers', (select coalesce(jsonb_agg(jsonb_build_object('who', c.email, 'plan', c.plan, 'left', (public.credit_balance(c.id)).available,
        'reports', (select count(*) from public.credit_transactions t where t.user_id = c.id and t.type = 'charge'),
        'paidPaise', (select coalesce(sum(amount_paise), 0) from public.payments y where y.user_id = c.id and y.status = 'paid'),
        'lastAt', public.iso(c.last_seen_at)) order by c.last_seen_at desc nulls last, c.created_at desc), '[]')
      from (select p.*, (select l.plan from public.credit_lots l where l.user_id = p.id and l.ends_at > now() and public.lot_left(l.id) > 0 order by l.plan = 'single' limit 1) plan
            from public.profiles p order by p.last_seen_at desc nulls last, p.created_at desc limit 500) c)));
end $$;
-- Null: the bot has not told its numbers yet
create function public.stats_bot(p_days integer default null) returns jsonb language sql stable set search_path = '' as $$
  select (value -> 'periods' -> coalesce(p_days::text, 'all')) || jsonb_build_object('customers', value -> 'customers', 'at', public.iso(at)) from public.told where name = 'bot'
$$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
