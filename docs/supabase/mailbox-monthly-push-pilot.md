# Mailbox and per-device Web Push

## Run the review build

Use an isolated staging project with the existing monthly publication and bell migrations. Apply the four migrations from `20261211181254_support_mailbox.sql` through `20261211181700_push_topics_and_schedules.sql` in timestamp order. Use test accounts and synthetic results.

Set `VITE_RC_SUPPORT_MAILBOX=true` on the staging frontend. An active Resident or Staff account can open **แจ้งปัญหา / ติดต่อ Admin**. An active Admin additionally needs a row in `private.rc_mailbox_team` to open the shared inbox. Provision the department’s designated accounts with a privileged connection using a bound UUID:

```sql
insert into private.rc_mailbox_team (user_id)
select r.user_id from public.resident_user_roles r
join public.resident_profiles p using (user_id)
where r.user_id = $1 and r.role = 'admin' and r.active and p.active
on conflict do nothing;
```

The list starts empty. Confirm the department’s support contacts and login fallback before opening a live queue. Removing a team row removes that Admin’s access. All replies, claims and closes are authorized on the server.

## Enable Push in staging

1. Generate one staging VAPID key pair. Set the public key as `VITE_RC_MONTHLY_PUSH_PUBLIC_KEY` and rebuild the frontend. Store `RC_PUSH_VAPID_SUBJECT` (a monitored mailto: or HTTPS contact), `RC_PUSH_VAPID_PUBLIC_KEY`, `RC_PUSH_VAPID_PRIVATE_KEY`, `RC_PUSH_DISPATCH_SECRET` (a strong random secret) and `RC_MONTHLY_PUSH_ENABLED=true` in the staging Edge secret manager. The frontend receives only the public key.
2. Deploy `supabase functions deploy monthly-web-push --project-ref <staging-ref> --no-verify-jwt`. The worker’s dispatch operation requires its secret. The receipt operation checks the random per-delivery proof, the installation and the active sign-in session. It returns an opaque notice ID. The signed-in result page checks ownership again.
3. Set Vault entries `rc_monthly_push_url` (the function URL in the same project) and `rc_monthly_push_dispatch` (the matching dispatch secret). Apply `supabase/manual/monthly-web-push-schedule.sql` in that project. The minute timer checks due work in Postgres and calls the Edge worker when a job is due or needs reconciliation. A successful provider response means accepted for delivery. Uncertain responses are recorded as unknown without an automatic resend.
4. Start with a test user who opts in from **การแจ้งเตือน → Push บนเครื่องนี้**. The unit publication generates the existing bell entry and queues one delivery per enrolled installation. Sending the round to Education does not notify the Resident. Previously published results are not backfilled.

## Topics and timing

| Topic | Recipients and destination |
| --- | --- |
| Monthly result | The Resident who owns the unit publication opens that revision from My Space. Opening it does not acknowledge it. |
| Friday check-in | Subscribed Residents and Staff who have not checked in. The central Friday MM & Grand Round scan window must actually be open. The action opens the scanner page, leaving camera use and scanning to the attendee. Rotating QR tokens are never sent. |
| Upcoming Grand Round | The calendar editor chooses **Grand Round**, supplies a topic in the title and publishes the event. A Resident must be on the event roster. Staff and Admin may opt into department-wide events. Users can choose either or both lead times. Reminders run at the event’s local start time 7 or 3 days earlier, with catch-up until the end of that Bangkok date. Opening the notification focuses the exact calendar item and displays its topic. Changes and cancellations are rechecked before display. |
| EPA/PBA | The assigned Staff can select new requests and a single reminder after 24 hours pending. The Resident can select their completed results. Push uses the assessment request status independently of the existing email and in-app channel choices. |

New topics start off. A Resident opening the master switch sees monthly results preselected, Staff sees new requests, and an Admin sees the 3-day calendar reminder. Master opt-out revokes this installation. Changing topic choices retires disabled queued jobs. Notifications contain fixed copy, with no names, case information, grades or QR tokens. The Edge worker and environment keys retain their original monthly-pilot identifiers.

## Resident CMU deployment

The official Vercel origin paired with the Resident CMU project enables the support inbox and supplies the public VAPID key. Other origins require explicit configuration. Set `VITE_RC_SUPPORT_MAILBOX=false` or set `VITE_RC_MONTHLY_PUSH_PUBLIC_KEY` to an empty string in a build to disable the corresponding interface. Only designated accounts in the support team can read the shared inbox. The signed-out route keeps the existing login assistance.

This project uses `supabase/manual/monthly-web-push-vault.sql` in place of the Edge environment secret setup above. Run it once in the Resident CMU project only. Deploy the worker with its own authentication and leave the Edge enable flag and dispatch secret unset for this mode. An initial authenticated dispatch with an empty queue creates the VAPID pair inside the worker and saves it to Vault. Only the publicKey field is used for the browser build. Subsequent calls reuse the same pair. Apply the schedule script after the empty-queue check succeeds.

To pause dispatch, set `RC_MONTHLY_PUSH_ENABLED=false` and unschedule `rc-monthly-web-push` with `cron.unschedule`. The monthly results and bell remain available.

## Acceptance on actual devices

Use an installed iPhone Home Screen web app and Android Chrome. Create two test Residents and publish two distinct unit rounds in the same month. On each device check denial and opt-in, delivery with the app closed and the screen locked, opening the older round from both the bell and the notification, switching accounts with a delayed notification, and logout. Also exercise a live Friday check-in window, cancelled and rescheduled calendar events, the two reminder intervals, Staff EPA requests, outstanding requests after 24 hours, and completed results. Confirm that disabling a topic on one device leaves the other device’s choices independent. Record the OS, browser, app state and observed result. Opening a result leaves it pending acknowledgment until the Resident presses **รับทราบผล**.

The local suite exercises the SQL and service worker with simulated provider responses. Run `npm test` and `npm run test:db-grants`. The Chromium workflow in `tests/communications.browser.mjs` expects a local Vite dev server, the staging flags above, a synthetic ref of twenty lowercase `a` characters, and Playwright with Chromium available. Set `RC_TEST_ORIGIN`, `RC04_CHROME` and `RC_SCREENSHOT_DIR` as needed. The browser test intercepts external requests and uses a disposable database.
