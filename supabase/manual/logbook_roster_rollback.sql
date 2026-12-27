-- Restore previous client first. Removes only this release's private copy.
begin;
drop function public.rc_my_logbook_roster();
drop table private.rc_logbook_roster;
commit;
