create or replace function public.hold_resident_seat(p_session_id uuid, p_seat_code text)
returns timestamptz language plpgsql security definer set search_path = public, private, auth as $$
#variable_conflict use_column
declare
  c record;
  v_exp timestamptz;
begin
  select * into c from private.resident_seat_context(p_session_id, 'live');
  if c.role not in ('resident','staff') then raise exception 'Active Resident or Staff account required'; end if;
  if not exists (select 1 from public.resident_round_attendance a where a.session_id = p_session_id and a.user_id = c.user_id) then
    raise exception 'Scan the room QR before choosing a seat';
  end if;
  if not exists (select 1 from public.resident_room_seats s where s.layout_id = c.layout_id and s.seat_code = p_seat_code) then
    raise exception 'Seat does not exist';
  end if;
  if c.role = 'resident' and exists (
    select 1 from public.resident_room_seats s
    where s.layout_id = c.layout_id and s.seat_code = p_seat_code and s.zone in ('H', 'S')
  ) then
    raise exception 'Reserved staff seat';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_session_id::text || ':' || p_seat_code, 0));
  delete from public.resident_seat_holds h where h.session_id = p_session_id and h.expires_at <= c.now_ts;
  if exists (select 1 from public.resident_seat_assignments a where a.session_id = p_session_id and a.seat_code = p_seat_code and a.released_at is null)
     or exists (select 1 from public.resident_seat_holds h where h.session_id = p_session_id and h.seat_code = p_seat_code and h.user_id <> c.user_id) then
    raise exception 'Seat is not available';
  end if;
  delete from public.resident_seat_holds h where h.session_id = p_session_id and h.user_id = c.user_id;
  insert into public.resident_seat_holds(session_id, seat_code, user_id, expires_at)
  values (p_session_id, p_seat_code, c.user_id, c.now_ts + interval '60 seconds')
  returning expires_at into v_exp;
  perform private.resident_seat_log(p_session_id, c.user_id, c.user_id, 'hold', p_seat_code, '{}'::jsonb);
  return v_exp;
end;
$$;
revoke all on function public.hold_resident_seat(uuid, text) from public, anon;
grant execute on function public.hold_resident_seat(uuid, text) to authenticated;

create or replace function public.confirm_resident_seat(p_session_id uuid, p_seat_code text)
returns void language plpgsql security definer set search_path = public, private, auth as $$
#variable_conflict use_column
declare
  c record;
  v_old text;
begin
  select * into c from private.resident_seat_context(p_session_id, 'live');
  if c.role not in ('resident','staff') then raise exception 'Active Resident or Staff account required'; end if;
  if not exists (select 1 from public.resident_round_attendance a where a.session_id = p_session_id and a.user_id = c.user_id) then
    raise exception 'Scan the room QR before choosing a seat';
  end if;
  if c.role = 'resident' and exists (
    select 1 from public.resident_room_seats s
    where s.layout_id = c.layout_id and s.seat_code = p_seat_code and s.zone in ('H', 'S')
  ) then
    raise exception 'Reserved staff seat';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_session_id::text || ':' || p_seat_code, 0));
  delete from public.resident_seat_holds h where h.session_id = p_session_id and h.expires_at <= c.now_ts;
  if not exists (select 1 from public.resident_seat_holds h where h.session_id = p_session_id and h.seat_code = p_seat_code and h.user_id = c.user_id) then
    raise exception 'Seat hold expired. Choose the seat again';
  end if;
  if exists (select 1 from public.resident_seat_assignments a where a.session_id = p_session_id and a.seat_code = p_seat_code and a.released_at is null) then
    raise exception 'Seat is not available';
  end if;
  begin
    update public.resident_seat_assignments a set released_at = c.now_ts, release_reason = 'moved'
    where a.session_id = p_session_id and a.user_id = c.user_id and a.released_at is null
    returning a.seat_code into v_old;
    insert into public.resident_seat_assignments(session_id, user_id, seat_code, seated_at, assigned_by)
    values (p_session_id, c.user_id, p_seat_code, c.now_ts, c.user_id);
  exception when unique_violation then
    raise exception 'Seat is not available';
  end;
  delete from public.resident_seat_holds h where h.session_id = p_session_id and h.user_id = c.user_id;
  delete from public.resident_seat_status s where s.session_id = p_session_id and s.user_id = c.user_id;
  perform private.resident_seat_log(p_session_id, c.user_id, c.user_id, case when v_old is null then 'confirm' else 'move' end, p_seat_code,
    case when v_old is null then '{}'::jsonb else jsonb_build_object('from', v_old) end);
end;
$$;
revoke all on function public.confirm_resident_seat(uuid, text) from public, anon;
grant execute on function public.confirm_resident_seat(uuid, text) to authenticated;
