# Monthly evaluation V3

The local branch includes the production components and a **manual** SQL change.
It does not install or enable anything remotely.

## Inputs and access

- The office pastes tab-separated by-year Rotation tables including each header row. Only the selected month is read. This is not an API sync. Input stays in memory until navigation or reset. Ambiguous, missing, repeated and unsupported entries go to manual review. Prepare one batch with both types or open manual rounds later.
- Existing active accounts determine the roster. The private test registry is excluded. Confirmed spelling variants belong only in private.rc_rotation_alias, linked by verified resident UUID. Do not commit real names or rosters. Upper and Upper GI share a team. The original rotation label is shown before confirmation.
- One call to rc_monthly_office creates the reviewed rows via rc_monthly_record in one transaction. This batch UI skips residents with any existing round that month. Historical rounds and existing single-create constraints remain unchanged. No scores or clinical data are returned by the office RPC.
- Database dependencies include the original monthly and signature migrations, conference V3.2 test registry and the private RCST 4G installation. Review supabase/manual/monthly_v3.sql and the separate private alias input before release. The SQL does not grant a clinical capability to any person. Review intended clinical recipients separately. rcst_open_logbook requires active Staff, explicit clinical permission, roster membership, matching revision and collection stage. It pins the report on first authorized open. A newer import does not silently replace that report.
- A missing report, a zero-case report and a denied request have distinct messages. Section 5 scores remain manual. This does not import new RCST reports or validate the original operative note.
- To suspend, restore the previous web version and review supabase/manual/monthly_v3_suspend.sql. It removes API access without deleting rounds, pins or signatures.

## Local regression

Use synthetic data and the existing PGlite dependency. Set RCST_INSTALL_SQL to the local Phase 4G sql/01_install.sql file and RC04_CHROME to a Chromium executable. Browser tests require Playwright and a Vite dev server on 127.0.0.1 port 5178 with demo settings.

    npm run build
    npm test
    RUN_OFFICE=1 node tests/monthly-v3-db.mjs
    node tests/monthly-v3.browser.mjs
    node tests/monthly-draft.browser.mjs

The isolated browser harness routes RPC calls to local PGlite. It tests three widths, working through the actual controls including a drawn signature, then reloads the office to check the real aggregate. The draft regression uses the complete Staff application shell. Device Safari, live identities, live spreadsheet clipboard and real clinical records are outside this rehearsal.
