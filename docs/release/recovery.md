# Backup and recovery readiness

A release can have a passing offline drill and still lack evidence of production
recovery. Keep a private recovery record with a named operator, verifier, UTC
timestamp, application revision, schema baseline, recovery point, elapsed time
and decision. Do not attach confidential exports or identifiers to GitHub.

## Before a change that risks persistent data

1. Identify the last *verified* database copy and the matching Storage inventory,
   their encryption key custodians, retention and access controls. Confirm the
   owner-approved maximum acceptable data loss (RPO) and downtime (RTO).
   If there is no verified copy or the targets cannot be met, hold the data change.
2. Confirm the application revision, actual schema and platform migration ledger
   separately. Keep a private inventory of required extensions, role grants,
   policies, functions, jobs, Auth settings, signed document versions, storage
   policies, private schemas, Edge function versions and configuration **names**.
   Preserve HN decryption key access through its existing custodian. Never commit
   secrets, key material, raw SQL logs or production data.
3. Verify a provider restore point or an approved encrypted logical backup that
   covers the required schemas, roles, sequence values, Auth mappings and grants.
   Check what the chosen export omits. Protect secrets and recovery keys under a
   separate access policy. Preserve a copy in an approved independent location.
4. Back up Storage object bytes separately from the database. Keep a protected
   manifest with bucket, object path, version, size and SHA-256. Take both copies
   in one controlled window or reconcile uploads and deletes since the snapshot.
   Check object count, size and checksum before accepting the recovery set.
5. Confirm access from a recovery operator account. Record the last successful
   test restore, not just the last completed backup. Escalate missed runs,
   incomplete copies and unverified decryption to the operator.

## Rehearse without production access

`pnpm run qa:recovery` builds synthetic records, exports a local PGlite snapshot,
closes the source, opens a fresh instance and verifies results, a signature,
mailbox history, role boundaries and the empty push queue. A separate in-memory
file fixture must fail verification if missing or changed. It does not copy a
hosted backup, restore a real bucket, replay Vault or test SMTP, OTP or VAPID.

## Restore an approved copy in isolation

- Use a dedicated non-public recovery target with a compatible PostgreSQL
  version and extensions. Block outgoing delivery and disable cron, webhooks,
  push, email and external integrations **before** loading data. Validate the
  target and access permissions independently. Never restore over production
  as a rehearsal.
- Restore the verified database set using the procedure for the backup format.
  Verify Auth identities, grants, RLS, schema objects, references and sequences.
  Restore buckets and object bytes separately. Reconcile the protected manifest
  against the DB references and recheck access restrictions.
- Reconfigure approved environment settings from their custodians. Check that a
  synthetic HN round-trip, signed assessment, result owner, denial to a second
  user, assessment draft, case image, mailbox history and conference data work.
  Run both read-only access checks in the restored target. Reconcile lost writes
  from the incident window before selecting a cutover point.
- Reconcile sign-in sessions, expiring links, outstanding jobs and registrations
  to prevent replay. Verify queued notifications are safe and opt-ins remain
  valid before separately authorizing each delivery channel. Never send a
  production message as a rehearsal.
- Have the operator and verifier record recovery time and observed data loss,
  compare against the agreed targets and document exceptions. Keep the previous
  environment available for rollback. Production cutover and re-enabling senders
  are separate decisions. Dispose of test copies under the approved retention policy.

See [Supabase database backups](https://supabase.com/docs/guides/platform/backups)
and [logical backup and restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).
