const { recordFeedEvent } = require('./transparency-feed.service');

/**
 * Takes Module 2's raw response (from POST /api/clone-detection/verify)
 * and records it into the Module 12 transparency feed, mapped to our
 * schema.
 *
 * IMPORTANT: This function NEVER throws. It's called directly from
 * Module 2's controller (Tayyaba confirmed this pattern) — if feed
 * logging fails for any reason, the user's actual verification
 * response must still succeed. A logging side-effect must never
 * break the primary flow.
 *
 * Per Module 2's interface doc:
 * - subjectId can be null if no enrolled voice matched at all — in
 *   that case there's no one to attribute the feed entry to, so we
 *   skip recording (nothing to show anyone).
 * - `decision` (ALLOW/DENY/BORDERLINE) is what Module 4 and Module 12
 *   should key off of — NOT the raw `match` boolean.
 */
async function handleCloneDetectionResult(module2Response) {
  try {
    const { requestId, subjectId, decision, similarity, confidence, model, processedAt } = module2Response;

    if (!subjectId) {
      // No enrolled voice matched anyone — nothing to attribute this to.
      return null;
    }

    const entry = await recordFeedEvent({
      subjectId,
      sourceModule: 'clone_detection',
      action: 'voice_verification',
      decision,
      entityType: 'clone_detection_request',
      entityId: requestId,
      actorType: 'system',
      details: {
        similarity,
        confidence,
        modelName: model?.name,
        modelVersion: model?.version,
      },
      occurredAt: processedAt ? new Date(processedAt) : new Date(),
    });

    return entry;
  } catch (err) {
    // Deliberately swallow the error — this is a logging side-effect,
    // not part of the critical path. Log it for our own visibility,
    // but never let it propagate up into Module 2's response.
    console.error('[Module 12] Failed to record transparency feed entry:', err.message);
    return null;
  }
}

module.exports = { handleCloneDetectionResult };