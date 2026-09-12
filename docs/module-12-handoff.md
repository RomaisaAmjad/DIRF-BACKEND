# Module 12 — Transparency & Notification — Handoff Doc

## What this module does

Module 12 is a full, non-urgent disclosure feed: it records every
identity-verification decision (ALLOW, DENY, BORDERLINE) for a
subject, unlike Module 4 (Real-Time Alert Engine), which only fires
on DENY/borderline cases. This closes the gap where a user could
otherwise only ever see the "bad" events — Module 12 lets them
review their complete usage history.

## Architecture

Module 2 (Clone Detection) computes a decision, then Tayyaba's
controller calls handleCloneDetectionResult(response). That function
lives in services/clone-detection-listener.service.js — it maps
Module 2's response shape into our schema, skips silently if
subjectId is null (no match found), and never throws, since logging
failures must not break Module 2's response. From there it calls
services/transparency-feed.service.js, which writes to the
TransparencyFeeds table. Three endpoints read from it:
GET /api/transparency-feed (paginated, filterable feed),
GET /api/transparency-feed/summary (lightweight dashboard counts),
and PATCH /api/transparency-feed/:id/read.

## Files

| File | Purpose |
|---|---|
| database/models/transparency-feed.model.js | Schema: subjectId, sourceModule, action, decision, entityType/Id, actorType/Id, details (JSONB), occurredAt, isRead |
| services/transparency-feed.service.js | Core CRUD + filtering/pagination + summary counts + human-readable labels |
| services/clone-detection-listener.service.js | Adapter: Module 2's response shape into our schema. Crash-safe. |
| controllers/transparency-feed.controller.js | HTTP layer using asyncHandler, HTTP_STATUSES, NotFoundError per team conventions |
| routes/transparency-feed.route.js | GET /, GET /summary, PATCH /:id/read — all behind authenticateUser |
| tests/transparency-feed.accuracy.test.js | Jest tests locking in the "logs ALL decisions" contract |
| scripts/verify-module-12-integration.js | End-to-end simulation script (run manually, prints pass/fail) |
| docs/module-12-integration.md | How Module 2 should call handleCloneDetectionResult |

## Design decisions worth knowing

No hash-chaining, unlike Module 3's audit_log — this is a
user-facing feed, not a tamper-evident security log, so that
complexity isn't needed here. An isRead flag exists here because
this table is an inbox/feed a subject reads, which Module 3's
audit_log has no equivalent of. Crash-safety is load-bearing: since
Module 2 calls this function directly from its own controller, a
bug here must never break a real user's verification response.

## Known limitations for future phases

No per-subject-facing endpoint exists yet to let a subject configure
notification preferences such as email or push on DENY — out of
scope for Phase 2, would be a Phase 3+ addition. entityType/entityId
are a loose reference with no DB foreign key, matching the same
pattern Module 3 uses, intentionally, so new source modules don't
require a migration each time.

## How to verify this module still works

Run: npm test — this runs the Jest unit and accuracy tests.
Also run: node scripts/verify-module-12-integration.js — this runs
the end-to-end simulation script.