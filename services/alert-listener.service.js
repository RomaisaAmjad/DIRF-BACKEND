const AlertService = require('./alertService');
const { IdentitySubject } = require('../database/models');

/**
 * Called directly from Module 2's controller after a decision is made.
 * Per Module 12's established pattern: this must NEVER throw — a
 * failure here must never break the user's actual verification response.
 */
async function handleAlertForCloneDetection(module2Response) {
  try {
    const { subjectId, decision, similarity } = module2Response;

    if (!subjectId) return null; // no one to alert

    const message = `Voice verification flagged: ${decision} (similarity: ${similarity})`;
    const subject = IdentitySubject && typeof IdentitySubject.findByPk === 'function'
      ? await IdentitySubject.findByPk(subjectId, { attributes: ['userId'] })
      : null;
    const alertOwnerId = subject?.userId || subjectId;

    // createAlert already checks shouldTriggerAlert internally
    // and returns null for a routine ALLOW.
    return await AlertService.createAlert(alertOwnerId, decision, message);
  } catch (err) {
    console.error('[Module 4] Failed to create alert:', err.message);
    return null;
  }
}

module.exports = { handleAlertForCloneDetection };