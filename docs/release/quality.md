# Resident Corner release checks

## Run locally

Use Node 24, pnpm 11.25.0 and a clean checkout. For Linux install Chromium with
its OS dependencies and Thai fonts. Use the locked Playwright browser, or set
`RC04_CHROME` to a compatible local Chromium executable.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install --with-deps chromium
pnpm run qa:release
```

The checks use local fixtures, a loopback server, synthetic Auth, HTTP mocks
and disposable PGlite databases. They require no production credentials.
Run individual checks with `pnpm test`, `pnpm run test:db-grants`,
`pnpm run qa:recovery`, `pnpm run build`, `pnpm run qa:ui` and `pnpm run qa:perf`.
A focused rerun such as `pnpm run qa:ui my-space friday-discussion` helps debug
a failure. A focused rerun alone does not cover a release.

The GitHub job **RC release checks** runs for pull requests into main, merge
queues, pushes to main and manual dispatch. Only PR or queue checks run before
merge. A push check can finish after the deployment starts. To enforce the
gate, require PRs and this check on main in repository rules. Do not assume a
green deployment implies a green workflow. The job requires read-only repository
access and retains only synthetic screenshots and metrics for seven days.
Never attach real screenshots, raw SQL text from logs, session state, secrets,
patient identifiers, signatures, real files or production ACLs to a public job.

## What passes

- **Automated UI** — My Space at 320, 390, 430, 768, 1024, 1440 and 1920 px.
  Test QR routing, password links, account follow-up and assessment inbox.
  Exercise Friday discussion at 320, 390 and 1366 px with a separate 1440 px
  audience, including scroll position, staged disclosure and role changes.
  Run mailbox, Push routing and confirmations at 320, 390 and 1440 px. Test
  200% text on dialogs and monthly selection. Screenshots supplement the DOM
  and interaction assertions. These checks use Chromium, not physical devices.
- **Permissions** — run the 48-item grant matrix, SQL role and ownership
  fixtures, extended ACL checks and historical-grant rehearsal. The offline
  bootstrap models platform functions and excludes five migrations, listed
  with reasons in the runner. It is not a clean production rebuild.
- **Performance** — optimized app, three cold contexts per role and width
  (390 and 1440 px). Inspect `qa-results/perf/metrics.json` for visible
  time, compressed initial JS/CSS and API calls. Budgets are zero backend
  calls on Login, at most 16/14/19 on Resident/Staff/Admin for a restored
  session on the small fixture, exactly one initial workspace fetch, and
  440 KiB compressed JS/CSS. Time is diagnostic because runners vary.
  Compare medians on the same hardware. Browser calls include Auth and RPCs.
  Run the optional read-only [metrics query](../../supabase/manual/release_metrics.sql)
  separately for cumulative SQL cost. Never equate these counts.
- **Recovery** — a fresh in-memory database reopens synthetic
  state, checks owner access and a signed monthly result, verifies thread
  assignment and history, rejects a missing or damaged object and checks
  the outbound queue. Only measurements are retained. See [recovery](recovery.md).

## Role review

| Actor | Expected operation | Regression to catch |
|---|---|---|
| Signed out | Enter through Login, password confirmation or the dedicated invitation flow | No direct access to signed-in RPCs or private objects |
| Resident | Read own published scores, submit a request, open own ticket and personal notifications | Another resident’s result, an unpublished result or another thread must stay hidden. Opening a result must not acknowledge it |
| Staff | Review an assigned request and sign an eligible monthly sheet | No other staff member’s signature template. Unsaved scores survive cancelling navigation |
| Education Admin | Manage invitations, account state and publication prerequisites | Account role alone must not grant access to the shared support inbox |
| Assigned support Admin | Claim a thread and reply | Only the assignee can reply as support. Closing preserves readable history |
| External evaluator | Use a single invitation and code to submit that assessment | No staff dashboard access or second use of a completed invitation |
| Moderator and room | Coordinate one session, reveal in order | No premature treatment or image disclosure. Count participation once |
| Worker | Process a verified installation for its recipient | No direct client access to delivery functions. No stale binding on sign-out |

For a database change, compare [baseline](../../supabase/manual/data_api_grants_check.sql)
and [extended](../../supabase/manual/release_access_check.sql) checks on the intended
environment before and after work. The baseline requires 48 distinct true rows.
The extended check expects 11 distinct rows with zero exceptions. Review drift
with the database owner. The manual legacy grant candidate only models the seven
early tables in the historical migrations. It is never run by CI against a live
system. Validate intended writes, roles and policies, capture scoped ACLs in a
private change record, rehearse and verify in a transaction before approval.
An advisor warning needs context, not an automatic policy change.

## Release decision

1. Record change, roles, ticket, exact candidate and last healthy release.
   Confirm the PR checks refer to the current commit. Hold if tests fail,
   required checks are missing, or a permission change is unexplained.
2. Review affected screenshots and test relevant publication, unsaved data,
   HN handling, sign-out and error paths on a preview with synthetic data.
   Use real devices when changing camera, Thai keyboard, safe areas, installed
   Web Push, offline account switching or projector behavior.
3. For data changes verify a restorable recovery point, privately record the
   owner and backout plan, and reconcile migration history against the actual
   schema. Never bulk replay the historical migrations on a populated project.
4. After release approval, apply only the reviewed compatible DB change if
   needed, check grants, then deploy dependent worker versions and frontend.
   Verify the production commit, HTML, JS/CSS and manifest. Inspect aggregate
   errors, job status, API budgets and delivery counts without logging content.
5. If a release loses drafts, breaks access, leaks data or duplicates sends,
   stop rollout. Pause the affected sender, revert the frontend to the verified
   compatible deployment and review server state. A frontend revert does not
   reverse DB writes. Use the recovery procedure for persistent corruption.
   Record the result, residual risks and named owner before closing the release.
