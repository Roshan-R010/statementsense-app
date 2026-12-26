-- Opening a real report failed with "unknown type of jsonb container": on Supabase a large (compressed) report breaks when its
-- whole row is handed from one function to another. The owner is still checked the same way; the report is read from the table.
create or replace function public.api_report(p_user uuid, p_id uuid) returns jsonb language plpgsql set search_path = '' as $$
declare s public.statements; j jsonb;
begin
  s := public.my_ready_report(p_user, p_id);  -- the owner's, ready and not removed; it also locks the row
  select x.report || jsonb_build_object('report', public.statement_json(x)) into j from public.statements x where x.id = s.id;
  return j;
end $$;
