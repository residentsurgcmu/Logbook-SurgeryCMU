-- Install in the pilot project after provisioning the two Vault secrets. Store
-- the project's own https://<ref>.supabase.co/functions/v1/monthly-web-push
-- in rc_monthly_push_url and the matching Edge secret in rc_monthly_push_dispatch.
do $$
begin
  if not exists(select from vault.decrypted_secrets where name='rc_monthly_push_url')
    or not exists(select from vault.decrypted_secrets where name='rc_monthly_push_dispatch') then
    raise exception 'Configure the project-specific Push URL and dispatch secret first';
  end if;
end $$;
select cron.schedule('rc-monthly-web-push','* * * * *',$job$
  select private.rc_schedule_push(now());
  select net.http_post(url:=(select decrypted_secret from vault.decrypted_secrets where name='rc_monthly_push_url'),
    headers:=jsonb_build_object('Content-Type','application/json','x-rc-push-secret',
      (select decrypted_secret from vault.decrypted_secrets where name='rc_monthly_push_dispatch')),
    body:='{"action":"dispatch"}'::jsonb,timeout_milliseconds:=20000)
  where exists(select from private.rc_push_jobs where state='queued'
    or (state='sending' and attempted_at<now()-interval '10 minutes'));
$job$);
