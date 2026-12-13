# DIRF-BACKEND

## Readiness and authentication configuration

`GET /api/health/live` checks that the process is running. `GET /api/health` is the readiness check and returns HTTP 503 when the database is unavailable.

Set unique `JWT_SECRET` and `CONSENT_JWT_SECRET` values before deploying. Production startup fails when the login JWT secret is missing, and token verification uses the shared login-token verifier rather than a built-in fallback key.

Run the new user-name migration after deploying the signup change so full names are persisted for newly registered accounts.

Security alerts are stored in the database; database outages are surfaced as service errors rather than returning transient in-memory alert data. Voice verification does not create synthetic embeddings when its model service is unavailable.

## Module 8 royalty ledger

Commercial usage requires both a commercial-enabled client application and an active subject asset-rights policy with `allowCommercialUse: true`. The verification decision is not commercial authorization. Applications enabled for commercial use must send an `Idempotency-Key` header; the backend derives the subject from its verification result and checks the active policy before recording a royalty.

Set `ROYALTY_AMOUNT_PER_USAGE` to an approved positive amount (up to two decimal places) and `ROYALTY_CURRENCY` to an uppercase three-letter currency code. There is no default amount. A missing or invalid price prevents royalty creation.

The authenticated owner can call `GET /api/royalties`, `GET /api/royalties/stats`, and `GET /api/royalties/:id`. Only an authenticated administrator can call `PATCH /api/royalties/:id/settle` with `{ "status": "paid" }` or `{ "status": "rejected" }`. A `paid` record means its ledger status was updated; it does not confirm a bank transfer. See [docs/module-8-handoff.md](./docs/module-8-handoff.md) for request examples and the frontend integration notes.

Administrators enable a registered client app for commercial requests with `PATCH /api/client-applications/:id/commercial-access` and `{ "enabled": true }`; this change is audited. Commercial text verification remains disabled until its subject can be resolved by the backend rather than supplied by the caller.

## Disposable test client app

For a development database only, create a disposable client app with:

```powershell
npm run provision:test-app -- --name="Aegis Module 8 Test App" --output="C:\Users\YOU\Aegis-test-app.json"
```

The command writes the app ID, API key, and API secret to the specified local file. Do not commit or paste them into chat. The script refuses to run when `NODE_ENV=production`, creates the app with commercial access disabled, and does not change existing apps. Enable it later through the admin-only `/royalties` screen or `PATCH /api/client-applications/:id/commercial-access`.

The current database has no admin account. Create a disposable one only in development:

```powershell
npm run provision:test-admin -- --output="C:\Users\YOU\Aegis-test-admin.json"
```

The command creates an admin account and writes its generated login credentials to the specified file. Delete the file after testing. Never use this script in production.