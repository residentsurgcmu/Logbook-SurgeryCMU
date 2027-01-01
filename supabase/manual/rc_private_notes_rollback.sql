-- Revert the client first. Keep private data and request IDs sealed for reinstall.
begin;
set local lock_timeout = '3s';
drop function if exists public.publish_resident_conference_note(uuid,date,text,uuid,uuid);
drop function if exists public.save_resident_private_note(uuid,date,text,integer,uuid);
drop function if exists public.get_resident_private_note(uuid,date,uuid);
drop function if exists private.resident_note_actor(uuid,date,uuid);
notify pgrst, 'reload schema';
commit;
