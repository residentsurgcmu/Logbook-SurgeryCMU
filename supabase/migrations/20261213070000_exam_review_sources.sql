-- Keep the existing admin check and ACL. Return only comparison metadata for committed imports.
create or replace function public.rc04_admin_get_revision(p_exam_id uuid, p_revision_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t jsonb;
begin
  perform private.rc04_require_admin();
  v_t := public.rc04_get_import_template(p_exam_id, p_revision_id);
  return v_t
    || jsonb_build_object('validation', private.rc04_validation(p_revision_id),
         'reviewed', (select checked_version = version from public.rc04_exam_revisions where id = p_revision_id),
         'review_sources', (select coalesce(jsonb_agg(jsonb_build_object(
             'version', b.after_version, 'hash', b.file_hash,
             'rows', i.file_evidence->'confirmed_rows', 'ugi', i.file_evidence->'ugi1_mpl_by_pgy',
             'summary', i.file_evidence->'r4_summary') order by b.after_version), '[]'::jsonb)
           from public.rc04_import_batches b
           join public.rc04_import_previews i on i.id=b.preview_id and i.revision_id=b.revision_id
           where b.exam_id=p_exam_id and b.revision_id=p_revision_id and b.file_hash ~ '^[0-9a-f]{64}$'),
         'overall', (select coalesce(jsonb_object_agg(p.resident_id::text, private.rc04_overall(p_revision_id, p.resident_id)), '{}'::jsonb)
                       from public.rc04_revision_participants p where p.revision_id = p_revision_id));
end;
$$;
