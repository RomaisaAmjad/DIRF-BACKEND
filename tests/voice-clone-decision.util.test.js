const {
  DEFAULT_THRESHOLDS,
  classifyVoiceDecision,
} = require('../utils/voice-clone-decision.util');

describe('classifyVoiceDecision', () => {
  it('allows a similarity below the borderline threshold as no match', () => {
    expect(classifyVoiceDecision(0.749, false)).toEqual({ match: false, decision: 'ALLOW' });
  });

  it('returns BORDERLINE at the borderline threshold', () => {
    expect(classifyVoiceDecision(DEFAULT_THRESHOLDS.borderline, false)).toEqual({
      match: false,
      decision: 'BORDERLINE',
    });
  });

  it('returns BORDERLINE immediately below the match threshold', () => {
    expect(classifyVoiceDecision(0.819, true)).toEqual({ match: false, decision: 'BORDERLINE' });
  });

  it('denies an exact match threshold without valid consent', () => {
    expect(classifyVoiceDecision(DEFAULT_THRESHOLDS.match, false)).toEqual({
      match: true,
      decision: 'DENY',
    });
  });

  it('allows an exact match threshold with valid consent', () => {
    expect(classifyVoiceDecision(DEFAULT_THRESHOLDS.match, true)).toEqual({
      match: true,
      decision: 'ALLOW',
    });
  });

  it('rejects invalid similarity values and reversed thresholds', () => {
    expect(() => classifyVoiceDecision(Number.NaN, true)).toThrow();
    expect(() => classifyVoiceDecision(0.8, true, { match: 0.7, borderline: 0.75 })).toThrow();
  });
});