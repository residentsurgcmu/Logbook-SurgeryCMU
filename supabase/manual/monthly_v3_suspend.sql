begin;
revoke execute on function public.rcst_open_logbook(uuid,integer), public.rc_monthly_office(date,jsonb) from authenticated;
commit;
