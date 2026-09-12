const crypto = require('crypto');

/**
 * Compute a SHA-256 hard-binding hash for identity data.
 * TODO(Module 11): finalize canonicalization strategy: hash raw file bytes when
 * DIRF stores media, or canonical JSON when DIRF stores identity metadata refs.
 */
function computeContentHash(payload) {
  const canonicalPayload = JSON.stringify(canonicalize(payload));
  return crypto.createHash('sha256').update(canonicalPayload).digest('hex');
}

function canonicalize(value) {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }

  if (value && typeof value === 'object') {
    return Object.keys(value)
      .sort()
      .reduce((result, key) => {
        result[key] = canonicalize(value[key]);
        return result;
      }, {});
  }

  return value;
}

module.exports = { computeContentHash };
