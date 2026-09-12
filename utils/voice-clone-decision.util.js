const DEFAULT_THRESHOLDS = Object.freeze({ match: 0.82, borderline: 0.75 });

function classifyVoiceDecision(similarity, hasValidConsent, thresholds = DEFAULT_THRESHOLDS) {
  if (!Number.isFinite(similarity) || similarity < -1 || similarity > 1) {
    throw new TypeError('Similarity must be a finite number between -1 and 1');
  }
  if (thresholds.borderline >= thresholds.match) {
    throw new TypeError('Borderline threshold must be lower than match threshold');
  }

  if (similarity < thresholds.borderline) {
    return { match: false, decision: 'ALLOW' };
  }

  if (similarity < thresholds.match) {
    return { match: false, decision: 'BORDERLINE' };
  }

  return {
    match: true,
    decision: hasValidConsent ? 'ALLOW' : 'DENY',
  };
}

module.exports = { DEFAULT_THRESHOLDS, classifyVoiceDecision };