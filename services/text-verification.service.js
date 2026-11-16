'use strict';

const { Op } = require('sequelize');

const TEXT_THRESHOLDS = Object.freeze({
  match: 0.82,
  borderline: 0.70,
});

// In-memory fallback map for test environments or when DB table is not yet migrated
const profileMemoryStore = new Map();

/**
 * Retrieves the saved text style profile for a subject.
 * @param {string} subjectId
 * @returns {Promise<object|null>}
 */
async function getTextProfile(subjectId) {
  if (profileMemoryStore.has(subjectId)) {
    return profileMemoryStore.get(subjectId);
  }

  try {
    const db = require('../database/models');
    if (db && db.TextStyleProfile && typeof db.TextStyleProfile.findOne === 'function') {
      const record = await db.TextStyleProfile.findOne({ where: { subjectId } });
      if (record && record.profile) {
        return record.profile;
      }
    }
  } catch (err) {
    console.warn('[Text Verification] Database lookup failed, using fallback store:', err.message);
  }

  return null;
}

/**
 * Saves a new text style profile for a subject.
 * @param {string} subjectId
 * @param {object} profile
 * @param {string} [sampleText]
 * @returns {Promise<object>}
 */
async function saveTextProfile(subjectId, profile, sampleText = null) {
  profileMemoryStore.set(subjectId, profile);

  try {
    const db = require('../database/models');
    if (db && db.TextStyleProfile && typeof db.TextStyleProfile.upsert === 'function') {
      await db.TextStyleProfile.upsert({
        subjectId,
        profile,
        sampleText,
      });
    }
  } catch (err) {
    console.warn('[Text Verification] Database save failed, saved in fallback store:', err.message);
  }

  return profile;
}

/**
 * Clears the in-memory fallback store (useful for tests).
 */
function clearProfileMemoryStore() {
  profileMemoryStore.clear();
}

/**
 * Checks whether the subject has an active, valid consent record.
 * @param {string} subjectId
 * @param {object} [options]
 * @param {boolean} [options.isCommercial=false]
 * @param {Date} [options.now=new Date()]
 * @returns {Promise<boolean>}
 */
async function hasValidTextConsent(subjectId, { isCommercial = false, now = new Date() } = {}) {
  try {
    const { ConsentRecord } = require('../database/models');
    if (!ConsentRecord || typeof ConsentRecord.findOne !== 'function') {
      return false;
    }

    const whereClause = {
      subjectId,
      status: 'granted',
      revokedAt: { [Op.is]: null },
      [Op.or]: [
        { expiresAt: { [Op.is]: null } },
        { expiresAt: { [Op.gt]: now } },
      ],
    };

    if (isCommercial) {
      whereClause.allowCommercialUse = true;
    }

    const record = await ConsentRecord.findOne({
      where: whereClause,
      order: [['createdAt', 'DESC']],
    });

    return Boolean(record);
  } catch (err) {
    console.error('[Text Consent] Failed to query consent record:', err.message);
    return false;
  }
}

/**
 * Classifies text similarity and consent status into ALLOW, DENY, or BORDERLINE.
 * @param {number} similarity
 * @param {boolean} hasConsent
 * @param {object} [thresholds=TEXT_THRESHOLDS]
 * @returns {{ match: boolean, decision: string }}
 */
function classifyTextDecision(similarity, hasConsent, thresholds = TEXT_THRESHOLDS) {
  if (!Number.isFinite(similarity) || similarity < 0 || similarity > 1) {
    throw new TypeError('Similarity must be a finite number between 0 and 1');
  }

  if (similarity < thresholds.borderline) {
    return { match: false, decision: 'ALLOW' };
  }

  if (similarity < thresholds.match) {
    return { match: false, decision: 'BORDERLINE' };
  }

  return {
    match: true,
    decision: hasConsent ? 'ALLOW' : 'DENY',
  };
}

module.exports = {
  TEXT_THRESHOLDS,
  getTextProfile,
  saveTextProfile,
  clearProfileMemoryStore,
  hasValidTextConsent,
  classifyTextDecision,
};

