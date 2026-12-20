const { AssetRightsPolicy } = require('../database/models');
const { createAuditLog } = require('./audit-log.service');
const { ForbiddenError } = require('../errors/error-classes.error');

/**
 * Create a new asset rights policy for a subject.
 * Sets status to 'active' and stamps the effective date.
 */
async function createPolicy(values, actor) {
  const record = await AssetRightsPolicy.create(
    { ...values, status: 'active', effectiveAt: new Date() },
    actorOptions(actor)
  );

  await createAuditLog({
    action: 'asset_rights.created',
    entityType: 'AssetRightsPolicy',
    entityId: record.id,
    actorType: actor.type,
    actorId: actor.id,
    details: {
      subjectId: record.subjectId,
      allowResale: record.allowResale,
      allowTransfer: record.allowTransfer,
      allowCommercialUse: record.allowCommercialUse,
      royaltyRequired: record.royaltyRequired,
    },
  });

  return record;
}

/**
 * Fetch the most recent active policy for a given subject.
 * Returns null if none exists.
 */
async function getPolicy(subjectId) {
  return AssetRightsPolicy.findOne({
    where: { subjectId, status: 'active' },
    order: [['createdAt', 'DESC']],
  });
}

/**
 * Update the permission flags on an existing policy.
 * Bumps policyVersion so a change in resale/transfer rights is traceable.
 */
async function updatePolicy(id, values, actor) {
  const record = await AssetRightsPolicy.findByPk(id);
  if (!record) return null;

  const updatedFields = {
    allowResale: values.allowResale !== undefined ? values.allowResale : record.allowResale,
    allowTransfer: values.allowTransfer !== undefined ? values.allowTransfer : record.allowTransfer,
    allowCommercialUse: values.allowCommercialUse !== undefined ? values.allowCommercialUse : record.allowCommercialUse,
    royaltyRequired: values.royaltyRequired !== undefined ? values.royaltyRequired : record.royaltyRequired,
    notes: values.notes !== undefined ? values.notes : record.notes,
    policyVersion: record.policyVersion + 1,
  };

  await record.update(updatedFields, actorOptions(actor));

  await createAuditLog({
    action: 'asset_rights.updated',
    entityType: 'AssetRightsPolicy',
    entityId: record.id,
    actorType: actor.type,
    actorId: actor.id,
    details: { updatedFields },
  });

  return record;
}

/**
 * Revoke an existing policy.
 */
async function revokePolicy(id, actor) {
  const record = await AssetRightsPolicy.findByPk(id);
  if (!record) return null;

  await record.update({ status: 'revoked', revokedAt: new Date() }, actorOptions(actor));

  await createAuditLog({
    action: 'asset_rights.revoked',
    entityType: 'AssetRightsPolicy',
    entityId: record.id,
    actorType: actor.type,
    actorId: actor.id,
    details: { status: record.status, revokedAt: record.revokedAt },
  });

  return record;
}

/**
 * THE RULE-CHECK.
 * Call this before allowing any resale or transfer action involving a
 * subject's identity/clone (DIRF-VP-006 / DIRF-TR-004). Looks up the
 * subject's active policy and returns whether the action is permitted,
 * plus whether a royalty is owed if it goes ahead.
 *
 * No active policy on file = denied by default (fail closed, not open).
 * Every check is written to the audit log so there is a record of who
 * asked permission for what, and what the answer was (Domain 5 traceability).
 */
async function checkPolicy(subjectId, action, actor) {
  const policy = await getPolicy(subjectId);

  let result;
  if (!policy) {
    result = {
      allowed: false,
      reason: 'No active asset rights policy on file for this subject — action defaults to denied.',
      royaltyRequired: null,
      policyId: null,
    };
  } else {
    const allowed = action === 'resale' ? policy.allowResale : policy.allowTransfer;
    result = {
      allowed,
      reason: allowed
        ? `${action} is permitted under the subject's active policy (v${policy.policyVersion}).`
        : `${action} is not permitted under the subject's active policy (v${policy.policyVersion}).`,
      royaltyRequired: policy.royaltyRequired,
      policyId: policy.id,
    };
  }

  await createAuditLog({
    action: 'asset_rights.checked',
    entityType: 'AssetRightsPolicy',
    entityId: result.policyId,
    actorType: actor.type,
    actorId: actor.id,
    details: { subjectId, requestedAction: action, ...result },
  });

  return result;
}

/**
 * THE ENFORCEMENT POINT.
 * Call this to actually perform a resale or transfer of a subject's
 * identity/clone. It runs the same rule-check as checkPolicy(), but instead
 * of just reporting the answer, it BLOCKS the action outright (throws a
 * 403 ForbiddenError) if it isn't allowed — the action never happens.
 * If it is allowed, the action is recorded as executed, along with whether
 * a royalty is now owed (this is what Module 8's Royalty Ledger, Phase 3,
 * will read to trigger a payout).
 */
async function executeAction(subjectId, action, actor) {
  const policy = await getPolicy(subjectId);
  const allowed = policy ? (action === 'resale' ? policy.allowResale : policy.allowTransfer) : false;

  if (!allowed) {
    const reason = policy
      ? `${action} is not permitted under the subject's active policy (v${policy.policyVersion}) — action blocked.`
      : 'No active asset rights policy on file for this subject — action blocked by default.';

    await createAuditLog({
      action: 'asset_rights.action_blocked',
      entityType: 'AssetRightsPolicy',
      entityId: policy ? policy.id : null,
      actorType: actor.type,
      actorId: actor.id,
      details: { subjectId, attemptedAction: action, reason },
    });

    throw new ForbiddenError(reason);
  }

  await createAuditLog({
    action: 'asset_rights.action_executed',
    entityType: 'AssetRightsPolicy',
    entityId: policy.id,
    actorType: actor.type,
    actorId: actor.id,
    details: { subjectId, executedAction: action, royaltyRequired: policy.royaltyRequired },
  });

  return {
    executed: true,
    action,
    subjectId,
    royaltyRequired: policy.royaltyRequired,
    policyId: policy.id,
  };
}

/**
 * Build Sequelize options that carry actor metadata into model hooks
 * (used by logDataAccess for the DataAccessLog).
 */
function actorOptions(actor) {
  return {
    actorType: actor.type,
    actorId: actor.id,
    clientAppId: actor.type === 'client_app' ? actor.id : null,
  };
}

module.exports = { createPolicy, getPolicy, updatePolicy, revokePolicy, checkPolicy, executeAction };
