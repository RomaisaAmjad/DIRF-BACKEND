'use strict';

const {
  extractStylometryFingerprint,
  fingerprintToVector,
  computeCosineSimilarity,
} = require('../services/text-stylometry.service');

describe('Text Stylometry Service', () => {
  const sampleAcademicText = `
    This research investigates the syntactic nuances of human communication.
    Furthermore, stylometric analysis provides profound empirical insights into individual authorship;
    however, variations in lexical density require careful calibration.
    Can automated models reliably discern these subtle stylistic markers?
    Indeed, our initial hypotheses appear strongly confirmed by the data!
  `.trim();

  const sampleCasualText = `
    hey what's up?! no way!!
    are u sure about that?? omg lol!!
    call me back now!
  `.trim();

  it('extracts all required stylometry fingerprint features', () => {
    const fp = extractStylometryFingerprint(sampleAcademicText);

    expect(fp).toBeDefined();
    expect(typeof fp.avgSentenceLength).toBe('number');
    expect(fp.avgSentenceLength).toBeGreaterThan(0);

    expect(typeof fp.sentenceLengthStdDev).toBe('number');
    expect(fp.sentenceLengthStdDev).toBeGreaterThan(0);

    expect(typeof fp.typeTokenRatio).toBe('number');
    expect(fp.typeTokenRatio).toBeGreaterThan(0);
    expect(fp.typeTokenRatio).toBeLessThanOrEqual(1);

    expect(fp.punctuation).toBeDefined();
    expect(typeof fp.punctuation.comma).toBe('number');
    expect(typeof fp.punctuation.period).toBe('number');
    expect(typeof fp.punctuation.question).toBe('number');
    expect(typeof fp.punctuation.exclamation).toBe('number');
    expect(typeof fp.punctuation.semicolon).toBe('number');
    expect(typeof fp.punctuation.colon).toBe('number');

    expect(Array.isArray(fp.vector)).toBe(true);
    expect(fp.vector.length).toBe(9);
  });

  it('returns similarity near 1 (1.0) for identical texts', () => {
    const fpA = extractStylometryFingerprint(sampleAcademicText);
    const fpB = extractStylometryFingerprint(sampleAcademicText);

    const similarity = computeCosineSimilarity(fpA, fpB);
    expect(similarity).toBeCloseTo(1.0, 4);
    expect(similarity).toBe(1.0);
  });

  it('returns similarity near 1 for slightly rephrased texts of identical style', () => {
    const textA = 'The quick brown fox jumps over the lazy dog. Furthermore, it moves swiftly; nevertheless, obstacles exist.';
    const textB = 'The quick brown fox leaps above the lazy dog. Furthermore, it runs swiftly; nevertheless, obstacles occur.';

    const fpA = extractStylometryFingerprint(textA);
    const fpB = extractStylometryFingerprint(textB);

    const similarity = computeCosineSimilarity(fpA, fpB);
    expect(similarity).toBeGreaterThan(0.95);
  });

  it('returns a substantially lower score for very different styles', () => {
    const fpAcademic = extractStylometryFingerprint(sampleAcademicText);
    const fpCasual = extractStylometryFingerprint(sampleCasualText);

    const similarity = computeCosineSimilarity(fpAcademic, fpCasual);
    expect(similarity).toBeLessThan(0.70);
  });

  it('handles empty punctuation and single sentence gracefully', () => {
    const simpleText = 'Simple words in a single sentence without punctuation';
    const fp = extractStylometryFingerprint(simpleText);

    expect(fp.sentenceCount).toBe(1);
    expect(fp.avgSentenceLength).toBe(8);
    expect(fp.sentenceLengthStdDev).toBe(0);
    expect(fp.punctuation.comma).toBe(0);
    expect(fp.punctuation.semicolon).toBe(0);
    expect(fp.vector.length).toBe(9);
  });
});

