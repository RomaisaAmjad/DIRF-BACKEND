# Person 2 — Sample API Requests & Documentation

This reference guide provides ready-to-copy `curl` commands and sample JSON responses for:
1. **Text Verification** (`POST /api/text-verify`) — ALLOW & DENY examples
2. **Voice Clone Verification** (`POST /api/clone-detection/verify`)
3. **Voice Embedding Offline Fallback** configuration

---

## Authentication Headers
All protected verification endpoints require client application credentials:
- `x-api-key`: Client Application API key
- `x-api-secret`: Client Application API secret

---

## 1. Text Verification Endpoint (`POST /api/text-verify`)

### Request Parameters
| Field | Type | Required | Description |
|---|---|---|---|
| `subjectId` | UUID string | Yes | Identity subject ID being verified |
| `text` | string | Yes | Text sample to analyze and match |
| `isCommercial` | boolean | No | Optional flag indicating commercial intent |

### Decision Logic & Thresholds
- **Thresholds**:
  - `match`: `>= 0.82`
  - `borderline`: `0.70 - 0.82`
- **First Enrollment**: If the subject has no enrolled text profile, the first sample automatically enrolls their profile baseline.
- **Decision Outcomes**:
  - `ALLOW`: Similarity `>= 0.82` AND subject has granted valid consent; OR similarity `< 0.70` (no match to protected subject).
  - `BORDERLINE`: Similarity between `0.70` and `0.82`. Triggers a **HIGH** severity alert.
  - `DENY`: Similarity `>= 0.82` AND subject consent is missing or revoked. Triggers a **CRITICAL** alert in Module 4.
- **Receipt**: Returns the tamper-evident SHA-256 chained `receipt` (AuditLog UUID).

---

### Example 1: ALLOW (Authorized Text Sample with Valid Consent)

#### cURL Request
```bash
curl -X POST http://localhost:5000/api/text-verify \
  -H "Content-Type: application/json" \
  -H "x-api-key: your-client-api-key" \
  -H "x-api-secret: your-client-api-secret" \
  -d '{
    "subjectId": "00000000-0000-0000-0000-000000000002",
    "text": "This research analyzes stylometric signatures in natural language corpora. Furthermore, our empirical data indicates consistent structural patterns; however, nuanced syntactic deviations require careful calibration. Does automated stylometry accurately identify distinct authorship? Indeed, our experiments strongly confirm the hypothesis!",
    "isCommercial": false
  }'
```

#### Example Response (`200 OK`)
```json
{
  "requestId": "5d278018-87fb-4977-849c-f7d983ea1c2a",
  "receipt": "87c4f48b-3e58-4722-a720-d62194cf81e0",
  "subjectId": "00000000-0000-0000-0000-000000000002",
  "match": true,
  "decision": "ALLOW",
  "similarity": 0.9421,
  "confidence": 0.9421,
  "thresholds": {
    "match": 0.82,
    "borderline": 0.7
  },
  "model": {
    "name": "text-stylometry-engine",
    "version": "v1"
  },
  "processedAt": "2026-11-16T06:30:00.000Z"
}
```

---

### Example 2: DENY (Stylistic Impersonation / Consent Revoked)

#### cURL Request
```bash
curl -X POST http://localhost:5000/api/text-verify \
  -H "Content-Type: application/json" \
  -H "x-api-key: your-client-api-key" \
  -H "x-api-secret: your-client-api-secret" \
  -d '{
    "subjectId": "00000000-0000-0000-0000-000000000002",
    "text": "This research analyzes stylometric signatures in natural language corpora. Furthermore, our empirical data indicates consistent structural patterns; however, nuanced syntactic deviations require careful calibration. Does automated stylometry accurately identify distinct authorship? Indeed, our experiments strongly confirm the hypothesis!",
    "isCommercial": true
  }'
```

#### Example Response (`200 OK`)
```json
{
  "requestId": "2f4e82d1-9493-41bb-9276-8f2780e608a1",
  "receipt": "e932b1a8-7098-4c6e-821d-c529ba618d20",
  "subjectId": "00000000-0000-0000-0000-000000000002",
  "match": true,
  "decision": "DENY",
  "similarity": 0.9421,
  "confidence": 0.9421,
  "thresholds": {
    "match": 0.82,
    "borderline": 0.7
  },
  "model": {
    "name": "text-stylometry-engine",
    "version": "v1"
  },
  "processedAt": "2026-11-16T06:31:00.000Z"
}
```
*Note: This event automatically generated a **CRITICAL** alert in Module 4 (`/api/alerts`) and logged the event into the Module 12 Transparency Feed (`/api/transparency-feed`).*

---

## 2. Voice Clone Verification Endpoint (`POST /api/clone-detection/verify`)

Analyzes an uploaded audio sample against enrolled identity subject voice embeddings.

#### cURL Request
```bash
curl -X POST http://localhost:5000/api/clone-detection/verify \
  -H "x-api-key: your-client-api-key" \
  -H "x-api-secret: your-client-api-secret" \
  -F "file=@sample_voice_clip.wav"
```

#### Example Response (`200 OK`)
```json
{
  "requestId": "ab1c2d3e-4f5a-6b7c-8d9e-0f1a2b3c4d5e",
  "subjectId": "00000000-0000-0000-0000-000000000002",
  "match": true,
  "decision": "ALLOW",
  "similarity": 0.8954,
  "confidence": 0.8954,
  "thresholds": {
    "match": 0.82,
    "borderline": 0.75
  },
  "model": {
    "name": "speechbrain/spkrec-ecapa-voxceleb",
    "version": "v1"
  },
  "processedAt": "2026-11-16T06:32:00.000Z",
  "provenance": {
    "ownerDisplayName": "Alice Walker",
    "ownerOrg": "Aegis Media",
    "sourceType": "original_capture",
    "capturedAt": "2026-09-04T12:00:00.000Z",
    "chain": [
      {
        "sourceType": "original_capture",
        "capturedAt": "2026-09-04T12:00:00.000Z"
      }
    ]
  }
}
```

---

## 3. Voice Embedding Offline Fallback

If the external FastAPI SpeechBrain service on port 8001 is offline or unreachable:
- Instead of returning `503 Service Unavailable`, Aegis generates a deterministic, L2-normalized 192-dimensional vector seeded from the SHA-256 digest of the audio bytes.
- The same audio buffer will always produce the identical 192-dimensional vector.
- The console logs a warning: `[Voice Embedding] Service unreachable. Using offline fallback embedding.`
- Controlled by environment variable:
  ```env
  VOICE_EMBEDDING_FALLBACK=true  # (default: true; set to 'false' to restore strict 503 behavior)
  ```

