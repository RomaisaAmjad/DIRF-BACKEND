const { Op } = require('sequelize');
const { ValidationError, ForbiddenError } = require('../errors/error-classes.error');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Checks whether a value is a valid UUID string.
 * @param {unknown} value
 * @returns {boolean}
 */
function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

/**
 * Extracts and validates an optional consentId from request query params.
 * Supports both `consentId` and `consent_id`.
 * @param {object} query
 * @returns {string | null}
 */
function extractConsentId(query = {}) {
  const raw = query.consentId ?? query.consent_id ?? null;
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return null;
  }

  const normalized = String(raw).trim();
  if (!isValidUuid(normalized)) {
    throw new ValidationError('consentId must be a valid UUID');
  }

  return normalized;
}

/**
 * Resolves the allowed consent IDs for the current actor.
 * For `identity_subject` actors, strictly restricts results to their own ConsentRecords
 * so a new user never sees global or other users' logs.
 * @returns {Promise<{ empty: boolean, consentIds: string[] | null }>}
 */
async function resolveScopedConsentIds({ actor, consentId = null, IdentitySubject, ConsentRecord }) {
  if (!actor || actor.type !== 'identity_subject') {
    return {
      empty: false,
      consentIds: consentId ? [consentId] : null,
    };
  }

  const subject = await IdentitySubject.findOne({
    where: { userId: actor.id },
    attributes: ['id'],
  });
  if (!subject) {
    if (consentId) {
      throw new ForbiddenError('You can only access logs for your own consent record');
    }
    return { empty: true, consentIds: [] };
  }

  if (consentId) {
    const ownedConsent = await ConsentRecord.findOne({
      where: { id: consentId, subjectId: subject.id },
      attributes: ['id'],
    });
    if (!ownedConsent) {
      throw new ForbiddenError('You can only access logs for your own consent record');
    }
    return { empty: false, consentIds: [consentId] };
  }

  const records = await ConsentRecord.findAll({
    where: { subjectId: subject.id },
    attributes: ['id'],
  });
  if (!records.length) {
    return { empty: true, consentIds: [] };
  }

  return {
    empty: false,
    consentIds: records.map((record) => record.id),
  };
}

/**
 * Builds a Sequelize `where` clause scoped to one or more consent IDs.
 * @param {{ consentId?: string | null, consentIds?: string[] | null, entityTypeField: string, entityIdField: string, entityTypeValue: string }} options
 * @returns {object}
 */
function buildConsentWhere({
  consentId = null,
  consentIds = null,
  entityTypeField,
  entityIdField,
  entityTypeValue,
}) {
  const ids = Array.isArray(consentIds)
    ? consentIds
    : (consentId ? [consentId] : null);

  if (!ids || ids.length === 0) {
    return {};
  }

  return {
    [entityTypeField]: entityTypeValue,
    [entityIdField]: ids.length === 1 ? ids[0] : { [Op.in]: ids },
  };
}

module.exports = {
  isValidUuid,
  extractConsentId,
  resolveScopedConsentIds,
  buildConsentWhere,
};
