const crypto = require('crypto');
const asyncHandler = require('../middlewares/async-handler.middleware');
const { HTTP_STATUSES } = require('../enums/http-status.enum');
const { createAuditLog } = require('../services/audit-log.service');
const { handleCloneDetectionResult } = require('../services/clone-detection-listener.service');
const { createVoiceEmbedding } = require('../services/voice-embedding-client.service');
const { findClosestVoiceSubject, hasValidVoiceConsent } = require('../services/voice-clone-search.service');
const { DEFAULT_THRESHOLDS, classifyVoiceDecision } = require('../utils/voice-clone-decision.util');
const { buildProvenanceSummary } = require('../services/source-ownership.service');
const { handleAlertForCloneDetection } = require('../services/alert-listener.service');
const { recordCommercialUsage } = require('../services/royalty.service');
const { getCommercialRequestContext } = require('../utils/commercial-request.util');


const MODEL_FALLBACK = {
  name: process.env.VOICE_MODEL_NAME || 'speechbrain/spkrec-ecapa-voxceleb',
  version: process.env.VOICE_MODEL_VERSION || 'v1',
};

const verifyVoiceClone = asyncHandler(async (req, res) => {
  if (!req.file) {
    return res.status(HTTP_STATUSES.BAD_REQUEST).json({ error: 'Audio file is required' });
  }
  const commercialContext = getCommercialRequestContext(req);

  const requestId = crypto.randomUUID();
  const embeddingResult = await createVoiceEmbedding(req.file.buffer, req.file.originalname);
  const candidate = await findClosestVoiceSubject(embeddingResult.embedding);
  const processedAt = new Date().toISOString();

  let result;
  if (!candidate) {
    result = {
      match: false,
      decision: 'ALLOW',
      subjectId: null,
      similarity: 0,
      confidence: 0,
    };
  } else {
    const hasConsent = await hasValidVoiceConsent(candidate.subjectId);
    const classification = classifyVoiceDecision(
      candidate.similarity,
      hasConsent,
      DEFAULT_THRESHOLDS
    );
    result = {
      ...classification,
      subjectId: classification.match || classification.decision === 'BORDERLINE'
        ? candidate.subjectId
        : null,
      similarity: candidate.similarity,
      confidence: candidate.similarity,
    };
  }

  let provenance = null;
  if (result.subjectId) {
    try {
      provenance = await buildProvenanceSummary(result.subjectId);
    } catch (error) {
      console.error('[Voice Clone] Failed to build provenance summary:', error.message);
      provenance = null;
    }
  }

  const response = {
    requestId,
    subjectId: result.subjectId,
    match: result.match,
    decision: result.decision,
    similarity: result.similarity,
    confidence: result.confidence,
    thresholds: DEFAULT_THRESHOLDS,
    model: embeddingResult.model || MODEL_FALLBACK,
    processedAt,
    provenance,
  };

  let auditLogEntry = null;
  try {
    auditLogEntry = await createAuditLog({
      action: 'voice_verification.decision',
      entityType: 'clone_detection_request',
      entityId: requestId,
      actorType: req.actor.type,
      actorId: req.actor.id,
      details: {
        subjectId: response.subjectId,
        decision: response.decision,
        similarity: response.similarity,
        confidence: response.confidence,
      },
    });
  } catch (error) {
    console.error('[Clone Detection] Failed to write audit log:', error.message);
  }

  let commercialDenied = false;
  if (commercialContext.isCommercial) {
    if (response.decision !== 'ALLOW' || !response.subjectId) {
      commercialDenied = true;
      response.commercialUse = {
        allowed: false,
        reason: 'Commercial use requires an ALLOW decision linked to an identity subject',
      };
    } else {
      const commercialResult = await recordCommercialUsage({
        subjectId: response.subjectId,
        auditLogId: auditLogEntry ? auditLogEntry.id : null,
        clientAppId: req.clientApp.id,
        idempotencyKey: commercialContext.idempotencyKey,
        usageType: 'voice_commercial_synthesis',
        actor: req.actor,
      });
      response.commercialUse = {
        allowed: commercialResult.allowed,
        reason: commercialResult.reason,
        policyId: commercialResult.policyId,
        royaltyRequired: commercialResult.royaltyRequired,
      };
      if (commercialResult.royalty) {
        response.royalty = {
          id: commercialResult.royalty.id,
          amount: commercialResult.royalty.amount,
          currency: commercialResult.royalty.currency,
          status: commercialResult.royalty.status,
          duplicate: commercialResult.duplicate === true,
        };
      }
      commercialDenied = !commercialResult.allowed;
    }
  }

  await handleCloneDetectionResult(response);

  await handleAlertForCloneDetection(response);

  return res.status(commercialDenied ? HTTP_STATUSES.FORBIDDEN : HTTP_STATUSES.OK).json(response);
});

module.exports = { verifyVoiceClone };