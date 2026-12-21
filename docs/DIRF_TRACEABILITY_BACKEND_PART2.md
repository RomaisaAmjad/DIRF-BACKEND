# DIRF Backend Traceability Matrix — Part 2

## 1. Project and Document Heading
- **Project:** Aegis — Multi-Modal Identity & Consent Gateway (`DIRF-BACKEND`)
- **Document:** Backend Traceability Matrix — Part 2
- **Companion Document:** [DIRF_TRACEABILITY_BACKEND_PART1.md](./DIRF_TRACEABILITY_BACKEND_PART1.md)

---

## 2. Scope and Relationship with Backend Traceability Part 1

Part 1 ([docs/DIRF_TRACEABILITY_BACKEND_PART1.md](./DIRF_TRACEABILITY_BACKEND_PART1.md)) documents the core backend request path for **Identity Enrollment**, **Scoped Consent**, **Voice/Text Verification**, and **Commercial Check** (`DIRF-ID-001`–`003`, `DIRF-TR-001`, `DIRF-TR-003`, `DIRF-VP-001`, `DIRF-VP-002`, `DIRF-VP-006`, `DIRF-CL-001`, `DIRF-CL-002`, `DIRF-RY-001`).

Part 2 covers the **11 remaining backend controls** assigned to Part 2 in `DIRF_TRACEABILITY_BACKEND_PART1.md` (line 9), organized into five functional areas without duplicating Part 1:

1. **Audit and Transparency Evidence:** `DIRF-ID-005`, `DIRF-ID-006`, `DIRF-BO-002`
2. **Security Alerts and Exfiltration:** `DIRF-CL-004`, `DIRF-CL-006`
3. **Royalty Ledger and Settlement:** `DIRF-RY-003`, `DIRF-RY-004`
4. **Consent Revocation:** `DIRF-ID-007`
5. **User Data Export and Deletion:** `DIRF-BO-003`, `DIRF-DT-005`, `DIRF-DT-007`

> **Specification & Compliance Notice:** The external DIRF 63-control specification (Tables 1–9) is not stored in this repository, so exact external control titles are unavailable and are not invented here. This document maps only the 11 control IDs and functional areas listed in `DIRF_TRACEABILITY_BACKEND_PART1.md`. No claim of full regulatory compliance is made.
>
> **Ledger & Provenance Notices:**
> - **Royalty Settlement:** Module 8 settlement (`PATCH /api/royalties/:id/settle`) updates database ledger status (`paid` / `rejected`) and records an `AuditLog` entry only (`paymentTransferConfirmed: false`). It does **not** execute or confirm a real bank transfer or payment processor payout.
> - **Source Ownership Provenance:** Source Ownership tags (`SourceOwnershipTag`) implement a custom relational provenance schema inspired by C2PA concepts (SHA-256 `contentHash` and `parentTagId` lineage links). Native C2PA JUMBF manifest embedding and cryptographic C2PA assertion signing are **not** implemented.

---

## 3. Executive Summary

Of the 11 Part 2 controls:
- **6 controls** (`DIRF-RY-003`, `DIRF-RY-004`, `DIRF-ID-007`, `DIRF-BO-003`, `DIRF-DT-005`, `DIRF-DT-007`) are **IMPLEMENTED** with database persistence, transaction boundaries, ownership/admin authorization checks, and Jest test suites.
- **5 controls** (`DIRF-ID-005`, `DIRF-ID-006`, `DIRF-BO-002`, `DIRF-CL-004`, `DIRF-CL-006`) are **PARTIALLY IMPLEMENTED**: core logging, transparency, alert, exfiltration, and drift mechanisms exist in code, but authorization/ownership enforcement or error-handling gaps remain (optional auth on audit-log reads, fail-open `DataAccessLog` model hooks, missing subject ownership check on transparency-feed `markAsRead`, missing authentication/ownership middleware on `/api/alerts`, client-app-only auth on behavioral memory without user/subject scoping, and swallowed errors in exfiltration middleware).

---

## 4. Requirement-by-Requirement Traceability Table

| DIRF Control ID | Code Location | Test Evidence | Status | Gap / Deviation |
| --- | --- | --- | --- | --- |
| `DIRF-ID-005` *(Audit & Transparency Evidence — Hash-chained audit log)* | `routes/audit-log.route.js` (L21–L27); `controllers/audit-log.controller.js` (`getAuditLogs` L12–L29, `postAuditLog` L35–L38); `services/audit-log.service.js` (`createAuditLog` L10–L21, `getVerifiedAuditLogs` L43–L105); `utils/hash-chain.util.js` (`canonicalStringify`, `computeEntryHash`, `verifyChain` L8–L79); `utils/consent-scope.util.js` (`resolveScopedConsentIds` L41–L83); `database/models/audit-log.model.js` (`beforeCreate`/`beforeUpdate`/`beforeDestroy` L28–L60) | `tests/audit-log.pagination-and-scope.test.js`: `getVerifiedAuditLogs filters by consentId, paginates, and attaches per-entry hashValid` (L85), `identity_subject with no consent records receives empty audit and mutation logs` (L154), `identity_subject cannot query another user consentId` (L176) | `PARTIALLY IMPLEMENTED` | Append-only hooks and SHA-256 hash chaining are implemented; however, `GET /api/audit-log` uses `optionalAuthenticateUser` (`routes/audit-log.route.js` L26), allowing unauthenticated queries when no credentials are supplied, and `verifyChain` loads all `AuditLog` rows into memory (`AuditLog.findAll()`). |
| `DIRF-ID-006` *(Audit & Transparency Evidence — Data access & mutation logs)* | `routes/audit-log.route.js` (`optionalAuthInDev` L12–L19); `controllers/audit-log.controller.js` (`getAccessLogs` L45–L57); `services/audit-log.service.js` (`getDataAccessLogs` L111+); `database/models/consent-record.model.js` (`afterCreate`/`afterUpdate`/`afterDestroy` → `logDataAccess` L42–L65); `services/training-authorization.service.js` (`DataAccessLog.create` L40–L48) | `tests/audit-log.pagination-and-scope.test.js`: `getDataAccessLogs filters by consentId and paginates` (L128), `identity_subject cannot query another user consentId` (L176) | `PARTIALLY IMPLEMENTED` | `GET /api/audit-log/data-access` uses `optionalAuthInDev` (L12–L19), skipping authentication in non-production when headers are absent. `ConsentRecord.prototype.logDataAccess` (`consent-record.model.js` L62–L64) catches and logs errors without failing the parent mutation. |
| `DIRF-BO-002` *(Audit & Transparency Evidence — Transparency feed & source ownership)* | `routes/transparency-feed.route.js` (L13–L23); `controllers/transparency-feed.controller.js` (`getMyFeed` L11–L34, `getMyFeedSummary` L41–L49, `markEntryAsRead` L54–L62); `services/transparency-feed.service.js` (L16–L144); `services/clone-detection-listener.service.js` (`handleCloneDetectionResult` L22–L67); `routes/source-ownership.route.js` (L17–L31); `controllers/source-ownership.controller.js` (L13–L37); `services/source-ownership.service.js` (L4–L141) | `tests/transparency-feed.accuracy.test.js`: logs `ALLOW`, `DENY`, `BORDERLINE` (L33–L67), `handleCloneDetectionResult correctly maps and records Module 2 output` (L76), `handleCloneDetectionResult skips (does not record) when subjectId is null` (L94); `tests/source-ownership.service.test.js` (19 tests: own-subject create, forged `ownerId` ignored, 403 cross-user `create`/`getChain`/`redact`, consent/parent mismatch 403, duplicate idempotency, cycle break) | `PARTIALLY IMPLEMENTED` | `GET /api/transparency-feed` and `/summary` scope by `req.actor.id`, and `/api/source-tags/**` enforces strict `IdentitySubject.userId === actor.id` checks. However, `PATCH /api/transparency-feed/:id/read` (`transparency-feed.service.js` L137–L144) marks any entry read by `id` without verifying ownership of `entry.subjectId`. Source Ownership is a custom provenance schema without native C2PA JUMBF signing. |
| `DIRF-CL-004` *(Security Alerts and Exfiltration — Verification security alerts)* | `routes/alertRoutes.js` (L7–L20); `controllers/alertController.js` (L6–L89); `services/alertService.js` (L5–L60+); `services/alert-listener.service.js` (`handleAlertForCloneDetection` L9–L28) | `tests/alert-listener.service.test.js`: `stores the alert against the linked user while receiving a subject ID` (L20); `tests/alert.service.test.js`: `creates eligible alerts in the database model` (L22), `does not persist alerts for routine ALLOW decisions` (L36), `calculates alert statistics from persisted records` (L41), `resolves a subject ID to its owning user before querying alerts` (L57); `tests/alertService.subject-resolution.test.js` (L19) | `PARTIALLY IMPLEMENTED` | `AlertService` suppresses routine `ALLOW` alerts and resolves `subjectId → userId`. **Critical gap:** `routes/alertRoutes.js` applies **no** authentication middleware (`authenticateUser` / `authenticateClientApp`) to any alert route (`GET /`, `/unread`, `/stats`, `POST /trigger`, `PATCH /:alertId/read`), and `AlertController` trusts `req.query.userId` / `req.params.alertId`. `createAlert` and `markAsRead` write no `AuditLog` entries. |
| `DIRF-CL-006` *(Security Alerts and Exfiltration — Exfiltration detection & behavioral drift)* | `routes/index.js` (`router.use(exfiltrationMonitor)` L24–L26); `middlewares/exfiltration-monitor.middleware.js` (L1–L34); `routes/exfiltration.route.js` (L19–L22); `controllers/exfiltration.controller.js` (`assertStaffActor` L13–L21, `getThreats`, `getThreat`, `reactivateClient`, `runSimulation` L23–L71); `services/exfiltration-detector.service.js` (`evaluateClientAccess`, `listThreats`, `reactivateClientApplication`, `simulateAttack`); `routes/behavioral-memory.route.js` (L26); `controllers/behavioral-memory.controller.js` (L20–L68); `services/behavioral-memory.service.js` (L46–L180) | `tests/exfiltration-detector.service.test.js` (9 tests: safe endpoints skipped, normal traffic allowed, critical burst incident + suspension + alert + audit, cooldown dedup, multi-subject harvest, reactivation, 401 suspended client, staff enforcement) | `PARTIALLY IMPLEMENTED` | Module 13 rate/harvest detection, client suspension, and staff-gated reactivation are implemented and tested. **Gaps:** `GET /api/behavioral-memory/:subjectId/drift-history` uses `authenticateClientApp` without user/subject ownership scoping and has no dedicated unit/endpoint test file; `exfiltration-monitor.middleware.js` (L26–L28) catches and logs evaluation errors without failing requests; `reactivateClient` response omits `resolvedIncidents` count. |
| `DIRF-RY-003` *(Royalty Ledger and Settlement — Commercial usage recording & ledger queries)* | `routes/royalty.route.js` (L19–L21); `controllers/royalty.controller.js` (`getLedgerScope`, `getRoyalties`, `getStats`, `getRoyalty` L18–L71); `services/royalty.service.js` (`recordCommercialUsage` L49–L166, `listRoyalties` L168–L190, `getRoyaltyById` L192–L198, `getRoyaltyStats` L210–L249, `toPublicRoyalty` L24–L29) | `tests/royalty.controller.test.js` (`ledger endpoints require a user JWT` L73, `User A list is scoped to User A even when no subject is sent` L79, `User A cannot request User B list or detail scope` L90); `tests/royalty.service.test.js` (creation, `royaltyRequired: false`, policy denial, revoked/future policy, idempotency retry/conflict, pricing failure, stats, list, `toPublicRoyalty` redaction L91–L259) | `IMPLEMENTED` | Enforces configured pricing, `Idempotency-Key` uniqueness, active `AssetRightsPolicy`, `identity_subject` vs `admin` scoping, and strips internal `idempotencyKey`/`settlementHash`. Records ledger obligations only; no external payment integration. |
| `DIRF-RY-004` *(Royalty Ledger and Settlement — Admin settlement & commercial access)* | `routes/royalty.route.js` (L22–L28); `controllers/royalty.controller.js` (`requireAdmin` L42–L48, `settle` L73–L85); `services/royalty.service.js` (`settleRoyalty` L251–L291); `routes/client-application.route.js` (L10–L16); `controllers/client-application.controller.js` (`updateCommercialAccess` L9–L41) | `tests/royalty.controller.test.js` (`ordinary users cannot settle another subject record` L103, `only an admin can call settlement service` L112); `tests/royalty.service.test.js` (L189–L200); `tests/client-application.controller.test.js` (`admin can enable commercial access and the update is audited without returning credentials` L60, `non-admin users cannot change commercial access` L86) | `IMPLEMENTED` | Enforces `user.role === 'admin'`, pending-only transition (`paid`/`rejected`), transactional update, and `AuditLog` creation. Explicitly returns `paymentTransferConfirmed: false` (`royalty.controller.js` L82): updates ledger status only and does **not** transfer money. |
| `DIRF-ID-007` *(Consent Revocation)* | `routes/consent.route.js` (L70); `controllers/user-consent.controller.js` (`assertConsentOwnership` L14–L25, `revoke` L110–L117); `services/user-consent.service.js` (`revokeConsent` L305–L324); `database/models/consent-record.model.js` (L42–L65) | `tests/user-consent.controller.test.js`: `PATCH revoke reuses ownership record (single findByPk) and marks status revoked` (L134), `rejects updating or revoking another user consent record with 403` (L150) | `IMPLEMENTED` | Verifies subject ownership (`403` on cross-user access), sets `status: 'revoked'` and `revokedAt`, writes `AuditLog` (`consent.revoked`), and triggers `DataAccessLog` hook. Preserves `IdentitySubject.voiceEmbedding` until full user deletion. |
| `DIRF-BO-003` *(User Data Export and Deletion — Memory overview)* | `routes/user-memory.route.js` (L23); `controllers/user-memory.controller.js` (`getMyMemoryOverview` L17–L20); `services/user-memory.service.js` (`getUserMemoryOverview` L159–L337+) | `tests/user-memory.overview.test.js` (9 tests: 401 unauthenticated, 403 for `client_app` and `staff`/`admin`, User A isolation ignoring `?subjectId=`, empty overview, secret exclusion, `expired`/`revoked` status derivation L77–L402) | `IMPLEMENTED` | Protected by `authenticateIdentityUser`; derives `subjectId` strictly from `req.actor.id` and omits secrets. |
| `DIRF-DT-005` *(User Data Export and Deletion — Data export)* | `routes/user-memory.route.js` (L29); `controllers/user-memory.controller.js` (`exportMyMemory` L26–L38); `services/user-memory.service.js` (`buildUserMemoryExport` L367–L584) | `tests/user-memory.export.test.js` (7 tests: 401/403 auth, User A isolation, empty export, redacted tags stripped, secrets excluded, `truncated` flag, `AuditLog` entry L83–L430) | `IMPLEMENTED` | Exports sanitized JSON attachment (`Cache-Control: no-store`), strips redacted source-tag fields, excludes password/JWT/embedding secrets, and writes `user_memory.exported` in `AuditLog`. |
| `DIRF-DT-007` *(User Data Export and Deletion — Account & data deletion)* | `routes/user-memory.route.js` (L35–L51); `controllers/user-memory.controller.js` (`createMyDeletionRequest` L45–L50, `getMyDeletionRequest` L56–L59); `services/user-memory.service.js` (`requestAndExecuteDeletion` L630–L932, `getDeletionRequestById` L944–L961+) | `tests/user-memory.deletion.test.js` (3 integration tests: auth/validation/conflict/isolation, FK-safe deletion + old JWT rejection + retained compliance records, mid-tx rollback L108–L391); `tests/user-memory.deletion.unit.test.js` (7 unit tests L197–L318) | `IMPLEMENTED` | Executes FK-safe deletion/anonymization inside `sequelize.transaction`, deactivates `User` (rejecting old JWTs), retains `RoyaltyRecord`/`ExfiltrationIncident`/`AuditLog` (`user_memory.deletion_completed` certificate), redacts `DataAccessLog` PII, and records `DeletionRequest` status. |

---

## 5. Detailed Implementation Evidence for All Five Areas

### Area 1: Audit and Transparency Evidence (`DIRF-ID-005`, `DIRF-ID-006`, `DIRF-BO-002`)
- **Hash-Chained Audit Log (`DIRF-ID-005`):** `AuditLog` (`database/models/audit-log.model.js:28-60`) enforces append-only semantics via `beforeUpdate`, `beforeDestroy`, `beforeBulkUpdate`, and `beforeBulkDestroy` hooks, and computes SHA-256 `hash` / `previousHash` links in `beforeCreate` using `computeEntryHash` (`utils/hash-chain.util.js:25-35`). `getVerifiedAuditLogs` (`services/audit-log.service.js:43-105`) scopes `identity_subject` actors via `resolveScopedConsentIds` (`utils/consent-scope.util.js:41-83`), paginates rows, verifies global chain integrity via `verifyChain` (`utils/hash-chain.util.js:42-77`), and attaches per-entry `hashValid`.
- **Forensic Data Access & Mutation Log (`DIRF-ID-006`):** `ConsentRecord` (`database/models/consent-record.model.js:42-65`) defines `afterCreate`, `afterUpdate`, and `afterDestroy` hooks calling `logDataAccess(operation, options)` to insert `DataAccessLog` rows; `authorizeTraining` (`services/training-authorization.service.js:40-48`) records `SELECT` access entries for approved AI training checks; `getDataAccessLogs` (`services/audit-log.service.js:111+`) serves paginated, consent-scoped mutation logs.
- **Transparency Feed & Source Ownership (`DIRF-BO-002`):** `handleCloneDetectionResult` (`services/clone-detection-listener.service.js:22-67`) writes `TransparencyFeed` entries for all decisions (`ALLOW`, `DENY`, `BORDERLINE`) when `subjectId` is non-null. `getMyFeed` and `getMyFeedSummary` (`controllers/transparency-feed.controller.js:11-49`) resolve `IdentitySubject` by `req.actor.id`; `markEntryAsRead` (`L54-L62`) delegates to `markAsRead` (`services/transparency-feed.service.js:137-144`). Source Ownership (`routes/source-ownership.route.js:17-31`, `services/source-ownership.service.js:4-141`) enforces `assertSubjectOwnership` (`subject.userId === actor.id`), ignores forged `ownerId` by setting `ownerId: req.actor.id`, validates `consentRecordId`/`parentTagId` subject match, prevents duplicate active tags, and supports field redaction.

### Area 2: Security Alerts and Exfiltration (`DIRF-CL-004`, `DIRF-CL-006`)
- **Security Alerts (`DIRF-CL-004`):** `handleAlertForCloneDetection` (`services/alert-listener.service.js:9-28`) resolves `IdentitySubject.userId` and invokes `AlertService.createAlert` (`services/alertService.js:21-32`), which suppresses routine `ALLOW` decisions via `shouldTriggerAlert` (`L17-L19`) and persists `DENY`/`BORDERLINE` alerts in `Alert`. `AlertController` (`controllers/alertController.js:6-89`) exposes `getAlerts`, `getUnreadAlerts`, `getAlertStats`, `triggerAlert`, and `markAsRead`.
- **Exfiltration & Behavioral Drift (`DIRF-CL-006`):** `exfiltrationMonitor` (`middlewares/exfiltration-monitor.middleware.js:1-34`) is mounted globally in `routes/index.js:26` and evaluates `client_app` traffic on `res.on('finish')` via `evaluateClientAccess`. `exfiltration.controller.js` (`assertStaffActor` L13–L21) gates `/threats`, `/threats/:id`, `/clients/:id/reactivate`, and `/simulate-attack` (disabled in `production`). `behavioral-memory.controller.js` (`getDriftHistoryForSubject` L20–L68) returns `BehavioralSnapshot` + `DriftHistory` (`services/behavioral-memory.service.js:150-180`) populated by `recordSnapshot` inside `clone-detection-listener.service.js:53-57`.

### Area 3: Royalty Ledger and Settlement (`DIRF-RY-003`, `DIRF-RY-004`)
- **Commercial Usage Recording & Queries (`DIRF-RY-003`):** `recordCommercialUsage` (`services/royalty.service.js:49-166`) checks `Idempotency-Key` uniqueness, validates active/effective `AssetRightsPolicy.allowCommercialUse`, reads configured pricing (`ROYALTY_AMOUNT_PER_USAGE`, `ROYALTY_CURRENCY`), and creates `pending` `RoyaltyRecord` + `royalty.created` `AuditLog` entries inside a transaction. `getLedgerScope` (`controllers/royalty.controller.js:25-40`) restricts `identity_subject` users to their own subject while allowing `admin` users full read access; `toPublicRoyalty` (`services/royalty.service.js:24-29`) strips `idempotencyKey` and `settlementHash`.
- **Settlement & Commercial Access (`DIRF-RY-004`):** `settle` (`controllers/royalty.controller.js:73-85`) enforces `requireAdmin` (`user.role === 'admin'`), calls `settleRoyalty` (`services/royalty.service.js:251-291`) to transition `pending` → `paid`/`rejected` with `settledAt`/`settledBy`/`paidAt` and `royalty.settled`/`royalty.rejected` `AuditLog`, and explicitly returns `paymentTransferConfirmed: false`. `updateCommercialAccess` (`controllers/client-application.controller.js:9-41`) restricts `PATCH /api/client-applications/:id/commercial-access` to `admin` and logs `client_application.commercial_access_updated`.

### Area 4: Consent Revocation (`DIRF-ID-007`)
- `PATCH /api/consent/:id/revoke` (`routes/consent.route.js:70`) runs `authenticateUserOrApp` and `revoke` (`controllers/user-consent.controller.js:110-117`), which calls `assertConsentOwnership` (`L14-L25`) to enforce `record.subjectId === subject.id` (`403` otherwise) for `identity_subject` actors. `revokeConsent` (`services/user-consent.service.js:305-324`) updates `status: 'revoked'` and `revokedAt`, writes `consent.revoked` to `AuditLog`, and triggers `ConsentRecord`'s `afterUpdate` `DataAccessLog` hook.

### Area 5: User Data Export and Deletion (`DIRF-BO-003`, `DIRF-DT-005`, `DIRF-DT-007`)
- All `/api/user-memory/me/**` routes (`routes/user-memory.route.js:23-51`) enforce `authenticateIdentityUser` and derive the target subject strictly from `req.actor.id`.
- `getUserMemoryOverview` (`services/user-memory.service.js:159-337+`) summarizes profile, derived consent status (`none`/`granted`/`expired`/`revoked`), modalities, behavioral drift, tags, alerts, and deletion requests while excluding secrets.
- `buildUserMemoryExport` (`services/user-memory.service.js:367-584`) builds a sanitized JSON export (`Cache-Control: no-store`), strips redacted tag fields, tracks `truncated`, and writes `user_memory.exported` in `AuditLog`.
- `requestAndExecuteDeletion` (`services/user-memory.service.js:630-932`) creates a `DeletionRequest`, executes FK-safe deletions/anonymizations in a single transaction, deactivates `User` (blocking future JWT checks), preserves `RoyaltyRecord`, `ExfiltrationIncident`, and `AuditLog` (`user_memory.deletion_completed` certificate), redacts `DataAccessLog` PII, and marks the `DeletionRequest` `completed` (or `failed` on rollback).

---

## 6. API Endpoint Mapping

| Method & Path | Middleware | Purpose |
| --- | --- | --- |
| `GET /api/audit-log` | `optionalAuthenticateUser` | Paginated verified audit logs (`chainValid`, `hashValid`) |
| `POST /api/audit-log` | `authenticateUserOrApp`, `validateRequest` | Append audit log entry |
| `GET /api/audit-log/data-access` | `optionalAuthInDev` | Paginated forensic mutation/access logs |
| `GET /api/transparency-feed` | `authenticateUser` | User's verification feed (paginated/filtered) |
| `GET /api/transparency-feed/summary` | `authenticateUser` | User's feed counts by decision & unread |
| `PATCH /api/transparency-feed/:id/read` | `authenticateUser` | Mark feed entry as read |
| `POST /api/source-tags` | `authenticateUser`, `validateRequest` | Create ownership tag for own subject |
| `GET /api/source-tags/:subjectId` | `authenticateUser` | Fetch ownership chain for own subject |
| `PATCH /api/source-tags/:id/redact` | `authenticateUser`, `validateRequest` | Redact selected fields on own tag |
| `GET /api/alerts`, `/unread`, `/stats` | *None* | Query alerts / unread / stats |
| `POST /api/alerts/trigger` | *None* | Create `DENY`/`BORDERLINE` alert |
| `PATCH / PUT /api/alerts/:alertId/read` | *None* | Mark alert as read (both `PATCH` and `PUT` are registered in `routes/alertRoutes.js` L19–L20) |
| `GET /api/exfiltration/threats`, `/:id` | `authenticateUser` (+ `assertStaffActor`) | List/get exfiltration incidents |
| `POST /api/exfiltration/clients/:id/reactivate` | `authenticateUser`, `validateRequest` (+ `assertStaffActor`) | Reactivate client app & resolve active incidents |
| `POST /api/exfiltration/simulate-attack` | `authenticateUser`, `validateRequest` (+ `assertStaffActor`) | Non-production burst simulation |
| `GET /api/behavioral-memory/:subjectId/drift-history` | `authenticateClientApp` | Fetch subject drift history |
| `GET /api/royalties`, `/stats`, `/:id` | `authenticateUser`, `validateRequest` | Scoped royalty ledger reads |
| `PATCH /api/royalties/:id/settle` | `authenticateUser`, `validateRequest` (+ `requireAdmin`) | Mark pending royalty `paid` or `rejected` (ledger only) |
| `PATCH /api/client-applications/:id/commercial-access` | `authenticateUser`, `validateRequest` (admin check) | Enable/disable client commercial capability |
| `PATCH /api/consent/:id/revoke` | `authenticateUserOrApp` (+ `assertConsentOwnership`) | Revoke own consent record |
| `GET /api/user-memory/me`, `/me/export` | `authenticateIdentityUser` | Memory overview & JSON data export |
| `POST /api/user-memory/me/deletion-requests`, `GET /me/deletion-requests/:id` | `authenticateIdentityUser`, `validateRequest` | Execute/check user data deletion |

---

## 7. Route → Controller → Service → Model Mapping

- **Audit Log:** `routes/audit-log.route.js` → `controllers/audit-log.controller.js` → `services/audit-log.service.js` + `utils/hash-chain.util.js` + `utils/consent-scope.util.js` → `AuditLog`, `DataAccessLog`, `IdentitySubject`, `ConsentRecord`
- **Transparency Feed:** `routes/transparency-feed.route.js` → `controllers/transparency-feed.controller.js` → `services/transparency-feed.service.js` (+ `services/clone-detection-listener.service.js`) → `TransparencyFeed`, `IdentitySubject`
- **Source Ownership:** `routes/source-ownership.route.js` → `controllers/source-ownership.controller.js` → `services/source-ownership.service.js` → `SourceOwnershipTag`, `IdentitySubject`, `ConsentRecord`, `AuditLog`
- **Alerts:** `routes/alertRoutes.js` → `controllers/alertController.js` → `services/alertService.js` (+ `services/alert-listener.service.js`) → `Alert`, `IdentitySubject`
- **Exfiltration:** `routes/exfiltration.route.js` (+ `middlewares/exfiltration-monitor.middleware.js`) → `controllers/exfiltration.controller.js` → `services/exfiltration-detector.service.js` → `ExfiltrationIncident`, `ClientApplication`, `DataAccessLog`, `Alert`, `AuditLog`
- **Behavioral Memory:** `routes/behavioral-memory.route.js` → `controllers/behavioral-memory.controller.js` → `services/behavioral-memory.service.js` → `BehavioralSnapshot`, `DriftHistory`, `IdentitySubject`
- **Royalty & Client App:** `routes/royalty.route.js`, `routes/client-application.route.js` → `controllers/royalty.controller.js`, `controllers/client-application.controller.js` → `services/royalty.service.js` → `RoyaltyRecord`, `AssetRightsPolicy`, `ClientApplication`, `IdentitySubject`, `User`, `AuditLog`
- **Consent Revocation:** `routes/consent.route.js` → `controllers/user-consent.controller.js` → `services/user-consent.service.js` → `ConsentRecord`, `IdentitySubject`, `AuditLog`, `DataAccessLog`
- **User Memory:** `routes/user-memory.route.js` → `controllers/user-memory.controller.js` → `services/user-memory.service.js` → `User`, `IdentitySubject`, `ConsentRecord`, `BehavioralSnapshot`, `DriftHistory`, `TextStyleProfile`, `SourceOwnershipTag`, `AssetRightsPolicy`, `RoyaltyRecord`, `TransparencyFeed`, `Alert`, `DataAccessLog`, `DeletionRequest`, `AuditLog`

---

## 8. Test Evidence

All listed test files reside under `DIRF-BACKEND/tests/`:
- **Audit Log (`DIRF-ID-005`, `DIRF-ID-006`):** `audit-log.pagination-and-scope.test.js` (8 tests covering pagination, `consentId` validation/scoping, empty results for unconsented subjects, and cross-user `403` isolation).
- **Transparency & Source Ownership (`DIRF-BO-002`):** `transparency-feed.accuracy.test.js` (6 tests covering `ALLOW`/`DENY`/`BORDERLINE` logging and `subjectId: null` skip); `source-ownership.service.test.js` (19 tests covering ownership enforcement, forged `ownerId` override, consent/parent subject checks, duplicate idempotency, cycle breaking, and redaction).
- **Alerts & Exfiltration (`DIRF-CL-004`, `DIRF-CL-006`):** `alert-listener.service.test.js` (1 test), `alert.service.test.js` (4 tests), `alertService.subject-resolution.test.js` (1 test), `exfiltration-detector.service.test.js` (9 tests). *Untested:* endpoint-level auth on `alertRoutes.js` and `behavioral-memory` route/service behavior (no test file).
- **Royalty Ledger & Settlement (`DIRF-RY-003`, `DIRF-RY-004`):** `royalty.controller.test.js` (5 tests), `royalty.service.test.js` (13 tests), `client-application.controller.test.js` (2 tests).
- **Consent Revocation (`DIRF-ID-007`):** `user-consent.controller.test.js` (lines 134–166: `PATCH revoke` status update, single `findByPk`, `AuditLog` write, `403` cross-user rejection).
- **User Memory (`DIRF-BO-003`, `DIRF-DT-005`, `DIRF-DT-007`):** `user-memory.overview.test.js` (9 tests), `user-memory.export.test.js` (7 tests), `user-memory.deletion.test.js` (3 integration tests), `user-memory.deletion.unit.test.js` (7 unit tests).

---

## 9. Known Security Gaps and Limitations

1. **Audit-log optional authentication (`DIRF-ID-005`, `DIRF-ID-006`):** `GET /api/audit-log` uses `optionalAuthenticateUser` and `GET /api/audit-log/data-access` uses `optionalAuthInDev` (`routes/audit-log.route.js:12-26`).
2. **Fail-open `DataAccessLog` model hooks (`DIRF-ID-006`):** `ConsentRecord.prototype.logDataAccess` (`database/models/consent-record.model.js:62-64`) catches and logs errors without aborting the consent mutation.
3. **Transparency feed `markAsRead` IDOR (`DIRF-BO-002`):** `PATCH /api/transparency-feed/:id/read` (`services/transparency-feed.service.js:137-144`) does not verify `entry.subjectId` belongs to `req.actor.id`.
4. **Unauthenticated Alert routes (`DIRF-CL-004`):** `routes/alertRoutes.js` has no authentication or ownership middleware; `AlertController` accepts `req.query.userId` / `req.params.alertId`.
5. **Behavioral Memory lacks user/subject ownership scoping (`DIRF-CL-006`):** `GET /api/behavioral-memory/:subjectId/drift-history` uses `authenticateClientApp` without user authorization, and has no dedicated backend test suite.
6. **Exfiltration middleware swallows evaluation errors (`DIRF-CL-006`):** `middlewares/exfiltration-monitor.middleware.js:26-28` catches async errors and logs them (`console.error`) without blocking or retrying failed evaluations; `reactivateClient` omits `resolvedIncidents` from its JSON response.
7. **Ledger-only royalty settlement & custom provenance:** `settleRoyalty` does not confirm external payment (`paymentTransferConfirmed: false`); Source Ownership does not implement native C2PA JUMBF manifests or X.509 assertion signing.
8. **Global `AuditLog.findAll()` in `verifyChain`:** Loading all audit entries into memory for chain verification may degrade under large production tables.

---

## 10. Aegis Module Mapping (Part 2)

| Feature Area | DIRF Control IDs | Aegis Module(s) Touched |
| --- | --- | --- |
| Audit and Transparency Evidence | `DIRF-ID-005`, `DIRF-ID-006`, `DIRF-BO-002` | Module 03: Audit Ledger, Module 12: Transparency Feed, Module 14: Forensic Data Access Logs, Source Ownership |
| Security Alerts and Exfiltration | `DIRF-CL-004`, `DIRF-CL-006` | Module 04: Real-Time Alert Engine, Module 05: Behavioral Memory Log, Module 13: Exfiltration Detection & Active Defense |
| Royalty Ledger and Settlement | `DIRF-RY-003`, `DIRF-RY-004` | Module 08: Royalty Engine & Client Application Commercial Access |
| Consent Revocation | `DIRF-ID-007` | Module 01: Consent Gateway (`revokeConsent`) |
| User Data Export and Deletion | `DIRF-BO-003`, `DIRF-DT-005`, `DIRF-DT-007` | Module 06: User Memory & Data Rights |

---

## 11. Final Implementation Summary

- **Implemented (6/11):** `DIRF-RY-003`, `DIRF-RY-004`, `DIRF-ID-007`, `DIRF-BO-003`, `DIRF-DT-005`, `DIRF-DT-007`
- **Partially Implemented (5/11):** `DIRF-ID-005`, `DIRF-ID-006`, `DIRF-BO-002`, `DIRF-CL-004`, `DIRF-CL-006`
- **Not Implemented / Unverified (0/11):** None of the 11 Part 2 controls are completely missing—6 are fully `IMPLEMENTED` and 5 are `PARTIALLY IMPLEMENTED` with the gaps noted above (`alertRoutes.js` auth, `behavioral-memory` endpoint tests, and unavailable external DIRF control title prose).
