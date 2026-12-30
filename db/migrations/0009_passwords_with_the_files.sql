-- Roshan, 29 Dec 2026: the website asks for a locked file's password when the file is chosen, and sends it when the files have arrived.
-- p_passwords: [{"fileId", "sealed"}]. Without it everything works as before, so the API can be updated later.
drop function public.api_report_uploaded(uuid, uuid);
create function public.api_report_uploaded(p_user uuid, p_id uuid, p_passwords jsonb default '[]') returns jsonb language plpgsql set search_path = '' as $$
begin
  perform 1 from public.profiles where id = p_user for update;  -- always the account first, then the report
  if (public.my_statement(p_user, p_id)).status = 'uploading' then  -- told twice: once
    if exists (select 1 from jsonb_array_elements(p_passwords) x
               where not exists (select 1 from public.statement_files f where f.statement_id = p_id and f.id = (x ->> 'fileId')::uuid)) then
      raise exception 'INVALID_INPUT' using detail = 'That file is not in this report.';
    end if;
    insert into public.sealed_passwords (file_id, sealed)
      select distinct on (x ->> 'fileId') (x ->> 'fileId')::uuid, x ->> 'sealed' from jsonb_array_elements(p_passwords) x
      on conflict (file_id) do update set sealed = excluded.sealed, added_at = now();
    perform public.queue_reading(p_user, p_id);
  end if;
  return public.statement_json(public.my_statement(p_user, p_id));
end $$;
revoke execute on function public.api_report_uploaded(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.api_report_uploaded(uuid, uuid, jsonb) to service_role;
