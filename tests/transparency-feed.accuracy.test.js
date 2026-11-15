const db = require('../database/models');
const { recordFeedEvent, getFeedForSubject } = require('../services/transparency-feed.service');
const { handleCloneDetectionResult } = require('../services/clone-detection-listener.service');

jest.setTimeout(30000);

describe('Transparency Feed accuracy (Module 12)', () => {
  let testSubject;

  // Ek naya, chhota IdentitySubject banate hain sirf is test ke liye,
  // taake real data ke sath conflict na ho.
  beforeAll(async () => {
    testSubject = await db.IdentitySubject.create({
      externalRef: `test-feed-accuracy-${Date.now()}`,
      displayName: 'Feed Accuracy Test Subject',
    });
  }, 30000);

  afterAll(async () => {
    if (testSubject && testSubject.id) {
      await db.DriftHistory.destroy({ where: { subjectId: testSubject.id } });
      await db.BehavioralSnapshot.destroy({ where: { subjectId: testSubject.id } });
      await db.TransparencyFeed.destroy({ where: { subjectId: testSubject.id } });
      await testSubject.destroy();
    }
    await db.TransparencyFeed.destroy({ where: { subjectId: testSubject.id } });
    if (db.DriftHistory) await db.DriftHistory.destroy({ where: { subjectId: testSubject.id } });
    if (db.BehavioralSnapshot) await db.BehavioralSnapshot.destroy({ where: { subjectId: testSubject.id } });
    await testSubject.destroy();
    await db.sequelize.close();
  });

  it('logs an ALLOW decision, unlike the alert engine which skips routine ALLOW', async () => {
    const entry = await recordFeedEvent({
      subjectId: testSubject.id,
      sourceModule: 'clone_detection',
      action: 'voice_verification',
      decision: 'ALLOW',
    });

    expect(entry).not.toBeNull();
    expect(entry.decision).toBe('ALLOW');
  });

  it('logs a DENY decision', async () => {
    const entry = await recordFeedEvent({
      subjectId: testSubject.id,
      sourceModule: 'clone_detection',
      action: 'voice_verification',
      decision: 'DENY',
    });

    expect(entry.decision).toBe('DENY');
  });

  it('logs a BORDERLINE decision', async () => {
    const entry = await recordFeedEvent({
      subjectId: testSubject.id,
      sourceModule: 'clone_detection',
      action: 'voice_verification',
      decision: 'BORDERLINE',
    });

    expect(entry.decision).toBe('BORDERLINE');
  });

  it('feed contains ALL three decisions, not just flagged ones', async () => {
    const feed = await getFeedForSubject(testSubject.id);
    const decisions = feed.entries.map((e) => e.decision).sort();

    // Ye hi asal "accuracy" ka dil hai: teeno decision types
    // feed mein maujood hone chahiye, sirf DENY/BORDERLINE nahi.
    expect(decisions).toEqual(['ALLOW', 'BORDERLINE', 'DENY']);
  });

  it('handleCloneDetectionResult correctly maps and records Module 2 output', async () => {
    const requestId = '12345678-1234-1234-1234-123456789012';

    const entry = await handleCloneDetectionResult({
      requestId,
      subjectId: testSubject.id,
      decision: 'ALLOW',
      similarity: 0.88,
      confidence: 0.9,
      model: { name: 'test-model', version: 'v1' },
      processedAt: new Date().toISOString(),
    });

    expect(entry).not.toBeNull();
    expect(entry.entityId).toBe(requestId);
    expect(entry.details.similarity).toBe(0.88);
  });

  it('handleCloneDetectionResult skips (does not record) when subjectId is null', async () => {
    const entry = await handleCloneDetectionResult({
      requestId: '00000000-0000-0000-0000-000000000000',
      subjectId: null,
      decision: 'ALLOW',
    });

    expect(entry).toBeNull();
  });
});