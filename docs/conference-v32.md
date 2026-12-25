# Conference Center V3.2

Only the two confirmed Admin Home account identities seed the private Test registry. Register future test accounts by UUID. Do not classify by name, year or RCST coverage. The active directory is current. Historical attendance uses the role at check-in, including people who later leave.

Original check-ins, assignments and requests remain intact. Admin can view unfiltered records separately. Regular exports exclude Test accounts. Cancellation checks include all records. Test users can sign in and scan but cannot reserve live seats or send hidden requests.

Run conference_v32_preflight.sql before installation and compare the function hashes against conference_v32.sql. Apply the migration before releasing the web build. Check all totals and original row digests. To revert, restore web build 39480aff first, refresh clients and apply conference_v32_rollback.sql after checking grants and subsequent changes. Never rewind attendance data. The scripts abort on unexpected function bodies or registry changes.

Run npm test for disposable PGlite checks including rollback and reinstall. Browser fixtures require local Vite, Chromium and Playwright. The Admin export checks also use pdftotext.
