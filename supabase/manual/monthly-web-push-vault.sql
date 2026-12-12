-- Optional production configuration for the Resident CMU project when the
-- worker uses Vault instead of the RC_PUSH_* environment secrets. Run as
-- postgres in the matching project only. No signing material in cron text.
begin;
do $$
declare
  endpoint constant text := 'https://dyiiivcyoatgmkmvgcnt.supabase.co/functions/v1/monthly-web-push';
begin
  if not exists(select from vault.secrets where name='rc_monthly_push_url') then
    perform vault.create_secret(endpoint, 'rc_monthly_push_url');
  elsif not exists(select from vault.decrypted_secrets where name='rc_monthly_push_url' and decrypted_secret=endpoint) then
    raise exception 'Unexpected worker destination';
  end if;
  if not exists(select from vault.secrets where name='rc_monthly_push_dispatch') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'), 'rc_monthly_push_dispatch');
  end if;
end $$;

-- Only a service-role call with the matching dispatcher secret can bootstrap
-- or retrieve the key. Serialize the first two calls so concurrent workers
-- keep the original pair and never replace it during an ordinary deployment.
create or replace function private.rc_push_signing_config(p_dispatch text, p_init jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  keys jsonb;
begin
  if p_dispatch is null or p_dispatch !~ '^[0-9a-f]{64}$' or not exists(
    select from vault.decrypted_secrets where name='rc_monthly_push_dispatch'
      and extensions.digest(decrypted_secret,'sha256')=extensions.digest(p_dispatch,'sha256')
  ) then return null; end if;
  if p_init is not null then
    perform pg_advisory_xact_lock(hashtextextended('rc_monthly_push_vapid',0));
  end if;
  select decrypted_secret::jsonb into keys from vault.decrypted_secrets where name='rc_monthly_push_vapid';
  if keys is not null then return keys; end if;
  if p_init is null then return '{"initialize":true}'::jsonb; end if;
  if coalesce(p_init->>'publicKey','') !~ '^B[A-Za-z0-9_-]{86}$'
      or coalesce(p_init->>'privateKey','') !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'Invalid Push configuration';
  end if;
  keys := jsonb_build_object('publicKey',p_init->>'publicKey','privateKey',p_init->>'privateKey');
  perform vault.create_secret(keys::text,'rc_monthly_push_vapid');
  return keys;
end $$;
revoke all on function private.rc_push_signing_config(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.rc_push_signing_config(text,jsonb) to service_role;
create or replace function public.rc_push_signing_config(p_dispatch text, p_init jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.rc_push_signing_config(p_dispatch,p_init);
$$;
revoke all on function public.rc_push_signing_config(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rc_push_signing_config(text,jsonb) to service_role;
notify pgrst, 'reload schema';
commit;
