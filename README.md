# DIRF-BACKEND

## Readiness and authentication configuration

`GET /api/health/live` checks that the process is running. `GET /api/health` is the readiness check and returns HTTP 503 when the database is unavailable.

Set unique `JWT_SECRET` and `CONSENT_JWT_SECRET` values before deploying. Production startup fails when the login JWT secret is missing, and token verification uses the shared login-token verifier rather than a built-in fallback key.

Run the new user-name migration after deploying the signup change so full names are persisted for newly registered accounts.

Security alerts are stored in the database; database outages are surfaced as service errors rather than returning transient in-memory alert data. Voice verification does not create synthetic embeddings when its model service is unavailable.