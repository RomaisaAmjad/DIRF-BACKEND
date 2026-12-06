'use strict';

const { Op } = require('sequelize');
const crypto = require('crypto');
const {
  DataAccessLog,
  ExfiltrationIncident,
  ClientApplication,
  User,
} = require('../database/models');
const AlertService = require('./alertService');
const { createAuditLog } = require('./audit-log.service');
const { DECISION_TYPES } = require('../enums/decisionTypes');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination.util');
const { NotFoundError, ValidationError } = require('../errors/error-classes.error');

const SAFE_ENDPOINTS = new Set(['/api/health', '/api/health/live', '/']);

function getDetectorConfig(overrides = {}) {
  return {
    windowSeconds: Number(overrides.windowSeconds ?? process.env.EXFIL_WINDOW_SECONDS ?? 60),
    mediumRateThreshold: Number(overrides.mediumRateThreshold ?? process.env.EXFIL_RATE_THRESHOLD ?? 15),
    criticalRateThreshold: Number(overrides.criticalRateThreshold ?? process.env.EXFIL_CRITICAL_THRESHOLD ?? 30),
    multiSubjectThreshold: Number(overrides.multiSubjectThreshold ?? process.env.EXFIL_MULTI_SUBJECT_THRESHOLD ?? 5),
    cooldownSeconds: Number(overrides.cooldownSeconds ?? process.env.EXFIL_COOLDOWN_SECONDS ?? 300),
  };
}

function isSafeEndpoint(endpoint) {
  if (!endpoint || typeof endpoint !== 'string') return false;
  const normalized = endpoint.split('?')[0].trim();
  return SAFE_ENDPOINTS.has(normalized);
}

async function resolveAlertRecipientUserId(preferredUserId = null) {
  if (preferredUserId) return preferredUserId;
  const staffUser = await User.findOne({
    where: { role: { [Op.in]: ['admin', 'staff'] }, isActive: true },
    attributes: ['id'],
  });
  return staffUser?.id || null;
}

function determineRuleAndSeverity({ requestCount, distinctSubjectCount }, config) {
  if (requestCount >= config.criticalRateThreshold) {
    return {
      ruleTriggered: 'RATE_SPIKE_CRITICAL',
      severity: 'CRITICAL',
      threshold: config.criticalRateThreshold,
      status: 'blocked',
      actionTaken: 'client_suspended',
    };
  }
  if (distinctSubjectCount >= config.multiSubjectThreshold) {
    return {
      ruleTriggered: 'MULTI_SUBJECT_HARVEST',
      severity: 'HIGH',
      threshold: config.multiSubjectThreshold,
      status: 'blocked',
      actionTaken: 'client_suspended',
    };
  }
  if (requestCount >= config.mediumRateThreshold) {
    return {
      ruleTriggered: 'RATE_SPIKE_MEDIUM',
      severity: 'MEDIUM',
      threshold: config.mediumRateThreshold,
      status: 'investigating',
      actionTaken: 'rate_limited',
    };
  }
  return null;
}

/**
 * Evaluates recent Module 14 DataAccessLog activity in a sliding window
 * for a given client application or actor.
 */
async function evaluateClientAccess({
  clientAppId = null,
  actorId = null,
  actorType = null,
  endpoint = null,
  targetUserId = null,
  config: configOverrides = {},
} = {}) {
  if (isSafeEndpoint(endpoint)) {
    return { detected: false, skipped: true, reason: 'safe_endpoint' };
  }

  if (!clientAppId && !actorId) {
    throw new ValidationError('clientAppId or actorId is required for exfiltration evaluation');
  }

  const config = getDetectorConfig(configOverrides);
  const now = new Date();
  const windowStart = new Date(now.getTime() - config.windowSeconds * 1000);

  const scopeWhere = clientAppId ? { clientAppId } : { actorId };
  const recentLogs = await DataAccessLog.findAll({
    where: {
      ...scopeWhere,
      createdAt: { [Op.gte]: windowStart },
    },
    attributes: ['id', 'tableName', 'recordId', 'operation', 'createdAt'],
    order: [['createdAt', 'DESC']],
  });

  const requestCount = recentLogs.length;
  const distinctSubjectCount = new Set(
    recentLogs.map((row) => row.recordId).filter(Boolean)
  ).size;

  const match = determineRuleAndSeverity({ requestCount, distinctSubjectCount }, config);
  if (!match) {
    return {
      detected: false,
      requestCount,
      distinctSubjectCount,
      windowSeconds: config.windowSeconds,
    };
  }

  // Cooldown / deduplication check to prevent alert spam
  const existingIncident = await ExfiltrationIncident.findOne({
    where: {
      ...(clientAppId ? { clientAppId } : { actorId }),
      ruleTriggered: match.ruleTriggered,
      cooldownUntil: { [Op.gt]: now },
    },
    order: [['createdAt', 'DESC']],
  });

  if (existingIncident) {
    return {
      detected: true,
      deduplicated: true,
      incident: existingIncident,
      requestCount,
      distinctSubjectCount,
    };
  }

  const cooldownUntil = new Date(now.getTime() + config.cooldownSeconds * 1000);
  const incident = await ExfiltrationIncident.create({
    clientAppId,
    actorId: actorId ? String(actorId) : null,
    actorType,
    ruleTriggered: match.ruleTriggered,
    requestCount,
    threshold: match.threshold,
    windowSeconds: config.windowSeconds,
    severity: match.severity,
    status: match.status,
    actionTaken: match.actionTaken,
    cooldownUntil,
    evidence: {
      requestCount,
      distinctSubjectCount,
      windowSeconds: config.windowSeconds,
      endpoint: endpoint || null,
      sampleTables: Array.from(new Set(recentLogs.map((l) => l.tableName).filter(Boolean))),
      evaluatedAt: now.toISOString(),
    },
  });

  // Staged defensive response: suspend client on HIGH/CRITICAL
  let clientSuspended = false;
  if ((match.severity === 'CRITICAL' || match.severity === 'HIGH') && clientAppId) {
    await ClientApplication.update(
      { isActive: false },
      { where: { id: clientAppId } }
    );
    clientSuspended = true;
  }

  // Trigger Module 4 real-time alert
  const alertUserId = await resolveAlertRecipientUserId(targetUserId);
  let alert = null;
  if (alertUserId) {
    const decision = match.severity === 'CRITICAL'
      ? DECISION_TYPES.DENY
      : DECISION_TYPES.BORDERLINE;
    const message = `Exfiltration threat (${match.ruleTriggered}): ${requestCount} requests in ${config.windowSeconds}s. Action: ${match.actionTaken}.`;
    alert = await AlertService.createAlert(alertUserId, decision, message);
  }

  // Record tamper-evident audit entry
  await createAuditLog({
    action: clientSuspended ? 'exfiltration.client_suspended' : 'exfiltration.detected',
    entityType: 'ExfiltrationIncident',
    entityId: incident.id,
    actorType: actorType || 'system',
    actorId: actorId ? String(actorId) : (clientAppId || 'exfiltration_detector'),
    details: {
      clientAppId,
      ruleTriggered: match.ruleTriggered,
      severity: match.severity,
      actionTaken: match.actionTaken,
      requestCount,
      distinctSubjectCount,
      alertId: alert?.id || null,
    },
  });

  return {
    detected: true,
    deduplicated: false,
    clientSuspended,
    alert,
    incident,
  };
}

async function listThreats(query = {}) {
  const { page, limit, offset } = parsePagination(query);
  const where = {};
  if (query.status) where.status = query.status;
  if (query.severity) where.severity = query.severity;
  if (query.clientAppId) where.clientAppId = query.clientAppId;

  const { rows, count } = await ExfiltrationIncident.findAndCountAll({
    where,
    include: [
      {
        model: ClientApplication,
        as: 'clientApplication',
        attributes: ['id', 'name', 'appKey', 'isActive'],
        required: false,
      },
    ],
    order: [['createdAt', 'DESC']],
    limit,
    offset,
  });

  return {
    threats: rows,
    total: count,
    pagination: buildPaginationMeta({ total: count, page, limit }),
  };
}

async function getThreatById(id) {
  const incident = await ExfiltrationIncident.findByPk(id, {
    include: [
      {
        model: ClientApplication,
        as: 'clientApplication',
        attributes: ['id', 'name', 'appKey', 'isActive'],
        required: false,
      },
    ],
  });
  if (!incident) {
    throw new NotFoundError('Exfiltration incident');
  }
  return incident;
}

async function reactivateClientApplication({ clientAppId, actor, notes = null }) {
  const application = await ClientApplication.findByPk(clientAppId);
  if (!application) {
    throw new NotFoundError('ClientApplication');
  }

  await application.update({ isActive: true });

  const now = new Date();
  await ExfiltrationIncident.update(
    {
      status: 'resolved',
      resolvedBy: actor?.id ? String(actor.id) : 'system',
      resolvedAt: now,
      resolutionNotes: notes || 'Client reactivated by authorized administrator',
    },
    {
      where: {
        clientAppId,
        status: { [Op.in]: ['detected', 'investigating', 'blocked'] },
      },
    }
  );

  await createAuditLog({
    action: 'exfiltration.client_reactivated',
    entityType: 'ClientApplication',
    entityId: application.id,
    actorType: actor?.type || 'staff',
    actorId: actor?.id ? String(actor.id) : null,
    details: {
      appKey: application.appKey,
      notes,
    },
  });

  return application;
}

/**
 * Controlled development/test-only simulation of a burst access attack.
 */
async function simulateAttack({
  clientAppId = null,
  actor = {},
  targetUserId = null,
  burstCount = 30,
  endpoint = '/api/consent',
} = {}) {
  let targetClientId = clientAppId;
  if (!targetClientId) {
    const existingApp = await ClientApplication.findOne({ order: [['createdAt', 'ASC']] });
    if (existingApp) {
      targetClientId = existingApp.id;
    } else {
      const created = await ClientApplication.create({
        appKey: `sim-client-${Date.now()}`,
        name: 'Simulated Test Client',
        apiKey: `sim-key-${crypto.randomBytes(6).toString('hex')}`,
        apiSecretHash: 'simulation-secret',
        isActive: true,
      });
      targetClientId = created.id;
    }
  }

  const safeCount = Math.max(1, Math.min(Number(burstCount) || 30, 100));
  const now = new Date();
  const batch = Array.from({ length: safeCount }, (_, index) => ({
    tableName: 'ConsentRecords',
    recordId: crypto.randomUUID(),
    operation: 'SELECT',
    actorType: 'client_app',
    actorId: targetClientId,
    clientAppId: targetClientId,
    newData: { simulated: true, seq: index + 1, endpoint },
    createdAt: now,
    updatedAt: now,
  }));

  await DataAccessLog.bulkCreate(batch);

  const result = await evaluateClientAccess({
    clientAppId: targetClientId,
    actorId: targetClientId,
    actorType: 'client_app',
    endpoint,
    targetUserId: targetUserId || actor?.id || null,
  });

  return {
    simulatedRequests: safeCount,
    clientAppId: targetClientId,
    ...result,
  };
}

module.exports = {
  getDetectorConfig,
  isSafeEndpoint,
  evaluateClientAccess,
  listThreats,
  getThreatById,
  reactivateClientApplication,
  simulateAttack,
};
