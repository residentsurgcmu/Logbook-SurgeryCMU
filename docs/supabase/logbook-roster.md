# Pilot roster rollout

This release changes the Resident Assistant only. No changes to enrollment, Fern imports, evaluations, installation or the RCST userscript.

## Before enabling the new client

1. Confirm the intended project and the existing self-only function from logbook_pilot.sql. Apply supabase/manual/logbook_roster.sql using the migration owner.
2. Load one exact copy of RCST-Staff-1F.json into private.rc_logbook_roster via the owner connection. Bind the UTF-8 file contents as parameter $1 to the statement below. Preserve every byte including any trailing newline. Do not log the parameter, include the payload in migrations or put the file in public assets. The table rejects an unrecognized digest.

```sql
insert into private.rc_logbook_roster(payload) values ($1)
on conflict (singleton) do nothing;
```

3. Verify one row and its digest without displaying names. Check a permitted resident receives an owner matching their account, and a non-pilot is denied. The RPC is independent of the browser navigation flag. Disable its execution separately if suspending the feature. Access is checked on every request. Already delivered data remains visible to the authorized user until the frame closes.
4. Release the frontend after these checks. Check fresh load, retry and existing rotation pins. Pilot activation on RCST remains separate.

## Rollback

Revert the frontend first and confirm the manual flow works with the original private reference. Then apply supabase/manual/logbook_roster_rollback.sql. Retain the approved reference outside source control.

## Local verification

Set RC_ROSTER_FILE to the path outside this repository, and RC04_CHROME to a local Chromium executable. Run the following from the project root with Playwright available.

```sh
node --test --test-concurrency=2 tests/*.test.mjs
node tests/logbook-roster.browser.mjs
npm run build
```

The optional positive database payload check and the browser test require the private file. The browser uses a local test double for the RPC. No real RCST submission occurs.
