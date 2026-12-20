'use strict';

const crypto = require('crypto');
const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const { createAuditLog } = require('../services/audit-log.service');
const { handleCloneDetectionResult } = require('../services/clone-detection-listener.service');
const { handleAlertForCloneDetection } = require('../services/alert-listener.service');
const AlertService = require('../services/alertService');
const {
  extractStylometryFingerprint,
  computeCosineSimilarity,
} = require('../services/text-stylometry.service');
const {
  TEXT_THRESHOLDS,
  getTextProfile,
  saveTextProfile,
  hasValidTextConsent,
  classifyTextDecision,
} = require('../services/text-verification.service');
const { getCommercialRequestContext } = require('../utils/commercial-request.util');

const MODEL_INFO = Object.freeze({
  name: 'text-stylometry-engine',
  version: 'v1',
});

/**
 * Text verification endpoint handler.
 * POST /api/text-verify
 */
const verifyText = asyncHandler(async (req, res) => {
  const { subjectId, text } = req.body || {};

  // Input validation
  if (!subjectId || typeof subjectId !== 'string' || !subjectId.trim()) {
    return res.status(HTTP_STATUSES.BAD_REQUEST).json({
      error: 'subjectId is required and must be a non-empty string',
    });
  }

  if (!text || typeof text !== 'string' || !text.trim()) {
    return res.status(HTTP_STATUSES.BAD_REQUEST).json({
      error: 'text is required and must not be empty',
    });
  }

  const commercialContext = getCommercialRequestContext(req);
  const isCommercial = commercialContext.isCommercial;
  if (isCommercial) {
    return res.status(HTTP_STATUSES.FORBIDDEN).json({
      error: 'Commercial text use is disabled until text verification provides a trusted backend-resolved subject',
    });
  }
  const requestId = crypto.randomUUID();
  const processedAt = new Date().toISOString();

  // 1. Build stylometry fingerprint from sample text
  const currentFingerprint = extractStylometryFingerprint(text);

  // 2. Fetch saved profile or enroll first sample
  let savedProfile = await getTextProfile(subjectId);
  let isFirstEnrollment = false;

  if (!savedProfile) {
    savedProfile = await saveTextProfile(subjectId, currentFingerprint, text);
    isFirstEnrollment = true;
  }

  // 3. Compute cosine similarity against profile
  const similarity = isFirstEnrollment
    ? 1.0
    : computeCosineSimilarity(currentFingerprint, savedProfile);

  // 4. Check subject consent record
  const hasConsent = await hasValidTextConsent(subjectId, {
    isCommercial: Boolean(isCommercial),
  });

  // 5. Classify decision based on thresholds and consent
  const classification = classifyTextDecision(similarity, hasConsent, TEXT_THRESHOLDS);

  const confidence = similarity;
  const match = classification.match;
  const decision = classification.decision;

  // 6. Audit log entry with hash chaining
  let auditLogEntry = null;
  try {
    auditLogEntry = await createAuditLog({
      action: 'text_verification.decision',
      entityType: 'text_verification_request',
      entityId: requestId,
      actorType: req.actor?.type || 'client_app',
      actorId: req.actor?.id || null,
      details: {
        subjectId,
        decision,
        similarity,
        confidence,
        isCommercial: Boolean(isCommercial),
        isFirstEnrollment,
      },
    });
  } catch (error) {
    console.error('[Text Verification] Failed to write audit log:', error.message);
  }

  const response = {
    requestId,
    receipt: auditLogEntry?.id || requestId,
    subjectId,
    match,
    decision,
    similarity,
    confidence,
    thresholds: TEXT_THRESHOLDS,
    model: MODEL_INFO,
    processedAt,
  };

  // 7. Feed logging (Module 12) & Alert triggering (Module 4)
  try {
    await handleCloneDetectionResult({
      requestId,
      subjectId,
      match,
      decision,
      similarity,
      confidence,
      model: MODEL_INFO,
      processedAt,
    });
  } catch (feedError) {
    console.error('[Text Verification] Failed to record transparency feed:', feedError.message);
  }

  try {
    if (AlertService.shouldTriggerAlert(decision)) {
      await handleAlertForCloneDetection({
        requestId,
        subjectId,
        decision,
        similarity,
      });
    }
  } catch (alertError) {
    console.error('[Text Verification] Failed to handle alert:', alertError.message);
  }

  return res.status(HTTP_STATUSES.OK).json(response);
});

module.exports = {
  TEXT_THRESHOLDS,
  verifyText,
};
