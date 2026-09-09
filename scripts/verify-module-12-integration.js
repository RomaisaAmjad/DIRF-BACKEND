const assert = require('assert/strict');
const db = require('../database/models');
const { handleCloneDetectionResult } = require('../services/clone-detection-listener.service');
const { getFeedForSubject, getFeedSummaryForSubject } = require('../services/transparency-feed.service');

async function verify() {
  const { IdentitySubject } = db;

  // Ek naya, fresh subject banate hain — bilkul jaisa asal mein hoga
  // jab koi user Module 1 ke through enroll ho.
  const subject = await IdentitySubject.create({
    externalRef: `verify-module-12-${Date.now()}`,
  });

  // --- Step 1: Simulate Module 2 sending an ALLOW decision ---
  const allowResponse = {
    requestId: '11111111-1111-1111-1111-111111111111',
    subjectId: subject.id,
    match: true,
    decision: 'ALLOW',
    similarity: 0.91,
    confidence: 0.95,
    model: { name: 'speechbrain/spkrec-ecapa-voxceleb', version: 'v1' },
    processedAt: new Date().toISOString(),
  };
  const allowEntry = await handleCloneDetectionResult(allowResponse);
  assert.notEqual(allowEntry, null, 'expected an ALLOW response to create a feed entry');
  assert.equal(allowEntry.decision, 'ALLOW');
  assert.equal(allowEntry.entityId, allowResponse.requestId, 'expected entityId to trace back to Module 2\'s requestId');

  // --- Step 2: Simulate a DENY decision for the same subject ---
  const denyResponse = {
    requestId: '22222222-2222-2222-2222-222222222222',
    subjectId: subject.id,
    match: false,
    decision: 'DENY',
    similarity: 0.31,
    confidence: 0.9,
    model: { name: 'speechbrain/spkrec-ecapa-voxceleb', version: 'v1' },
    processedAt: new Date().toISOString(),
  };
  const denyEntry = await handleCloneDetectionResult(denyResponse);
  assert.equal(denyEntry.decision, 'DENY');

  // --- Step 3: Simulate a BORDERLINE decision ---
  const borderlineResponse = {
    requestId: '33333333-3333-3333-3333-333333333333',
    subjectId: subject.id,
    match: true,
    decision: 'BORDERLINE',
    similarity: 0.58,
    confidence: 0.6,
    model: { name: 'speechbrain/spkrec-ecapa-voxceleb', version: 'v1' },
    processedAt: new Date().toISOString(),
  };
  const borderlineEntry = await handleCloneDetectionResult(borderlineResponse);
  assert.equal(borderlineEntry.decision, 'BORDERLINE');

  // --- Step 4: Simulate a "no match found" response (subjectId is null) ---
  const noMatchResponse = {
    requestId: '44444444-4444-4444-4444-444444444444',
    subjectId: null,
    match: false,
    decision: 'ALLOW',
    similarity: 0.1,
    confidence: 0.99,
    model: { name: 'speechbrain/spkrec-ecapa-voxceleb', version: 'v1' },
    processedAt: new Date().toISOString(),
  };
  const noMatchEntry = await handleCloneDetectionResult(noMatchResponse);
  assert.equal(noMatchEntry, null, 'expected a null subjectId to be silently skipped, not recorded');

  // --- Step 5: Confirm the feed reflects all THREE recorded decisions ---
  const feed = await getFeedForSubject(subject.id);
  assert.equal(feed.total, 3, 'expected exactly 3 entries — the no-match response must not count');

  const decisions = feed.entries.map((e) => e.decision).sort();
  assert.deepEqual(decisions, ['ALLOW', 'BORDERLINE', 'DENY'], 'expected all three decision types in the feed');

  // Confirm labels are attached (UI-facing API requirement, Day 3)
  const allowFeedEntry = feed.entries.find((e) => e.decision === 'ALLOW');
  assert.equal(allowFeedEntry.label, 'Verified successfully');

  // --- Step 6: Confirm the summary endpoint's counts match ---
  const summary = await getFeedSummaryForSubject(subject.id);
  assert.equal(summary.total, 3);
  assert.equal(summary.byDecision.ALLOW, 1);
  assert.equal(summary.byDecision.DENY, 1);
  assert.equal(summary.byDecision.BORDERLINE, 1);

  console.log('Module 12 <-> Module 2 integration verification passed:');
  console.log('- ALLOW, DENY, BORDERLINE all correctly recorded with correct labels');
  console.log('- null-subjectId (no match) correctly skipped');
  console.log('- feed and summary counts match');
  console.log('');
  console.log('NOTE: Module 2\'s real endpoint is not live yet. This script uses');
  console.log('mock responses matching the locked interface doc exactly. Once');
  console.log('Tayyaba\'s live endpoint is available, this same test can be');
  console.log('re-run by capturing a real response and feeding it in here.');
}

verify().catch((error) => {
  console.error('Module 12 integration verification failed:', error.message);
  process.exitCode = 1;
}).finally(() => db.sequelize.close());