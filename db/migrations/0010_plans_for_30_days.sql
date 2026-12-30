-- Roshan, 30 Dec 2026: a single report for Rs 39, or a plan of 20, 50 or 100 reports. Everything bought ends after 30 days,
-- also a single report. New accounts get no free report for now. Credits we gave ourselves, also those from before today, never end.
-- Bought credits belong to a lot, which has the day they end: one lot for the person's plan, and one for each single report,
-- so that a single report never makes a plan longer. Credits without a lot never end.

-- The only place that sets a price. contracts/v2/types.ts (PLANS) shows the same numbers; a test compares them
create function public.offer(p_plan text, out reports integer, out amount_paise integer, out days integer)
language sql immutable set search_path = '' as $$
  select v.reports, v.amount_paise, v.days from (values
    ('single',     1,   3900, 30),
    ('starter',   20,  69900, 30),
    ('pro',       50, 149900, 30),
    ('business', 100, 249900, 30)) v (plan, reports, amount_paise, days) where v.plan = p_plan
$$;

alter table public.payments add column plan text not null default 'single' check (plan in ('single', 'starter', 'pro', 'business'));
alter table public.payments alter column plan drop default;

create table public.credit_lots (
  id      uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  plan    text not null check (plan in ('single', 'starter', 'pro', 'business')),
  ends_at timestamptz not null
);
create index on public.credit_lots (user_id);
create unique index one_plan on public.credit_lots (user_id) where plan <> 'single';
alter table public.credit_lots enable row level security;
revoke all on public.credit_lots from public, anon, authenticated;
grant select, insert, update on public.credit_lots to service_role;

alter table public.credit_transactions add column lot uuid;
alter table public.credit_transactions drop constraint credit_transactions_type_check, drop constraint credit_transactions_check;
alter table public.credit_transactions add constraint credit_transactions_type_check
  check (type in ('purchase', 'grant', 'hold', 'release', 'charge', 'refund', 'expire'));
alter table public.credit_transactions add constraint credit_transactions_check
  check (case when type = 'charge' then amount = 0 when type in ('hold', 'refund', 'expire') then amount < 0 else amount > 0 end);

-- How many credits a new account gets. A new layout can cost us money to read, so none for now. To give one again: change this to 1
create function public.free_credits() returns integer language sql immutable set search_path = '' as $$ select 0 $$;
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
  return new;
end $$;

-- What is left of a lot that has not ended
create function public.lot_left(p_lot uuid) returns integer language sql stable set search_path = '' as $$
  select coalesce(sum(t.amount), 0)::integer from public.credit_transactions t join public.credit_lots l on l.id = t.lot
  where t.lot = p_lot and l.ends_at > now()
$$;
create or replace function public.credit_balance(p_user uuid, out available integer, out held integer)
language sql stable set search_path = '' as $$
  select coalesce(sum(t.amount) filter (where t.lot is null or l.ends_at > now()), 0)::integer,
         coalesce(-sum(t.amount) filter (where t.type = 'hold' and not exists (select 1 from public.credit_transactions s
           where s.op_key in ('charge:' || substr(t.op_key, 6), 'release:' || substr(t.op_key, 6)))), 0)::integer
  from public.credit_transactions t left join public.credit_lots l on l.id = t.lot where t.user_id = p_user
$$;

-- What ends first is used first, credits that never end last
create or replace function public.queue_reading(p_user uuid, p_id uuid) returns void language plpgsql set search_path = '' as $$
declare n integer; from_lot uuid;
begin
  perform public.can_read_one_more(p_user);
  select l.id into from_lot from public.credit_lots l where l.user_id = p_user and public.lot_left(l.id) > 0 order by l.ends_at, l.id limit 1;
  update public.statements set status = 'queued', error_code = null, hold_no = hold_no + 1 where id = p_id returning hold_no into n;
  insert into public.credit_transactions (user_id, type, amount, statement_id, op_key, lot)
  values (p_user, 'hold', -1, p_id, 'hold:' || p_id || ':' || n, from_lot);
  insert into public.jobs (statement_id) values (p_id);
end $$;

-- A credit whose 30 days ended meanwhile comes back as one that never ends: the failure was not the person's
create or replace function public.settle_credit(p_statement uuid, p_charge boolean) returns void language plpgsql set search_path = '' as $$
declare h public.credit_transactions; k text;
begin
  select * into h from public.credit_transactions where statement_id = p_statement and type = 'hold'
    order by split_part(op_key, ':', 3)::integer desc limit 1 for update;
  if not found then return; end if;
  k := substr(h.op_key, 6);
  if exists (select 1 from public.credit_transactions where op_key in ('charge:' || k, 'release:' || k)) then return; end if;
  insert into public.credit_transactions (user_id, type, amount, statement_id, op_key, lot)
  values (h.user_id, case when p_charge then 'charge' else 'release' end, case when p_charge then 0 else 1 end, p_statement,
          case when p_charge then 'charge:' else 'release:' end || k,
          case when p_charge or exists (select 1 from public.credit_lots l where l.id = h.lot and l.ends_at > now()) then h.lot end);
end $$;

create or replace function public.payment_json(p public.payments) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'plan', p.plan, 'credits', p.credits, 'amountPaise', p.amount_paise, 'status', p.status,
    'createdAt', public.iso(p.created_at))
$$;
drop function public.api_start_payment(uuid, integer, text);
create function public.api_start_payment(p_user uuid, p_plan text, p_request_key text) returns jsonb language plpgsql set search_path = '' as $$
declare p public.payments; o record;
begin
  perform 1 from public.profiles where id = p_user for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into p from public.payments where user_id = p_user and request_key = p_request_key;
  if not found then
    select * into o from public.offer(p_plan);
    if o.reports is null then raise exception 'INVALID_INPUT' using detail = 'Choose one of the plans.'; end if;
    if (select count(*) from public.payments where user_id = p_user and created_at > now() - interval '1 hour') >= 20 then
      raise exception 'RATE_LIMITED' using detail = 'Too many payments were started. Try again in an hour.';
    end if;
    insert into public.payments (user_id, plan, credits, amount_paise, request_key)
    values (p_user, p_plan, o.reports, o.amount_paise, p_request_key) returning * into p;
  end if;
  return public.payment_and_link(p);
end $$;
drop function public.credit_price_paise();

-- Adds the credits once, however often it is told. Money that arrives after a link ended still counts.
-- A plan bought while one runs: its unused credits move into the new 30 days.
create or replace function public.settle_payment(p_id uuid, p_status text) returns jsonb language plpgsql set search_path = '' as $$
declare p public.payments; l public.credit_lots; ends timestamptz; unused integer;
begin
  perform 1 from public.profiles where id = (select user_id from public.payments where id = p_id) for update;  -- the account first
  update public.payments set status = p_status, settled_at = now()
    where id = p_id and (status = 'pending' and p_status in ('paid', 'failed', 'cancelled') or status = 'cancelled' and p_status = 'paid') returning * into p;
  if found and p.status = 'paid' and p.user_id is not null then
    ends := now() + make_interval(days => (public.offer(p.plan)).days);
    if p.plan <> 'single' then
      select * into l from public.credit_lots where user_id = p.user_id and plan <> 'single';
    end if;
    if l.id is null then
      insert into public.credit_lots (user_id, plan, ends_at) values (p.user_id, p.plan, ends) returning * into l;
    else
      select coalesce(sum(amount), 0) into unused from public.credit_transactions where lot = l.id;
      -- Measured when they pressed Pay: we may hear of the payment later, and that must not cost them anything
      if unused > 0 and l.ends_at <= p.created_at then
        insert into public.credit_transactions (user_id, type, amount, op_key, lot) values (p.user_id, 'expire', -unused, 'expire:' || p.id, l.id);
      end if;
      update public.credit_lots set plan = p.plan, ends_at = ends where id = l.id;
    end if;
    insert into public.credit_transactions (user_id, type, amount, payment_id, op_key, lot)
    values (p.user_id, 'purchase', p.credits, p.id, 'purchase:' || p.id, l.id);
  end if;
  select * into p from public.payments where id = p_id;
  return public.payment_json(p);
end $$;

create or replace function public.api_account(p_user uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare j jsonb;
begin
  select jsonb_build_object('id', p.id, 'name', p.name, 'email', p.email,
      'credits', (select jsonb_build_object('available', b.available, 'held', b.held) from public.credit_balance(p.id) b),
      'plan', (select jsonb_build_object('id', l.plan, 'left', public.lot_left(l.id), 'endsAt', public.iso(l.ends_at))
        from public.credit_lots l where l.user_id = p.id and l.plan <> 'single' and l.ends_at > now()),
      'singles', (select case when count(*) > 0 then jsonb_build_object('left', count(*), 'endsAt', public.iso(min(l.ends_at))) end
        from public.credit_lots l where l.user_id = p.id and l.plan = 'single' and public.lot_left(l.id) > 0),
      'unsettled', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'linkId', x.link_id)), '[]') from (
        select y.id, y.link_id from public.payments y where y.user_id = p.id and y.status = 'pending' and y.link_id is not null
        order by y.created_at desc limit 3) x))
    into j from public.profiles p where p.id = p_user;
  if j is null then raise exception 'NOT_FOUND'; end if;
  return j;
end $$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;
