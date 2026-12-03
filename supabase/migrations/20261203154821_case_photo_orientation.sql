alter table public.resident_case_media
  add column rotation_deg smallint not null default 0
  check (rotation_deg in (0, 90, 180, 270));

create function public.rotate_resident_case_media(p_media_id uuid, p_expected integer, p_rotation integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.resident_user_roles where user_id = auth.uid() for share;
  update public.resident_case_media m set rotation_deg = p_rotation
    where m.id = p_media_id and m.deleted_at is null and m.rotation_deg = p_expected
      and p_rotation in (0, 90, 180, 270)
      and (select private.resident_case_member())
      and (m.created_by = auth.uid() or (select private.resident_role_is('admin')))
      and exists (select 1 from public.resident_admission_cases c where c.id = m.case_id and c.deleted_at is null);
  if not found then raise exception 'Image unavailable, changed or cannot be edited'; end if;
end;
$$;
revoke all on function public.rotate_resident_case_media(uuid,integer,integer) from public, anon, authenticator, service_role;
grant execute on function public.rotate_resident_case_media(uuid,integer,integer) to authenticated;
