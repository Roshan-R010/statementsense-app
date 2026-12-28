-- One credit costs Rs 49, not Rs 50. Payments keep the amount they were started with.
create or replace function public.credit_price_paise() returns integer language sql immutable set search_path = '' as $$ select 4900 $$;
