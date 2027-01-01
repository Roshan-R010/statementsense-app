-- Roshan, 1 Jan 2027: several single reports can be bought in one payment, each for Rs 39. They end together after their 30 days.
-- The API that runs now keeps working with this: without p_count it buys one.

alter table public.payments drop constraint payments_credits_check,
  add constraint payments_credits_check check (credits between 1 and 1000);

drop function public.api_start_payment(uuid, text, text);
create function public.api_start_payment(p_user uuid, p_plan text, p_request_key text, p_count integer default 1) returns jsonb language plpgsql set search_path = '' as $$
declare p public.payments; o record;
begin
  perform 1 from public.profiles where id = p_user for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  select * into p from public.payments where user_id = p_user and request_key = p_request_key;
  if not found then
    select * into o from public.offer(p_plan);
    if o.reports is null then raise exception 'INVALID_INPUT' using detail = 'Choose one of the plans.'; end if;
    if p_count is null or p_count < 1 or p_count > (case when p_plan = 'single' then 1000 else 1 end) then
      raise exception 'INVALID_INPUT' using detail = case when p_plan = 'single' then 'Choose 1 to 1,000 reports.' else 'Buy one plan at a time.' end;
    end if;
    if (select count(*) from public.payments where user_id = p_user and created_at > now() - interval '1 hour') >= 20 then
      raise exception 'RATE_LIMITED' using detail = 'Too many payments were started. Try again in an hour.';
    end if;
    insert into public.payments (user_id, plan, credits, amount_paise, request_key)
    values (p_user, p_plan, o.reports * p_count, o.amount_paise * p_count, p_request_key) returning * into p;
  end if;
  return public.payment_and_link(p);
end $$;

-- "singles" counted the payments, which was the same as the reports while each had one
create or replace function public.api_account(p_user uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare j jsonb;
begin
  select jsonb_build_object('id', p.id, 'name', p.name, 'email', p.email,
      'credits', (select jsonb_build_object('available', b.available, 'held', b.held) from public.credit_balance(p.id) b),
      'plan', (select jsonb_build_object('id', l.plan, 'left', public.lot_left(l.id), 'endsAt', public.iso(l.ends_at))
        from public.credit_lots l where l.user_id = p.id and l.plan <> 'single' and l.ends_at > now()),
      'singles', (select case when count(*) > 0 then jsonb_build_object('left', sum(public.lot_left(l.id)), 'endsAt', public.iso(min(l.ends_at))) end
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
