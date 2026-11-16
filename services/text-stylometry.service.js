'use strict';

/**
 * Text Stylometry Service
 *
 * Extracts stylistic features from text using pure JavaScript:
 * 1. Sentence length variation (average words per sentence & standard deviation)
 * 2. Vocabulary richness (Type-Token Ratio = unique words / total words)
 * 3. Punctuation frequencies (commas, periods, question marks, exclamation marks, semicolons, colons)
 * 4. Cosine similarity calculation between stylometry feature vectors
 */

/**
 * Splits text into sentences.
 * @param {string} text
 * @returns {string[]}
 */
function extractSentences(text) {
  if (!text || typeof text !== 'string') return [];
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(s => s.length > 0);

  if (sentences.length === 0 && text.trim().length > 0) {
    return [text.trim()];
  }
  return sentences;
}

/**
 * Tokenizes text into word tokens.
 * @param {string} text
 * @returns {string[]}
 */
function tokenizeWords(text) {
  if (!text || typeof text !== 'string') return [];
  const matches = text.match(/\b[A-Za-z0-9]+(?:'[A-Za-z0-9]+)?\b/g);
  return matches || [];
}

/**
 * Counts occurrences of a character in text.
 * @param {string} text
 * @param {string} char
 * @returns {number}
 */
function countChar(text, char) {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === char) count++;
  }
  return count;
}

/**
 * Extracts a stylometric fingerprint object from text.
 * @param {string} text
 * @returns {object}
 */
function extractStylometryFingerprint(text) {
  if (typeof text !== 'string') {
    throw new TypeError('Input text must be a string');
  }

  const sentences = extractSentences(text);
  const sentenceWordCounts = sentences
    .map(s => tokenizeWords(s).length)
    .filter(count => count > 0);

  let avgSentenceLength = 0;
  let sentenceLengthStdDev = 0;

  if (sentenceWordCounts.length > 0) {
    const sum = sentenceWordCounts.reduce((acc, count) => acc + count, 0);
    avgSentenceLength = sum / sentenceWordCounts.length;

    const squaredDiffs = sentenceWordCounts.map(count => Math.pow(count - avgSentenceLength, 2));
    const variance = squaredDiffs.reduce((acc, diff) => acc + diff, 0) / sentenceWordCounts.length;
    sentenceLengthStdDev = Math.sqrt(variance);
  }

  const allWords = tokenizeWords(text).map(w => w.toLowerCase());
  const totalWords = allWords.length;
  const uniqueWords = new Set(allWords).size;
  const typeTokenRatio = totalWords > 0 ? uniqueWords / totalWords : 0;

  const totalChars = text.length;
  const punctuation = {
    comma: totalChars > 0 ? countChar(text, ',') / totalChars : 0,
    period: totalChars > 0 ? countChar(text, '.') / totalChars : 0,
    question: totalChars > 0 ? countChar(text, '?') / totalChars : 0,
    exclamation: totalChars > 0 ? countChar(text, '!') / totalChars : 0,
    semicolon: totalChars > 0 ? countChar(text, ';') / totalChars : 0,
    colon: totalChars > 0 ? countChar(text, ':') / totalChars : 0,
  };

  const vector = fingerprintToVector({
    avgSentenceLength,
    sentenceLengthStdDev,
    typeTokenRatio,
    punctuation,
  });

  return {
    sentenceCount: sentences.length,
    wordCount: totalWords,
    avgSentenceLength: Math.round(avgSentenceLength * 10000) / 10000,
    sentenceLengthStdDev: Math.round(sentenceLengthStdDev * 10000) / 10000,
    typeTokenRatio: Math.round(typeTokenRatio * 10000) / 10000,
    punctuation,
    vector,
  };
}

/**
 * Converts a fingerprint into a normalized feature vector for cosine similarity.
 * Feature scaling ensures sentence length, vocabulary richness, and punctuation
 * balanced weight contributions.
 * @param {object} fp
 * @returns {number[]}
 */
function fingerprintToVector(fp) {
  const p = fp.punctuation || {};
  return [
    (fp.avgSentenceLength || 0) / 25,
    (fp.sentenceLengthStdDev || 0) / 15,
    fp.typeTokenRatio || 0,
    (p.comma || 0) * 25,
    (p.period || 0) * 25,
    (p.question || 0) * 25,
    (p.exclamation || 0) * 25,
    (p.semicolon || 0) * 50,
    (p.colon || 0) * 50,
  ];
}

/**
 * Computes cosine similarity between two feature vectors or fingerprint objects.
 * Returns a value between 0.0 and 1.0.
 * @param {number[]|object} a
 * @param {number[]|object} b
 * @returns {number}
 */
function computeCosineSimilarity(a, b) {
  const vecA = Array.isArray(a) ? a : (a.vector || fingerprintToVector(a));
  const vecB = Array.isArray(b) ? b : (b.vector || fingerprintToVector(b));

  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length !== vecB.length) {
    throw new TypeError('Inputs must be vectors or fingerprints of matching dimensions');
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  if (normA === 0 || normB === 0) return 0;

  const similarity = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  const clamped = Math.max(0, Math.min(1, similarity));
  return Math.round(clamped * 10000) / 10000;
}

module.exports = {
  extractStylometryFingerprint,
  fingerprintToVector,
  computeCosineSimilarity,
};

