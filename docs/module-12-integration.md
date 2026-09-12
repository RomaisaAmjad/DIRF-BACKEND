# Module 12 (Transparency Feed) — Integration Guide for Module 2

## How to call it

From your controller, after computing the decision:

\`\`\`js
const { handleCloneDetectionResult } = require('../services/clone-detection-listener.service');

// ... after you've built your response object ...
await handleCloneDetectionResult(module2ResponseObject);
\`\`\`

Pass it the exact same object you're about to send back to the
client — no transformation needed on your end.

## Guarantees

- **This function never throws.** If anything goes wrong internally
  (DB issue, unexpected data), it logs the error and returns `null`
  — it will never crash or delay your response.
- Call it with `await`, but you don't need to wrap it in try/catch —
  that's already handled inside.
- If `subjectId` is `null` (no match found), it silently does
  nothing — no error, just skips.

## What it expects

The exact response shape from your interface: `requestId`,
`subjectId`, `match`, `decision`, `similarity`, `confidence`,
`thresholds`, `model`, `processedAt`, `provenance`.