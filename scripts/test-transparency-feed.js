const db = require('../database/models');
const { recordFeedEvent, getFeedForSubject, markAsRead } = require('../services/transparency-feed.service');

async function run() {
  // Ek fake subject ID bana lete hain (asal mein ye IdentitySubject table se aayega)
  const fakeSubjectId = '11111111-1111-1111-1111-111111111111';

  // Mock event 1: routine ALLOW (Module 4 ka alert nahi banega, lekin feed mein zaroor aayega)
  await recordFeedEvent({
    subjectId: fakeSubjectId,
    sourceModule: 'clone_detection',
    action: 'voice_verification_attempt',
    decision: 'ALLOW',
    details: { confidenceScore: 0.94 },
  });

  // Mock event 2: DENY (Module 4 ka alert bhi banega, aur ye feed mein bhi aayega)
  await recordFeedEvent({
    subjectId: fakeSubjectId,
    sourceModule: 'clone_detection',
    action: 'voice_verification_attempt',
    decision: 'DENY',
    details: { confidenceScore: 0.31, reason: 'No matching fingerprint found' },
  });

  // Mock event 3: borderline
  await recordFeedEvent({
    subjectId: fakeSubjectId,
    sourceModule: 'clone_detection',
    action: 'voice_verification_attempt',
    decision: 'BORDERLINE',
    details: { confidenceScore: 0.58 },
  });

  console.log('--- Feed for subject (before marking read) ---');
  let feed = await getFeedForSubject(fakeSubjectId);
  console.table(feed.map(e => ({ id: e.id, decision: e.decision, isRead: e.isRead, occurredAt: e.occurredAt })));

  // Pehli entry ko "read" mark karte hain
  await markAsRead(feed[feed.length - 1].id); // sab se purani entry (list DESC hai, isliye last index)

  console.log('--- Feed for subject (after marking one as read) ---');
  feed = await getFeedForSubject(fakeSubjectId);
  console.table(feed.map(e => ({ id: e.id, decision: e.decision, isRead: e.isRead, occurredAt: e.occurredAt })));

  await db.sequelize.close();
}

run();