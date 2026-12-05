begin;

-- Unknown age is SQL NULL. The existing 0–120 check still applies to known ages.
alter table public.resident_admission_cases alter column age_years drop not null;

-- Distinguish an explicitly unknown age from a client that forgot the field.
create or replace function public.rc_hn_pilot_create_case(
  p_operation text, p_case_id uuid default null, p_fields jsonb default null,
  p_key_id text default null, p_ciphertext text default null
) returns jsonb language sql security invoker set search_path = ''
return rc_hn_prod_private.create_case(
  p_operation, p_case_id,
  case when p_operation = 'save' and not (p_fields ? 'age_years') then null else p_fields end,
  p_key_id, p_ciphertext
);

commit;
