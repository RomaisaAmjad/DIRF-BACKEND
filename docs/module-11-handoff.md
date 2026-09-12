# Module 11 — Source Ownership & Provenance Tagging — Handoff Doc

## 1. What Module 11 Does and Why

Module 11 provides a C2PA-aligned data provenance and source ownership tracking layer for DIRF. It binds identity subjects and digital biometric assets to cryptographic content hashes and structured ownership tags, preserving a verifiable lineage of captures, derivations, licenses, and synthetic assets. By recording who captured the data, when it was captured, and its parent lineage, Module 11 allows downstream systems (such as Module 2 Voice Clone Detection and Module 7 AI Training Authorization) to verify data authenticity, evaluate freshness, track ownership hierarchies, and selectively redact sensitive fields without breaking the provenance chain.

---

## 2. SourceOwnershipTag Schema

Defined in [`database/models/source-ownership-tag.model.js`](file:///c:/Users/iroma/OneDrive/Desktop/DIRF/DIRF%20repo(s)/DIRF-BACKEND/database/models/source-ownership-tag.model.js):

| Field Name | Data Type | Nullable | Purpose / Description |
|---|---|---|---|
| `id` | `UUID` (PK, UUIDV4) | No | Unique identifier for the source ownership tag record. |
| `subjectId` | `UUID` (FK → `IdentitySubjects`) | No | References the identity subject whose biometric/identity data is tagged. |
| `ownerId` | `UUID` (FK → `Users`) | No | References the user account owning or registering the tag. |
| `ownerDisplayName` | `STRING` | No | Human-readable name or pseudonym of the asset owner. |
| `ownerOrg` | `STRING` | Yes | Name of the owning organization or entity (optional). |
| `sourceType` | `ENUM('original_capture', 'derived', 'licensed', 'synthetic')` | No | Classification of the asset's origin. |
| `contentHash` | `STRING` (SHA-256 hex) | No | Cryptographic SHA-256 hash binding the tag to the underlying identity data. |
| `parentTagId` | `UUID` (FK → `SourceOwnershipTags`) | Yes | Self-referential link pointing to the parent ancestor tag in the derivation lineage. |
| `consentRecordId` | `UUID` (FK → `ConsentRecords`) | Yes | Optional link to the consent record granting authorization for this tag/asset. |
| `capturedAt` | `DATE` | No | Timestamp indicating when the asset/identity data was originally recorded or generated. |
| `redactedFields` | `JSONB` | Yes | List of field names tombstoned/redacted from consumer visibility. |
| `status` | `ENUM('active', 'redacted', 'superseded')` | No | Lifecycle status of the tag (defaults to `'active'`). |
| `createdAt` | `DATE` | No | Timestamp when the tag record was created in the database. |
| `updatedAt` | `DATE` | No | Timestamp when the tag record was last modified. |

---

## 3. Module 11 API Endpoints

Mounted under `/api/source-tags` via [`routes/source-ownership.route.js`](file:///c:/Users/iroma/OneDrive/Desktop/DIRF/DIRF%20repo(s)/DIRF-BACKEND/routes/source-ownership.route.js). All endpoints require user authentication (`authenticateUser`).

### 3.1. POST `/api/source-tags`
Creates a new source ownership tag and atomically synchronizes `IdentitySubject.dataCapturedAt` (if newer).

**Request Headers**: `Authorization: Bearer <jwt_token>`  
**Request Body**:
```json
{
  "subjectId": "6332cbf5-47a1-4399-959c-25451a39ba4d",
  "ownerId": "87b7cb3e-26c2-4ccd-b09f-1892901d4f7f",
  "ownerDisplayName": "Alice Smith",
  "ownerOrg": "Alice Research Labs",
  "sourceType": "original_capture",
  "contentHash": "a1b2c3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef0",
  "parentTagId": null,
  "consentRecordId": "54e460c9-6bfe-4eb8-9cdd-986084e25248",
  "capturedAt": "2026-09-01T10:00:00.000Z"
}
```

**Response (`201 Created`)**:
```json
{
  "id": "2208a0e7-bc33-4551-855f-3edef8bd2d31",
  "subjectId": "6332cbf5-47a1-4399-959c-25451a39ba4d",
  "ownerId": "87b7cb3e-26c2-4ccd-b09f-1892901d4f7f",
  "ownerDisplayName": "Alice Smith",
  "ownerOrg": "Alice Research Labs",
  "sourceType": "original_capture",
  "contentHash": "a1b2c3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef0",
  "parentTagId": null,
  "consentRecordId": "54e460c9-6bfe-4eb8-9cdd-986084e25248",
  "capturedAt": "2026-09-01T10:00:00.000Z",
  "redactedFields": null,
  "status": "active",
  "createdAt": "2026-09-12T18:00:00.000Z",
  "updatedAt": "2026-09-12T18:00:00.000Z"
}
```

---

### 3.2. GET `/api/source-tags/:subjectId`
Retrieves the full ownership lineage chain for a subject in newest-first order.

**Request Headers**: `Authorization: Bearer <jwt_token>`  
**Response (`200 OK`)**:
```json
[
  {
    "id": "4663ea8e-0189-4e07-8380-01a854e3974f",
    "subjectId": "6332cbf5-47a1-4399-959c-25451a39ba4d",
    "ownerId": "87b7cb3e-26c2-4ccd-b09f-1892901d4f7f",
    "ownerDisplayName": "Licensed Corp",
    "ownerOrg": "Licensed Org",
    "sourceType": "licensed",
    "contentHash": "d1d2d3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef0",
    "parentTagId": "f6f86114-c822-48b9-8898-100b2cba706b",
    "consentRecordId": null,
    "capturedAt": "2026-09-03T10:00:00.000Z",
    "redactedFields": null,
    "status": "active",
    "createdAt": "2026-09-12T18:02:00.000Z",
    "updatedAt": "2026-09-12T18:02:00.000Z"
  },
  {
    "id": "f6f86114-c822-48b9-8898-100b2cba706b",
    "subjectId": "6332cbf5-47a1-4399-959c-25451a39ba4d",
    "ownerId": "87b7cb3e-26c2-4ccd-b09f-1892901d4f7f",
    "ownerDisplayName": "Alice Smith",
    "ownerOrg": "Alice Research Labs",
    "sourceType": "original_capture",
    "contentHash": "a1b2c3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef0",
    "parentTagId": null,
    "consentRecordId": "54e460c9-6bfe-4eb8-9cdd-986084e25248",
    "capturedAt": "2026-09-01T10:00:00.000Z",
    "redactedFields": null,
    "status": "active",
    "createdAt": "2026-09-12T18:00:00.000Z",
    "updatedAt": "2026-09-12T18:00:00.000Z"
  }
]
```

---

### 3.3. PATCH `/api/source-tags/:id/redact`
Tombstones selected fields on a tag, setting `status: 'redacted'` and storing redacted keys in `redactedFields`.

**Request Headers**: `Authorization: Bearer <jwt_token>`  
**Request Body**:
```json
{
  "fields": ["ownerDisplayName", "ownerOrg"]
}
```

**Response (`200 OK`)**:
```json
{
  "id": "2208a0e7-bc33-4551-855f-3edef8bd2d31",
  "subjectId": "6332cbf5-47a1-4399-959c-25451a39ba4d",
  "ownerId": "87b7cb3e-26c2-4ccd-b09f-1892901d4f7f",
  "ownerDisplayName": "Alice Smith",
  "ownerOrg": "Alice Research Labs",
  "sourceType": "original_capture",
  "contentHash": "a1b2c3d4e5f67890123456789abcdef0123456789abcdef0123456789abcdef0",
  "parentTagId": null,
  "consentRecordId": "54e460c9-6bfe-4eb8-9cdd-986084e25248",
  "capturedAt": "2026-09-01T10:00:00.000Z",
  "redactedFields": ["ownerDisplayName", "ownerOrg"],
  "status": "redacted",
  "createdAt": "2026-09-12T18:00:00.000Z",
  "updatedAt": "2026-09-12T18:05:00.000Z"
}
```

---

## 4. Module Integrations

### 4.1. Module 7 Integration (Freshness Check Sync)
- **Mechanism**: Inside `services/source-ownership.service.js` (`createSourceOwnershipTag`), whenever a new tag is created, the system checks the subject's existing `dataCapturedAt`.
- **Forward-Only Guarantee**: `if (subject && (!currentDataCapturedAt || capturedAt > currentDataCapturedAt))` updates `IdentitySubject.dataCapturedAt`.
- **Rationale**: Module 7's training authorization check (`utils/training-authorization.util.js`) verifies whether `now - dataCapturedAt <= 90 days`. If backfilled or historical tags could move `dataCapturedAt` backwards, it would artificially invalidate training authorization. The forward-only guarantee ensures data freshness accurately reflects the newest verified capture date.

### 4.2. Module 2 Integration (Voice Clone Verification Provenance)
- **Mechanism**: `controllers/voice-clone.controller.js` invokes `buildProvenanceSummary(result.subjectId)` to attach `response.provenance`.
- **Distinction between `null` vs. `{ status: 'no_source_tags', chain: [] }`**:
  - `provenance: null`: Returned when `subjectId` is `null` (no candidate voice matched above threshold) or if the provenance build fails. This signifies **no subject was identified**.
  - `provenance: { status: 'no_source_tags', chain: [] }`: Returned when a subject **was positively identified**, but no source ownership tags have been enrolled or registered for that subject yet.
  - **Rationale**: Distinguishes "unknown speaker" from "known enrolled speaker who lacks provenance metadata on file".

---

## 5. Known Limitations / Open Items

1. **Content Hash Canonicalization Strategy**:
   [`utils/content-hash.util.js`](file:///c:/Users/iroma/OneDrive/Desktop/DIRF/DIRF%20repo(s)/DIRF-BACKEND/utils/content-hash.util.js) line 5 contains an unresolved design TODO:
   > `// TODO(Module 11): finalize canonicalization strategy: hash raw file bytes when DIRF stores media, or canonical JSON when DIRF stores identity metadata refs.`
2. **HTTP-Layer Unit Tests for Module 11**:
   Direct endpoint tests for `POST /api/source-tags`, `GET /api/source-tags/:subjectId`, and `PATCH /api/source-tags/:id/redact` have not yet been written at the controller unit level (though the service functions and end-to-end integration with Module 2 are thoroughly tested).
3. **External Issue Tracker Availability**:
   No in-repo issue tracker or external ticket files were logged by teammates for W2 D4.

---

## 6. How Another Engineer Would Extend This

### 6.1. Adding a New `sourceType`
1. Update the database enum migration or add a migration:
   `ALTER TYPE "enum_SourceOwnershipTags_sourceType" ADD VALUE 'new_type';`
2. Update the Sequelize model in `database/models/source-ownership-tag.model.js`:
   `type: DataTypes.ENUM('original_capture', 'derived', 'licensed', 'synthetic', 'new_type')`
3. Update the Joi validation schema in `schemas/source-ownership.schema.js`:
   `const sourceTypes = ['original_capture', 'derived', 'licensed', 'synthetic', 'new_type'];`

### 6.2. Adding a New Field to the Provenance Summary
1. In `services/source-ownership.service.js` within `buildProvenanceSummary(subjectId)`:
   - Check if the field is in `latestRedacted`:
     ```javascript
     if (!latestRedacted.includes('newField') && latestTag.newField !== undefined) {
       provenance.newField = latestTag.newField;
     }
     ```
   - If included in chain links, update the `chain.map((tag) => ...)` block similarly.
2. Update `tests/source-ownership.service.test.js` and `tests/e2e/module11-module2-traceability.e2e.test.js` assertions.

---

## 7. Verification as of 2026-09-12

### Build (`npm run build`)
```
> dirf-backend@1.0.0 build
> node --check server.js
```
*(Exit code: 0)*

### Full In-Band Test Suite (`npm test -- --runInBand --testTimeout=60000`)
```
> dirf-backend@1.0.0 test
> jest --runInBand --testTimeout=60000

PASS tests/e2e/module11-module2-traceability.e2e.test.js
PASS tests/transparency-feed.accuracy.test.js
PASS tests/voice-clone.endpoint.test.js
PASS tests/training-authorization.util.test.js
PASS tests/voice-clone-decision.util.test.js
PASS tests/source-ownership.service.test.js

Test Suites: 6 passed, 6 total
Tests:       51 passed, 51 total
Snapshots:   0 total
Time:        54.208 s
Ran all test suites.
```
*(Exit code: 0)*

### Linter (`npm run lint`)
```
> dirf-backend@1.0.0 lint
> eslint .
```
*(Exit code: 0, 0 errors, 0 warnings)*
