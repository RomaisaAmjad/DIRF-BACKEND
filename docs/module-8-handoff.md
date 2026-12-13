# Module 8 API handoff

This contract is for the frontend integration. All ledger endpoints require a user JWT in `Authorization: Bearer <user-token>`. The backend derives the owner subject from that user. An administrator may query all subjects and may settle; ordinary users cannot settle records. Client-app credentials are for verification requests only, not for reading or settling the ledger.

## Ledger endpoints

### `GET /api/royalties`

Optional query parameters: `status=pending|paid|rejected`, `page`, `limit`. Only admins may add `subjectId`; an owner requesting a different subject receives `403`.

Example:

```http
GET /api/royalties?status=pending&page=1&limit=10
Authorization: Bearer <user-token>
```

```json
{
  "count": 1,
  "royalties": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "subjectId": "22222222-2222-4222-8222-222222222222",
      "clientAppId": "33333333-3333-4333-8333-333333333333",
      "amount": "1.25",
      "currency": "USD",
      "status": "pending",
      "usageType": "voice_commercial_synthesis",
      "rateFormula": "flat_per_usage_v1",
      "createdAt": "2026-12-06T10:00:00.000Z"
    }
  ],
  "pagination": {
    "total": 1,
    "page": 1,
    "limit": 10,
    "totalPages": 1,
    "hasNextPage": false,
    "hasPrevPage": false
  }
}
```

Empty result: `{"count":0,"royalties":[],"pagination":{"total":0,"page":1,"limit":10,"totalPages":1,"hasNextPage":false,"hasPrevPage":false}}`.

### `GET /api/royalties/stats`

Returns aggregated values only for the authenticated subject (or authorized admin scope).

```json
{
  "currencies": {
    "USD": {
      "pending": { "count": 1, "amount": "1.25" },
      "paid": { "count": 0, "amount": "0.00" },
      "rejected": { "count": 0, "amount": "0.00" },
      "totalAccrued": "1.25"
    }
  }
}
```

### `GET /api/royalties/:id`

Returns one record in the caller's scope. An owner's request for another owner's ID returns `404`.

### `PATCH /api/royalties/:id/settle`

Admin JWT required. Only `pending` records can be changed, and a second settlement returns `409`.

```http
PATCH /api/royalties/11111111-1111-4111-8111-111111111111/settle
Authorization: Bearer <admin-token>
Content-Type: application/json

{"status":"paid"}
```

Response contains the updated `royalty` and `settlement` with `auditLogId`, `recordedAt`, `actorId`, and `paymentTransferConfirmed: false`. `paid` is a ledger status, not proof of money transfer. `rejected` is also allowed instead of `paid`.

Errors use `401` for missing/invalid authentication, `403` for policy or role denial, `404` for inaccessible records, `409` for duplicate keys or invalid settlement state, `400` for invalid input, and `503` for missing pricing configuration. Database errors are not returned as successful empty ledgers.

## Configure a client application

Only an administrator JWT can enable commercial requests for an already registered client app:

```http
PATCH /api/client-applications/33333333-3333-4333-8333-333333333333/commercial-access
Authorization: Bearer <admin-token>
Content-Type: application/json

{"enabled":true}
```

The response contains only the application ID/name, the enabled flag, and its audit-log ID; it never includes app credentials. Newly registered apps default to commercial-disabled.

## Commercial verification

`POST /api/clone-detection/verify` returns the voice identity decision. Commercial voice use is separately authorized by the registered app's `commercialUseEnabled` setting and the subject's active `allowCommercialUse` policy flag. A client-supplied `isCommercial` cannot grant or downgrade permission. A commercial app must send a stable `Idempotency-Key` for each usage event.

If allowed with `royaltyRequired: true`, one pending royalty is created using the configured flat per-event price. If `royaltyRequired: false`, no royalty is created. Missing, revoked, or disallowing policy returns `403`. A similarity `ALLOW` does not override this result.

Commercial text verification currently fails closed: the text endpoint uses a client-supplied subject ID rather than resolving the subject itself, so it cannot safely create a commercial ledger event yet. Text similarity alone does not grant commercial rights.

The owner policy endpoints accept `allowCommercialUse` in both `POST /api/asset-rights` and `PATCH /api/asset-rights/:id`; requests use the owner's bearer JWT. Example update body:

```json
{"allowCommercialUse":true,"royaltyRequired":true}
```

## Test setup

Use disposable test accounts and client applications; do not use real identity data.

| Test identity | Policy | Registered app |
|---|---|---|
| Subject A (`22222222-2222-4222-8222-222222222222`) | Active; `allowCommercialUse:true`; `royaltyRequired:true` | App A; `commercialUseEnabled:true` |
| Subject B (`44444444-4444-4444-8444-444444444444`) | Active; `allowCommercialUse:false` or revoked | App A |
| Subject C (create a separate disposable subject) | Active; `allowCommercialUse:true`; `royaltyRequired:false` | App A |

These are illustrative UUIDs only. Create the actual records through the test account's consent/policy workflow and the authorized application-registration process. Existing client apps default to commercial-disabled until explicitly enabled by an administrator through the endpoint above. Configure `ROYALTY_AMOUNT_PER_USAGE` and `ROYALTY_CURRENCY` before testing an eligible event.

## Browser integration status

The frontend integration is now implemented in `DIRF-FRONTEND/dirf-frontend`:

- Next.js proxy routes cover royalty list, statistics, detail, settlement, and client-app commercial access. They forward the user's bearer token and preserve backend response codes and messages. The list proxy does not forward a client-supplied `subjectId`.
- `/royalties` displays currency-specific decimal-string totals, a paginated/filterable ledger, record details, and admin-only settlement and client-app access controls. `paid` is labelled as a ledger status, not a bank transfer.
- The Asset Rights page exposes `allowCommercialUse` separately from `royaltyRequired`.
- The existing voice-verification page has a clearly marked development-only commercial test control. It generates an idempotency key and keeps it available for retries; the backend still decides whether the app and policy permit commercial use.

The admin app-access control requires the ID of an already registered client app; the handoff does not provide an app-list endpoint. The UI role check is only for display. Backend role checks remain authoritative.

The UI build and focused backend royalty/asset-rights tests pass, but the real end-to-end browser scenarios are not yet verified. The additive Module 8 migration was applied to the approved development database on 2026-12-06. Configure `ROYALTY_AMOUNT_PER_USAGE` and `ROYALTY_CURRENCY` before attempting an eligible commercial request. Use disposable identities and a disposable registered client application only.
