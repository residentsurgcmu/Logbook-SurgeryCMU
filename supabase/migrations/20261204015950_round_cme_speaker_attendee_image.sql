-- The speaker upload RPC already verifies the admin, session and storage object.
-- A separate subfolder identifies an attendee QR explicitly supplied for Staff.
alter table private.resident_round_cme_speaker_qr
  drop constraint resident_round_cme_speaker_qr_speaker_url_check,
  add constraint resident_round_cme_speaker_qr_speaker_url_check check (
    length(speaker_url) <= 512 and
    case when storage_path ~ '^[^/]+/[^/]+/speaker/attendee/[^/]+$'
      then speaker_url ~* '^https://score[.]ccme[.]or[.]th/event/[a-z0-9_-]+/audience/join/?$'
      else speaker_url ~* '^https://score[.]ccme[.]or[.]th/event/[a-z0-9_-]+/speaker/join/?$'
    end
  );
